import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const source = readFileSync(fileURLToPath(new URL("./diagnostico-dominio.sql", import.meta.url)), "utf8");

function withoutComments(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/--[^\n]*/g, "");
}

test("o diagnóstico só lê e não devolve dado de pessoa", () => {
  const body = withoutComments(source);
  assert.match(body, /BEGIN READ ONLY/);
  assert.match(body, /ROLLBACK/);
  assert.doesNotMatch(body, /\b(insert|update|delete|truncate|alter|drop|create|grant|revoke|copy|merge)\b/i);
  assert.equal(body.includes("select cpf"), false);
  assert.equal(body.includes("select email"), false);
  assert.doesNotMatch(body, /\b(nome|fiscal|preposto|cpf|email|cnpj)\s*,/i);
  for (const marker of [
    "sem_secretaria_id",
    "uma_alocacao_igual",
    "uma_alocacao_diverge",
    "varias_alocacoes",
    "sem_alocacao_positiva",
    "fora_da_soma",
    "status_envio_m2a",
    "grupos_mesma_descricao_e_unidade",
    "descricoes_com_unidades_diferentes",
    "id_prefixo",
  ]) {
    assert.equal(body.includes(marker), true, marker);
  }
});
