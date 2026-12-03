import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  assessExport,
  bytesToBase64,
  describeCron,
  listStorageTree,
  secretsMatch,
  withChecksum,
} from "../supabase/functions/system-export/backup-lib.js";

const inventory = JSON.parse(
  readFileSync(new URL("../supabase/functions/system-export/inventory.json", import.meta.url), "utf8"),
);
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

test("agenda e versao saem do manifesto", () => {
  assert.equal(inventory.cron.expression, "0 21 * * *");
  assert.equal(describeCron(inventory.cron.expression), "21:00 UTC");
  assert.equal(describeCron("55 23 * * *"), "23:55 UTC");
  assert.equal(inventory.app_version, packageJson.version);
  assert.equal(inventory.schema_version, "20261203160000");
  const order = inventory.group_order.flatMap((group) => inventory.groups[group]);
  assert.ok(order.indexOf("app_files") < order.indexOf("irp_jobs"));
  const importer = readFileSync(new URL("../tools/import-database.mjs", import.meta.url), "utf8");
  assert.match(importer, /system-export\/inventory\.json/);
  const screen = readFileSync(new URL("../src/components/layout/AppShell.tsx", import.meta.url), "utf8");
  assert.equal(screen.includes("23:55"), false);
  assert.match(screen, /BACKUP_SCHEDULE_LABEL/);
  const cronSql = readFileSync(
    new URL("../supabase/migrations/20261203180000_backup_cron_uma_agenda.sql", import.meta.url),
    "utf8",
  );
  assert.match(cronSql, /cron\.schedule\(v_job_name, '0 21 \* \* \*'/);
  assert.doesNotMatch(cronSql, /55 23/);
});

test("listagem passa de mil arquivos e nao entra em loop", async () => {
  const names = Array.from({ length: 1001 }, (_, index) => `arquivo-${index}.bin`);
  const listed = await listStorageTree(
    async (prefix, pageSize, offset) => {
      assert.equal(prefix, "");
      return names.slice(offset, offset + pageSize).map((name, index) => ({
        name,
        id: `id-${offset + index}`,
        metadata: { size: 4 },
      }));
    },
    { pageSize: 1000, maxEntries: 5000 },
  );
  assert.equal(listed.entries.length, 1001);
  assert.equal(listed.truncated, false);

  let calls = 0;
  const looped = await listStorageTree(
    async () => {
      calls += 1;
      if (calls > 30) throw new Error("a listagem não parou");
      return [{ name: "pasta", id: null, metadata: null }];
    },
    { maxDepth: 8 },
  );
  assert.equal(looped.truncated, true);
  assert.equal(looped.cursor.reason, "depth");
  assert.equal(looped.entries.length, 0);
  assert.ok(calls < 20);
});

test("tabela vazia continua completa e erro nao vira contagem zero", () => {
  const empty = assessExport({
    expectedGroups: ["base"],
    doneGroups: ["base"],
    tables: { profiles: { status: "ok", count: 0, rows: [] } },
    storage: { "contrato-documentos": { status: "ok", truncated: false, entries: [] } },
    warnings: [],
  });
  assert.equal(empty.complete, true);

  const failed = assessExport({
    expectedGroups: ["base", "irp"],
    doneGroups: ["base"],
    tables: { secretarias: { status: "error", error: "permission denied" } },
    storage: { "tarefas-files": { status: "error", error: "bucket ausente" } },
    warnings: [],
  });
  assert.equal(failed.complete, false);
  assert.equal(failed.warnings.includes("grupo irp: ausente"), true);
  assert.equal(failed.warnings.some((line) => line.startsWith("secretarias:")), true);
  assert.equal(failed.warnings.some((line) => line.includes("tarefas-files")), true);
  assert.equal(Object.hasOwn(failed, "count"), false);
});

test("base64 em bloco e checksum do artefato", async () => {
  const bytes = new Uint8Array(100_000);
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = index % 251;
  const encoded = bytesToBase64(bytes);
  assert.equal(encoded.length > 0, true);
  assert.equal(bytesToBase64(new Uint8Array([104, 105])), "aGk=");

  const packed = await withChecksum({ schema_version: inventory.schema_version, complete: true });
  const { checksum_sha256, ...rest } = packed.body;
  assert.equal(checksum_sha256, packed.checksum_sha256);
  assert.deepEqual(rest, { schema_version: inventory.schema_version, complete: true });
  assert.equal(await secretsMatch("um-segredo", "um-segredo"), true);
  assert.equal(await secretsMatch("um-segredo", "outro-segredo"), false);
});
