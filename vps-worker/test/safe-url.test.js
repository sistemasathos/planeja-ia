import { test } from "node:test";
import assert from "node:assert/strict";
import { downloadSignedObject, isPublicIp } from "../src/safe-url.js";

const host = "bgvbfobqtqvwudxkpcuh.supabase.co";
const fileUrl = `https://${host}/storage/v1/object/sign/contrato-documentos/ata.pdf?token=sintetico`;

test("endereço interno, local e reservado não é público", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.5", "192.168.0.4", "169.254.169.254", "::1", "fe80::1", "fd00::1", "::ffff:127.0.0.1"]) {
    assert.equal(isPublicIp(ip), false, ip);
  }
  assert.equal(isPublicIp("1.2.3.4"), true);
});

test("DNS interno é recusado antes de conectar", async () => {
  let requested = 0;
  await assert.rejects(
    () => downloadSignedObject(fileUrl, {
      lookup: async () => [{ address: "127.0.0.1" }, { address: "1.2.3.4" }],
      request: async () => {
        requested += 1;
        return { status: 200, headers: { "content-type": "application/pdf" }, body: Buffer.from("%PDF") };
      },
    }),
    (err) => err.statusCode === 400 && err.message === "url não permitida",
  );
  assert.equal(requested, 0);
});

test("redirect não é seguido", async () => {
  const calls = [];
  await assert.rejects(
    () => downloadSignedObject(fileUrl, {
      lookup: async () => [{ address: "1.2.3.4" }],
      request: async (options) => {
        calls.push(options);
        return {
          status: 302,
          headers: { location: "http://127.0.0.1/admin" },
          body: Buffer.alloc(0),
        };
      },
    }),
    (err) => err.statusCode === 400 && err.message === "redirect não permitido",
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].host, "1.2.3.4");
  assert.equal(calls[0].servername, host);
});

test("arquivo legítimo baixa no endereço já validado", async () => {
  const calls = [];
  const result = await downloadSignedObject(fileUrl, {
    lookup: async () => [{ address: "1.2.3.4" }],
    request: async (options) => {
      calls.push(options);
      return {
        status: 200,
        headers: { "content-type": "application/pdf" },
        body: Buffer.from("%PDF-1.4"),
      };
    },
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].host, "1.2.3.4");
  assert.equal(calls[0].servername, host);
  assert.match(calls[0].path, /^\/storage\/v1\/object\/sign\/contrato-documentos\/ata\.pdf\?/);
  assert.equal(result.contentType, "application/pdf");
  assert.equal(result.bytes.toString(), "%PDF-1.4");
});
