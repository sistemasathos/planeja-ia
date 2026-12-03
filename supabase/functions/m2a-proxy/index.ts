// Edge Function: m2a-proxy
// Assina HMAC e encaminha a chamada pra VPS do worker M2A.
// O front NUNCA fala direto com a VPS — só com esta função.

import { createClient } from "npm:@supabase/supabase-js@2";
import {
  MAX_REQUEST_BYTES,
  bodyBytes,
  readEnvelope,
  resolveOperation,
  roleAllowed,
  screenPath,
  splitTarget,
  takeRateLimit,
} from "./catalog.ts";
import { canonicalPathAndQuery, sha256Hex, signV1 } from "./hmac-v1.ts";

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

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function jsonResponse(req: Request, status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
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
  const roleNames = (roles ?? []).map((r: { role: string }) => r.role);
  if (!roleNames.some((role: string) => role === "admin" || role === "gestor" || role === "operador")) {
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

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return jsonResponse(req, 413, { error: "corpo acima do limite" });
  }
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse(req, 400, { error: "JSON inválido" });
  }
  const envelope = readEnvelope(payload);
  if (!envelope.ok) return jsonResponse(req, envelope.status, { error: envelope.error });
  const pathError = screenPath(envelope.path);
  if (pathError) return jsonResponse(req, 400, { error: pathError });
  const { pathname, query } = splitTarget(envelope.path);
  const operation = resolveOperation(envelope.method, pathname);
  if (!operation) return jsonResponse(req, 403, { error: "operação não permitida" });
  if (!roleAllowed(operation, roleNames)) {
    return jsonResponse(req, 403, {
      error: "Acesso negado: permissão insuficiente para acionar o portal M2A.",
    });
  }
  if (bodyBytes(envelope.body) > operation.bodyLimit) {
    return jsonResponse(req, 413, { error: "corpo acima do limite" });
  }
  const bodyError = operation.validate(envelope.body, query);
  if (bodyError) return jsonResponse(req, 400, { error: bodyError });
  if (rateBuckets.size > 2000) {
    const now = Date.now();
    for (const [key, bucket] of rateBuckets) {
      if (bucket.resetAt <= now) rateBuckets.delete(key);
    }
  }
  if (!takeRateLimit(rateBuckets, `${userId}:${operation.name}`, operation.rateLimit, Date.now())) {
    return jsonResponse(req, 429, { error: "limite de uso atingido" });
  }

  const path = envelope.path;
  const method = envelope.method;
  const hasBody = envelope.body !== undefined && envelope.body !== null;
  const rawBody = hasBody ? JSON.stringify(envelope.body) : "";
  if (envelope.idempotencyKey && !/^[A-Za-z0-9._:-]{16,200}$/.test(envelope.idempotencyKey)) {
    return jsonResponse(req, 400, { error: "idempotency_key_invalid" });
  }
  const idempotencyKey = operation.idempotent
    ? envelope.idempotencyKey || await sha256Hex(`${method}\n${canonicalPathAndQuery(path)}\n${rawBody}`)
    : "";
  const ts = String(Date.now());
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const contentType = hasBody ? "application/json" : "";
  const keyId = "current";
  const signature = await signV1(sharedSecret, {
    keyId,
    timestamp: ts,
    nonce,
    method,
    path,
    contentType,
    rawBody,
  });

  const target = workerUrl.replace(/\/+$/, "") + path;
  let workerRes: Response;
  try {
    workerRes = await fetch(target, {
      method,
      headers: {
        "X-Signature-Version": "v1",
        "X-Key-Id": keyId,
        "X-Timestamp": ts,
        "X-Nonce": nonce,
        "X-Signature": signature,
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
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
