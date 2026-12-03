import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  agruparSecretarias,
  chavesOrgaoDivergente,
  classesPendenciaSecretaria,
  mesclarFiltroPorNome,
} from "../src/features/perfil/lib.ts";

const migration = readFileSync(
  new URL("../supabase/migrations/20261203190000_dominio_unidade_dotacao.sql", import.meta.url),
  "utf8",
);

test("a migration só acrescenta unidade e dotação", () => {
  const sql = migration.toLowerCase();
  assert.equal(sql.includes("drop table"), false);
  assert.equal(sql.includes("drop column"), false);
  assert.equal(sql.includes("update public.contratos"), false);
  assert.equal(sql.includes("update public.processos"), false);
  assert.equal(sql.includes("update public.contrato_itens"), false);
  assert.equal(sql.includes("update public.contrato_item_dotacoes"), false);
  assert.equal(sql.includes("delete from public.secretarias"), false);
  assert.equal(sql.includes("alter table public.contratos"), false);
  assert.match(migration, /on conflict \(nome_chave\) do update/i);
  assert.match(migration, /on conflict \(secretaria_id\) do update/i);
  assert.match(migration, /on conflict \(cadastro_secretaria_id, m2a_uo_id\) do nothing/i);
  for (const classe of ["sem_nome", "sem_uo", "sem_dotacao", "orgao_divergente"]) {
    assert.match(migration, new RegExp(`'${classe}'`));
  }
  assert.match(migration, /revoke all on function public\.backfill_dominio_orcamentario\(\) from public, anon, authenticated/i);
  assert.match(migration, /contratos\.secretaria_id/);
});

test("uma secretaria com uma unidade vira uma opção com o nome", () => {
  const linhas = [
    { id: "s1", nome: "SECRETARIA MUNICIPAL DE SAUDE", sigla: "SMS", numero: 8, m2a_orgao_id: "10" },
  ];
  const opcoes = mesclarFiltroPorNome(linhas, null);
  assert.equal(opcoes.length, 1);
  assert.equal(opcoes[0].nome, "SECRETARIA MUNICIPAL DE SAUDE");
  assert.deepEqual(opcoes[0].ids, ["s1"]);
  assert.equal(opcoes[0].nome.includes("SMS"), false);
  assert.deepEqual(classesPendenciaSecretaria({ nome: linhas[0].nome, m2a_uo_id: "12906", m2a_dot_id: "MAC" }), []);
});

test("várias unidades do mesmo nome ficam numa opção", () => {
  const linhas = [
    { id: "a", nome: "SECRETARIA MUNICIPAL DE SAUDE", sigla: "SMS", numero: 8, m2a_orgao_id: null },
    { id: "b", nome: "SECRETARIA MUNICIPAL DE SAUDE - HOSPITAL", sigla: "HOSP", numero: 81, m2a_orgao_id: null },
  ];
  const opcoes = mesclarFiltroPorNome(linhas, [
    { id: "cad", nome: "SECRETARIA MUNICIPAL DE SAUDE", secretariaIds: ["a", "b"] },
  ]);
  assert.equal(opcoes.length, 1);
  assert.equal(opcoes[0].nome, "SECRETARIA MUNICIPAL DE SAUDE");
  assert.deepEqual(opcoes[0].ids, ["a", "b"]);
  assert.equal(opcoes[0].id.startsWith("nome:"), true);
});

test("várias dotações da mesma unidade continuam na mesma secretaria", () => {
  const linhas = [
    { id: "mac", nome: "FUNDO MUNICIPAL DE SAUDE - MAC", sigla: "FMS", numero: 8, m2a_orgao_id: "1" },
    { id: "ab", nome: "FUNDO MUNICIPAL DE SAUDE - ATENCAO BASICA", sigla: "FMS", numero: 8, m2a_orgao_id: "1" },
  ];
  const opcoes = mesclarFiltroPorNome(linhas, null);
  assert.equal(opcoes.length, 1);
  assert.equal(opcoes[0].nome, "FUNDO MUNICIPAL DE SAUDE");
  assert.deepEqual(opcoes[0].ids, ["mac", "ab"]);
  const porSigla = agruparSecretarias(linhas);
  assert.equal(porSigla.length, 1);
  assert.equal(porSigla[0].label, "FUNDO MUNICIPAL DE SAUDE");
});

