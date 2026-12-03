import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { newNonce, signLegacy, signV1 } from "../src/hmac.js";

process.env.M2A_BASE_URL = "http://127.0.0.1";
process.env.M2A_USERNAME = "usuario.sintetico";
process.env.M2A_PASSWORD = "senha-sintetica";
process.env.SHARED_SECRET = "teste-secreto-hmac";
process.env.HOST = "127.0.0.1";
process.env.LOG_LEVEL = "silent";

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

test("health permanece público", async () => {
  const app = await createApp();
  const res = await app.inject({ method: "GET", url: "/health" });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().ok, true);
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
    "http://169.254.169.254/latest",
    "https://example.com/storage/v1/object/sign/bucket/arquivo",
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

test("o host padrão do worker é a interface local", () => {
  const source = readFileSync(new URL("../src/config.js", import.meta.url), "utf8");
  assert.match(source, /host: process\.env\.HOST \?\? "127\.0\.0\.1"/);
});
