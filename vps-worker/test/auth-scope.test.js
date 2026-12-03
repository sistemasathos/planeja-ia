import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalPathAndQuery, newNonce, sha256Hex, signLegacy, signV1 } from "../src/hmac.js";

process.env.M2A_BASE_URL = "http://127.0.0.1";
process.env.M2A_USERNAME = "usuario.sintetico";
process.env.M2A_PASSWORD = "senha-sintetica";
process.env.SHARED_SECRET = "teste-secreto-hmac";
process.env.SHARED_SECRET_PREVIOUS = "segredo-anterior";
process.env.HOST = "127.0.0.1";
process.env.LOG_LEVEL = "silent";
process.env.REPLAY_STORE_DIR = mkdtempSync(join(tmpdir(), "planeja-replay-"));

const { createApp } = await import("../src/server.js");

function sign(body) {
  const ts = String(Date.now());
  const raw = body == null ? "" : JSON.stringify(body);
  const signature = signLegacy(process.env.SHARED_SECRET, ts, raw);
  return { ts, raw, signature };
}

function signCurrent(method, url, body) {
  const ts = String(Date.now());
  const raw = body == null ? "" : JSON.stringify(body);
  const nonce = newNonce();
  const signature = signV1(process.env.SHARED_SECRET, {
    timestamp: ts,
    nonce,
    method,
    path: url,
    contentType: raw ? "application/json" : "",
    rawBody: raw,
  });
  return { ts, raw, nonce, signature };
}

function concreteUrl(url) {
  return url.replace(/:[A-Za-z0-9_]+/g, "1");
}

test("health permanece público e mínimo", async () => {
  const app = await createApp();
  const res = await app.inject({ method: "GET", url: "/health" });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.deepEqual(Object.keys(body).sort(), ["build", "ok", "service", "uptime_s"]);
  assert.equal(body.ok, true);
  assert.equal(body.service, "planeja-m2a-worker");
  await app.close();
});

test("toda rota operacional exige assinatura", async () => {
  const app = await createApp();
  const routes = app.registeredRoutes.filter((route) => route.url !== "/health");
  assert.ok(routes.length >= 20, `rotas encontradas: ${routes.length}`);
  for (const route of routes) {
    const hasBody = route.method !== "GET" && route.method !== "HEAD";
    const res = await app.inject({
      method: route.method,
      url: concreteUrl(route.url),
      headers: hasBody ? { "content-type": "application/json" } : undefined,
      payload: hasBody ? "{}" : undefined,
    });
    assert.equal(res.statusCode, 401, `${route.method} ${route.url}`);
    if (route.method !== "HEAD") assert.equal(res.json().error, "missing_signature");
  }
  await app.close();
});

test("assinatura malformada ou inválida é recusada", async () => {
  const app = await createApp();
  const malformed = await app.inject({
    method: "GET",
    url: "/auth/status",
    headers: { "x-timestamp": String(Date.now()), "x-signature": "xyz" },
  });
  assert.equal(malformed.statusCode, 401);
  assert.equal(malformed.json().error, "bad_signature");

  const invalid = await app.inject({
    method: "GET",
    url: "/numeracao",
    headers: {
      "x-timestamp": String(Date.now()),
      "x-signature": "a".repeat(64),
    },
  });
  assert.equal(invalid.statusCode, 401);
  assert.equal(invalid.json().error, "bad_signature");
  await app.close();
});

test("rota privada sem assinatura responde 401", async () => {
  const app = await createApp();
  const status = await app.inject({ method: "GET", url: "/auth/status" });
  assert.equal(status.statusCode, 401);
  assert.equal(status.json().error, "missing_signature");

  const sync = await app.inject({
    method: "POST",
    url: "/contratos/sincronizar",
    payload: { m2a_contrato_id: "abc" },
  });
  assert.equal(sync.statusCode, 401);
  assert.equal(sync.json().error, "missing_signature");
  await app.close();
});

test("assinatura válida no formato atual ainda entra na rota", async () => {
  const app = await createApp();
  const body = { m2a_contrato_id: "abc" };
  const { ts, raw, signature } = sign(body);
  const res = await app.inject({
    method: "POST",
    url: "/contratos/sincronizar",
    headers: {
      "content-type": "application/json",
      "x-timestamp": ts,
      "x-signature": signature,
    },
    payload: raw,
  });
  assert.equal(res.statusCode, 400);
  assert.match(res.json().error, /m2a_contrato_id inválido/);
  await app.close();
});

test("assinatura v1 de outro caminho é recusada", async () => {
  const app = await createApp();
  const signed = signCurrent("GET", "/auth/status", null);
  const res = await app.inject({
    method: "POST",
    url: "/contratos/sincronizar",
    headers: {
      "content-type": "application/json",
      "x-signature-version": "v1",
      "x-timestamp": signed.ts,
      "x-nonce": signed.nonce,
      "x-signature": signed.signature,
    },
    payload: signed.raw,
  });
  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error, "bad_signature");
  await app.close();
});

