import assert from "node:assert/strict";
import { test } from "node:test";
import { partirIds, payloadDeAuditoria, redigirAuditoria } from "../src/lib/audit-payload.ts";

test("payload de auditoria remove documento, contato, segredo e campos de identidade", () => {
  const redigido = redigirAuditoria({
    nome: "Ana",
    cpf: "00000000000",
    fornecedor_cnpj: "00000000000000",
    email: "ana@example.com",
    secretaria: "ADM",
    actor_id: "00000000-0000-0000-0000-000000000000",
    created_at: "2000-01-01T00:00:00.000Z",
    form: { portaria: "12", telefone: "999999999" },
  }) as Record<string, unknown>;

  assert.deepEqual(redigido, {
    nome: "Ana",
    secretaria: "ADM",
    form: { portaria: "12" },
  });
});

test("payload acima do limite guarda as chaves e nao o conteudo", () => {
  const grande = payloadDeAuditoria({ texto: "a".repeat(25000), ids: ["1"] });
  assert.equal(grande.omitido, "payload acima de 24000 caracteres");
  assert.deepEqual(grande.chaves, ["texto", "ids"]);
  assert.equal("texto" in grande && typeof grande.texto === "string", false);
});

test("lote grande e dividido sem repetir os identificadores entre as partes", () => {
  const ids = Array.from({ length: 81 }, (_, indice) => `id-${indice}`);
  const partes = partirIds(ids);
  assert.equal(partes.length, 2);
  assert.equal(partes[0].length, 80);
  assert.deepEqual(partes[1], ["id-80"]);
});
