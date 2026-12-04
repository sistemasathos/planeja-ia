// Rotas de download de documentos do portal M2A.
// Substitui completamente o fluxo da extensão Chrome:
// - source: "m2a"  → baixa do portal autenticado.
// - source: "url"  → URL assinada do bucket contrato-documentos, no host exato do projeto.
// Quando archive=true OU múltiplos documentos, devolve um .zip; senão devolve o arquivo cru.

import { createReadStream, createWriteStream, mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import archiver from "archiver";
import * as cheerio from "cheerio";
import { m2a } from "../m2a-client.js";
import { assertSafeExternalUrl, downloadSignedObject } from "../safe-url.js";

// Padrões conhecidos / palpites — usados como fallback quando o anchor real
// não puder ser extraído da tabela de documentos do contrato. A rota
// "configuracao" normalmente é uma página intermediária: o worker abre,
// varre links/forms/scripts e só então baixa o arquivo final.
const M2A_DOWNLOAD_PATH_FALLBACKS = [
  (id) => `/contratos/documentos/configuracao/${id}/`,
  (id) => `/contratos/documentos/configuracao/${id}`,
  (id) => `/contratos/documentos/gerar/${id}/`,
  (id) => `/contratos/documentos/gerar/${id}`,
  (id) => `/contratos/documentos/gerar_documento/${id}/`,
  (id) => `/contratos/documentos/gerar_arquivo/${id}/`,
  (id) => `/contratos/documentos/arquivo/${id}/`,
  (id) => `/contratos/documentos/baixar/${id}/`,
  (id) => `/contratos/documentos/baixar/${id}`,
  (id) => `/contratos/documentos/download/${id}/`,
  (id) => `/contratos/documentos/download/${id}`,
  (id) => `/contratos/documentos/visualizar/${id}/`,
  (id) => `/contratos/documentos/imprimir/${id}/`,
  (id) => `/contratos/documentos/exportar/${id}/`,
  (id) => `/contratos/documentos/gerar_pdf/${id}/`,
  (id) => `/documentos/baixar/${id}/`,
];

function safeName(s) {
  return (
    String(s || "documento")
      .replace(/[\\/:*?"<>|\r\n]+/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 180) || "documento"
  );
}

function extFromContentType(ct) {
  if (!ct) return "";
  const t = ct.split(";")[0].trim().toLowerCase();
  if (t.includes("pdf")) return ".pdf";
  if (t.includes("officedocument.wordprocessingml")) return ".docx";
  if (t.includes("msword")) return ".doc";
  if (t.includes("officedocument.spreadsheetml")) return ".xlsx";
  if (t.includes("ms-excel")) return ".xls";
  if (t.includes("zip")) return ".zip";
  if (t.includes("image/png")) return ".png";
  if (t.includes("image/jpeg")) return ".jpg";
  return "";
}

function hasKnownExtension(name) {
  return /\.[A-Za-z0-9]{1,8}$/.test(String(name || "").trim());
}

function filenameFromHeader(headerValue) {
  if (!headerValue) return null;
  const m =
    /filename\*=UTF-8''([^;]+)/i.exec(headerValue) ||
    /filename="?([^";]+)"?/i.exec(headerValue);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

function looksLikeBinary(r) {
  if (!r || !r.bytes || r.bytes.length === 0) return false;
  const ct = (r.contentType || "").toLowerCase();
  if (ct && !ct.includes("text/html") && !ct.includes("application/json")) {
    return true;
  }
  // Heurística: HTML curto = página de erro/login; PDF começa com %PDF.
  const head = r.bytes.toString("utf8", 0, Math.min(r.bytes.length, 8));
  if (head.startsWith("%PDF")) return true;
  if (head.startsWith("PK\u0003\u0004")) return true; // zip/docx/xlsx
  return false;
}

function decodeEntities(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'");
}

function cleanPortalPath(raw) {
  let href = decodeEntities(raw)
    .replace(/\\n/g, "")
    .replace(/\\r/g, "")
    .trim()
    .replace(/^["'`({\[\s]+|["'`)}\]\s]+$/g, "");
  if (!href || href === "#" || /^javascript:/i.test(href)) return null;
  try {
    if (/^https?:\/\//i.test(href)) {
      const u = new URL(href);
      return `${u.pathname}${u.search || ""}`;
    }
  } catch {
    return null;
  }
  if (!href.startsWith("/")) return null;
  return href;
}

function scorePortalPath(path, meta = "") {
  const hay = `${path} ${meta}`.toLowerCase();
  let score = 1;
  if (/baixar|download|arquivo|anexo|media|upload/.test(hay)) score += 10;
  if (/gerar|gerar_arquivo|gerar_documento|pdf|docx|word/.test(hay)) score += 7;
  if (/visualizar|imprimir|configuracao/.test(hay)) score += 4;
  if (/excluir|remover|deletar|editar|atualizar_data/.test(hay)) score -= 20;
  return score;
}

function addDownloadCandidate(into, raw, id, meta = "", method = "GET", body = null) {
  const path = cleanPortalPath(raw);
  if (!path) return;
  const hay = `${path} ${meta}`;
  if (!hay.includes(id) && !/baixar|download|arquivo|anexo|media|upload|gerar|pdf|docx|imprimir|visualizar/i.test(hay)) {
    return;
  }
  const score = scorePortalPath(path, meta);
  if (score < 0) return;
  into.push({ method, path, body, score, meta });
}

function extractDownloadCandidatesFromHtml(html, id, currentPath = "") {
  const $ = cheerio.load(html || "");
  const out = [];
  const attrs = ["href", "src", "data-url", "data-href", "data-download", "data-arquivo", "action", "formaction"];
  $("a, button, iframe, embed, object, form, [data-url], [data-href], [onclick]").each((_, el) => {
    const meta = [
      $(el).attr("title"),
      $(el).attr("data-original-title"),
      $(el).attr("class"),
      $(el).text(),
      $(el).attr("onclick"),
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .slice(0, 300);
    for (const attr of attrs) addDownloadCandidate(out, $(el).attr(attr), id, meta);
    const onclick = $(el).attr("onclick") || "";
    for (const m of onclick.matchAll(/['"](\/[^'"]+)['"]/g)) {
      addDownloadCandidate(out, m[1], id, meta);
    }
  });

  $("form").each((_, form) => {
    const action = $(form).attr("action") || currentPath;
    const method = String($(form).attr("method") || "GET").toUpperCase();
    if (method !== "POST") return;
    const payload = new URLSearchParams();
    $(form)
      .find("input, select, textarea")
      .each((__, field) => {
        const name = $(field).attr("name");
        if (!name) return;
        const type = String($(field).attr("type") || "").toLowerCase();
        if ((type === "checkbox" || type === "radio") && !$(field).is("[checked]")) return;
        payload.set(name, $(field).attr("value") || $(field).text() || "");
      });
    const submits = $(form).find("button, input[type='submit'], input[type='button']").toArray();
    const usefulSubmits = submits.filter((btn) => /baixar|download|gerar|imprimir|visualizar|arquivo|pdf|word/i.test(`${$(btn).attr("name") || ""} ${$(btn).attr("value") || ""} ${$(btn).text() || ""} ${$(btn).attr("class") || ""}`));
    const variants = usefulSubmits.length ? usefulSubmits : [null];
    for (const btn of variants) {
      const body = new URLSearchParams(payload);
      let meta = "form";
      if (btn) {
        const name = $(btn).attr("name");
        const value = $(btn).attr("value") || $(btn).text() || "";
        if (name) body.set(name, value);
        meta = `${meta} ${name || ""} ${value}`;
      }
      addDownloadCandidate(out, action, id, meta, "POST", body.toString());
    }
  });

  const raw = decodeEntities(html || "");
  const escapedId = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pathRe = new RegExp(`(?:https?:\\/\\/[^\\s"'()<>]+|\\/[A-Za-z0-9_./?=&%:-]*${escapedId}[A-Za-z0-9_./?=&%:-]*)`, "g");
  for (const m of raw.matchAll(pathRe)) addDownloadCandidate(out, m[0], id, "raw-html");

  const seen = new Set();
  return out
    .sort((a, b) => b.score - a.score)
    .filter((c) => {
      const key = `${c.method}:${c.path}:${c.body || ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** Pesquisa, em um HTML, anchors cujo href referencie o id do documento. */
function harvestHrefsForId($, id, into) {
  const re = new RegExp(`(^|[/=?&])${id}([/?&]|$)`);
  $("a[href]").each((_, a) => {
    const href = cleanPortalPath($(a).attr("href"));
    if (!href || !re.test(href)) return;
    if (/excluir|editar|atualizar|deletar/i.test(href)) return;
    const title = (
      $(a).attr("title") ||
      $(a).attr("data-original-title") ||
      $(a).text() ||
      ""
    ).toLowerCase();
    const cls = ($(a).attr("class") || "").toLowerCase();
    let score = scorePortalPath(href, `${title} ${cls}`);
    into.push({ href, score });
  });
}

/** Tenta extrair, da página do contrato, o href real para baixar cada documento. */
async function discoverDownloadUrlMap(contratoId, ids, log) {
  const candidatesById = new Map(ids.map((id) => [id, []]));
  const sources = [
    `/contratos/documentos/tabela/${contratoId}/`,
    `/contratos/${contratoId}/`,
    `/contratos/documentos/${contratoId}/`,
    `/contratos/${contratoId}/documentos/`,
  ];
  for (const path of sources) {
    try {
      const r = await m2a.request("GET", path, {
        headers: { "X-Requested-With": "XMLHttpRequest" },
      });
      if (!r.html || r.status >= 400) continue;
      const $ = cheerio.load(r.html);
      for (const id of ids) {
        harvestHrefsForId($, id, candidatesById.get(id));
        for (const c of extractDownloadCandidatesFromHtml(r.html, id, path)) {
          candidatesById.get(id).push({ href: c.path, score: c.score });
        }
      }
    } catch (err) {
      log?.warn?.({ err: err.message, path }, "falha ao varrer página em busca de download");
    }
  }
  const map = new Map();
  for (const [id, list] of candidatesById) {
    list.sort((a, b) => b.score - a.score);
    if (list.length) map.set(id, list[0].href);
  }
  log?.info?.(
    {
      contratoId,
      pedidos: ids.length,
      encontrados: map.size,
      amostra: Array.from(map.entries()).slice(0, 3),
    },
    "documentos: discoverDownloadUrlMap",
  );
  return map;
}

async function tryDownload(candidate) {
  const c = typeof candidate === "string" ? { method: "GET", path: candidate } : candidate;
  const headers =
    c.method === "POST"
      ? {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "X-Requested-With": "XMLHttpRequest",
          ...(c.referer ? { Referer: c.referer } : {}),
        }
      : undefined;
  const r = await m2a.request(c.method || "GET", c.path, {
    responseType: "arraybuffer",
    ...(c.body ? { body: c.body } : {}),
    ...(headers ? { headers } : {}),
  });
  return r;
}

/**
 * Fluxo oficial do portal M2A (confirmado via DevTools):
 * 1) POST /contratos/documentos/visualizar_documento_individual/{id}/
 *    body: csrfmiddlewaretoken=..., format=pdf, gerar_documento=true
 *    → gera o arquivo temporário no servidor M2A.
 * 2) GET  /contratos/documentos/visualizar_documento_individual/{id}/?filename=temp&format=pdf
 *    → devolve o binário (PDF).
 */
async function fetchFromM2A(id, _hrefHint, log, contratoId = null) {
  const tried = [];
  const docPath = `/contratos/documentos/visualizar_documento_individual/${id}/`;
  const referer = contratoId
    ? `${m2a.http.defaults.baseURL}/contratos/${contratoId}/`
    : undefined;
  const csrfSource = contratoId ? `/contratos/${contratoId}/` : docPath;

  for (const format of ["pdf", "docx"]) {
    try {
      const csrf = await m2a.getCsrf(csrfSource);
      const form = new URLSearchParams();
      form.set("csrfmiddlewaretoken", csrf);
      form.set("format", format);
      form.set("gerar_documento", "true");
      const gen = await m2a.request("POST", docPath, {
        body: form.toString(),
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "X-Requested-With": "XMLHttpRequest",
          ...(referer ? { Referer: referer } : {}),
        },
      });
      tried.push(`POST ${docPath} format=${format} → ${gen.status}`);
      if (gen.status >= 400) continue;

      const dl = await m2a.request("GET", `${docPath}?filename=temp&format=${format}`, {
        responseType: "arraybuffer",
        headers: {
          Accept: "application/pdf,application/octet-stream,*/*",
          ...(referer ? { Referer: referer } : {}),
        },
      });
      tried.push(`GET ${docPath}?filename=temp&format=${format} → ${dl.status} ${dl.contentType || ""}`);
      if (dl.status >= 200 && dl.status < 300 && looksLikeBinary(dl)) return dl;
    } catch (err) {
      tried.push(`format=${format} → ERR ${err.message}`);
    }
  }

  log?.warn?.({ id, contratoId, tried }, "documento M2A: fluxo oficial falhou");
  throw new Error(
    `Não foi possível baixar documento ${id}. Tentativas: ${tried.join(" | ")}`,
  );
}

async function fetchFromUrl(url) {
  assertSafeExternalUrl(url);
  return downloadSignedObject(url);
}

async function fetchOne(doc, _hrefMap, log) {
  if (doc?.source === "url" || doc?.origem === "url") {
    return fetchFromUrl(doc.url);
  }
  const id = String(doc?.id_m2a ?? doc?.id ?? "").trim();
  if (!/^\d+$/.test(id)) {
    throw new Error(`id_m2a inválido em documento "${doc?.nome ?? "?"}"`);
  }
  const contratoId = String(doc?.contrato_id ?? "").trim() || null;
  return fetchFromM2A(id, null, log, contratoId);
}



// ─── Job store em memória p/ ZIPs preparados via SSE ──────────────────────────
// O endpoint /stream prepara o ZIP enquanto reporta progresso por documento,
// guarda o buffer aqui com um TTL curto, e devolve um jobId. O frontend
// busca o ZIP pronto via /documentos/baixar/arquivo/:jobId logo em seguida.
const ZIP_TTL_MS = 10 * 60 * 1000;
const MAX_ZIP_DOCS = 400;
const ZIP_DIR = fileURLToPath(new URL("../../data/zips/", import.meta.url));
const preparedZips = new Map(); // jobId -> { buffer, filename, expiresAt }
const zipJobs = new Map(); // jobId -> andamento do ZIP em disco

function discardZipFile(filePath) {
  if (!filePath) return;
  unlink(filePath).catch(() => {});
}

function gcPreparedZips() {
  const now = Date.now();
  for (const [k, v] of preparedZips) {
    if (v.expiresAt < now) preparedZips.delete(k);
  }
  for (const [id, job] of zipJobs) {
    if (job.expiresAt != null && job.expiresAt < now) {
      discardZipFile(job.filePath);
      zipJobs.delete(id);
    }
  }
}

function emptyZipDir() {
  mkdirSync(ZIP_DIR, { recursive: true });
  for (const name of readdirSync(ZIP_DIR)) {
    if (!name.endsWith(".zip")) continue;
    try {
      unlinkSync(path.join(ZIP_DIR, name));
    } catch {
      /* o arquivo já saiu */
    }
  }
}
emptyZipDir();

function isZipJobId(jobId) {
  return /^[A-Za-z0-9_-]{8,64}$/.test(jobId);
}

function zipJobStatus(job) {
  return {
    status: job.status,
    fase: job.fase,
    total: job.total,
    index: job.index,
    nome: job.nome,
    itemStatus: job.itemStatus,
    ok: job.ok,
    erro: job.erro,
    filename: job.filename,
    ...(job.itemStatus === "erro" && job.itemError ? { itemError: job.itemError } : {}),
    ...(job.error ? { error: job.error } : {}),
  };
}

function uniqueZipName(used, name) {
  let base = safeName(name);
  let candidate = base;
  let i = 2;
  while (used.has(candidate.toLowerCase())) {
    const dot = base.lastIndexOf(".");
    if (dot > 0) candidate = `${base.slice(0, dot)} (${i})${base.slice(dot)}`;
    else candidate = `${base} (${i})`;
    i += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function failZipJob(job, message) {
  job.status = "erro";
  job.error = message;
  job.expiresAt = Date.now() + ZIP_TTL_MS;
  discardZipFile(job.filePath);
}

async function runZipJob(app, job, documentos) {
  mkdirSync(ZIP_DIR, { recursive: true });
  const output = createWriteStream(job.filePath);
  const zip = archiver("zip", { zlib: { level: 6 } });
  const zipDone = new Promise((resolve, reject) => {
    output.on("close", resolve);
    output.on("error", reject);
    zip.on("error", reject);
  });
  zip.on("warning", (err) => app.log.warn({ err }, "archiver warning"));
  zip.pipe(output);

  const used = new Set();
  try {
    for (let i = 0; i < documentos.length; i += 1) {
      const doc = documentos[i];
      const rotulo = doc?.nome || `documento ${i + 1}`;
      job.fase = "documento";
      job.index = i + 1;
      job.nome = rotulo;
      job.itemStatus = "baixando";
      try {
        const r = await fetchOne(doc, null, app.log);
        if (!looksLikeBinary(r)) {
          throw new Error("O portal não retornou um arquivo válido (provável erro de sessão ou PDF vazio).");
        }
        const ext = extFromContentType(r.contentType);
        let nome = doc.nome || filenameFromHeader(r.contentDisposition) || "documento";
        if (ext && !hasKnownExtension(nome)) nome += ext;
        zip.append(r.bytes, { name: uniqueZipName(used, nome) });
        job.ok += 1;
        job.itemStatus = "ok";
      } catch (err) {
        job.erro += 1;
        job.itemStatus = "erro";
        job.itemError = err.message;
        app.log.warn({ err: err.message, doc }, "falha ao baixar documento");
        zip.append(
          `Falha ao baixar este documento.\nMotivo: ${err.message}\n`,
          { name: uniqueZipName(used, `ERRO - ${rotulo}.txt`) },
        );
      }
    }

    job.fase = "compactando";
    job.itemStatus = null;
    zip.finalize();
    await zipDone;
    job.status = "pronto";
    job.fase = "pronto";
    job.expiresAt = Date.now() + ZIP_TTL_MS;
  } catch (err) {
    output.destroy();
    failZipJob(job, err.message || "Falha ao preparar o ZIP.");
  }
}
const _gcTimer = setInterval(gcPreparedZips, 60_000);
_gcTimer.unref?.();

function randomJobId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function sseInit(reply) {
  reply.raw.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
}
function sseSend(reply, event, data) {
  reply.raw.write(`event: ${event}\n`);
  reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
}


export async function documentosRoutes(app) {
  app.post("/documentos/baixar", async (req, reply) => {
    const body = req.body || {};
    const documentos = Array.isArray(body.documentos) ? body.documentos : [];
    if (!documentos.length) {
      return reply.code(400).send({ error: "documentos vazio" });
    }
    const archive = Boolean(body.archive) || documentos.length > 1;
    const filename = safeName(
      body.filename ||
        (archive ? "documentos.zip" : documentos[0]?.nome || "documento"),
    );

    const hrefMap = new Map();

    if (!archive) {
      const doc = documentos[0];
      try {
        const r = await fetchOne(doc, hrefMap, app.log);
        let headerName = safeName(doc.nome || filename || "documento");
        const ext = extFromContentType(r.contentType);
        if (ext && !hasKnownExtension(headerName)) headerName += ext;
        reply
          .header("Content-Type", r.contentType || "application/octet-stream")
          .header(
            "Content-Disposition",
            `attachment; filename="${safeName(headerName)}"`,
          );
        return reply.send(r.bytes);
      } catch (err) {
        return reply.code(err.statusCode === 400 ? 400 : 502).send({ error: err.message });
      }
    }

    // ZIP streaming real (direto para o navegador via Proxy).
    const zip = archiver("zip", { zlib: { level: 6 } });
    
    // Configura headers para streaming progressivo
    reply.raw.writeHead(200, {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    });
    zip.pipe(reply.raw);
    zip.on("warning", (err) => app.log.warn({ err }, "archiver warning"));
    zip.on("error", (err) => {
      app.log.error({ err }, "archiver error");
      try {
        reply.raw.end();
      } catch {}
    });

    const used = new Set();
    const safeUnique = (name) => {
      let base = safeName(name);
      let candidate = base;
      let i = 2;
      while (used.has(candidate.toLowerCase())) {
        const dot = base.lastIndexOf(".");
        if (dot > 0) {
          candidate = `${base.slice(0, dot)} (${i})${base.slice(dot)}`;
        } else {
          candidate = `${base} (${i})`;
        }
        i += 1;
      }
      used.add(candidate.toLowerCase());
      return candidate;
    };

    for (const doc of documentos) {
      try {
        const r = await fetchOne(doc, hrefMap, app.log);
        const ext = extFromContentType(r.contentType);
        let nome = doc.nome || filenameFromHeader(r.contentDisposition) || "documento";
        if (ext && !hasKnownExtension(nome)) nome += ext;
        zip.append(r.bytes, { name: safeUnique(nome) });
      } catch (err) {
        app.log.warn({ err: err.message, doc }, "falha ao baixar documento");
        zip.append(
          `Falha ao baixar este documento.\nMotivo: ${err.message}\n`,
          { name: safeUnique(`ERRO - ${doc?.nome || "documento"}.txt`) },
        );
      }
    }
    await zip.finalize();
  });

  // ─── /documentos/baixar/stream ────────────────────────────────────────────
  // SSE: reporta progresso por documento enquanto monta o ZIP em memória.
  // Ao final, registra o buffer em preparedZips e devolve { jobId, filename }.
  app.post("/documentos/baixar/stream", async (req, reply) => {
    const body = req.body || {};
    const documentos = Array.isArray(body.documentos) ? body.documentos : [];
    if (!documentos.length) {
      return reply.code(400).send({ error: "documentos vazio" });
    }
    const filename = safeName(body.filename || "documentos.zip");
    const total = documentos.length;

    sseInit(reply);
    sseSend(reply, "progress", { tipo: "inicio", total, filename });

    // Heartbeat para manter a conexão viva (a cada 15 segundos)
    const heartbeat = setInterval(() => {
      sseSend(reply, "ping", { ts: Date.now() });
    }, 15000);

    const zip = archiver("zip", { zlib: { level: 6 } });
    const chunks = [];
    zip.on("data", (c) => chunks.push(c));
    zip.on("warning", (err) => app.log.warn({ err }, "archiver warning"));
    const zipDone = new Promise((resolve, reject) => {
      zip.on("end", resolve);
      zip.on("error", reject);
    });

    const used = new Set();
    const safeUnique = (name) => {
      let base = safeName(name);
      let candidate = base;
      let i = 2;
      while (used.has(candidate.toLowerCase())) {
        const dot = base.lastIndexOf(".");
        if (dot > 0) candidate = `${base.slice(0, dot)} (${i})${base.slice(dot)}`;
        else candidate = `${base} (${i})`;
        i += 1;
      }
      used.add(candidate.toLowerCase());
      return candidate;
    };

    let ok = 0;
    let erro = 0;
    for (let i = 0; i < documentos.length; i++) {
      const doc = documentos[i];
      const rotulo = doc?.nome || `documento ${i + 1}`;
      sseSend(reply, "progress", {
        tipo: "documento",
        index: i + 1,
        total,
        nome: rotulo,
        contrato_id: doc?.contrato_id ?? null,
        status: "baixando",
      });
      try {
        const r = await fetchOne(doc, null, app.log);
        
        // Verificação de resiliência: se o portal retornar HTML em vez de PDF/Binário, é um erro.
        if (!looksLikeBinary(r)) {
          throw new Error("O portal não retornou um arquivo válido (provável erro de sessão ou PDF vazio).");
        }

        const ext = extFromContentType(r.contentType);
        let nome = doc.nome || filenameFromHeader(r.contentDisposition) || "documento";
        if (ext && !hasKnownExtension(nome)) nome += ext;
        zip.append(r.bytes, { name: safeUnique(nome) });
        ok += 1;
        sseSend(reply, "progress", {
          tipo: "documento",
          index: i + 1,
          total,
          nome: rotulo,
          contrato_id: doc?.contrato_id ?? null,
          status: "ok",
          bytes: r.bytes?.length ?? 0,
        });
      } catch (err) {
        erro += 1;
        app.log.warn({ err: err.message, doc }, "falha ao baixar documento");
        zip.append(
          `Falha ao baixar este documento.\nMotivo: ${err.message}\n`,
          { name: safeUnique(`ERRO - ${rotulo}.txt`) },
        );
        sseSend(reply, "progress", {
          tipo: "documento",
          index: i + 1,
          total,
          nome: rotulo,
          contrato_id: doc?.contrato_id ?? null,
          status: "erro",
          erro: err.message,
        });
      }
    }

    sseSend(reply, "progress", { tipo: "compactando", total });
    zip.finalize();
    clearInterval(heartbeat);
    try {
      await zipDone;
    } catch (err) {
      sseSend(reply, "error", { error: err.message });
      reply.raw.end();
      return;
    }

    const buffer = Buffer.concat(chunks);
    const jobId = randomJobId();
    preparedZips.set(jobId, {
      buffer,
      filename,
      expiresAt: Date.now() + ZIP_TTL_MS,
    });
    sseSend(reply, "done", {
      jobId,
      filename,
      total,
      ok,
      erro,
      size: buffer.length,
    });
    reply.raw.end();
  });

  // POST /documentos/baixar/jobs — devolve o jobId e segue o ZIP sem segurar a conexão.
  app.post("/documentos/baixar/jobs", async (req, reply) => {
    const body = req.body || {};
    const documentos = Array.isArray(body.documentos) ? body.documentos : [];
    if (!documentos.length || documentos.length > MAX_ZIP_DOCS) {
      return reply.code(400).send({ error: "documentos vazio ou acima do limite" });
    }
    const filename = safeName(body.filename || "documentos.zip");
    const jobId = randomJobId();
    const job = {
      status: "preparando",
      fase: "documento",
      total: documentos.length,
      index: 0,
      nome: "",
      itemStatus: null,
      itemError: null,
      ok: 0,
      erro: 0,
      filename,
      error: null,
      filePath: path.join(ZIP_DIR, `${jobId}.zip`),
      expiresAt: null,
    };
    zipJobs.set(jobId, job);
    void runZipJob(app, job, documentos).catch((err) => {
      failZipJob(job, err instanceof Error ? err.message : String(err));
    });
    return { jobId, filename, total: documentos.length };
  });

  // GET /documentos/baixar/jobs/:jobId — leitura curta do andamento.
  app.get("/documentos/baixar/jobs/:jobId", async (req, reply) => {
    const jobId = String(req.params?.jobId || "").trim();
    if (!isZipJobId(jobId)) {
      return reply.code(400).send({ error: "jobId inválido" });
    }
    const job = zipJobs.get(jobId);
    if (!job) {
      return reply.code(404).send({ error: "jobId não encontrado ou expirado" });
    }
    return zipJobStatus(job);
  });

  // GET /documentos/baixar/arquivo/:jobId — entrega o ZIP preparado e descarta.
  app.get("/documentos/baixar/arquivo/:jobId", async (req, reply) => {
    const jobId = String(req.params?.jobId || "").trim();
    const entry = preparedZips.get(jobId);
    if (entry) {
      preparedZips.delete(jobId);
      return reply
        .header("Content-Type", "application/zip")
        .header(
          "Content-Disposition",
          `attachment; filename="${safeName(entry.filename)}"`,
        )
        .header("Cache-Control", "no-store")
        .send(entry.buffer);
    }
    const job = zipJobs.get(jobId);
    if (!job) {
      return reply.code(404).send({ error: "jobId não encontrado ou expirado" });
    }
    if (job.status === "erro") {
      return reply.code(409).send({ error: job.error || "Falha ao preparar o ZIP." });
    }
    if (job.status !== "pronto") {
      return reply.code(409).send({ error: "ZIP ainda em preparo" });
    }
    zipJobs.delete(jobId);
    const stream = createReadStream(job.filePath);
    stream.on("close", () => discardZipFile(job.filePath));
    return reply
      .header("Content-Type", "application/zip")
      .header(
        "Content-Disposition",
        `attachment; filename="${safeName(job.filename)}"`,
      )
      .header("Cache-Control", "no-store")
      .send(stream);
  });



  // Diagnóstico: retorna anchors/iframes/forms encontrados nas páginas do contrato
  // que referenciam o id do documento. Use pra descobrir a URL real do download.
  // POST /documentos/diagnostico  { contrato_id, id_m2a }
  app.post("/documentos/diagnostico", async (req, reply) => {
    const body = req.body || {};
    const contratoId = String(body.contrato_id ?? "").trim();
    const id = String(body.id_m2a ?? "").trim();
    if (!/^\d+$/.test(contratoId) || !/^\d+$/.test(id)) {
      return reply.code(400).send({ error: "contrato_id e id_m2a numéricos são obrigatórios" });
    }
    const paths = [
      `/contratos/${contratoId}/`,
      `/contratos/documentos/tabela/${contratoId}/`,
      `/contratos/documentos/${contratoId}/`,
      `/contratos/${contratoId}/documentos/`,
      `/contratos/documentos/configuracao/${id}/`,
    ];
    const out = [];
    for (const path of paths) {
      try {
        const r = await m2a.request("GET", path, {
          headers: { "X-Requested-With": "XMLHttpRequest" },
        });
        const $ = cheerio.load(r.html || "");
        const anchors = [];
        const re = new RegExp(`(^|[/=?&])${id}([/?&]|$)`);
        $("a[href]").each((_, a) => {
          const href = ($(a).attr("href") || "").trim();
          if (re.test(href)) {
            anchors.push({
              href,
              title: $(a).attr("title") || null,
              text: $(a).text().replace(/\s+/g, " ").trim().slice(0, 80) || null,
              class: $(a).attr("class") || null,
            });
          }
        });
        // Também captura referências no HTML cru (data-url, onclick, etc.)
        const rawMatches = Array.from(
          new Set(
            (String(r.html || "").match(
              new RegExp(`["'(=\\s](/[^\\s"'()<>]*${id}[^\\s"'()<>]*)`, "g"),
            ) || []).map((m) => m.slice(1)),
          ),
        ).slice(0, 30);
        out.push({
          path,
          status: r.status,
          finalUrl: r.finalUrl,
          contentType: r.contentType,
          bytes: (r.html || "").length,
          anchors,
          rawMatches,
          candidates: extractDownloadCandidatesFromHtml(r.html || "", id, path)
            .slice(0, 20)
            .map((c) => ({ method: c.method, path: c.path, score: c.score, meta: c.meta })),
        });
      } catch (err) {
        out.push({ path, error: err.message });
      }
    }
    return reply.send({ contratoId, id, resultados: out });
  });
}
