// Catálogo fechado do m2a-proxy. O navegador continua enviando path e method;
// só entra o que esta lista reconhece. Sem Deno, para o teste em Node.

export const MAX_REQUEST_BYTES = 4_000_000;

const ROLES = ["admin", "gestor", "operador"] as const;

export type ProxyRole = (typeof ROLES)[number];
export type ProxyResponse = "json" | "sse" | "binary";

export type ProxyOperation = {
  name: string;
  method: "GET" | "POST";
  roles: readonly ProxyRole[];
  bodyLimit: number;
  rateLimit: number;
  idempotent: boolean;
  response: ProxyResponse;
  match: (pathname: string) => boolean;
  validate: (body: unknown, query: URLSearchParams) => string | null;
};

const ENVELOPE = new Set(["path", "method", "body", "idempotency_key"]);

export type ProxyEnvelope = {
  path: string;
  method: "GET" | "POST";
  body: unknown;
  idempotencyKey: string;
};

export type ProxyFailure = { status: number; error: string };

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function unknownKey(body: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(body).some((key) => !allowed.includes(key));
}

function text(value: unknown, max: number): boolean {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

function optionalText(value: unknown, max: number): boolean {
  return value == null || (typeof value === "string" && value.length <= max);
}

function noQuery(query: URLSearchParams): boolean {
  return [...query.keys()].length === 0;
}

function duplicateKeys(query: URLSearchParams): boolean {
  const keys = [...query.keys()];
  return new Set(keys).size !== keys.length;
}

const ITEM_KEYS = ["descricao", "especificacao", "natureza", "unidade", "valorReferencia", "lote", "quantidades"];
const PARTICIPANT_KEYS = [
  "chave", "numero", "sigla", "nome", "m2a_orgao_id", "m2a_dot_orgao_id", "m2a_uo_id",
  "m2a_dot_id", "ref_coluna", "responsavel_dfd", "comissao_planejamento",
  "despesa_projeto_atividade", "m2a_despesa_projeto_id",
];
const PROCESS_KEYS = [
  "objeto", "data", "data_consolidacao", "ano_orcamento", "orgao_solicitante",
  "unidade_orcamentaria", "unidade_orcamentaria_gerenciadora", "responsavel_dfd",
  "comissao_planejamento", "classificacao", "criterio_apuracao", "reordenar_itens",
  "numero", "gerenciadora_numero", "gerenciadora_chave", "itens", "secretariasParticipantes",
];

function validItem(item: unknown): boolean {
  if (!isObject(item) || unknownKey(item, ITEM_KEYS)) return false;
  if (typeof item.descricao !== "string" || item.descricao.length > 4000) return false;
  if (typeof item.unidade !== "string" || item.unidade.length > 80) return false;
  if (item.especificacao != null && typeof item.especificacao !== "string") return false;
  if (item.natureza != null && typeof item.natureza !== "string") return false;
  if (item.valorReferencia != null && typeof item.valorReferencia !== "number") return false;
  if (item.lote != null && typeof item.lote !== "string") return false;
  if (!isObject(item.quantidades)) return false;
  return Object.values(item.quantidades).every((value) => typeof value === "number" && Number.isFinite(value));
}

function validParticipant(item: unknown): boolean {
  if (!isObject(item) || unknownKey(item, PARTICIPANT_KEYS)) return false;
  return text(item.chave, 120) && typeof item.numero === "number" && text(item.nome, 300);
}

function validateProcess(body: unknown, query: URLSearchParams, participantsRequired: boolean): string | null {
  if (!noQuery(query) || !isObject(body) || unknownKey(body, PROCESS_KEYS)) return "corpo inválido";
  if (!text(body.objeto, 8000) || !Array.isArray(body.itens) || body.itens.length === 0) return "corpo inválido";
  if (!body.itens.every(validItem)) return "corpo inválido";
  if (!Array.isArray(body.secretariasParticipantes)) return "corpo inválido";
  if (participantsRequired && body.secretariasParticipantes.length === 0) return "corpo inválido";
  if (!body.secretariasParticipantes.every(validParticipant)) return "corpo inválido";
  if (typeof body.gerenciadora_numero !== "number" || !Number.isFinite(body.gerenciadora_numero)) return "corpo inválido";
  if (body.data_consolidacao != null && typeof body.data_consolidacao !== "string") return "corpo inválido";
  if (body.reordenar_itens != null && typeof body.reordenar_itens !== "boolean") return "corpo inválido";
  return null;
}

const CONTRACT_KEYS = ["contratoId", "m2aProcessoUrl", "m2aAtaId", "contrato", "itens", "dadosDotacao", "dadosM2A"];
const CONTRACT_ITEM_KEYS = ["numero", "descricao", "m2a_item_id", "quantidade"];
const DOTACAO_KEYS = ["orgao", "unidade_orcamentaria", "despesa_projeto_atividade"];
const DADOS_M2A_KEYS = ["unidade_gestora", "fiscal_id", "gestor_id", "preposto_id", "preposto_nome", "secretaria_nome", "dotacao", "itens"];

function validateContract(body: unknown, query: URLSearchParams): string | null {
  if (!noQuery(query) || !isObject(body) || unknownKey(body, CONTRACT_KEYS)) return "corpo inválido";
  if (!text(body.contratoId, 80) || !isObject(body.contrato) || !isObject(body.dadosM2A)) return "corpo inválido";
  if (!optionalText(body.m2aProcessoUrl, 2000) || !optionalText(body.m2aAtaId, 40)) return "corpo inválido";
  if (!Array.isArray(body.itens) || body.itens.some((item) => !isObject(item) || unknownKey(item, CONTRACT_ITEM_KEYS))) {
    return "corpo inválido";
  }
  if (unknownKey(body.dadosM2A, DADOS_M2A_KEYS)) return "corpo inválido";
  if (
    body.dadosM2A.itens != null &&
    (!Array.isArray(body.dadosM2A.itens) ||
      body.dadosM2A.itens.some((item) => !isObject(item) || unknownKey(item, CONTRACT_ITEM_KEYS)))
  ) {
    return "corpo inválido";
  }
  if (body.dadosM2A.dotacao != null && (!isObject(body.dadosM2A.dotacao) || unknownKey(body.dadosM2A.dotacao, DOTACAO_KEYS))) {
    return "corpo inválido";
  }
  if (body.dadosDotacao != null && (!isObject(body.dadosDotacao) || unknownKey(body.dadosDotacao, DOTACAO_KEYS))) {
    return "corpo inválido";
  }
  return null;
}

function validDownloadDoc(item: unknown): boolean {
  if (!isObject(item) || typeof item.nome !== "string" || item.nome.length === 0 || item.nome.length > 300) return false;
  if (item.source === "m2a") {
    return unknownKey(item, ["source", "id_m2a", "nome", "contrato_id"]) === false
      && /^\d{1,12}$/.test(String(item.id_m2a ?? ""))
      && optionalText(item.contrato_id, 40);
  }
  if (item.source === "url") {
    return unknownKey(item, ["source", "url", "nome"]) === false && typeof item.url === "string" && item.url.length > 0 && item.url.length <= 4096;
  }
  return false;
}

function validateDownload(body: unknown, query: URLSearchParams, archive: boolean): string | null {
  if (!noQuery(query) || !isObject(body)) return "corpo inválido";
  const allowed = archive ? ["documentos", "filename"] : ["documentos", "archive", "filename"];
  if (unknownKey(body, allowed)) return "corpo inválido";
  if (!Array.isArray(body.documentos) || body.documentos.length === 0 || body.documentos.length > 400) return "corpo inválido";
  if (!body.documentos.every(validDownloadDoc)) return "corpo inválido";
  if (body.filename != null && !text(body.filename, 200)) return "corpo inválido";
  if (!archive && body.archive != null && typeof body.archive !== "boolean") return "corpo inválido";
  return null;
}

export const OPERATIONS: readonly ProxyOperation[] = [
  {
    name: "processos.sync",
    method: "POST",
    roles: ROLES,
    bodyLimit: 8_192,
    rateLimit: 120,
    idempotent: false,
    response: "json",
    match: (pathname) => pathname === "/processos/sync",
    validate: (body, query) => {
      if (!noQuery(query) || !isObject(body) || unknownKey(body, ["m2a_processo_url"])) return "corpo inválido";
      return text(body.m2a_processo_url, 2000) ? null : "corpo inválido";
    },
  },
  {
    name: "processos.srp.criar",
    method: "POST",
    roles: ROLES,
    bodyLimit: MAX_REQUEST_BYTES,
    rateLimit: 30,
    idempotent: true,
    response: "sse",
    match: (pathname) => pathname === "/processos/srp/criar",
    validate: (body, query) => validateProcess(body, query, false),
  },
  {
    name: "processos.comum.criar",
    method: "POST",
    roles: ROLES,
    bodyLimit: MAX_REQUEST_BYTES,
    rateLimit: 30,
    idempotent: true,
    response: "sse",
    match: (pathname) => pathname === "/processos/comum/criar",
    validate: (body, query) => {
      if (isObject(body) && body.data_consolidacao != null) return "corpo inválido";
      return validateProcess(body, query, true);
    },
  },
  {
    name: "contratos.processar",
    method: "POST",
    roles: ROLES,
    bodyLimit: MAX_REQUEST_BYTES,
    rateLimit: 30,
    idempotent: true,
    response: "sse",
    match: (pathname) => pathname === "/contratos/processar",
    validate: validateContract,
  },
  {
    name: "contratos.diagnosticar",
    method: "POST",
    roles: ROLES,
    bodyLimit: MAX_REQUEST_BYTES,
    rateLimit: 30,
    idempotent: false,
    response: "json",
    match: (pathname) => pathname === "/contratos/diagnosticar",
    validate: validateContract,
  },
  {
    name: "contratos.sincronizar",
    method: "POST",
    roles: ROLES,
    bodyLimit: 4_096,
    rateLimit: 120,
    idempotent: false,
    response: "json",
    match: (pathname) => pathname === "/contratos/sincronizar",
    validate: (body, query) => {
      if (!noQuery(query) || !isObject(body) || unknownKey(body, ["m2a_contrato_id"])) return "corpo inválido";
      return /^\d{1,12}$/.test(String(body.m2a_contrato_id ?? "")) ? null : "corpo inválido";
    },
  },
  {
    name: "worker.status",
    method: "GET",
    roles: ROLES,
    bodyLimit: 0,
    rateLimit: 30,
    idempotent: false,
    response: "json",
    match: (pathname) => pathname === "/auth/status",
    validate: (body, query) => (body == null && [...query.keys()].length === 0 ? null : "corpo inválido"),
  },
  {
    name: "numeracao.consultar",
    method: "GET",
    roles: ROLES,
    bodyLimit: 0,
    rateLimit: 120,
    idempotent: false,
    response: "json",
    match: (pathname) => pathname === "/numeracao",
    validate: (body, query) => {
      if (body != null || duplicateKeys(query)) return "corpo inválido";
      const keys = [...query.keys()];
      if (keys.some((key) => key !== "ano" && key !== "secretarias")) return "consulta não permitida";
      if (!/^\d{4}$/.test(query.get("ano") ?? "")) return "corpo inválido";
      const siglas = (query.get("secretarias") ?? "").split(",").filter(Boolean);
      if (siglas.length === 0 || siglas.length > 40) return "corpo inválido";
      return siglas.every((sigla) => /^[A-Za-z0-9]{1,20}$/.test(sigla)) ? null : "corpo inválido";
    },
  },
  {
    name: "documentos.baixar",
    method: "POST",
    roles: ROLES,
    bodyLimit: 1_000_000,
    rateLimit: 30,
    idempotent: false,
    response: "binary",
    match: (pathname) => pathname === "/documentos/baixar",
    validate: (body, query) => validateDownload(body, query, false),
  },
  {
    name: "documentos.baixar.stream",
    method: "POST",
    roles: ROLES,
    bodyLimit: 1_000_000,
    rateLimit: 30,
    idempotent: false,
    response: "sse",
    match: (pathname) => pathname === "/documentos/baixar/stream",
    validate: (body, query) => validateDownload(body, query, true),
  },
  {
    name: "documentos.baixar.jobs",
    method: "POST",
    roles: ROLES,
    bodyLimit: 1_000_000,
    rateLimit: 30,
    idempotent: false,
    response: "json",
    match: (pathname) => pathname === "/documentos/baixar/jobs",
    validate: (body, query) => validateDownload(body, query, true),
  },
  {
    name: "documentos.baixar.jobs.status",
    method: "GET",
    roles: ROLES,
    bodyLimit: 0,
    rateLimit: 120,
    idempotent: false,
    response: "json",
    match: (pathname) => /^\/documentos\/baixar\/jobs\/[A-Za-z0-9_-]{8,64}$/.test(pathname),
    validate: (body, query) => (body == null && noQuery(query) ? null : "corpo inválido"),
  },
  {
    name: "documentos.baixar.arquivo",
    method: "GET",
    roles: ROLES,
    bodyLimit: 0,
    rateLimit: 30,
    idempotent: false,
    response: "binary",
    match: (pathname) => /^\/documentos\/baixar\/arquivo\/[A-Za-z0-9_-]{8,64}$/.test(pathname),
    validate: (body, query) => (body == null && noQuery(query) ? null : "corpo inválido"),
  },
  {
    name: "atas.saldos",
    method: "GET",
    roles: ROLES,
    bodyLimit: 0,
    rateLimit: 120,
    idempotent: false,
    response: "json",
    match: (pathname) => /^\/atas\/\d{1,12}\/saldos-por-secretaria$/.test(pathname),
    validate: (body, query) => {
      if (body != null || duplicateKeys(query)) return "corpo inválido";
      const keys = [...query.keys()];
      if (keys.some((key) => key !== "refresh" && key !== "m2a_processo_id")) return "consulta não permitida";
      if (query.has("refresh") && query.get("refresh") !== "1") return "corpo inválido";
      const processo = query.get("m2a_processo_id");
      if (processo != null && !/^\d{1,12}$/.test(processo)) return "corpo inválido";
      return null;
    },
  },
  {
    name: "atas.participantes.garantir",
    method: "POST",
    roles: ROLES,
    bodyLimit: 256_000,
    rateLimit: 30,
    idempotent: true,
    response: "json",
    match: (pathname) => /^\/atas\/\d{1,12}\/participantes\/garantir$/.test(pathname),
    validate: (body, query) => {
      if (!noQuery(query) || !isObject(body) || unknownKey(body, ["data", "alvos", "ugsDisponiveis"])) return "corpo inválido";
      if (!text(body.data, 40) || !Array.isArray(body.alvos) || body.alvos.length === 0 || body.alvos.length > 200) {
        return "corpo inválido";
      }
      const alvosOk = body.alvos.every((alvo) => {
        if (!isObject(alvo) || unknownKey(alvo, ["secretariaId", "nome", "unidadeGestoraId"])) return false;
        return text(alvo.secretariaId, 80) && text(alvo.nome, 300);
      });
      if (!alvosOk) return "corpo inválido";
      if (body.ugsDisponiveis == null) return null;
      if (!Array.isArray(body.ugsDisponiveis) || body.ugsDisponiveis.length > 400) return "corpo inválido";
      const ugsOk = body.ugsDisponiveis.every((ug) => isObject(ug) && !unknownKey(ug, ["id", "nome"]) && text(ug.nome, 300));
      return ugsOk ? null : "corpo inválido";
    },
  },
];

export function screenPath(path: string): string | null {
  if (!path.startsWith("/")) return "path deve ser um caminho relativo começando com /";
  if (path.startsWith("//") || path.includes("\\") || path.includes("\0") || path.includes("://") || path.includes("@")) {
    return "path inválido";
  }
  const pathname = path.split("?")[0];
  if (pathname.includes("%") || pathname.includes("//") || pathname.split("/").includes("..")) return "path inválido";
  return null;
}

export function readEnvelope(value: unknown): ({ ok: true } & ProxyEnvelope) | ({ ok: false } & ProxyFailure) {
  if (!isObject(value)) return { ok: false, status: 400, error: "JSON inválido" };
  if (unknownKey(value, [...ENVELOPE])) return { ok: false, status: 400, error: "campo não permitido" };
  if (value.method !== "GET" && value.method !== "POST") return { ok: false, status: 400, error: "método inválido" };
  if (typeof value.path !== "string") return { ok: false, status: 400, error: "path inválido" };
  if (value.idempotency_key != null && typeof value.idempotency_key !== "string") {
    return { ok: false, status: 400, error: "idempotency_key_invalid" };
  }
  return {
    ok: true,
    path: value.path,
    method: value.method,
    body: value.body,
    idempotencyKey: typeof value.idempotency_key === "string" ? value.idempotency_key.trim() : "",
  };
}

export function splitTarget(path: string): { pathname: string; query: URLSearchParams } {
  const cut = path.indexOf("?");
  let pathname = cut === -1 ? path : path.slice(0, cut);
  const query = new URLSearchParams(cut === -1 ? "" : path.slice(cut + 1));
  if (pathname.length > 1 && pathname.endsWith("/")) pathname = pathname.slice(0, -1);
  return { pathname, query };
}

export function resolveOperation(method: string, pathname: string): ProxyOperation | null {
  return OPERATIONS.find((operation) => operation.method === method && operation.match(pathname)) ?? null;
}

export function roleAllowed(operation: ProxyOperation, roles: readonly string[]): boolean {
  return roles.some((role) => operation.roles.includes(role as ProxyRole));
}

export function bodyBytes(body: unknown): number {
  if (body == null) return 0;
  return new TextEncoder().encode(JSON.stringify(body)).length;
}

export type RateBucket = { count: number; resetAt: number };

export function takeRateLimit(
  buckets: Map<string, RateBucket>,
  key: string,
  limit: number,
  now: number,
  windowMs = 60_000,
): boolean {
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  return true;
}
