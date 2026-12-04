import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MENSAGEM_ASSINATURA_WORKER,
  mensagemErroProxy,
} from "../src/lib/m2a/proxy-error.ts";

test("bad_signature vira a frase de assinatura e os outros erros ficam como chegaram", () => {
  assert.equal(
    mensagemErroProxy('{"error":"bad_signature"}'),
    MENSAGEM_ASSINATURA_WORKER,
  );
  assert.equal(mensagemErroProxy("bad_signature"), MENSAGEM_ASSINATURA_WORKER);
  assert.equal(
    mensagemErroProxy('{"error":"stale_timestamp"}'),
    '{"error":"stale_timestamp"}',
  );
  assert.equal(mensagemErroProxy("Edge Function returned a non-2xx status code"), "Edge Function returned a non-2xx status code");
  assert.equal(mensagemErroProxy(""), "");
});
