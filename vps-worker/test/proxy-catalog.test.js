import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  readEnvelope,
  resolveOperation,
  roleAllowed,
  screenPath,
  splitTarget,
  takeRateLimit,
} from "../../supabase/functions/m2a-proxy/catalog.ts";

const item = {
  descricao: "Cadeira",
  especificacao: "Com bracos",
  natureza: "33903000",
  unidade: "UNIDADE",
  quantidades: { sec: 2 },
};
const participant = { chave: "sec", numero: 1, nome: "Secretaria" };
const processBody = {
  objeto: "Material de consumo",
  itens: [item],
  secretariasParticipantes: [participant],
  gerenciadora_numero: 1,
};
const contractBody = {
  contratoId: "contrato-1",
  m2aProcessoUrl: "http://portal.exemplo/processo_administrativo/10/",
  m2aAtaId: "20",
  contrato: { numero: "1", objeto: "Objeto" },
  itens: [{ numero: "1", descricao: "Cadeira", quantidade: "1,00" }],
  dadosDotacao: { orgao: "1", unidade_orcamentaria: "2", despesa_projeto_atividade: "3" },
  dadosM2A: {
    unidade_gestora: "1",
    fiscal_id: "2",
    gestor_id: "3",
    preposto_id: null,
    preposto_nome: "Preposto",
    secretaria_nome: "Secretaria",
    dotacao: { orgao: "1" },
    itens: [{ numero: "1", quantidade: "1,00" }],
  },
};

const calls = [
  ["POST", "/processos/sync", { m2a_processo_url: "http://portal.exemplo/processo_administrativo/10/" }],
  ["POST", "/processos/srp/criar", { ...processBody, data_consolidacao: "2026-01-08" }],
  ["POST", "/processos/comum/criar", processBody],
  ["POST", "/contratos/processar", contractBody],
  ["POST", "/contratos/diagnosticar", contractBody],
  ["POST", "/contratos/sincronizar", { m2a_contrato_id: "99" }],
  ["GET", "/numeracao?ano=2026&secretarias=SECAD,SECED", null],
  ["POST", "/documentos/baixar", { documentos: [{ source: "m2a", id_m2a: "15", nome: "ata.pdf" }], archive: false, filename: "ata.pdf" }],
  ["POST", "/documentos/baixar/stream", { documentos: [{ source: "url", url: "https://bgvbfobqtqvwudxkpcuh.supabase.co/storage/v1/object/arquivo", nome: "a.pdf" }], filename: "docs.zip" }],
  ["POST", "/documentos/baixar/jobs", { documentos: [{ source: "url", url: "https://bgvbfobqtqvwudxkpcuh.supabase.co/storage/v1/object/arquivo", nome: "a.pdf" }], filename: "docs.zip" }],
  ["GET", "/documentos/baixar/jobs/m1234567-abcd1234", null],
  ["GET", "/documentos/baixar/arquivo/m1234567-abcd1234", null],
  ["GET", "/auth/status", null],
  ["GET", "/atas/20/saldos-por-secretaria?refresh=1&m2a_processo_id=10", null],
  ["POST", "/atas/20/participantes/garantir", { data: "2026-01-01", alvos: [{ secretariaId: "s1", nome: "Secretaria" }] }],
];

function check(method, path, body) {
  assert.equal(screenPath(path), null, path);
  const { pathname, query } = splitTarget(path);
  const operation = resolveOperation(method, pathname);
  assert.ok(operation, `${method} ${path}`);
  assert.equal(operation.validate(body, query), null, operation.name);
  assert.equal(roleAllowed(operation, ["operador"]), true);
  assert.equal(roleAllowed(operation, ["consulta"]), false);
  return operation;
}

test("cada operação usada pelo front passa no catálogo", () => {
  const names = calls.map(([method, path, body]) => check(method, path, body).name);
  assert.equal(new Set(names).size, 15);
});

