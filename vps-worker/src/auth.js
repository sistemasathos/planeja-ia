import { config } from "./config.js";
import { verifyLegacy, verifyV1 } from "./hmac.js";

function requestPath(req) {
  const url = String(req.url || "");
  const q = url.indexOf("?");
  const path = q === -1 ? url : url.slice(0, q);
  const query = q === -1 ? "" : url.slice(q);
  if (path.length > 1 && path.endsWith("/")) return `${path.slice(0, -1)}${query}`;
  return url;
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
  const failure = version === "v1"
    ? verifyV1(config.sharedSecret, {
        timestamp: ts,
        nonce: req.headers["x-nonce"],
        method: req.method,
        path: requestPath(req),
        contentType: raw ? "application/json" : "",
        rawBody: raw,
      }, sig)
    : verifyLegacy(config.sharedSecret, ts, raw, sig);

  if (failure) return reply.code(401).send({ error: failure });
}