test("siglas diferentes do mesmo nome formam um filtro só", () => {
  const linhas = [
    { id: "1", nome: "SECRETARIA MUNICIPAL DE EDUCACAO", sigla: "SME", numero: 7, m2a_orgao_id: null },
    { id: "2", nome: "SECRETARIA MUNICIPAL DE EDUCACAO", sigla: "FUNDEB", numero: 70, m2a_orgao_id: null },
  ];
  assert.equal(agruparSecretarias(linhas).length, 2);
  const opcoes = mesclarFiltroPorNome(linhas, null);
  assert.equal(opcoes.length, 1);
  assert.deepEqual(opcoes[0].ids, ["1", "2"]);
});

test("a mesma sigla com nomes diferentes vira duas opções", () => {
  const linhas = [
    { id: "s", nome: "SECRETARIA MUNICIPAL DE SAUDE", sigla: "SMS", numero: 8, m2a_orgao_id: null },
    { id: "e", nome: "SECRETARIA MUNICIPAL DE EDUCACAO", sigla: "SMS", numero: 7, m2a_orgao_id: null },
  ];
  assert.equal(agruparSecretarias(linhas).length, 1);
  const opcoes = mesclarFiltroPorNome(linhas, null);
  assert.deepEqual(opcoes.map((opcao) => opcao.nome), [
    "SECRETARIA MUNICIPAL DE EDUCACAO",
    "SECRETARIA MUNICIPAL DE SAUDE",
  ]);
});

test("registro sem código entra no nome e fica pendente", () => {
  const linha = { id: "legado", nome: "CONTROLADORIA GERAL DO MUNICIPIO", m2a_uo_id: "  ", m2a_dot_id: null };
  const opcoes = mesclarFiltroPorNome([linha], null);
  assert.deepEqual(opcoes[0].ids, ["legado"]);
  assert.deepEqual(classesPendenciaSecretaria(linha), ["sem_uo", "sem_dotacao"]);
});

test("nome vazio não vira opção nem recebe nome inventado", () => {
  const opcoes = mesclarFiltroPorNome(
    [
      { id: "vazio", nome: "   " },
      { id: "ok", nome: "PREVIDENCIA" },
    ],
    null,
  );
  assert.deepEqual(opcoes.map((opcao) => opcao.ids), [["ok"]]);
  assert.deepEqual(classesPendenciaSecretaria({ nome: "   ", m2a_uo_id: null, m2a_dot_id: null }), [
    "sem_nome",
    "sem_uo",
    "sem_dotacao",
  ]);
});

test("órgão divergente na mesma unidade fica marcado e não escolhe um código", () => {
  const linhas = [
    { nome: "SECRETARIA MUNICIPAL DE SAUDE", m2a_uo_id: "12906", m2a_orgao_id: "10" },
    { nome: "SECRETARIA MUNICIPAL DE SAUDE - MAC", m2a_uo_id: "12906", m2a_orgao_id: "11" },
    { nome: "SECRETARIA MUNICIPAL DE SAUDE", m2a_uo_id: "12909", m2a_orgao_id: "10" },
  ];
  assert.deepEqual(chavesOrgaoDivergente(linhas), ["SECRETARIA MUNICIPAL DE SAUDE\n12906"]);
});

test("linha nova do mesmo nome entra mesmo que o cadastro ainda não a tenha", () => {
  const opcoes = mesclarFiltroPorNome(
    [
      { id: "antiga", nome: "PREVIDENCIA" },
      { id: "nova", nome: "PREVIDENCIA" },
    ],
    [{ id: "cad", nome: "PREVIDENCIA", secretariaIds: ["antiga"] }],
  );
  assert.deepEqual(opcoes[0].ids, ["antiga", "nova"]);
  assert.equal(opcoes[0].nome, "PREVIDENCIA");
});
