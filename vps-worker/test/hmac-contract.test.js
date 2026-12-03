import assert from "node:assert/strict";
import { test } from "node:test";
import { canonicalV1, sha256Hex, signV1 } from "../src/hmac.js";

const edge = await import("../../supabase/functions/m2a-proxy/hmac-v1.ts");

const secret = "vetor-sintetico";
const fields = {
  keyId: "current",
  timestamp: "1700000000000",
  nonce: "ab".repeat(16),
  method: "post",
  path: "/numeracao/?b=2&a=1",
  contentType: "application/json",
  rawBody: "{\"n\":1}",
};

test("Node e a função de borda produzem a mesma assinatura", async () => {
  const nodeMessage = canonicalV1(fields);
  const edgeMessage = edge.canonicalV1({
    ...fields,
    bodyHash: sha256Hex(fields.rawBody),
  });
  assert.equal(edgeMessage, nodeMessage);
  assert.match(nodeMessage, /^v1\ncurrent\n1700000000000\n/);
  assert.match(nodeMessage, /\nPOST\n\/numeracao\?a=1&b=2\n/);
  assert.equal(await edge.signV1(secret, fields), signV1(secret, fields));
});

test("um byte no corpo muda a assinatura dos dois lados", async () => {
  const changed = { ...fields, rawBody: "{\"n\":2}" };
  assert.notEqual(signV1(secret, fields), signV1(secret, changed));
  assert.notEqual(await edge.signV1(secret, fields), await edge.signV1(secret, changed));
});
