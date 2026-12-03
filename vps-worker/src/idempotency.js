import { canonicalPathAndQuery, sha256Hex } from "./hmac.js";
import {
  finishOperation,
  releaseOperation,
  reserveOperation,
  StoreUnavailable,
} from "./replay-store.js";

const KEY_RE = /^[A-Za-z0-9._:-]{16,200}$/;

export function remoteEffect(data) {
  if (!data || typeof data !== "object") return false;
  return Boolean(data.processoId || data.dfdId || data.m2a_contrato_id);
}

export async function openIdempotency(req, reply) {
  const header = req.headers["idempotency-key"];
  const key = Array.isArray(header) ? "" : String(header ?? "").trim();
  if (!key) return { mode: "bypass" };
  if (!KEY_RE.test(key)) {
    await reply.code(400).send({ error: "idempotency_key_invalid" });
    return { mode: "handled" };
  }
  const raw = typeof req.rawBody === "string" ? req.rawBody : "";
  const fingerprint = sha256Hex(`${req.method}\n${canonicalPathAndQuery(req.url)}\n${raw}`);
  try {
    const reserved = await reserveOperation(key, fingerprint);
    if (reserved.mode === "replay") return { mode: "replay", record: reserved.record };
    if (reserved.mode === "conflict") {
      await reply.code(409).send({ error: "idempotency_conflict" });
      return { mode: "handled" };
    }
    if (reserved.mode === "in_progress") {
      await reply.code(409).send({ error: "operation_in_progress" });
      return { mode: "handled" };
    }
    return { mode: "run", key, token: reserved.token };
  } catch (err) {
    if (err instanceof StoreUnavailable || err?.code === "replay_store_unavailable") {
      await reply.code(503).send({ error: "replay_store_unavailable" });
      return { mode: "handled" };
    }
    throw err;
  }
}

export async function settleIdempotency(gate, outcome) {
  if (!gate?.token || !gate.key) return;
  try {
    if (!outcome) {
      await releaseOperation(gate.key, gate.token);
      return;
    }
    await finishOperation(gate.key, gate.token, outcome);
  } catch (err) {
    if (err?.code !== "replay_store_unavailable") throw err;
  }
}

export function replaySse(reply, record) {
  reply.raw.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  const data = { ...(record?.data ?? {}), replayed: true };
  reply.raw.write(`event: ${record?.event || "done"}\n`);
  reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
  reply.raw.end();
}
