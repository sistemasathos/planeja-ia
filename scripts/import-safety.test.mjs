import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  assessRestore,
  authConflict,
  decideMissingColumn,
  onConflictFor,
  parseArgs,
  persistenceFor,
  rowsMissingIds,
  resetAllowed,
  resolveServiceKey,
} from "../tools/import-database.mjs";

const script = fileURLToPath(new URL("../tools/import-database.mjs", import.meta.url));
const schema = "20261203160000";
const secretariaId = "11111111-1111-4111-8111-111111111111";

function token(role) {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify({ role })).toString("base64url");
  return `${header}.${body}.sig`;
}

function backup(tables, extra = {}) {
  return {
    schema_version: schema,
    complete: true,
    tables,
    ...extra,
  };
}

function runImporter(args, env, fileBody) {
  const dir = mkdtempSync(path.join(tmpdir(), "planeja-import-"));
  const file = path.join(dir, "backup.json");
  writeFileSync(file, JSON.stringify(fileBody));
  const result = spawnSync(process.execPath, [script, file, ...args], {
    cwd: dir,
    env,
    encoding: "utf8",
    timeout: 5000,
  });
  rmSync(dir, { recursive: true, force: true });
  return result;
}

test("plano não grava, recusa anon e não apaga catálogo", () => {
  const anon = token("anon");
  const service = token("service_role");
  assert.equal(parseArgs(["node", "import", "--apply"]).dryRun, false);
  assert.equal(parseArgs(["node", "import"]).resetM2aCatalog, false);
  assert.equal(parseArgs(["node", "import"]).dryRun, true);
  assert.deepEqual(resetAllowed(parseArgs(["node", "import", "--apply"])), {
    ok: false,
    reason: "desligado",
  });
  assert.equal(resolveServiceKey({ VITE_SUPABASE_PUBLISHABLE_KEY: anon }).reason, "ausente");
  assert.equal(resolveServiceKey({ BACKEND_SERVICE_KEY: anon }).reason, "anon");
  assert.equal(
    resolveServiceKey({ BACKEND_SERVICE_KEY: service, VITE_SUPABASE_PUBLISHABLE_KEY: service }).reason,
    "anon",
  );
  assert.equal(resolveServiceKey({ BACKEND_SERVICE_KEY: service }).ok, true);
  assert.equal(decideMissingColumn(false), "parar");
  assert.equal(decideMissingColumn(true), "relatar");
  assert.equal(authConflict("a", "b"), "parar");
  assert.equal(authConflict("a", "a"), "seguir");
  assert.equal(onConflictFor("user_roles"), "user_id,role");

  const planned = runImporter(
    [],
    { BACKEND_URL: "http://127.0.0.1:9", BACKEND_SERVICE_KEY: service, VITE_SUPABASE_PUBLISHABLE_KEY: anon },
    backup({ secretarias: { status: "ok", rows: [{ id: secretariaId, nome: "A" }] } }),
  );
  const output = `${planned.stdout}\n${planned.stderr}`;
  assert.equal(planned.status, 0);
  assert.match(output, /nenhuma linha foi gravada/);
  assert.match(output, /catálogo M2A não será apagado/);
  assert.equal(output.includes(service), false);
  assert.equal(output.includes(anon), false);

  const missing = runImporter(
    ["--apply"],
    { BACKEND_URL: "http://127.0.0.1:9", VITE_SUPABASE_PUBLISHABLE_KEY: anon },
    backup({ secretarias: { status: "ok", rows: [{ id: secretariaId, nome: "A" }] } }),
  );
  const missingOut = `${missing.stdout}\n${missing.stderr}`;
  assert.equal(missing.status, 1);
  assert.match(missingOut, /BACKEND_SERVICE_KEY/);
  assert.equal(missingOut.includes(anon), false);

  const rejected = runImporter(
    ["--apply"],
    { BACKEND_URL: "http://127.0.0.1:9", BACKEND_SERVICE_KEY: anon },
    backup({ secretarias: { status: "ok", rows: [{ id: secretariaId, nome: "A" }] } }),
  );
  const rejectedOut = `${rejected.stdout}\n${rejected.stderr}`;
  assert.equal(rejected.status, 1);
  assert.match(rejectedOut, /service role/);
  assert.equal(rejectedOut.includes(anon), false);
});

test("fk quebrada, coluna e reexecução do plano", () => {
  const broken = assessRestore({
    schemaVersion: schema,
    expectedSchema: schema,
    complete: true,
    tables: {
      contratos: { rows: [{ id: "c1", processo_id: "ausente" }] },
      processos: { rows: [{ id: "p1" }] },
    },
  });
  assert.equal(broken.errors.some((line) => line.includes("contratos.processo_id")), true);
  const again = assessRestore({
    schemaVersion: schema,
    expectedSchema: schema,
    complete: true,
    tables: {
      contratos: { rows: [{ id: "c1", processo_id: "ausente" }] },
      processos: { rows: [{ id: "p1" }] },
    },
  });
  assert.deepEqual(again, broken);
  assert.equal(onConflictFor("m2a_servidores"), "id_local");

  const mismatched = assessRestore({
    schemaVersion: "0",
    expectedSchema: schema,
    complete: false,
    tableErrors: ["audit_logs"],
    tables: { secretarias: { rows: [{ id: secretariaId }, { id: secretariaId }] } },
  });
  assert.equal(mismatched.errors.length >= 3, true);
  assert.equal(decideMissingColumn(false), "parar");
});

test("script legado e o cliente não usam chave anon", () => {
  const anon = token("anon");
  const legacy = fileURLToPath(new URL("../tools/sync-database-from-backup.mjs", import.meta.url));
  const source = readFileSync(legacy, "utf8");
  assert.equal(source.includes("VITE_SUPABASE_PUBLISHABLE_KEY"), false);
  assert.equal(source.includes("upsert"), false);
  const result = spawnSync(process.execPath, [legacy], {
    env: { VITE_SUPABASE_PUBLISHABLE_KEY: anon, BACKEND_SERVICE_KEY: anon },
    encoding: "utf8",
    timeout: 5000,
  });
  const output = `${result.stdout}\n${result.stderr}`;
  assert.equal(result.status, 1);
  assert.match(output, /não grava/);
  assert.equal(output.includes(anon), false);

  const client = readFileSync(new URL("../src/lib/system-export.ts", import.meta.url), "utf8");
  assert.equal(client.includes("createRestoreScript"), false);
  assert.equal(client.includes("VITE_SUPABASE_PUBLISHABLE_KEY"), false);
  assert.equal(client.includes("process.exit(0)"), false);
});

test("auditoria entra por insert e não reescreve id existente", () => {
  assert.equal(persistenceFor("audit_logs"), "insert");
  assert.equal(persistenceFor("secretarias"), "upsert");
  const id = "17171717-1717-4171-8171-171717171717";
  const rows = [{ id, action: "create" }, { id: "18181818-1818-4181-8181-181818181818", action: "create" }];
  const fresh = rowsMissingIds(rows, [id]);
  assert.deepEqual(fresh.map((row) => row.id), ["18181818-1818-4181-8181-181818181818"]);
});
