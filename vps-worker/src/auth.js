import { config } from "./config.js";
import { canonicalPathAndQuery, verifyLegacy, verifyV1 } from "./hmac.js";
import { StoreUnavailable } from "./replay-store.js";

function secretForKey(keyId) {
  if (keyId === "current") return config.sharedSecret;
  if (keyId === "previous") return config.sharedSecretPrevious;
  return null;
}

/**
 * O hook fica no contexto pai das rotas privadas. /health não entra nesse contexto.
 * v1 amarra método, caminho e corpo. O formato antigo continua aceito para a
 * função de borda que ainda assina só o corpo.
 */
export async function hmacPreHandler(req, reply) {
  if (req.method === "OPTIONS") return;

  const sig = req.headers["x-signature"];
  const ts = req.headers["x-timestamp"];
  if (typeof sig !== "string" || typeof ts !== "string") {
    return reply.code(401).send({ error: "missing_signature" });
  }

  const raw = typeof req.rawBody === "string" ? req.rawBody : "";
  const version = String(req.headers["x-signature-version"] || "");
  const keyId = String(req.headers["x-key-id"] || "current");
  if (version === "v1" && !secretForKey(keyId)) {
    return reply.code(401).send({ error: "unknown_key" });
  }
  let failure;
  try {
    failure = version === "v1"
      ? await verifyV1(secretForKey(keyId), {
          keyId,
          timestamp: ts,
          nonce: req.headers["x-nonce"],
          method: req.method,
          path: canonicalPathAndQuery(req.url),
          contentType: raw ? "application/json" : "",
          rawBody: raw,
        }, sig)
      : await verifyLegacy(config.sharedSecret, ts, raw, sig);
  } catch (err) {
    if (err instanceof StoreUnavailable || err?.code === "replay_store_unavailable") {
      return reply.code(503).send({ error: "replay_store_unavailable" });
    }
    throw err;
  }

  if (failure) return reply.code(401).send({ error: failure });
}
