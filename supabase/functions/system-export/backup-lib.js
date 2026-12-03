export const INLINE_FILE_BYTES = 8 * 1024 * 1024;

const BUCKET_NAME = /^[a-z0-9][a-z0-9-]{0,62}$/;
const JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isJobId(value) {
  return typeof value === "string" && JOB_ID.test(value);
}

export function isSafeBucket(name, blocked) {
  return typeof name === "string" && BUCKET_NAME.test(name) && !blocked.has(name);
}

export function isStorageFolder(item) {
  return !!item && item.id == null && item.metadata == null;
}

export function describeCron(expression) {
  const parts = String(expression ?? "").trim().split(/\s+/);
  if (parts.length !== 5) return String(expression ?? "");
  const [minute, hour, day, month, week] = parts;
  if (
    day === "*" &&
    month === "*" &&
    week === "*" &&
    /^\d{1,2}$/.test(hour) &&
    /^\d{1,2}$/.test(minute)
  ) {
    return `${hour.padStart(2, "0")}:${minute.padStart(2, "0")} UTC`;
  }
  return String(expression);
}

export function bytesToBase64(bytes) {
  const parts = [];
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    const slice = bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length));
    let piece = "";
    for (let index = 0; index < slice.length; index += 4096) {
      piece += String.fromCharCode(...slice.subarray(index, index + 4096));
    }
    parts.push(piece);
  }
  return btoa(parts.join(""));
}

export async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

export async function secretsMatch(left, right) {
  const encoder = new TextEncoder();
  const [leftDigest, rightDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(String(left))),
    crypto.subtle.digest("SHA-256", encoder.encode(String(right))),
  ]);
  const leftBytes = new Uint8Array(leftDigest);
  const rightBytes = new Uint8Array(rightDigest);
  let diff = 0;
  for (let index = 0; index < leftBytes.length; index += 1) diff |= leftBytes[index] ^ rightBytes[index];
  return diff === 0;
}

export async function withChecksum(payload) {
  const canonical = new TextEncoder().encode(JSON.stringify(payload));
  const checksum_sha256 = await sha256Hex(canonical);
  const body = { ...payload, checksum_sha256 };
  return {
    checksum_sha256,
    body,
    bytes: new TextEncoder().encode(JSON.stringify(body)),
  };
}

export function assessExport({ expectedGroups, doneGroups, tables, storage, warnings }) {
  const next = [...(warnings ?? [])];
  let complete = true;
  const push = (line) => {
    complete = false;
    if (!next.includes(line)) next.push(line);
  };
  for (const group of expectedGroups ?? []) {
    if (!(doneGroups ?? []).includes(group)) push(`grupo ${group}: ausente`);
  }
  for (const [name, table] of Object.entries(tables ?? {})) {
    if (!table || table.status === "error" || table.error) {
      push(`${name}: ${table?.error ?? "falha"}`);
    }
  }
  for (const [bucket, info] of Object.entries(storage ?? {})) {
    if (!info || info.status === "error") push(`storage/${bucket}: ${info?.error ?? "falha"}`);
    else if (info.truncated) push(`storage/${bucket}: listagem incompleta`);
  }
  return { complete, warnings: next };
}

export async function listStorageTree(listPage, options = {}) {
  const pageSize = options.pageSize ?? 1000;
  const maxEntries = options.maxEntries ?? 10000;
  const maxDepth = options.maxDepth ?? 8;
  const entries = [];
  const seen = new Set();
  let truncated = false;
  let cursor = null;

  function stop(prefix, offset, reason) {
    truncated = true;
    cursor = { prefix, offset, reason };
  }

  async function walk(prefix, depth) {
    if (truncated || seen.has(prefix)) return;
    seen.add(prefix);
    if (depth > maxDepth) {
      stop(prefix, 0, "depth");
      return;
    }
    let offset = 0;
    for (;;) {
      const page = await listPage(prefix, pageSize, offset);
      if (!Array.isArray(page) || page.length === 0) break;
      for (const item of page) {
        const name = item?.name;
        if (typeof name !== "string" || name === "" || name === "." || name === ".." || name.includes("/") || name.includes("\\")) {
          continue;
        }
        const path = prefix ? `${prefix}/${name}` : name;
        if (isStorageFolder(item)) {
          if (seen.has(path) || path === prefix) {
            stop(path, 0, "loop");
            continue;
          }
          await walk(path, depth + 1);
          if (truncated) return;
          continue;
        }
        if (entries.length >= maxEntries) {
          stop(prefix, offset, "limit");
          return;
        }
        const size = Number(item?.metadata?.size ?? 0);
        entries.push({ path, size: Number.isFinite(size) ? size : 0 });
      }
      if (page.length < pageSize) break;
      offset += page.length;
    }
  }

  await walk(options.prefix ?? "", 0);
  return { entries, truncated, cursor };
}
