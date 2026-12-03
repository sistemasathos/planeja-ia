import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { notify } from "@/lib/notify";
import { partirIds, payloadDeAuditoria } from "@/lib/audit-payload";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class AuditoriaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuditoriaError";
  }
}

type AuditInput = {
  action: string;
  entityType: string;
  entityId?: string | null;
  payload?: Record<string, unknown>;
};

export async function logAudit(opts: AuditInput): Promise<void> {
  const ids = idsDoPayload(opts.payload);
  if (ids && ids.length > 80) {
    const partes = partirIds(ids);
    for (let indice = 0; indice < partes.length; indice += 1) {
      await gravarEvento({
        ...opts,
        entityId: null,
        payload: {
          ...opts.payload,
          ids: partes[indice],
          parte: indice + 1,
          partes: partes.length,
        },
      });
    }
    return;
  }
  await gravarEvento(opts);
}

export async function logAuditOuAvisa(opts: AuditInput): Promise<boolean> {
  try {
    await logAudit(opts);
    return true;
  } catch (error) {
    if (error instanceof AuditoriaError) {
      notify.error("A operação foi concluída, mas a auditoria não foi gravada.", {
        description: error.message,
      });
      return false;
    }
    throw error;
  }
}

async function gravarEvento(opts: AuditInput): Promise<void> {
  const entityId = identificador(opts.entityId);
  const userAgent =
    typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 160) : null;
  const { error } = await supabase.rpc("registrar_auditoria", {
    p_action: opts.action,
    p_entity_type: opts.entityType,
    p_entity_id: entityId,
    p_payload: payloadDeAuditoria(opts.payload) as Json,
    p_user_agent: userAgent,
  });
  if (error) {
    console.error("Falha ao gravar auditoria:", error.message);
    throw new AuditoriaError(error.message);
  }
}

function identificador(valor: string | null | undefined): string | null {
  if (valor == null || valor === "") return null;
  if (!UUID.test(valor)) {
    throw new AuditoriaError("Identificador de auditoria inválido.");
  }
  return valor;
}

function idsDoPayload(payload: Record<string, unknown> | undefined): string[] | null {
  const ids = payload?.ids;
  if (!Array.isArray(ids)) return null;
  return ids.filter((id): id is string => typeof id === "string");
}