test("nonce v1 não pode ser repetido", async () => {
  const app = await createApp();
  const body = { m2a_contrato_id: "abc" };
  const signed = signCurrent("POST", "/contratos/sincronizar", body);
  const headers = {
    "content-type": "application/json",
    "x-signature-version": "v1",
    "x-timestamp": signed.ts,
    "x-nonce": signed.nonce,
    "x-signature": signed.signature,
  };
  const first = await app.inject({
    method: "POST",
    url: "/contratos/sincronizar",
    headers,
    payload: signed.raw,
  });
  const second = await app.inject({
    method: "POST",
    url: "/contratos/sincronizar",
    headers,
    payload: signed.raw,
  });
  assert.equal(first.statusCode, 400);
  assert.equal(second.statusCode, 401);
  assert.equal(second.json().error, "replayed_nonce");
  await app.close();
});

test("download por URL interna ou fora do Storage é recusado", async () => {
  const app = await createApp();
  for (const url of [
    "http://127.0.0.1/segredo",
    "http://localhost/storage/v1/object/sign/contrato-documentos/a.pdf",
    "https://127.0.0.1/storage/v1/object/sign/contrato-documentos/a.pdf",
    "https://[::1]/storage/v1/object/sign/contrato-documentos/a.pdf",
    "https://10.1.2.3/storage/v1/object/sign/contrato-documentos/a.pdf",
    "http://169.254.169.254/latest",
    "https://example.com/storage/v1/object/sign/bucket/arquivo",
    "https://user:pass@bgvbfobqtqvwudxkpcuh.supabase.co/storage/v1/object/sign/contrato-documentos/a.pdf",
    "https://bgvbfobqtqvwudxkpcuh.supabase.co:8443/storage/v1/object/sign/contrato-documentos/a.pdf",
    "file:///etc/passwd",
    "ftp://bgvbfobqtqvwudxkpcuh.supabase.co/a.pdf",
    "gopher://bgvbfobqtqvwudxkpcuh.supabase.co/",
    "data:text/html,aa",
    "https://evil.supabase.co/storage/v1/object/sign/contrato-documentos/a.pdf",
  ]) {
    const body = { documentos: [{ source: "url", url, nome: "arquivo.pdf" }] };
    const signed = sign(body);
    const res = await app.inject({
      method: "POST",
      url: "/documentos/baixar",
      headers: {
        "content-type": "application/json",
        "x-timestamp": signed.ts,
        "x-signature": signed.signature,
      },
      payload: signed.raw,
    });
    assert.equal(res.statusCode, 400, url);
    assert.equal(res.json().error, "url não permitida");
  }
  await app.close();
});

test("consulta fora de ordem continua válida e um byte no corpo invalida", async () => {
  const app = await createApp();
  const signed = signCurrent("GET", "/auth/status?secretarias=B&ano=2026", null);
  const reordered = await app.inject({
    method: "GET",
    url: "/auth/status?ano=2026&secretarias=B",
    headers: {
      "x-signature-version": "v1",
      "x-key-id": "current",
      "x-timestamp": signed.ts,
      "x-nonce": signed.nonce,
      "x-signature": signed.signature,
    },
  });
  assert.notEqual(reordered.statusCode, 401);

  const body = { m2a_contrato_id: "abc" };
  const posted = signCurrent("POST", "/contratos/sincronizar", body);
  const changed = await app.inject({
    method: "POST",
    url: "/contratos/sincronizar",
    headers: {
      "content-type": "application/json",
      "x-signature-version": "v1",
      "x-key-id": "current",
      "x-timestamp": posted.ts,
      "x-nonce": posted.nonce,
      "x-signature": posted.signature,
    },
    payload: JSON.stringify({ m2a_contrato_id: "abd" }),
  });
  assert.equal(changed.statusCode, 401);
  assert.equal(changed.json().error, "bad_signature");
  await app.close();
});

test("chave anterior é aceita e chave desconhecida é recusada", async () => {
  const app = await createApp();
  const ts = String(Date.now());
  const nonce = newNonce();
  const signature = signV1(process.env.SHARED_SECRET_PREVIOUS, {
    keyId: "previous",
    timestamp: ts,
    nonce,
    method: "GET",
    path: "/auth/status",
    contentType: "",
    rawBody: "",
  });
  const ok = await app.inject({
    method: "GET",
    url: "/auth/status",
    headers: {
      "x-signature-version": "v1",
      "x-key-id": "previous",
      "x-timestamp": ts,
      "x-nonce": nonce,
      "x-signature": signature,
    },
  });
  assert.equal(ok.statusCode, 200);

  const unknown = await app.inject({
    method: "GET",
    url: "/auth/status",
    headers: {
      "x-signature-version": "v1",
      "x-key-id": "outro",
      "x-timestamp": ts,
      "x-nonce": newNonce(),
      "x-signature": signature,
    },
  });
  assert.equal(unknown.statusCode, 401);
  assert.equal(unknown.json().error, "unknown_key");
  await app.close();
});

