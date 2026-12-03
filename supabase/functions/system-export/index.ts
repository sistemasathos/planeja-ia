import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import inventory from "./inventory.json" with { type: "json" };
import {
  INLINE_FILE_BYTES,
  assessExport,
  bytesToBase64,
  describeCron,
  isJobId,
  isSafeBucket,
  listStorageTree,
  secretsMatch,
  withChecksum,
} from "./backup-lib.js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const TABLE_GROUPS = inventory.groups as Record<string, string[]>;
const GROUP_ORDER = inventory.group_order as string[];
const RESTORE_ORDER = GROUP_ORDER.flatMap((group) => TABLE_GROUPS[group]);
const SCHEDULE = inventory.cron.expression as string;
const SCHEDULE_LABEL = describeCron(SCHEDULE);
const SCHEMA_VERSION = inventory.schema_version as string;
const APP_VERSION = inventory.app_version as string;

const SKIP_BUCKETS = new Set(["irp-files"]);
const BACKUP_BUCKET = "system-backups";
const BACKUP_OBJECT_PATH = "latest/backup.json";
const BACKUP_META_PATH = "latest/backup-metadata.json";
const SIGNED_URL_SECONDS = 60;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CRON_SECRET = Deno.env.get("BACKUP_CRON_SECRET") ?? "";

