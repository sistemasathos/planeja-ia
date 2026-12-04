// Download de documentos do portal M2A via VPS worker (sem extensão Chrome).
// Fluxo:
//   - 1 documento:   Browser → m2a-proxy → /documentos/baixar  (binário direto)
//   - N documentos:  Browser → m2a-proxy → /documentos/baixar/jobs  (jobId na hora)
//                    consulta /documentos/baixar/jobs/:jobId a cada 2s
//                    Browser → m2a-proxy → /documentos/baixar/arquivo/:jobId (ZIP pronto)

import { saveAs } from "file-saver";
import { supabase } from "@/integrations/supabase/client";
import type { M2ABulkDownloadDocumento, M2ABulkDownloadOptions } from "@/lib/m2a";

export interface DownloadProgress {
  status:
    | "iniciado"
    | "documento"
    | "compactando"
    | "preparado"
    | "concluido"
    | "erro";
  total: number;
  baixados: number;
  /** Posição do documento sendo processado (1..total). */
  index?: number;
  /** Nome do documento atual. */
  nome?: string;
  /** Estado granular durante "documento": baixando | ok | erro. */
  itemStatus?: "baixando" | "ok" | "erro";
  contratoId?: string | null;
  /** Texto descritivo pronto pra UI. */
  mensagem?: string;
  /** 0..100 estimado para a etapa atual (downloads concluídos / total). */
  percent?: number;
}

type WorkerDoc =
  | { source: "m2a"; id_m2a: string; nome: string; contrato_id?: string }
  | { source: "url"; url: string; nome: string };

function toWorkerDocs(documentos: M2ABulkDownloadDocumento[]): WorkerDoc[] {
  return documentos
    .map((d) => {
      if ("origem" in d && d.origem === "url") {
        return { source: "url" as const, url: d.url, nome: d.nome };
      }
      const id = String((d as { id_m2a?: string }).id_m2a ?? "").trim();
      if (!/^\d+$/.test(id)) return null;
      const contratoId = String(
        (d as { m2aContratoId?: string }).m2aContratoId ?? "",
      ).trim();
      return {
        source: "m2a" as const,
        id_m2a: id,
        nome: d.nome,
        ...(contratoId ? { contrato_id: contratoId } : {}),
      };
    })
    .filter((x): x is WorkerDoc => x !== null);
}

function filenameFromHeader(headerValue: string | null): string | null {
  if (!headerValue) return null;
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(headerValue);
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      return utf8[1];
    }
  }
  const m = /filename="?([^";]+)"?/i.exec(headerValue);
  return m ? m[1] : null;
}

async function callProxy(
  path: string,
  method: "GET" | "POST",
  body?: unknown,
): Promise<Response> {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) throw new Error("Sessão expirada. Faça login novamente.");

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
  const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

  const res = await fetch(`${supabaseUrl}/functions/v1/m2a-proxy`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
      apikey: anonKey,
    },
    body: JSON.stringify({ path, method, body }),
  });
  return res;
}

