import { lookup } from "node:dns/promises";
import https from "node:https";
import { BlockList, isIP } from "node:net";

const MAX_BYTES = 20 * 1024 * 1024;
const DEFAULT_HOST = "bgvbfobqtqvwudxkpcuh.supabase.co";
const OBJECT_PREFIX = "/storage/v1/object/sign/contrato-documentos/";

const ALLOWED_TYPES = new Set([
  "application/pdf",
  "application/zip",
  "application/octet-stream",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.oasis.opendocument.text",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "text/plain",
]);

const blocked = new BlockList();
for (const [addr, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
]) {
  blocked.addSubnet(addr, prefix, "ipv4");
}
for (const [addr, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["2001::", 32],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
]) {
  blocked.addSubnet(addr, prefix, "ipv6");
}

function rejectUrl(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

export function storageHost() {
  const configured = String(process.env.SUPABASE_STORAGE_HOST ?? "").trim().toLowerCase();
  return configured || DEFAULT_HOST;
}

export function isPublicIp(address) {
  let ip = String(address ?? "").trim().toLowerCase();
  if (ip.startsWith("[") && ip.endsWith("]")) ip = ip.slice(1, -1);
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice("::ffff:".length);
    if (isIP(mapped) === 4) ip = mapped;
  }
  const family = isIP(ip);
  if (family !== 4 && family !== 6) return false;
  return !blocked.check(ip, family === 4 ? "ipv4" : "ipv6");
}

export function assertSafeExternalUrl(url) {
  let parsed;
  try {
    parsed = new URL(String(url ?? ""));
  } catch {
    throw rejectUrl("url não permitida");
  }
  if (parsed.protocol !== "https:") throw rejectUrl("url não permitida");
  if (parsed.username || parsed.password) throw rejectUrl("url não permitida");
  if (parsed.port && parsed.port !== "443") throw rejectUrl("url não permitida");
  const host = parsed.hostname.toLowerCase();
  if (host !== storageHost() || isIP(host) !== 0) throw rejectUrl("url não permitida");
  const rawPath = String(url).split("?")[0];
  if (/%2e|%2f|%5c/i.test(rawPath) || parsed.pathname.includes("..") || parsed.pathname.includes("//")) {
    throw rejectUrl("url não permitida");
  }
  if (!parsed.pathname.startsWith(OBJECT_PREFIX)) throw rejectUrl("url não permitida");
  return parsed;
}

function defaultRequest(options) {
  return new Promise((resolve, reject) => {
    const req = https.request({
      host: options.host,
      servername: options.servername,
      family: isIP(options.host) === 6 ? 6 : 4,
      path: options.path,
      method: "GET",
      headers: { host: options.headers.host, accept: "*/*" },
      timeout: 15_000,
    }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) {
        res.resume();
        resolve({ status, headers: res.headers, body: Buffer.alloc(0) });
        return;
      }
      const chunks = [];
      let size = 0;
      res.on("data", (chunk) => {
        size += chunk.length;
        if (size > MAX_BYTES) {
          req.destroy();
          reject(rejectUrl("arquivo grande demais"));
        } else {
          chunks.push(chunk);
        }
      });
      res.on("end", () => {
        resolve({ status, headers: res.headers, body: Buffer.concat(chunks) });
      });
    });
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("timeout"));
    });
    req.on("error", (err) => {
      if (err?.statusCode === 400) reject(err);
      else reject(new Error("falha ao baixar o arquivo"));
    });
    req.end();
  });
}

export async function downloadSignedObject(url, deps = {}) {
  const parsed = assertSafeExternalUrl(url);
  const lookupFn = deps.lookup ?? ((hostname) => lookup(hostname, { all: true, verbatim: true }));
  let records;
  try {
    records = await lookupFn(parsed.hostname);
  } catch {
    throw rejectUrl("url não permitida");
  }
  const addresses = (Array.isArray(records) ? records : [])
    .map((record) => (typeof record === "string" ? record : record?.address))
    .filter(Boolean);
  if (!addresses.length || addresses.some((address) => !isPublicIp(address))) {
    throw rejectUrl("url não permitida");
  }
  const request = deps.request ?? defaultRequest;
  const result = await request({
    host: addresses[0],
    servername: parsed.hostname,
    path: `${parsed.pathname}${parsed.search}`,
    headers: { host: parsed.host },
  });
  if (result.status >= 300 && result.status < 400) throw rejectUrl("redirect não permitido");
  if (result.status < 200 || result.status >= 300) throw new Error("falha ao baixar o arquivo");
  const announced = Number(result.headers?.["content-length"] ?? 0);
  if (Number.isFinite(announced) && announced > MAX_BYTES) throw rejectUrl("arquivo grande demais");
  if (result.body.length > MAX_BYTES) throw rejectUrl("arquivo grande demais");
  const contentType = String(result.headers?.["content-type"] ?? "application/octet-stream")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (!ALLOWED_TYPES.has(contentType)) throw rejectUrl("tipo de arquivo não permitido");
  return {
    bytes: result.body,
    contentType,
    contentDisposition: result.headers?.["content-disposition"] ?? null,
  };
}
