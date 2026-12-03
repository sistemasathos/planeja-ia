import { createHash, randomBytes } from "node:crypto";
import { link, mkdir, open, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "replay");
const MAX_RECORD_CHARS = 262_144;

export class StoreUnavailable extends Error {
  constructor(cause) {
    super("replay_store_unavailable");
    this.name = "StoreUnavailable";
    this.code = "replay_store_unavailable";
    this.cause = cause;
  }
}

export function replayRoot() {
  const configured = process.env.REPLAY_STORE_DIR;
  if (typeof configured === "string" && configured.trim()) return configured.trim();
  return DEFAULT_ROOT;
}

function lockMs() {
  const parsed = Number(process.env.IDEMPOTENCY_LOCK_MS ?? 7_200_000);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 7_200_000;
}

function recordTtlMs() {
  const parsed = Number(process.env.IDEMPOTENCY_TTL_MS ?? 86_400_000);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 86_400_000;
}

export async function assertReplayStore(root = replayRoot()) {
  try {
    await mkdir(join(root, "nonces"), { recursive: true });
    await mkdir(join(root, "operations"), { recursive: true });
  } catch (err) {
    throw new StoreUnavailable(err);
  }
}

let lastSweep = 0;

async function sweep(root, now) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const folder of ["nonces", "operations"]) {
    let names = [];
    try {
      names = await readdir(join(root, folder));
    } catch {
      continue;
    }
    for (const name of names) {
      if (!name.endsWith(".nonce") && !name.endsWith(".json")) continue;
      const full = join(root, folder, name);
      try {
        const text = await readFile(full, "utf8");
        const record = folder === "operations" ? JSON.parse(text) : null;
        const expires = folder === "nonces"
          ? Number(text)
          : Number(record.expiresAt ?? record.lockUntil);
        if (!Number.isFinite(expires) || expires <= now) await rm(full, { force: true });
      } catch {
        await rm(full, { force: true }).catch(() => {});
      }
    }
  }
}

async function createExclusive(file, body) {
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    await writeFile(tmp, body);
    await link(tmp, file);
    return true;
  } catch (err) {
    if (err?.code === "EEXIST") return false;
    throw new StoreUnavailable(err);
  } finally {
    await rm(tmp, { force: true }).catch(() => {});
  }
}

export async function claimNonce(nonce, now = Date.now(), ttl = 120_000, root = replayRoot()) {
  if (!/^[0-9a-f]{32}$/i.test(String(nonce || ""))) return false;
  await assertReplayStore(root);
  void sweep(root, now);
  const file = join(root, "nonces", `${String(nonce).toLowerCase()}.nonce`);
  const body = String(now + ttl);
  if (await createExclusive(file, body)) return true;

  let current = "";
  try {
    current = await readFile(file, "utf8");
  } catch (err) {
    if (err?.code === "ENOENT") return claimNonce(nonce, now, ttl, root);
    throw new StoreUnavailable(err);
  }
  const expires = Number(current);
  if (Number.isFinite(expires) && expires > now) return false;

  const claim = `${file}.claim`;
  let handle;
  try {
    handle = await open(claim, "wx");
  } catch (err) {
    if (err?.code === "EEXIST") return false;
    throw new StoreUnavailable(err);
  }
  try {
    const again = Number(await readFile(file, "utf8").catch(() => "0"));
    if (Number.isFinite(again) && again > now) return false;
    await rm(file, { force: true });
    return createExclusive(file, body);
  } finally {
    await handle.close();
    await rm(claim, { force: true }).catch(() => {});
  }
}

function operationPath(root, key) {
  const hash = createHash("sha256").update(String(key)).digest("hex");
  return join(root, "operations", `${hash}.json`);
}

function bounded(data) {
  const text = JSON.stringify(data ?? null);
  if (text.length <= MAX_RECORD_CHARS) return data ?? null;
  const source = data && typeof data === "object" ? data : {};
  return {
    truncated: true,
    ok: source.ok ?? null,
    processoId: source.processoId ?? null,
    dfdId: source.dfdId ?? null,
    m2a_contrato_id: source.m2a_contrato_id ?? null,
    error: typeof source.error === "string" ? source.error.slice(0, 500) : null,
  };
}

async function replaceJson(file, value) {
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    await writeFile(tmp, JSON.stringify(value));
    await rename(tmp, file);
  } catch (err) {
    await rm(tmp, { force: true }).catch(() => {});
    throw new StoreUnavailable(err);
  }
}

export async function reserveOperation(key, fingerprint, now = Date.now(), root = replayRoot()) {
  await assertReplayStore(root);
  const file = operationPath(root, key);
  const token = randomBytes(16).toString("hex");
  const fresh = {
    state: "in_progress",
    fingerprint,
    token,
    startedAt: now,
    lockUntil: now + lockMs(),
  };
  if (await createExclusive(file, JSON.stringify(fresh))) return { mode: "run", token };

  const claim = `${file}.claim`;
  let handle;
  try {
    handle = await open(claim, "wx");
  } catch (err) {
    if (err?.code === "EEXIST") return { mode: "in_progress" };
    throw new StoreUnavailable(err);
  }
  try {
    const current = JSON.parse(await readFile(file, "utf8"));
    if (current.fingerprint !== fingerprint) return { mode: "conflict" };
    if (current.state === "completed" && Number(current.expiresAt) > now) {
      return { mode: "replay", record: current };
    }
    if (current.state === "in_progress" && Number(current.lockUntil) > now) {
      return { mode: "in_progress" };
    }
    const next = { ...fresh, token: randomBytes(16).toString("hex") };
    await replaceJson(file, next);
    return { mode: "run", token: next.token };
  } catch (err) {
    if (err?.code === "replay_store_unavailable") throw err;
    throw new StoreUnavailable(err);
  } finally {
    await handle.close();
    await rm(claim, { force: true }).catch(() => {});
  }
}

export async function finishOperation(key, token, outcome, now = Date.now(), root = replayRoot()) {
  const file = operationPath(root, key);
  let current;
  try {
    current = JSON.parse(await readFile(file, "utf8"));
  } catch (err) {
    if (err?.code === "ENOENT") return false;
    throw new StoreUnavailable(err);
  }
  if (current.token !== token || current.state !== "in_progress") return false;
  await replaceJson(file, {
    state: "completed",
    fingerprint: current.fingerprint,
    token,
    kind: outcome.kind,
    event: outcome.event ?? null,
    status: outcome.status ?? 200,
    data: bounded(outcome.data),
    expiresAt: now + recordTtlMs(),
  });
  return true;
}

export async function releaseOperation(key, token, root = replayRoot()) {
  const file = operationPath(root, key);
  let current;
  try {
    current = JSON.parse(await readFile(file, "utf8"));
  } catch (err) {
    if (err?.code === "ENOENT") return false;
    throw new StoreUnavailable(err);
  }
  if (current.token !== token || current.state !== "in_progress") return false;
  await rm(file, { force: true });
  return true;
}