const admin = createClient(SUPABASE_URL, SERVICE_ROLE, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const blockedBuckets = new Set([BACKUP_BUCKET, ...SKIP_BUCKETS]);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function getAuthUser(req: Request) {
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const client = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser();
  if (error || !data?.user) return null;
  return data.user;
}

async function isAdmin(userId: string) {
  const { data } = await admin.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  return Boolean(data);
}

async function canExportDatabase(userId: string) {
  const [{ data: adminRole }, { data: gestorRole }] = await Promise.all([
    admin.rpc("has_role", { _user_id: userId, _role: "admin" }),
    admin.rpc("has_role", { _user_id: userId, _role: "gestor" }),
  ]);
  return Boolean(adminRole || gestorRole);
}

async function fetchAllRows(table: string) {
  const rows: unknown[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const to = from + pageSize - 1;
    const { data, error } = await admin.from(table).select("*").range(from, to);
    if (error) throw error;
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return rows;
}

async function exportTableGroup(group: string) {
  const names = TABLE_GROUPS[group];
  if (!names) throw new Error(`grupo desconhecido: ${group}`);
  const tables: Record<string, unknown> = {};
  const warnings: string[] = [];
  for (const table of names) {
    try {
      const rows = await fetchAllRows(table);
      tables[table] = { status: "ok", count: rows.length, rows };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      warnings.push(`${table}: ${message}`);
      tables[table] = { status: "error", error: message };
    }
  }
  return { group, generated_at: new Date().toISOString(), tables, warnings };
}

function summarizeTables(tables: Record<string, { status?: string; count?: number; error?: string }>) {
  const summary: Record<string, unknown> = {};
  for (const [name, table] of Object.entries(tables)) {
    summary[name] = table.status === "error"
      ? { status: "error", error: table.error ?? "falha" }
      : { status: "ok", count: table.count ?? 0 };
  }
  return summary;
}

async function listPage(bucket: string, prefix: string, limit: number, offset: number) {
  const { data, error } = await admin.storage.from(bucket).list(prefix, {
    limit,
    offset,
    sortBy: { column: "name", order: "asc" },
  });
  if (error) throw error;
  return data ?? [];
}

async function listBucket(bucket: string) {
  return listStorageTree((prefix, limit, offset) => listPage(bucket, prefix, limit, offset));
}

async function ensureBackupBucket() {
  const { data: buckets } = await admin.storage.listBuckets();
  if (!buckets?.some((bucket) => bucket.name === BACKUP_BUCKET)) {
    await admin.storage.createBucket(BACKUP_BUCKET, { public: false });
  }
}

async function uploadJson(path: string, payload: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const { error } = await admin.storage.from(BACKUP_BUCKET).upload(path, bytes, {
    contentType: "application/json",
    upsert: true,
  });
  if (error) throw error;
  return bytes.byteLength;
}

async function downloadJson(path: string) {
  const { data, error } = await admin.storage.from(BACKUP_BUCKET).download(path);
  if (error) throw error;
  return JSON.parse(await data.text());
}

function jobPath(jobId: string, leaf: string) {
  return `jobs/${jobId}/${leaf}`;
}

async function listedBuckets() {
  const { data: buckets } = await admin.storage.listBuckets();
  return (buckets ?? [])
    .map((bucket) => bucket.name)
    .filter((name) => isSafeBucket(name, blockedBuckets));
}

async function buildArtifact(input: {
  tables: Record<string, unknown>;
  storage: Record<string, unknown>;
  warnings: string[];
  appVersion: string;
  expectedGroups: string[];
  doneGroups: string[];
}) {
  const assessment = assessExport(input);
  const payload = {
    product: inventory.product,
    schema_version: SCHEMA_VERSION,
    app_version: input.appVersion,
    generated_at: new Date().toISOString(),
    complete: assessment.complete,
    file_content_included: false,
    restore_order: RESTORE_ORDER,
    excluded_tables: inventory.excluded,
    storage_excluded: inventory.storage_excluded,
    warnings: assessment.warnings,
    tables: input.tables,
    storage: input.storage,
  };
  const packed = await withChecksum(payload);
  return { ...packed, complete: assessment.complete, warnings: assessment.warnings };
}

async function storeLatest(artifact: Awaited<ReturnType<typeof buildArtifact>>) {
  await ensureBackupBucket();
  const { error } = await admin.storage.from(BACKUP_BUCKET).upload(BACKUP_OBJECT_PATH, artifact.bytes, {
    contentType: "application/json",
    upsert: true,
  });
  if (error) throw error;
  const meta = {
    updated_at: new Date().toISOString(),
    size_bytes: artifact.bytes.byteLength,
    checksum_sha256: artifact.checksum_sha256,
    schema_version: SCHEMA_VERSION,
    app_version: artifact.body.app_version,
    complete: artifact.complete,
    warnings: artifact.warnings,
  };
  await uploadJson(BACKUP_META_PATH, meta);
  return meta;
}

let cronBootstrapped = false;
async function ensureDailyCron() {
  if (cronBootstrapped || !CRON_SECRET) return;
  try {
    const functionUrl = `${SUPABASE_URL}/functions/v1/system-export`;
    const { error } = await admin.rpc("ensure_daily_backup_cron", {
      p_secret: CRON_SECRET,
      p_function_url: functionUrl,
      p_schedule: SCHEDULE,
    });
    if (!error) cronBootstrapped = true;
  } catch (_) {
    /* o agendamento é repetido no próximo pedido */
  }
}
ensureDailyCron();

async function readAppVersion(body: Record<string, unknown>) {
  const received = String(body.app_version ?? "");
  if (/^[0-9A-Za-z.+-]{1,40}$/.test(received)) return received;
  return APP_VERSION;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  await ensureDailyCron();

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  const action = String(body.action ?? "");

  if (action === "store-backup") {
    const provided = req.headers.get("x-cron-secret") ?? "";
    if (!CRON_SECRET || !(await secretsMatch(provided, CRON_SECRET))) {
      return json({ error: "forbidden" }, 403);
    }
    try {
      const tables: Record<string, unknown> = {};
      const warnings: string[] = [];
      const doneGroups: string[] = [];
      for (const group of GROUP_ORDER) {
        const exported = await exportTableGroup(group);
        Object.assign(tables, exported.tables);
        warnings.push(...exported.warnings);
        doneGroups.push(group);
      }
      const storage: Record<string, unknown> = {};
      for (const bucket of await listedBuckets()) {
        try {
          const listed = await listBucket(bucket);
          storage[bucket] = {
            status: listed.truncated ? "incomplete" : "ok",
            truncated: listed.truncated,
            entries: listed.entries,
            cursor: listed.cursor,
          };
          if (listed.truncated) warnings.push(`storage/${bucket}: listagem incompleta`);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          storage[bucket] = { status: "error", error: message };
          warnings.push(`storage/${bucket}: ${message}`);
        }
      }
      const artifact = await buildArtifact({
        tables,
        storage,
        warnings,
        appVersion: APP_VERSION,
        expectedGroups: GROUP_ORDER,
        doneGroups,
      });
      const meta = await storeLatest(artifact);
      return json({ ok: artifact.complete, complete: artifact.complete, ...meta });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : String(error) }, 500);
    }
  }

  const user = await getAuthUser(req);
  if (!user) return json({ error: "unauthenticated" }, 401);

  if (action === "export-manifest") {
    if (!(await canExportDatabase(user.id))) return json({ error: "forbidden" }, 403);
    return json({
      product: inventory.product,
      schema_version: SCHEMA_VERSION,
      app_version: APP_VERSION,
      file_content_included: false,
      schedule: SCHEDULE,
      schedule_label: SCHEDULE_LABEL,
      table_groups: GROUP_ORDER,
      table_groups_detail: TABLE_GROUPS,
      restore_order: RESTORE_ORDER,
      excluded_tables: inventory.excluded,
      storage_excluded: inventory.storage_excluded,
      storage_buckets: await listedBuckets(),
    });
  }

  if (action === "start-export-job") {
    if (!(await canExportDatabase(user.id))) return json({ error: "forbidden" }, 403);
    const jobId = crypto.randomUUID();
    await ensureBackupBucket();
    await uploadJson(jobPath(jobId, "status.json"), {
      id: jobId,
      state: "running",
      started_at: new Date().toISOString(),
      finished_at: null,
      groups_done: [],
      app_version: await readAppVersion(body),
      schema_version: SCHEMA_VERSION,
      complete: false,
    });
    return json({
      job_id: jobId,
      groups: GROUP_ORDER,
      buckets: await listedBuckets(),
      schema_version: SCHEMA_VERSION,
      schedule_label: SCHEDULE_LABEL,
    });
  }

  if (action === "export-job-group") {
    if (!(await canExportDatabase(user.id))) return json({ error: "forbidden" }, 403);
    const jobId = String(body.job_id ?? "");
    const group = String(body.group ?? "");
    if (!isJobId(jobId) || !GROUP_ORDER.includes(group)) return json({ error: "job ou grupo inválido" }, 400);
    try {
      const exported = await exportTableGroup(group);
      await uploadJson(jobPath(jobId, `groups/${group}.json`), exported);
      const status = await downloadJson(jobPath(jobId, "status.json"));
      const groupsDone = Array.isArray(status.groups_done) ? status.groups_done : [];
      if (!groupsDone.includes(group)) groupsDone.push(group);
      await uploadJson(jobPath(jobId, "status.json"), { ...status, groups_done: groupsDone });
      return json({
        group,
        warnings: exported.warnings,
        tables: summarizeTables(exported.tables as Record<string, { status?: string; count?: number; error?: string }>),
      });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : String(error) }, 500);
    }
  }

  if (action === "export-job-bucket") {
    if (!(await canExportDatabase(user.id))) return json({ error: "forbidden" }, 403);
    const jobId = String(body.job_id ?? "");
    const bucket = String(body.bucket ?? "");
    if (!isJobId(jobId) || !isSafeBucket(bucket, blockedBuckets)) {
      return json({ error: "job ou bucket inválido" }, 400);
    }
    try {
      const listed = await listBucket(bucket);
      const stored = {
        status: listed.truncated ? "incomplete" : "ok",
        truncated: listed.truncated,
        entries: listed.entries,
        cursor: listed.cursor,
      };
      await uploadJson(jobPath(jobId, `storage/${bucket}.json`), stored);
      const warnings = listed.truncated ? [`storage/${bucket}: listagem incompleta`] : [];
      return json({
        bucket,
        files: listed.entries.length,
        truncated: listed.truncated,
        warnings,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await uploadJson(jobPath(jobId, `storage/${bucket}.json`), { status: "error", error: message });
      return json({ bucket, files: 0, truncated: false, warnings: [`storage/${bucket}: ${message}`] });
    }
  }

  if (action === "finalize-export-job") {
    if (!(await canExportDatabase(user.id))) return json({ error: "forbidden" }, 403);
    const jobId = String(body.job_id ?? "");
    if (!isJobId(jobId)) return json({ error: "job inválido" }, 400);
    try {
      const status = await downloadJson(jobPath(jobId, "status.json"));
      const tables: Record<string, unknown> = {};
      const storage: Record<string, unknown> = {};
      const warnings: string[] = [];
      const doneGroups: string[] = [];
      for (const group of GROUP_ORDER) {
        try {
          const exported = await downloadJson(jobPath(jobId, `groups/${group}.json`));
          Object.assign(tables, exported.tables ?? {});
          warnings.push(...(exported.warnings ?? []));
          doneGroups.push(group);
        } catch (error) {
          warnings.push(`grupo ${group}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      const buckets = await listedBuckets();
      for (const bucket of buckets) {
        if (!isSafeBucket(bucket, blockedBuckets)) continue;
        try {
          storage[bucket] = await downloadJson(jobPath(jobId, `storage/${bucket}.json`));
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          storage[bucket] = { status: "error", error: message };
          warnings.push(`storage/${bucket}: ${message}`);
        }
      }
      const artifact = await buildArtifact({
        tables,
        storage,
        warnings,
        appVersion: String(status.app_version ?? APP_VERSION),
        expectedGroups: GROUP_ORDER,
        doneGroups,
      });
      const backupPath = jobPath(jobId, "backup.json");
      const { error: uploadError } = await admin.storage.from(BACKUP_BUCKET).upload(backupPath, artifact.bytes, {
        contentType: "application/json",
        upsert: true,
      });
      if (uploadError) throw uploadError;
      const filename = `planeja-backup-${artifact.body.generated_at.replace(/[:.]/g, "-")}.json`;
      const signed = await admin.storage.from(BACKUP_BUCKET).createSignedUrl(backupPath, SIGNED_URL_SECONDS, {
        download: filename,
      });
      if (signed.error || !signed.data?.signedUrl) throw signed.error ?? new Error("URL de download ausente");
      await uploadJson(jobPath(jobId, "status.json"), {
        ...status,
        state: artifact.complete ? "complete" : "incomplete",
        finished_at: new Date().toISOString(),
        groups_done: doneGroups,
        complete: artifact.complete,
        checksum_sha256: artifact.checksum_sha256,
        size_bytes: artifact.bytes.byteLength,
        warnings: artifact.warnings,
      });
      return json({
        ok: artifact.complete,
        complete: artifact.complete,
        filename,
        download_url: signed.data.signedUrl,
        checksum_sha256: artifact.checksum_sha256,
        size_bytes: artifact.bytes.byteLength,
        schema_version: SCHEMA_VERSION,
        app_version: artifact.body.app_version,
        generated_at: artifact.body.generated_at,
        warnings: artifact.warnings,
      });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : String(error) }, 500);
    }
  }

  if (action === "export-job-status") {
    if (!(await canExportDatabase(user.id))) return json({ error: "forbidden" }, 403);
    const jobId = String(body.job_id ?? "");
    if (!isJobId(jobId)) return json({ error: "job inválido" }, 400);
    try {
      const status = await downloadJson(jobPath(jobId, "status.json"));
      return json({
        id: status.id,
        state: status.state,
        complete: status.complete === true,
        groups_done: status.groups_done ?? [],
        warnings: status.warnings ?? [],
        checksum_sha256: status.checksum_sha256 ?? null,
        size_bytes: status.size_bytes ?? null,
        schema_version: status.schema_version ?? SCHEMA_VERSION,
        app_version: status.app_version ?? null,
        started_at: status.started_at ?? null,
        finished_at: status.finished_at ?? null,
      });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : String(error) }, 404);
    }
  }

  if (action === "export-table-group") {
    if (!(await canExportDatabase(user.id))) return json({ error: "forbidden" }, 403);
    const group = String(body.group ?? "");
    if (!GROUP_ORDER.includes(group)) return json({ error: "grupo inválido" }, 400);
    try {
      const exported = await exportTableGroup(group);
      return json({
        group: exported.group,
        generated_at: exported.generated_at,
        warnings: exported.warnings,
        tables: summarizeTables(exported.tables as Record<string, { status?: string; count?: number; error?: string }>),
      });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : String(error) }, 400);
    }
  }

  if (action === "list-storage-bucket") {
    if (!(await canExportDatabase(user.id))) return json({ error: "forbidden" }, 403);
    const bucket = String(body.bucket ?? "");
    if (!isSafeBucket(bucket, blockedBuckets)) return json({ error: "bucket inválido" }, 400);
    try {
      const listed = await listBucket(bucket);
      return json({
        bucket,
        entries: listed.entries,
        truncated: listed.truncated,
        cursor: listed.cursor,
      });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : String(error) }, 400);
    }
  }

  if (action === "download-storage-batch") {
    if (!(await canExportDatabase(user.id))) return json({ error: "forbidden" }, 403);
    const bucket = String(body.bucket ?? "");
    const paths = Array.isArray(body.paths) ? body.paths.map(String) : [];
    if (!isSafeBucket(bucket, blockedBuckets) || paths.length === 0) {
      return json({ error: "bucket e paths obrigatórios" }, 400);
    }
    if (paths.length > 25) return json({ error: "máximo 25 arquivos por lote" }, 400);
    const files = [];
    for (const path of paths) {
      if (path.startsWith("/") || path.includes("..") || path.includes("\\")) {
        files.push({ path, error: "caminho inválido" });
        continue;
      }
      const downloaded = await admin.storage.from(bucket).download(path);
      if (downloaded.error || !downloaded.data) {
        files.push({ path, error: downloaded.error?.message ?? "falha no download" });
        continue;
      }
      const buf = new Uint8Array(await downloaded.data.arrayBuffer());
      if (buf.byteLength > INLINE_FILE_BYTES) {
        files.push({ path, error: `arquivo de ${buf.byteLength} bytes acima do limite inline` });
        continue;
      }
      files.push({ path, size: buf.byteLength, content_base64: bytesToBase64(buf) });
    }
    return json({ bucket, files });
  }

  if (action === "database-export") {
    if (!(await canExportDatabase(user.id))) return json({ error: "forbidden" }, 403);
    return json({ error: "use start-export-job" }, 400);
  }

  if (action === "latest-backup-info") {
    if (!(await canExportDatabase(user.id))) return json({ error: "forbidden" }, 403);
    const { data, error } = await admin.storage.from(BACKUP_BUCKET).download(BACKUP_META_PATH);
    if (error) return json({ available: false });
    const meta = JSON.parse(await data.text());
    return json({
      available: true,
      updated_at: meta.updated_at ?? null,
      size_bytes: meta.size_bytes ?? null,
      checksum_sha256: meta.checksum_sha256 ?? null,
      schema_version: meta.schema_version ?? null,
      app_version: meta.app_version ?? null,
      complete: meta.complete === true,
      warnings: meta.warnings ?? [],
    });
  }

  if (action === "setup-daily-backup") {
    if (!(await isAdmin(user.id))) return json({ error: "forbidden" }, 403);
    if (!CRON_SECRET) return json({ error: "BACKUP_CRON_SECRET não configurado." }, 500);
    await ensureBackupBucket();
    const functionUrl = `${SUPABASE_URL}/functions/v1/system-export`;
    const { error } = await admin.rpc("ensure_daily_backup_cron", {
      p_secret: CRON_SECRET,
      p_function_url: functionUrl,
      p_schedule: SCHEDULE,
    });
    if (error) return json({ error: error.message }, 500);
    cronBootstrapped = true;
    return json({ ok: true, scheduled_at: SCHEDULE_LABEL, schedule: SCHEDULE });
  }

  return json({ error: "unknown action" }, 400);
});