async function readErrorMessage(res: Response): Promise<string> {
  try {
    const data = await res.clone().json();
    if (data?.error) return String(data.error);
  } catch {
    /* body não é JSON — segue tentando texto puro */
  }
  try {
    const text = await res.clone().text();
    if (text) return text;
  } catch {
    /* sem body legível */
  }
  return `HTTP ${res.status}`;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function downloadM2ADocuments(
  documentos: M2ABulkDownloadDocumento[],
  opts?: M2ABulkDownloadOptions,
  onProgress?: (e: DownloadProgress) => void,
): Promise<void> {
  const workerDocs = toWorkerDocs(documentos);
  const total = workerDocs.length;
  if (!total) {
    onProgress?.({ status: "erro", total: 0, baixados: 0, mensagem: "Nenhum documento válido." });
    throw new Error("Nenhum documento válido para download.");
  }

  const archive = Boolean(opts?.archive) || workerDocs.length > 1;
  const filename =
    opts?.filename || (archive ? "documentos.zip" : workerDocs[0].nome);

  // ─── Caso simples: 1 arquivo só → download direto, sem SSE. ────────────────
  if (!archive) {
    onProgress?.({ status: "iniciado", total, baixados: 0 });
    try {
      const res = await callProxy("/documentos/baixar", "POST", {
        documentos: workerDocs,
        archive: false,
        filename,
      });
      if (!res.ok) throw new Error(await readErrorMessage(res));
      const blob = await res.blob();
      const headerName = filenameFromHeader(res.headers.get("Content-Disposition"));
      saveAs(blob, headerName || filename);
      onProgress?.({ status: "concluido", total, baixados: total, percent: 100 });
      return;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      onProgress?.({ status: "erro", total, baixados: 0, mensagem: message });
      throw err;
    }
  }

  // ─── Caso bulk: o worker segue sozinho e o navegador consulta o andamento. ─
  onProgress?.({
    status: "iniciado",
    total,
    baixados: 0,
    mensagem: `Iniciando download de ${total} documento(s)...`,
  });

  let baixados = 0;
  let finalFilename = filename;

  try {
    const startRes = await callProxy("/documentos/baixar/jobs", "POST", {
      documentos: workerDocs,
      filename,
    });
    if (!startRes.ok) throw new Error(await readErrorMessage(startRes));
    const started = (await startRes.json()) as { jobId?: string; filename?: string };
    const jobId = String(started.jobId ?? "");
    if (!jobId) throw new Error("Servidor não retornou jobId do ZIP.");
    if (started.filename) finalFilename = String(started.filename);

    let visto = "";
    while (true) {
      const statusRes = await callProxy(`/documentos/baixar/jobs/${jobId}`, "GET");
      if (!statusRes.ok) throw new Error(await readErrorMessage(statusRes));
      const data = (await statusRes.json()) as {
        status?: string;
        fase?: string;
        index?: number;
        nome?: string;
        itemStatus?: "baixando" | "ok" | "erro" | null;
        itemError?: string;
        ok?: number;
        error?: string;
      };
      baixados = Number(data.ok ?? baixados);
      const idx = Number(data.index ?? 0);
      const nome = String(data.nome ?? "");
      const marca = `${data.status}|${data.fase}|${idx}|${data.itemStatus}|${baixados}`;
      if (marca !== visto) {
        visto = marca;
        if (data.status === "erro") {
          throw new Error(data.error || "Falha ao preparar o ZIP.");
        }
        if (data.fase === "compactando") {
          onProgress?.({
            status: "compactando",
            total,
            baixados,
            percent: 92,
            mensagem: "Compactando arquivos em ZIP...",
          });
        } else if (data.itemStatus === "baixando") {
          onProgress?.({
            status: "documento",
            total,
            baixados,
            index: idx,
            nome,
            itemStatus: "baixando",
            percent: Math.round(((idx - 1) / Math.max(total, 1)) * 90),
            mensagem: `Baixando ${idx}/${total} — ${nome}`,
          });
        } else if (data.itemStatus === "ok") {
          onProgress?.({
            status: "documento",
            total,
            baixados,
            index: idx,
            nome,
            itemStatus: "ok",
            percent: Math.round((idx / Math.max(total, 1)) * 90),
            mensagem: `OK ${baixados}/${total} — ${nome}`,
          });
        } else if (data.itemStatus === "erro") {
          onProgress?.({
            status: "documento",
            total,
            baixados,
            index: idx,
            nome,
            itemStatus: "erro",
            percent: Math.round((idx / Math.max(total, 1)) * 90),
            mensagem: `Falha em "${nome}": ${data.itemError ?? "erro"}`,
          });
        }
      }
      if (data.status === "pronto") break;
      await sleep(2000);
    }

    onProgress?.({
      status: "preparado",
      total,
      baixados,
      percent: 96,
      mensagem: "ZIP pronto, baixando...",
    });

    const zipRes = await callProxy(`/documentos/baixar/arquivo/${jobId}`, "GET");
    if (!zipRes.ok) throw new Error(await readErrorMessage(zipRes));
    const blob = await zipRes.blob();
    const headerName = filenameFromHeader(zipRes.headers.get("Content-Disposition"));
    saveAs(blob, headerName || finalFilename);

    onProgress?.({
      status: "concluido",
      total,
      baixados: total,
      percent: 100,
      mensagem: `${total} documento(s) prontos.`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    onProgress?.({ status: "erro", total, baixados, mensagem: message });
    throw err;
  }
}
