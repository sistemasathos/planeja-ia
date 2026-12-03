import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const HMAC_WINDOW_MS = 120_000;

const seenNonces = new Map();

function sweepNonces(now) {
  for (const [nonce, expires] of seenNonces) {
    if (expires <= now) seenNonces.delete(nonce);
  }
}

export function sha256Hex(raw) {
  return createHash("sha256").update(raw).digest("hex");
}

export function canonicalV1({ timestamp, nonce, method, path, contentType, rawBody }) {
  return [
    "v1",
    String(timestamp),
    String(nonce),
    String(method || "").toUpperCase(),
    String(path || ""),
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

export function rememberNonce(nonce, now = Date.now()) {
  sweepNonces(now);
  if (!/^[0-9a-f]{32}$/i.test(String(nonce || ""))) return false;
  if (seenNonces.has(nonce)) return false;
  seenNonces.set(nonce, now + HMAC_WINDOW_MS);
  return true;
}

export function verifyV1(secret, fields, signature, now = Date.now()) {
  const ts = Number(fields.timestamp);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > HMAC_WINDOW_MS) {
    return "stale_timestamp";
  }
  const expected = signV1(secret, fields);
  if (!safeEqualHex(signature, expected)) return "bad_signature";
  if (!rememberNonce(fields.nonce, now)) return "replayed_nonce";
  return null;
}

export function signLegacy(secret, timestamp, rawBody) {
  return createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody ?? ""}`)
    .digest("hex");
}

export function verifyLegacy(secret, timestamp, rawBody, signature, now = Date.now()) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > HMAC_WINDOW_MS) return "stale_timestamp";
  const expected = signLegacy(secret, String(timestamp), rawBody ?? "");
  if (!safeEqualHex(signature, expected)) return "bad_signature";
  return null;
}
