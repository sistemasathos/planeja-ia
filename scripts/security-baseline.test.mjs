import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

test("auditoria nao aceita ator nem horario vindos do cliente", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/20261203160000_audit_registrar.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /v_actor uuid := auth\.uid\(\)/);
  assert.match(sql, /NEW\.actor_id := auth\.uid\(\)/);
  assert.match(sql, /NEW\.created_at := now\(\)/);
  assert.doesNotMatch(sql, /p_actor|p_created_at/);
  assert.match(sql, /REVOKE INSERT, UPDATE, DELETE ON public\.audit_logs FROM authenticated, anon/);
  assert.match(sql, /REVOKE UPDATE ON public\.audit_logs FROM service_role/);
  assert.match(sql, /DROP POLICY IF EXISTS "Authenticated users can insert own audit logs"/);
  assert.match(sql, /evento de auditoria nao pode ser alterado nem apagado/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.registrar_auditoria\(text, text, uuid, jsonb, text\) TO authenticated/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.registrar_auditoria\(text, text, uuid, jsonb, text\) FROM PUBLIC, anon/);

  const cliente = readFileSync(new URL("../src/lib/audit.ts", import.meta.url), "utf8");
  assert.match(cliente, /registrar_auditoria/);
  assert.doesNotMatch(cliente, /from\("audit_logs"\)\.insert|actor_id:/);
});

test("ordem de restauracao respeita secretaria, contrato e item", () => {
  const inventory = JSON.parse(
    readFileSync(new URL("../supabase/functions/system-export/inventory.json", import.meta.url), "utf8"),
  );
  const order = inventory.group_order.flatMap((group) => inventory.groups[group]);
  assert.ok(order.indexOf("secretarias") < order.indexOf("secretaria_unidades_equivalentes"));
  assert.ok(order.indexOf("contratos") < order.indexOf("contrato_itens"));
  assert.ok(order.indexOf("contrato_itens") < order.indexOf("contrato_item_dotacoes"));
  assert.ok(order.indexOf("app_files") < order.indexOf("irp_jobs"));
  assert.ok(order.indexOf("app_files") < order.indexOf("irp_job_secretarias"));
  assert.equal(inventory.cron.expression, "0 21 * * *");
  assert.equal(
    inventory.excluded.some((item) => item.table === "trusted_devices"),
    true,
  );
});
