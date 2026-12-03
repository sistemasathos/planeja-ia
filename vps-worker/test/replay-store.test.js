import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { claimNonce, finishOperation, reserveOperation, StoreUnavailable } from "../src/replay-store.js";

const root = mkdtempSync(join(tmpdir(), "planeja-replay-unit-"));

function childEnv(extra = {}) {
  return {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    TMPDIR: process.env.TMPDIR,
    M2A_BASE_URL: "http://127.0.0.1",
    M2A_USERNAME: "usuario.sintetico",
    M2A_PASSWORD: "senha-sintetica",
    SHARED_SECRET: "teste-secreto-hmac",
    HOST: "127.0.0.1",
    LOG_LEVEL: "silent",
    ...extra,
  };
}

test("nonce repetido, concorrente e após outro processo é recusado", async () => {
  const nonce = "ab".repeat(16);
  const now = Date.now();
  const claims = await Promise.all([
    claimNonce(nonce, now, 120_000, root),
    claimNonce(nonce, now, 120_000, root),
    claimNonce(nonce, now, 120_000, root),
  ]);
  assert.equal(claims.filter(Boolean).length, 1);

  const again = await claimNonce(nonce, now, 120_000, root);
  assert.equal(again, false);

  const child = spawnSync(process.execPath, [
    "--input-type=module",
    "-e",
    `import { claimNonce } from "./src/replay-store.js";
     const ok = await claimNonce(process.env.REPLAY_NONCE, Date.now(), 120000, process.env.REPLAY_STORE_DIR);
     console.log(ok ? "FRESH" : "REPLAY");`,
  ], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: childEnv({ REPLAY_STORE_DIR: root, REPLAY_NONCE: nonce }),
    encoding: "utf8",
  });
  assert.equal(child.status, 0, child.stderr);
  assert.match(child.stdout, /REPLAY/);
});

test("chave distinta executa e a mesma chave concorrente não executa de novo", async () => {
  const now = Date.now();
  const [first, second] = await Promise.all([
    reserveOperation("chave-igual-00000001", "corpo-a", now, root),
    reserveOperation("chave-igual-00000001", "corpo-a", now, root),
  ]);
  const modes = [first.mode, second.mode].sort();
  assert.deepEqual(modes, ["in_progress", "run"]);
  const winner = first.mode === "run" ? first : second;
  await finishOperation("chave-igual-00000001", winner.token, {
    kind: "json",
    status: 200,
    data: { ok: true, processoId: "proc-a" },
  }, now, root);

  const replay = await reserveOperation("chave-igual-00000001", "corpo-a", now, root);
  assert.equal(replay.mode, "replay");
  assert.equal(replay.record.data.processoId, "proc-a");

  const distinct = await reserveOperation("chave-diferente-0002", "corpo-b", now, root);
  assert.equal(distinct.mode, "run");

  const conflict = await reserveOperation("chave-igual-00000001", "corpo-c", now, root);
  assert.equal(conflict.mode, "conflict");
});

test("armazenamento indisponível falha fechado", async () => {
  await assert.rejects(
    () => claimNonce("cd".repeat(16), Date.now(), 120_000, "/dev/null/planeja-replay"),
    (err) => err instanceof StoreUnavailable,
  );

  const child = spawnSync(process.execPath, [
    "--input-type=module",
    "-e",
    `process.env.M2A_BASE_URL = "http://127.0.0.1";
     process.env.M2A_USERNAME = "usuario.sintetico";
     process.env.M2A_PASSWORD = "senha-sintetica";
     process.env.SHARED_SECRET = "teste-secreto-hmac";
     process.env.HOST = "127.0.0.1";
     process.env.LOG_LEVEL = "silent";
     process.env.REPLAY_STORE_DIR = "/dev/null/planeja-replay";
     const { createApp } = await import("./src/server.js");
     const { newNonce, signV1 } = await import("./src/hmac.js");
     const app = await createApp();
     const nonce = newNonce();
     const ts = String(Date.now());
     const signature = signV1(process.env.SHARED_SECRET, {
       timestamp: ts, nonce, method: "GET", path: "/auth/status", contentType: "", rawBody: "",
     });
     const res = await app.inject({
       method: "GET",
       url: "/auth/status",
       headers: {
         "x-signature-version": "v1",
         "x-key-id": "current",
         "x-timestamp": ts,
         "x-nonce": nonce,
         "x-signature": signature,
       },
     });
     console.log(res.statusCode + " " + res.json().error);
     await app.close();`,
  ], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: childEnv({ REPLAY_STORE_DIR: "/dev/null/planeja-replay" }),
    encoding: "utf8",
  });
  assert.equal(child.status, 0, child.stderr);
  assert.match(child.stdout, /503 replay_store_unavailable/);
});