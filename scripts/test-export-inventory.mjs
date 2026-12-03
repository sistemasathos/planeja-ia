import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const inventory = JSON.parse(
  readFileSync(
    new URL("../supabase/functions/system-export/inventory.json", import.meta.url),
    "utf8",
  ),
);
const source = readFileSync(
  new URL("../supabase/functions/system-export/index.ts", import.meta.url),
  "utf8",
);

const required = [
  "contrato_import_jobs",
  "contrato_import_itens",
  "contrato_import_dotacoes",
  "irp_jobs",
  "irp_job_secretarias",
  "irp_unidades_processamento",
  "app_files",
  "m2a_envio_logs",
  "secretaria_unidades_equivalentes",
];

assert.equal(inventory.product, "exportacao_administrativa");
assert.equal(inventory.file_content_included, false);
assert.match(source, /inventory\.json/);

const included = inventory.group_order.flatMap((group) => {
  assert.ok(inventory.groups[group], `grupo sem tabelas: ${group}`);
  return inventory.groups[group];
});
assert.equal(new Set(included).size, included.length, "tabela repetida no inventário");

for (const table of required) {
  assert.ok(included.includes(table), `tabela ausente: ${table}`);
}

const excluded = new Set(inventory.excluded.map((item) => item.table));
assert.ok(excluded.has("trusted_devices"));
for (const table of included) {
  assert.equal(excluded.has(table), false, `${table} está incluída e excluída`);
}

console.log(`inventário ok: ${included.length} tabelas, ${excluded.size} excluída(s)`);
