import { supabase } from "@/integrations/supabase/client";
import { logAuditOuAvisa } from "@/lib/audit";
import { describeCron } from "../../supabase/functions/system-export/backup-lib.js";
import inventory from "../../supabase/functions/system-export/inventory.json";

export const BACKUP_SCHEDULE_LABEL = describeCron(inventory.cron.expression);

type TableSummary = { status?: string; count?: number; error?: string };

type StartJobResponse = {
  job_id: string;
  groups: string[];
  buckets: string[];
  schema_version: string;
  schedule_label: string;
};

type GroupStepResponse = {
  group: string;
  warnings?: string[];
  tables: Record<string, TableSummary>;
};

type BucketStepResponse = {
  bucket: string;
  files: number;
  truncated: boolean;
  warnings?: string[];
};

type FinalizeResponse = {
  ok: boolean;
  complete: boolean;
  filename: string;
  download_url: string;
  checksum_sha256: string;
  size_bytes: number;
  schema_version: string;
  app_version: string;
  generated_at: string;
  warnings: string[];
};

export type ExportResult = {
  filename: string;
  databaseIncluded: boolean;
  warnings: string[];
  incomplete: boolean;
  checksum: string;
  sizeBytes: number;
  schemaVersion: string;
  appVersion: string;
  generatedAt: string;
};

async function invoke<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>("system-export", { body });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("resposta vazia da função");
  if (typeof data === "object" && data && "error" in data && typeof data.error === "string") {
    throw new Error(data.error);
  }
  return data;
}

export async function setupDailyBackup() {
  return invoke<{ ok?: boolean; scheduled_at?: string; schedule?: string }>({
    action: "setup-daily-backup",
  });
}

function downloadArtifact(url: string, filename: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  link.target = "_blank";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export type ExportProgress = (step: string, current: number, total: number) => void;

export async function exportFullSystem(onProgress?: ExportProgress): Promise<ExportResult> {
  onProgress?.("Preparando exportação", 0, 1);
  const started = await invoke<StartJobResponse>({
    action: "start-export-job",
    app_version: __APP_VERSION__,
  });
  const warnings: string[] = [];
  const totalSteps = started.groups.length + started.buckets.length + 1;
  let step = 0;

  for (const group of started.groups) {
    step += 1;
    onProgress?.(`Exportando tabelas: ${group}`, step, totalSteps);
    try {
      const response = await invoke<GroupStepResponse>({
        action: "export-job-group",
        job_id: started.job_id,
        group,
      });
      warnings.push(...(response.warnings ?? []));
    } catch (error) {
      warnings.push(`grupo ${group}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  for (const bucket of started.buckets) {
    step += 1;
    onProgress?.(`Indexando storage: ${bucket}`, step, totalSteps);
    try {
      const response = await invoke<BucketStepResponse>({
        action: "export-job-bucket",
        job_id: started.job_id,
        bucket,
      });
      warnings.push(...(response.warnings ?? []));
    } catch (error) {
      warnings.push(`storage/${bucket}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  step += 1;
  onProgress?.("Gravando artefato", step, totalSteps);
  const finished = await invoke<FinalizeResponse>({
    action: "finalize-export-job",
    job_id: started.job_id,
    buckets: started.buckets,
  });
  if (finished.download_url) downloadArtifact(finished.download_url, finished.filename);

  await logAuditOuAvisa({
    action: "system_admin_export",
    entityType: "system",
    payload: {
      job_id: started.job_id,
      table_groups: started.groups,
      storage_buckets: started.buckets,
      complete: finished.complete,
      warnings: finished.warnings.length,
      checksum_sha256: finished.checksum_sha256,
      size_bytes: finished.size_bytes,
      schema_version: finished.schema_version,
    },
  });

  return {
    filename: finished.filename,
    databaseIncluded: true,
    warnings: finished.warnings,
    incomplete: !finished.complete,
    checksum: finished.checksum_sha256,
    sizeBytes: finished.size_bytes,
    schemaVersion: finished.schema_version,
    appVersion: finished.app_version,
    generatedAt: finished.generated_at,
  };
}
