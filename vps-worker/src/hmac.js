import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { assertReplayStore, claimNonce } from "./replay-store.js";

export const HMAC_WINDOW_MS = 120_000;

export function sha256Hex(raw) {
  return createHash("sha256").update(raw ?? "").digest("hex");
}

function decodePart(value) {
  try {
    return decodeURIComponent(String(value).replace(/\+/g, " "));
  } catch {
    return String(value);
  }
}

export function canonicalPathAndQuery(input) {
  const raw = String(input ?? "");
  const qIndex = raw.indexOf("?");
  let path = qIndex === -1 ? raw : raw.slice(0, qIndex);
  const query = qIndex === -1 ? "" : raw.slice(qIndex + 1);
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  if (!path.startsWith("/")) path = `/${path}`;
  if (!query) return path;
  const pairs = [];
  for (const part of query.split("&")) {
    if (!part) continue;
    const eq = part.indexOf("=");
    pairs.push([
      decodePart(eq === -1 ? part : part.slice(0, eq)),
      decodePart(eq === -1 ? "" : part.slice(eq + 1)),
    ]);
  }
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return `${path}?${pairs.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&")}`;
}

export function skewMs() {
  const parsed = Number(process.env.HMAC_MAX_SKEW_MS ?? HMAC_WINDOW_MS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : HMAC_WINDOW_MS;
}

export function canonicalV1({ keyId, timestamp, nonce, method, path, contentType, rawBody }) {
  return [
    "v1",
    String(keyId || "current"),
    String(timestamp),
    String(nonce),
    String(method || "").toUpperCase(),
    canonicalPathAndQuery(path),
    String(contentType || ""),
    sha256Hex(rawBody ?? ""),
  ].join("\n");
}

export function signV1(secret, fields) {
  return createHmac("sha256", secret).update(canonicalV1(fields)).digest("hex");
}

export function newNonce() {
  return randomBytes(16).toString("hex");
}

function safeEqualHex(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  if (!/^[0-9a-f]{64}$/i.test(left) || !/^[0-9a-f]{64}$/i.test(right)) return false;
  const a = Buffer.from(left, "hex");
  const b = Buffer.from(right, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function verifyV1(secret, fields, signature, now = Date.now()) {
  const ts = Number(fields.timestamp);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > skewMs()) {
    return "stale_timestamp";
  }
  const expected = signV1(secret, fields);
  if (!safeEqualHex(signature, expected)) return "bad_signature";
  const fresh = await claimNonce(fields.nonce, now, skewMs());
  if (!fresh) return "replayed_nonce";
  return null;
}

export function signLegacy(secret, timestamp, rawBody) {
  return createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody ?? ""}`)
    .digest("hex");
}

export async function verifyLegacy(secret, timestamp, rawBody, signature, now = Date.now()) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > skewMs()) return "stale_timestamp";
  const expected = signLegacy(secret, String(timestamp), rawBody ?? "");
  if (!safeEqualHex(signature, expected)) return "bad_signature";
  await assertReplayStore();
  const replayId = sha256Hex(String(signature)).slice(0, 32);
  const fresh = await claimNonce(replayId, now, skewMs());
  if (!fresh) return "replayed_nonce";
  return null;
}