test("timestamp fora da janela é recusado", async () => {
  const app = await createApp();
  const signed = signCurrent("GET", "/auth/status", null);
  const staleTs = String(Date.now() - 200_000);
  const signature = signV1(process.env.SHARED_SECRET, {
    keyId: "current",
    timestamp: staleTs,
    nonce: signed.nonce,
    method: "GET",
    path: "/auth/status",
    contentType: "",
    rawBody: "",
  });
  const res = await app.inject({
    method: "GET",
    url: "/auth/status",
    headers: {
      "x-signature-version": "v1",
      "x-key-id": "current",
      "x-timestamp": staleTs,
      "x-nonce": signed.nonce,
      "x-signature": signature,
    },
  });
  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error, "stale_timestamp");
  await app.close();
});

test("o host padrão do worker é a interface local", () => {
  const source = readFileSync(new URL("../src/config.js", import.meta.url), "utf8");
  assert.match(source, /String\(process\.env\.HOST \?\? ""\)\.trim\(\) \|\| "127\.0\.0\.1"/);
});

test("o mesmo nonce v1 simultâneo só passa uma vez", async () => {
  const app = await createApp();
  const signed = signCurrent("GET", "/auth/status", null);
  const headers = {
    "x-signature-version": "v1",
    "x-key-id": "current",
    "x-timestamp": signed.ts,
    "x-nonce": signed.nonce,
    "x-signature": signed.signature,
  };
  const [left, right] = await Promise.all([
    app.inject({ method: "GET", url: "/auth/status", headers }),
    app.inject({ method: "GET", url: "/auth/status", headers }),
  ]);
  const statuses = [left.statusCode, right.statusCode].sort();
  assert.deepEqual(statuses, [200, 401]);
  const denied = left.statusCode === 401 ? left : right;
  assert.equal(denied.json().error, "replayed_nonce");
  await app.close();
});

test("assinatura antiga repetida é recusada", async () => {
  const app = await createApp();
  const body = { m2a_contrato_id: "abc" };
  const signed = sign(body);
  const headers = {
    "content-type": "application/json",
    "x-timestamp": signed.ts,
    "x-signature": signed.signature,
  };
  const first = await app.inject({
    method: "POST",
    url: "/contratos/sincronizar",
    headers,
    payload: signed.raw,
  });
  const second = await app.inject({
    method: "POST",
    url: "/contratos/sincronizar",
    headers,
    payload: signed.raw,
  });
  assert.equal(first.statusCode, 400);
  assert.equal(second.statusCode, 401);
  assert.equal(second.json().error, "replayed_nonce");
  await app.close();
});

test("a mesma operação com nova assinatura devolve o resultado anterior", async () => {
  const { reserveOperation, finishOperation } = await import("../src/replay-store.js");
  const key = "operacao-sintetica-01";
  const body = {
    objeto: "objeto sintetico",
    itens: [{ descricao: "item" }],
    secretariasParticipantes: [],
    gerenciadora_numero: 1,
  };
  const url = "/processos/srp/criar";
  const raw = JSON.stringify(body);
  const fingerprint = sha256Hex(`POST\n${canonicalPathAndQuery(url)}\n${raw}`);
  const reserved = await reserveOperation(key, fingerprint);
  assert.equal(reserved.mode, "run");
  await finishOperation(key, reserved.token, {
    kind: "sse",
    event: "done",
    status: 200,
    data: { ok: true, processoId: "proc-sintetico", dfdId: "dfd-sintetico" },
  });

  const app = await createApp();
  const replay = signCurrent("POST", url, body);
  const replayed = await app.inject({
    method: "POST",
    url,
    headers: {
      "content-type": "application/json",
      "x-signature-version": "v1",
      "x-key-id": "current",
      "x-timestamp": replay.ts,
      "x-nonce": replay.nonce,
      "x-signature": replay.signature,
      "idempotency-key": key,
    },
    payload: replay.raw,
  });
  assert.equal(replayed.statusCode, 200);
  assert.match(replayed.body, /proc-sintetico/);
  assert.match(replayed.body, /replayed/);

  const otherBody = { ...body, objeto: "outro objeto sintetico" };
  const conflicted = signCurrent("POST", url, otherBody);
  const conflict = await app.inject({
    method: "POST",
    url,
    headers: {
      "content-type": "application/json",
      "x-signature-version": "v1",
      "x-key-id": "current",
      "x-timestamp": conflicted.ts,
      "x-nonce": conflicted.nonce,
      "x-signature": conflicted.signature,
      "idempotency-key": key,
    },
    payload: conflicted.raw,
  });
  assert.equal(conflict.statusCode, 409);
  assert.equal(conflict.json().error, "idempotency_conflict");
  await app.close();
});
