export function canonicalPathAndQuery(input: string): string {
  const raw = String(input ?? "");
  const qIndex = raw.indexOf("?");
  let path = qIndex === -1 ? raw : raw.slice(0, qIndex);
  const query = qIndex === -1 ? "" : raw.slice(qIndex + 1);
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  if (!path.startsWith("/")) path = `/${path}`;
  if (!query) return path;
  const pairs: Array<[string, string]> = [];
  for (const part of query.split("&")) {
    if (!part) continue;
    const eq = part.indexOf("=");
    const key = decodePart(eq === -1 ? part : part.slice(0, eq));
    const value = decodePart(eq === -1 ? "" : part.slice(eq + 1));
    pairs.push([key, value]);
  }
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return `${path}?${pairs.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&")}`;
}

function decodePart(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return value;
  }
}

export async function sha256Hex(raw: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function canonicalV1(fields: {
  keyId?: string;
  timestamp: string;
  nonce: string;
  method: string;
  path: string;
  contentType: string;
  bodyHash: string;
}): string {
  return [
    "v1",
    fields.keyId || "current",
    fields.timestamp,
    fields.nonce,
    fields.method.toUpperCase(),
    canonicalPathAndQuery(fields.path),
    fields.contentType,
    fields.bodyHash,
  ].join("\n");
}

export async function signV1(
  secret: string,
  fields: {
    keyId?: string;
    timestamp: string;
    nonce: string;
    method: string;
    path: string;
    contentType: string;
    rawBody: string;
  },
): Promise<string> {
  const message = canonicalV1({
    ...fields,
    bodyHash: await sha256Hex(fields.rawBody),
  });
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