test("verbo, caminho, consulta e corpo fora do catálogo são recusados", () => {
  const refused = [
    ["POST", "/auth/refresh", {}],
    ["POST", "/contratos/processar/json", contractBody],
    ["GET", "/processos/1", null],
    ["GET", "/processos/srp/criar", null],
    ["POST", "/documentos/diagnostico", {}],
    ["GET", "/atas/20/participantes", null],
    ["GET", "/atas/20/consumo", null],
  ];
  for (const [method, path] of refused) {
    const { pathname } = splitTarget(path);
    assert.equal(resolveOperation(method, pathname), null, path);
  }
  for (const path of ["/../secret", "//host", "/https://evil", "/atas/%2e%2e/saldos", "/numeracao/../sync"]) {
    assert.ok(screenPath(path), path);
  }
  assert.equal(readEnvelope({ path: "/numeracao", method: "PUT" }).error, "método inválido");
  assert.equal(readEnvelope({ path: "/numeracao", method: "GET", workerUrl: "http://interno" }).error, "campo não permitido");

  const sync = resolveOperation("POST", "/processos/sync");
  assert.equal(sync.validate({ m2a_processo_url: "http://portal/1", extra: true }, new URLSearchParams()), "corpo inválido");
  const numeracao = resolveOperation("GET", "/numeracao");
  assert.equal(numeracao.validate(null, new URLSearchParams("ano=2026&secretarias=SECAD&debug=1")), "consulta não permitida");
  const comum = resolveOperation("POST", "/processos/comum/criar");
  assert.equal(comum.validate({ ...processBody, data_consolidacao: "2026-01-08" }, new URLSearchParams()), "corpo inválido");
});

test("papéis e limite por operação", () => {
  const sync = resolveOperation("POST", "/processos/sync");
  assert.equal(roleAllowed(sync, ["admin"]), true);
  assert.equal(roleAllowed(sync, ["gestor"]), true);
  assert.equal(roleAllowed(sync, ["consulta"]), false);
  assert.equal(roleAllowed(sync, []), false);

  const buckets = new Map();
  const download = resolveOperation("POST", "/documentos/baixar");
  for (let i = 0; i < download.rateLimit; i += 1) {
    assert.equal(takeRateLimit(buckets, "usuario:documentos.baixar", download.rateLimit, 1_000), true);
  }
  assert.equal(takeRateLimit(buckets, "usuario:documentos.baixar", download.rateLimit, 1_000), false);
  assert.equal(takeRateLimit(buckets, "usuario:documentos.baixar", download.rateLimit, 61_000), true);
});

test("o front só referencia caminhos do catálogo", () => {
  const root = fileURLToPath(new URL("../../src/lib/m2a/", import.meta.url));
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".ts")) files.push(full);
    }
  };
  walk(root);
  const found = new Set();
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/["'`](\/(?:processos|contratos|documentos|atas|numeracao|auth)[^"'`]*)["'`]/g)) {
      found.add(match[1]);
    }
  }
  const samples = {
    "/auth/status": "/auth/status",
    "/processos/sync": "/processos/sync",
    "/processos/srp/criar": "/processos/srp/criar",
    "/processos/comum/criar": "/processos/comum/criar",
    "/contratos/processar": "/contratos/processar",
    "/contratos/diagnosticar": "/contratos/diagnosticar",
    "/contratos/sincronizar": "/contratos/sincronizar",
    "/numeracao?ano=${ano}&secretarias=${encodeURIComponent(sigsParam)}": "/numeracao?ano=2026&secretarias=SECAD",
    "/documentos/baixar": "/documentos/baixar",
    "/documentos/baixar/jobs": "/documentos/baixar/jobs",
    "/documentos/baixar/jobs/${jobId}": "/documentos/baixar/jobs/m1234567-abcd1234",
    "/documentos/baixar/arquivo/${jobId}": "/documentos/baixar/arquivo/m1234567-abcd1234",
    "/atas/${ataId}/saldos-por-secretaria${q}": "/atas/20/saldos-por-secretaria",
    "/atas/${ataId}/participantes/garantir": "/atas/20/participantes/garantir",
  };
  assert.deepEqual([...found].sort(), Object.keys(samples).sort());
  for (const [raw, sample] of Object.entries(samples)) {
    const concrete = sample;
    assert.equal(screenPath(concrete), null, raw);
    const { pathname, query } = splitTarget(concrete);
    const operation = resolveOperation(
      raw.includes("/numeracao") || raw.endsWith("/auth/status") || raw.includes("saldos") || raw.includes("arquivo") || raw.includes("/jobs/${")
        ? "GET"
        : "POST",
      pathname,
    );
    assert.ok(operation, raw);
    if (!raw.includes("${") && !raw.includes("?")) {
      const call = calls.find((entry) => entry[1] === concrete || entry[1].startsWith(concrete));
      assert.ok(call, raw);
      assert.equal(operation.validate(call[2], query), null, raw);
    }
  }
});
