// Edge Function: m2a-proxy
// Assina HMAC e encaminha a chamada pra VPS do worker M2A.
// O front NUNCA fala direto com a VPS — só com esta função.

import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://planeja.sistemasathos.com",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const allow = ALLOWED_ORIGINS.has(origin)
    ? origin
    : "https://planeja.sistemasathos.com";
  return {
    "Access-Control-Allow-Origin": allow,
    Vary: "Origin",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

function operationAllowed(method: string, path: string): boolean {
  const [pathname, query = ""] = path.split("?");
  const normalized = pathname.length > 1 && pathname.endsWith("/")
    ? pathname.slice(0, -1)
    : pathname;
  const rules: Array<{ method: string; test: (p: string) => boolean }> = [
    { method: "POST", test: (p) => p === "/auth/refresh" },
    { method: "GET", test: (p) => p === "/auth/status" },
    { method: "GET", test: (p) => p === "/numeracao" },
    { method: "POST", test: (p) => p === "/processos/sync" },
    { method: "POST", test: (p) => p === "/processos/srp/criar" },
    { method: "POST", test: (p) => p === "/processos/comum/criar" },
    { method: "POST", test: (p) => p === "/contratos/processar" },
    { method: "POST", test: (p) => p === "/contratos/processar/json" },
    { method: "POST", test: (p) => p === "/contratos/diagnosticar" },
    { method: "POST", test: (p) => p === "/contratos/sincronizar" },
    { method: "POST", test: (p) => p === "/documentos/baixar" },
    { method: "POST", test: (p) => p === "/documentos/baixar/stream" },
    { method: "GET", test: (p) => /^\/documentos\/baixar\/arquivo\/[A-Za-z0-9_-]+$/.test(p) },
    { method: "GET", test: (p) => /^\/atas\/\d+\/saldos-por-secretaria$/.test(p) },
    { method: "POST", test: (p) => /^\/atas\/\d+\/participantes\/garantir$/.test(p) },
  ];
  if (!rules.some((rule) => rule.method === method && rule.test(normalized))) return false;
  if (!query) return true;
  const params = new URLSearchParams(query);
  const keys = [...params.keys()];
  if (normalized === "/numeracao") {
    return keys.every((key) => key === "ano" || key === "secretarias");
  }
  if (normalized.endsWith("/saldos-por-secretaria")) {
    return keys.every((key) => key === "refresh" || key === "m2a_processo_id");
  }
  return false;
}

function jsonResponse(req: Request, status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

async function sha256Hex(raw: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function canonicalV1(fields: {
  timestamp: string;
  nonce: string;
  method: string;
  path: string;
  contentType: string;
  bodyHash: string;
}): string {
  return [
    "v1",
    fields.timestamp,
    fields.nonce,
    fields.method.toUpperCase(),
    fields.path,
    fields.contentType,
    fields.bodyHash,
  ].join("\n");
}

async function hmacHex(secret: string, message: string): Promise<string> {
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
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req) });
  }

  // Auth: exige usuário logado.
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return jsonResponse(req, 401, { error: "Unauthorized" });
  }
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const token = authHeader.replace("Bearer ", "");
  const { data: claimsData, error: claimsErr } =
    await supabase.auth.getClaims(token);
  if (claimsErr || !claimsData?.claims) {
    return jsonResponse(req, 401, { error: "Unauthorized" });
  }

  // Autorização: só operador/gestor/admin podem acionar a automação M2A.
  const userId = claimsData.claims.sub as string;
  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );
  const { data: roles, error: rolesErr } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (rolesErr) {
    return jsonResponse(req, 500, { error: "Falha ao verificar permissões" });
  }
  const allowed = new Set(["admin", "gestor", "operador"]);
  if (!(roles ?? []).some((r: { role: string }) => allowed.has(r.role))) {
    return jsonResponse(req, 403, {
      error: "Acesso negado: permissão insuficiente para acionar o portal M2A.",
    });
  }

  const workerUrl = Deno.env.get("M2A_WORKER_URL");
  const sharedSecret = Deno.env.get("M2A_WORKER_SHARED_SECRET");
  if (!workerUrl || !sharedSecret) {
    return jsonResponse(req, 500, {
      error:
        "Worker não configurado: defina M2A_WORKER_URL e M2A_WORKER_SHARED_SECRET.",
    });
  }

  let payload: { path?: string; method?: string; body?: unknown };
  try {
    payload = await req.json();
  } catch {
    return jsonResponse(req, 400, { error: "JSON inválido" });
  }
  const path = String(payload.path ?? "");
  const method = String(payload.method ?? "GET").toUpperCase();
  if (!path.startsWith("/") || path.startsWith("//") || /^\/+\w+:/.test(path)) {
    return jsonResponse(req, 400, {
      error: "path deve ser um caminho relativo começando com /",
    });
  }
  if (!operationAllowed(method, path)) {
    return jsonResponse(req, 403, { error: "operação não permitida" });
  }

  const hasBody = payload.body !== undefined && payload.body !== null;
  const rawBody = hasBody ? JSON.stringify(payload.body) : "";
  const ts = String(Date.now());
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const contentType = hasBody ? "application/json" : "";
  const signature = await hmacHex(
    sharedSecret,
    canonicalV1({
      timestamp: ts,
      nonce,
      method,
      path,
      contentType,
      bodyHash: await sha256Hex(rawBody),
    }),
  );

  const target = workerUrl.replace(/\/+$/, "") + path;
  let workerRes: Response;
  try {
    workerRes = await fetch(target, {
      method,
      headers: {
        "X-Signature-Version": "v1",
        "X-Timestamp": ts,
        "X-Nonce": nonce,
        "X-Signature": signature,
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
      },
      body: hasBody ? rawBody : undefined,
      // Propaga o cancelamento do cliente até a VPS: ao abortar o fetch no
      // front, o worker recebe o "close" e interrompe o pipeline M2A.
      signal: req.signal,
    });
  } catch (e) {
    return jsonResponse(req, 502, {
      error: `Falha ao contatar o worker: ${e instanceof Error ? e.message : String(e)}`,
    });
  }

  const respContentType =
    workerRes.headers.get("content-type") ?? "application/json";
  const respContentDisposition = workerRes.headers.get("content-disposition");
  const respCacheControl = workerRes.headers.get("cache-control");
  const isJson = respContentType.toLowerCase().includes("application/json");
  const isEventStream = respContentType.toLowerCase().includes("text/event-stream");

  // JSON / text → repassa como string. Binário/stream → repassa o body sem buffering.
  const headers: Record<string, string> = {
    ...corsHeaders(req),
    "Content-Type": respContentType,
  };
  if (respContentDisposition) {
    headers["Content-Disposition"] = respContentDisposition;
    headers["Access-Control-Expose-Headers"] = "Content-Disposition";
  }
  if (isEventStream) {
    headers["Cache-Control"] = "no-cache, no-transform";
    headers["X-Accel-Buffering"] = "no";
    headers["Connection"] = "keep-alive";
  } else if (respCacheControl) {
    headers["Cache-Control"] = respCacheControl;
  }


  if (isJson) {
    const text = await workerRes.text();
    return new Response(text, { status: workerRes.status, headers });
  }
  // Binário (pdf, zip, etc.): repassa o body como stream para evitar
  // estourar memória e o erro "error reading a body from connection"
  // quando o worker envia chunked transfer-encoding (zip streaming).
  return new Response(workerRes.body, { status: workerRes.status, headers });
});
