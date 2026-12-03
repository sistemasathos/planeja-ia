import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("fixture sintetica nao carrega ambiente real", () => {
  const raw = readFileSync(new URL("./fixtures/synthetic.json", import.meta.url), "utf8");
  assert.equal(process.env.SHARED_SECRET, undefined);
  assert.doesNotMatch(raw, /supabase\.co|BEGIN |PRIVATE KEY|eyJ/i);
  const fixture = JSON.parse(raw);
  assert.deepEqual(fixture.roles, ["admin", "gestor", "operador", "consulta"]);
  assert.equal(fixture.user.email.endsWith("@example.com"), true);
  assert.equal(fixture.contrato.processo_id, fixture.processo.id);
  assert.equal(fixture.m2a_response.documentos.length, 0);
});

test("insercao autenticada em audit_logs exige o usuario da sessao", () => {
  const dir = new URL("../supabase/migrations/", import.meta.url);
  const files = readdirSync(dir).filter((name) => name.endsWith(".sql")).sort();
  let check = null;
  for (const name of files) {
    const sql = readFileSync(new URL(name, dir), "utf8");
    if (/DROP POLICY IF EXISTS "Authenticated users can insert own audit logs"/i.test(sql)) {
      check = null;
    }
    const match = sql.match(
      /CREATE POLICY "Authenticated users can insert own audit logs"[\s\S]*?WITH CHECK \((actor_id = auth\.uid\(\))\)/i,
    );
    if (match) check = match[1];
  }
  assert.equal(check, "actor_id = auth.uid()");
});

test("ordem de restauracao respeita secretaria, contrato e item", () => {
  const inventory = JSON.parse(
    readFileSync(new URL("../supabase/functions/system-export/inventory.json", import.meta.url), "utf8"),
  );
  const order = inventory.group_order.flatMap((group) => inventory.groups[group]);
  assert.ok(order.indexOf("secretarias") < order.indexOf("secretaria_unidades_equivalentes"));
  assert.ok(order.indexOf("contratos") < order.indexOf("contrato_itens"));
  assert.ok(order.indexOf("contrato_itens") < order.indexOf("contrato_item_dotacoes"));
  assert.equal(
    inventory.excluded.some((item) => item.table === "trusted_devices"),
    true,
  );
});
