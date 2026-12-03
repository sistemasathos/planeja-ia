#!/usr/bin/env node
/**
 * Restaura um JSON de backup. O padrão só mostra o plano.
 *
 *   node tools/import-database.mjs backup.json
 *   node tools/import-database.mjs --apply backup.json
 *
 * Gravar exige BACKEND_URL e BACKEND_SERVICE_KEY (ou SUPABASE_SERVICE_ROLE_KEY).
 * A chave anon não serve. O valor da chave não é impresso.
 * Apagar o catálogo M2A exige --reset-m2a-catalog e --confirm-reset=APAGAR-CATALOGO-M2A.
 * Criar usuário Auth exige --ensure-auth-users e --confirm-auth=CRIAR-USUARIOS-AUTH.
 * Conflito de e-mail para o processo. Nenhum usuário Auth é apagado.
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";

const inventoryPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../supabase/functions/system-export/inventory.json",
);
const inventory = JSON.parse(await fs.readFile(inventoryPath, "utf8"));
const GROUP_FILES = inventory.group_order.map((group) => `${group}.json`);
const DEFAULT_RESTORE_ORDER = inventory.group_order.flatMap((group) => inventory.groups[group]);
const EXPECTED_SCHEMA = inventory.schema_version;
const CHECKPOINT_PATH = path.join("database", "import-checkpoint.json");

const CHUNK_SIZE = 500;
const RESET_CONFIRM = "APAGAR-CATALOGO-M2A";
const AUTH_CONFIRM = "CRIAR-USUARIOS-AUTH";

const UPSERT_ON_CONFLICT = {
  user_roles: "user_id,role",
  profile_secretarias: "user_id,secretaria_id",
  tarefa_secretarias: "tarefa_id,secretaria_id",
  tarefa_fases: "tarefa_id,chave",
  tarefa_contratos: "tarefa_id,contrato_id",
  m2a_unidades_gestoras: "id_local",
  m2a_servidores: "id_local",
  m2a_servidor_unidade: "servidor_id,unidade_id",
};

const M2A_CATALOG_TABLES = [
  "m2a_servidor_unidade",
  "m2a_servidores",
  "m2a_unidades_gestoras",
];

const FK_CHECKS = [
  ["secretaria_unidades_equivalentes", "secretaria_id", "secretarias", "id"],
  ["profile_secretarias", "user_id", "profiles", "id"],
  ["profile_secretarias", "secretaria_id", "secretarias", "id"],
  ["secretaria_contatos", "secretaria_id", "secretarias", "id"],
  ["m2a_servidor_unidade", "servidor_id", "m2a_servidores", "id_local"],
  ["m2a_servidor_unidade", "unidade_id", "m2a_unidades_gestoras", "id_local"],
  ["processos", "created_by", "profiles", "id"],
  ["processos", "secretaria_id", "secretarias", "id"],
  ["irp_unidades_processamento", "secretaria_id", "secretarias", "id"],
  ["irp_jobs", "created_by", "profiles", "id"],
  ["irp_jobs", "processo_id", "processos", "id"],
  ["irp_jobs", "orgao_solicitante_id", "m2a_unidades_gestoras", "id_local"],
  ["irp_jobs", "unidade_orcamentaria_id", "m2a_unidades_gestoras", "id_local"],
  ["irp_jobs", "responsavel_dfd_id", "m2a_servidores", "id_local"],
  ["irp_jobs", "upload_file_id", "app_files", "id"],
  ["irp_job_secretarias", "job_id", "irp_jobs", "id"],
  ["irp_job_secretarias", "fiscal_servidor_id", "m2a_servidores", "id_local"],
  ["irp_job_secretarias", "gestor_servidor_id", "m2a_servidores", "id_local"],
  ["irp_job_secretarias", "output_file_id", "app_files", "id"],
  ["irp_job_secretarias", "unidade_id", "secretarias", "id"],
  ["contratos", "created_by", "profiles", "id"],
  ["contratos", "processo_id", "processos", "id"],
  ["contratos", "secretaria_id", "secretarias", "id"],
  ["contrato_itens", "contrato_id", "contratos", "id"],
  ["contrato_item_dotacoes", "item_id", "contrato_itens", "id"],
  ["contrato_item_dotacoes", "secretaria_id", "secretarias", "id"],
  ["contrato_atores", "contrato_id", "contratos", "id"],
  ["contrato_documentos", "contrato_id", "contratos", "id"],
  ["contrato_import_jobs", "processo_id", "processos", "id"],
  ["contrato_import_itens", "job_id", "contrato_import_jobs", "id"],
  ["contrato_import_dotacoes", "job_id", "contrato_import_jobs", "id"],
  ["contrato_import_dotacoes", "item_id", "contrato_import_itens", "id"],
  ["m2a_atas", "processo_id", "processos", "id"],
  ["m2a_itens", "processo_id", "processos", "id"],
  ["m2a_contratos_snapshot", "processo_id", "processos", "id"],
  ["m2a_envio_preferencias", "secretaria_id", "secretarias", "id"],
  ["tarefa_campos", "etapa_id", "tarefa_etapas", "id"],
  ["tarefas", "etapa_id", "tarefa_etapas", "id"],
  ["tarefas", "processo_id", "processos", "id"],
  ["tarefas", "responsavel_id", "profiles", "id"],
  ["tarefa_secretarias", "tarefa_id", "tarefas", "id"],
  ["tarefa_secretarias", "secretaria_id", "secretarias", "id"],
  ["tarefa_anexos", "tarefa_id", "tarefas", "id"],
  ["tarefa_documentos", "tarefa_id", "tarefas", "id"],
  ["tarefa_fases", "tarefa_id", "tarefas", "id"],
  ["tarefa_contratos", "tarefa_id", "tarefas", "id"],
  ["tarefa_contratos", "contrato_id", "contratos", "id"],
  ["tarefa_eventos", "tarefa_id", "tarefas", "id"],
  ["app_files", "created_by", "profiles", "id"],
  ["m2a_envio_logs", "contrato_id", "contratos", "id"],
  ["audit_logs", "actor_id", "profiles", "id"],
];

const COLUMN_REMAP = {};
const NIL_UUID = "00000000-0000-0000-0000-000000000000";

export function onConflictFor(table) {
  return UPSERT_ON_CONFLICT[table] ?? null;
}

export function persistenceFor(table) {
  return table === "audit_logs" ? "insert" : "upsert";
}

export function rowsMissingIds(rows, presentIds) {
  const present = new Set(presentIds);
  return rows.filter((row) => row.id == null || !present.has(row.id));
}

export function parseArgs(argv) {
  const opts = {
    apply: false,
    dryRunRequested: false,
    continueOnError: false,
    passes: 1,
    groups: false,
    files: [],
    skipTables: new Set(),
    ensureAuthUsers: false,
    confirmAuth: "",
    resetM2aCatalog: false,
    confirmReset: "",
    allowUnknownColumns: false,
    allowSchemaMismatch: false,
    allowIncomplete: false,
    allowExternalFk: false,
    m2aCatalogResetDone: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--apply") opts.apply = true;
    else if (arg === "--dry-run") opts.dryRunRequested = true;
    else if (arg === "--continue-on-error") opts.continueOnError = true;
    else if (arg === "--ensure-auth-users") opts.ensureAuthUsers = true;
    else if (arg === "--reset-m2a-catalog") opts.resetM2aCatalog = true;
    else if (arg === "--allow-unknown-columns") opts.allowUnknownColumns = true;
    else if (arg === "--allow-schema-mismatch") opts.allowSchemaMismatch = true;
    else if (arg === "--allow-incomplete") opts.allowIncomplete = true;
    else if (arg === "--allow-external-fk") opts.allowExternalFk = true;
    else if (arg === "--groups") opts.groups = true;
    else if (arg.startsWith("--confirm-reset=")) opts.confirmReset = arg.slice("--confirm-reset=".length);
    else if (arg.startsWith("--confirm-auth=")) opts.confirmAuth = arg.slice("--confirm-auth=".length);
    else if (arg === "--passes") opts.passes = Math.max(1, Number(argv[++i] || 1));
    else if (arg === "--skip") {
      for (const table of (argv[++i] || "").split(",")) {
        if (table.trim()) opts.skipTables.add(table.trim());
      }
    } else if (arg.startsWith("-")) {
      throw new Error(`Opção desconhecida: ${arg}`);
    } else opts.files.push(arg);
  }
  if (opts.apply && opts.dryRunRequested) {
    throw new Error("Use só --apply ou só --dry-run.");
  }
  opts.dryRun = !opts.apply;
  return opts;
}

export function jwtRole(key) {
  const parts = String(key).split(".");
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")).role ?? null;
  } catch {
    return null;
  }
}

export function resolveServiceKey(env) {
  const key = env.BACKEND_SERVICE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || "";
  const publishable = env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
  if (!key) return { ok: false, reason: "ausente" };
  if ((publishable && key === publishable) || key.startsWith("sb_publishable_")) {
    return { ok: false, reason: "anon" };
  }
  const role = jwtRole(key);
  if (role === "service_role") return { ok: true, key };
  if (role === "anon" || role === "authenticated") return { ok: false, reason: "anon" };
  if (!role && key.startsWith("sb_secret_") && key.length >= 20) return { ok: true, key };
  return { ok: false, reason: "anon" };
}

export function resetAllowed(opts) {
  if (!opts.resetM2aCatalog) return { ok: false, reason: "desligado" };
  if (!opts.apply) return { ok: false, reason: "sem --apply" };
  if (opts.confirmReset !== RESET_CONFIRM) return { ok: false, reason: "confirmação ausente" };
  return { ok: true };
}

export function authCreateAllowed(opts) {
  if (!opts.ensureAuthUsers) return { ok: false, reason: "desligado" };
  if (!opts.apply) return { ok: false, reason: "sem --apply" };
  if (opts.confirmAuth !== AUTH_CONFIRM) return { ok: false, reason: "confirmação ausente" };
  return { ok: true };
}

export function authConflict(profileId, existingId) {
  if (!existingId || existingId === profileId) return "seguir";
  return "parar";
}

export function decideMissingColumn(allowUnknownColumns) {
  return allowUnknownColumns ? "relatar" : "parar";
}

function rowIdentity(table, row) {
  const spec = UPSERT_ON_CONFLICT[table];
  if (spec) return spec.split(",").map((column) => String(row[column.trim()] ?? "")).join("\0");
  if (row.id != null) return `id:${row.id}`;
  if (row.id_local != null) return `id_local:${row.id_local}`;
  return null;
}

function parentIds(tables, parent, column) {
  const rows = tables[parent]?.rows ?? [];
  return new Set(rows.map((row) => String(row[column])));
}

export function assessRestore(input) {
  const issues = [];
  const notes = [];
  const counts = {};
  for (const name of input.tableErrors ?? []) {
    issues.push({ code: "table_error", message: `${name}: o artefato marcou erro nesta tabela` });
  }
  if (input.complete === false) {
    issues.push({ code: "incomplete", message: "artefato marcado como incompleto" });
  }
  if (!input.schemaVersion) issues.push({ code: "schema", message: "schema_version ausente" });
  else if (input.schemaVersion !== input.expectedSchema) {
    issues.push({
      code: "schema",
      message: `schema_version ${input.schemaVersion} diferente de ${input.expectedSchema}`,
    });
  }

  for (const [table, block] of Object.entries(input.tables ?? {})) {
    const rows = block?.rows ?? [];
    counts[table] = rows.length;
    const seen = new Set();
    for (const row of rows) {
      const identity = rowIdentity(table, row);
      if (identity == null) continue;
      if (seen.has(identity)) {
        issues.push({ code: "duplicate", message: `${table}: chave repetida no arquivo` });
        break;
      }
      seen.add(identity);
    }
  }

  for (const [child, column, parent, parentColumn] of FK_CHECKS) {
    const rows = input.tables?.[child]?.rows ?? [];
    if (!rows.length) continue;
    if (!input.tables?.[parent]) {
      const used = rows.some((row) => row[column] != null && row[column] !== "");
      if (used) {
        issues.push({
          code: "external_fk",
          message: `${child}.${column} aponta para ${parent}, que não está no arquivo`,
        });
      }
      continue;
    }
    const ids = parentIds(input.tables, parent, parentColumn);
    const broken = rows.find((row) => row[column] != null && row[column] !== "" && !ids.has(String(row[column])));
    if (broken) {
      issues.push({
        code: "fk",
        message: `${child}.${column} não encontra ${parent}.${parentColumn} no arquivo`,
      });
    }
  }

  const blocking = issues.filter((issue) => {
    if (issue.code === "schema" && input.allowSchemaMismatch) return false;
    if (issue.code === "incomplete" && input.allowIncomplete) return false;
    if (issue.code === "external_fk" && input.allowExternalFk) return false;
    return true;
  });
  for (const issue of issues) {
    if (!blocking.includes(issue)) notes.push(issue.message);
  }
  return { errors: blocking.map((issue) => issue.message), notes, counts };
}

export function mergeBackups(parsedList) {
  const tables = {};
  let restoreOrder = [];
  let schemaVersion = null;
  let complete = null;
  const tableErrors = [];
  for (const backup of parsedList) {
    if (typeof backup.schema_version === "string") schemaVersion = backup.schema_version;
    if (backup.complete === false) complete = false;
    else if (backup.complete === true && complete !== false) complete = true;
    if (Array.isArray(backup.restore_order) && backup.restore_order.length) {
      restoreOrder = backup.restore_order;
    }
    for (const [name, block] of Object.entries(backup.tables || {})) {
      if (block?.status === "error") tableErrors.push(name);
      const rows = block?.rows ?? (Array.isArray(block) ? block : []);
      if (!rows.length) continue;
      if (!tables[name]) tables[name] = { rows: [] };
      tables[name].rows.push(...rows);
    }
  }
  if (!restoreOrder.length) {
    restoreOrder = DEFAULT_RESTORE_ORDER.filter((table) => tables[table]?.rows?.length);
    restoreOrder.push(...Object.keys(tables).filter((table) => !restoreOrder.includes(table)));
  } else {
    restoreOrder = [
      ...restoreOrder,
      ...Object.keys(tables).filter((table) => !restoreOrder.includes(table)),
    ];
  }
  return { tables, restoreOrder, schemaVersion, complete, tableErrors };
}

export function recordCheckpoint(state, event) {
  return { ...state, tables: [...state.tables, event] };
}

function remapRowForTable(table, row) {
  const out = { ...row };
  const map = COLUMN_REMAP[table];
  if (map) {
    for (const [from, to] of Object.entries(map)) {
      if (from in out && out[to] === undefined) out[to] = out[from];
      delete out[from];
    }
  }
  return out;
}

function dedupeRowsForTable(table, rows) {
  if (table !== "user_roles") return rows;
  const map = new Map();
  for (const row of rows) map.set(`${row.user_id}\0${row.role}`, row);
  return [...map.values()];
}

async function resolveInputFiles(opts, cwd) {
  if (opts.files.length) return opts.files.map((file) => path.resolve(cwd, file));
  if (opts.groups) return GROUP_FILES.map((file) => path.join(cwd, "database", "groups", file));
  const full = path.join(cwd, "database", "database-backup.json");
  try {
    await fs.access(full);
    return [full];
  } catch {
    return GROUP_FILES.map((file) => path.join(cwd, "database", "groups", file));
  }
}

async function loadBackups(filePaths) {
  const parsed = [];
  for (const filePath of filePaths) {
    try {
      await fs.access(filePath);
    } catch {
      console.warn(`Arquivo não encontrado (ignorado): ${path.basename(filePath)}`);
      continue;
    }
    console.log(`Lendo ${path.basename(filePath)}`);
    parsed.push(JSON.parse(await fs.readFile(filePath, "utf8")));
  }
  if (!parsed.length) throw new Error("Nenhum backup encontrado.");
  return mergeBackups(parsed);
}

function randomPassword() {
  return `${crypto.randomUUID()}Aa1!`;
}

async function findAuthUserByEmail(client, email) {
  const target = email.trim().toLowerCase();
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((user) => user.email?.toLowerCase() === target);
    if (hit) return hit;
    if (data.users.length < 200) break;
  }
  return null;
}

async function authUserExists(client, userId) {
  const { data, error } = await client.auth.admin.getUserById(userId);
  return !error && !!data?.user;
}

async function ensureAuthUsersFromProfiles(client, profiles) {
  let created = 0;
  let existing = 0;
  for (const profile of profiles) {
    const id = profile.id;
    const email = (profile.email || "").trim().toLowerCase();
    if (!id || !email) throw new Error("Há profile sem id ou e-mail. Nada foi apagado.");
    if (await authUserExists(client, id)) {
      existing += 1;
      continue;
    }
    const { error } = await client.auth.admin.createUser({
      id,
      email,
      password: randomPassword(),
      user_metadata: { nome: profile.nome ?? "" },
    });
    if (!error) {
      created += 1;
      continue;
    }
    const duplicate = /already|registered|exists|duplicate/i.test(error.message || "");
    if (!duplicate) throw new Error(`profile ${id}: falha ao criar usuário Auth. Nada foi apagado.`);
    const byEmail = await findAuthUserByEmail(client, email);
    if (authConflict(id, byEmail?.id) === "parar") {
      throw new Error(
        `profile ${id}: o e-mail já pertence a outro usuário Auth. Nada foi apagado. Reconcilie os UUID no painel do Auth e rode de novo.`,
      );
    }
    existing += 1;
  }
  console.log(`Auth: ${created} criado(s), ${existing} já existente(s). E-mail não foi confirmado. Senha não é exibida.`);
}

async function requireAuthRows(client, rows, idKey, label) {
  for (const row of rows) {
    const id = row[idKey];
    if (!id) throw new Error(`${label}: linha sem ${idKey}.`);
    if (!(await authUserExists(client, id))) {
      throw new Error(
        `${label} ${id}: não há usuário Auth com esse UUID. Nada foi apagado. Crie o usuário no painel ou use --ensure-auth-users com a confirmação.`,
      );
    }
  }
}

async function insertAuditRows(client, rows) {
  const ids = rows.map((row) => row.id).filter(Boolean);
  const { data, error } = await client.from("audit_logs").select("id").in("id", ids);
  if (error) throw new Error(error.message);
  const fresh = rowsMissingIds(rows, (data ?? []).map((row) => row.id));
  if (!fresh.length) return { table: "audit_logs", status: "inalterada", rows: 0 };
  const { error: insertError } = await client
    .from("audit_logs")
    .insert(fresh.map((row) => remapRowForTable("audit_logs", row)));
  if (insertError) throw new Error(insertError.message);
  return { table: "audit_logs", status: "gravada", rows: fresh.length };
}

async function upsertChunk(client, table, chunk, opts, report) {
  let rows = chunk.map((row) => remapRowForTable(table, row));
  const onConflict = onConflictFor(table);
  for (let attempt = 0; attempt < 30; attempt++) {
    const { error } = await client.from(table).upsert(rows, {
      ...(onConflict ? { onConflict } : {}),
      ignoreDuplicates: false,
    });
    if (!error) return;
    const missing = error.message.match(/Could not find the '([^']+)' column of '([^']+)'/);
    if (missing && decideMissingColumn(opts.allowUnknownColumns) === "relatar") {
      const column = missing[1];
      report.push(`${table}.${column}`);
      rows = rows.map(({ [column]: _dropped, ...rest }) => rest);
      continue;
    }
    if (missing) {
      throw new Error(`${table}: coluna desconhecida no destino. Use --allow-unknown-columns para relatar e omitir.`);
    }
    throw new Error(error.message);
  }
  throw new Error(`${table}: muitas colunas ausentes no destino`);
}

async function countFiltered(client, table, column) {
  const { count, error } = await client
    .from(table)
    .select("*", { count: "exact", head: true })
    .neq(column, NIL_UUID);
  if (error) throw new Error(`${table} (contagem): ${error.message}`);
  return count ?? 0;
}

async function resetM2aCatalogTables(client, opts) {
  const decision = resetAllowed(opts);
  if (!decision.ok || opts.m2aCatalogResetDone) return decision;
  opts.m2aCatalogResetDone = true;
  const counts = [];
  for (const table of M2A_CATALOG_TABLES) {
    const column = table === "m2a_servidor_unidade" ? "servidor_id" : "id_local";
    const rows = await countFiltered(client, table, column);
    counts.push({ table, rows });
    const { error } = await client.from(table).delete().neq(column, NIL_UUID);
    if (error) throw new Error(`${table} (reset): ${error.message}`);
  }
  for (const item of counts) console.log(`Catálogo apagado: ${item.table} ${item.rows} linha(s).`);
  return { ok: true, counts };
}

async function importTable(client, table, rows, opts, report) {
  if (M2A_CATALOG_TABLES.includes(table) && rows.length && opts.resetM2aCatalog) {
    const decision = resetAllowed(opts);
    if (!decision.ok) throw new Error(`Reset do catálogo M2A recusado: ${decision.reason}.`);
    await resetM2aCatalogTables(client, opts);
  }
  if (opts.skipTables.has(table)) return { table, status: "ignorada", rows: 0 };
  if (!rows.length) return { table, status: "vazia", rows: 0 };
  if (opts.dryRun) return { table, status: "plano", rows: rows.length };
  if (persistenceFor(table) === "insert") return insertAuditRows(client, rows);
  const deduped = dedupeRowsForTable(table, rows);
  for (let index = 0; index < deduped.length; index += CHUNK_SIZE) {
    await upsertChunk(client, table, deduped.slice(index, index + CHUNK_SIZE), opts, report);
  }
  return { table, status: "gravada", rows: deduped.length };
}

async function writeCheckpoint(state) {
  await fs.mkdir(path.dirname(CHECKPOINT_PATH), { recursive: true });
  await fs.writeFile(CHECKPOINT_PATH, `${JSON.stringify(state, null, 2)}\n`);
}

async function runImport(client, tables, restoreOrder, opts) {
  const report = [];
  let state = {
    started_at: new Date().toISOString(),
    schema_version: EXPECTED_SCHEMA,
    dry_run: opts.dryRun,
    tables: [],
    unknown_columns: report,
  };
  const failed = new Set();
  for (let pass = 1; pass <= opts.passes; pass++) {
    for (const table of restoreOrder) {
      const rows = tables[table]?.rows || [];
      if (!rows.length && !failed.has(table)) continue;
      if (pass > 1 && !failed.has(table)) continue;
      try {
        const event = await importTable(client, table, rows, opts, report);
        if (event.status !== "plano") console.log(`${table}: ${event.status} (${event.rows})`);
        else console.log(`${table}: ${event.rows} linha(s) no plano`);
        state = recordCheckpoint(state, event);
        if (!opts.dryRun) await writeCheckpoint({ ...state, unknown_columns: report });
        failed.delete(table);
      } catch (error) {
        const message = error?.message || String(error);
        console.error(`${table}: ${message}`);
        state = recordCheckpoint(state, { table, status: "erro", rows: rows.length });
        if (!opts.dryRun) await writeCheckpoint({ ...state, unknown_columns: report });
        failed.add(table);
        if (!opts.continueOnError) throw error;
      }
    }
    if (failed.size === 0) break;
  }
  if (report.length) console.log(`Colunas omitidas: ${report.join(", ")}`);
  if (failed.size) throw new Error(`Tabelas com falha: ${[...failed].join(", ")}`);
}

function printPlan(assessment, opts) {
  const total = Object.values(assessment.counts).reduce((sum, count) => sum + count, 0);
  console.log(`Linhas no plano: ${total}`);
  for (const [table, count] of Object.entries(assessment.counts)) console.log(`- ${table}: ${count}`);
  for (const note of assessment.notes) console.log(`Aviso: ${note}`);
  for (const error of assessment.errors) console.log(`Bloqueio: ${error}`);
  if (opts.resetM2aCatalog) {
    const decision = resetAllowed({ ...opts, apply: opts.apply });
    console.log(decision.ok ? "O catálogo M2A seria apagado antes da gravação." : "O catálogo M2A não será apagado.");
  } else {
    console.log("O catálogo M2A não será apagado.");
  }
  console.log(opts.dryRun ? "Modo plano: nenhuma linha foi gravada." : "Modo gravação.");
}

async function main() {
  const opts = parseArgs(process.argv);
  const loaded = await loadBackups(await resolveInputFiles(opts, process.cwd()));
  const assessment = assessRestore({
    ...loaded,
    expectedSchema: EXPECTED_SCHEMA,
    allowSchemaMismatch: opts.allowSchemaMismatch,
    allowIncomplete: opts.allowIncomplete,
    allowExternalFk: opts.allowExternalFk,
  });
  printPlan(assessment, opts);

  if (opts.dryRun) return;

  if (assessment.errors.length) {
    throw new Error("O plano tem bloqueio. Nada foi gravado.");
  }
  const key = resolveServiceKey(process.env);
  if (!key.ok) {
    throw new Error(
      key.reason === "ausente"
        ? "Defina BACKEND_SERVICE_KEY com a chave service role. A chave anon não é aceita."
        : "A chave informada não é service role. Nada foi gravado.",
    );
  }
  const backendUrl = process.env.BACKEND_URL || process.env.SUPABASE_URL;
  if (!backendUrl) throw new Error("Defina BACKEND_URL. Nada foi gravado.");

  if (opts.ensureAuthUsers && !authCreateAllowed(opts).ok) {
    throw new Error(`Criar usuário Auth exige --confirm-auth=${AUTH_CONFIRM}. Nada foi gravado.`);
  }
  if (opts.resetM2aCatalog && !resetAllowed(opts).ok) {
    throw new Error(`Apagar o catálogo M2A exige --confirm-reset=${RESET_CONFIRM}. Nada foi gravado.`);
  }

  const client = createClient(backendUrl, key.key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const profiles = loaded.tables.profiles?.rows || [];
  if (profiles.length && !opts.skipTables.has("profiles")) {
    if (opts.ensureAuthUsers) await ensureAuthUsersFromProfiles(client, profiles);
    else await requireAuthRows(client, profiles, "id", "profiles");
  }
  const roles = loaded.tables.user_roles?.rows || [];
  if (roles.length && !opts.skipTables.has("user_roles")) {
    await requireAuthRows(client, roles, "user_id", "user_roles");
  }
  await runImport(client, loaded.tables, loaded.restoreOrder, opts);
  console.log("Gravação concluída.");
}

const invoked = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invoked) {
  main().catch((error) => {
    console.error(error.message || String(error));
    process.exit(1);
  });
}
