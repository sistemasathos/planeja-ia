import { supabase } from "@/integrations/supabase/client";
import { mensagemErroInvoke, mensagemErroProxy } from "./proxy-error";

export type WorkerPortalStatus = {
  worker: "up";
  portal: "up" | "down";
  session: "active" | "absent" | "expired" | "unknown";
  checked_at: number;
};

export async function fetchWorkerPortalStatus(): Promise<WorkerPortalStatus> {
  const { data, error } = await supabase.functions.invoke("m2a-proxy", {
    body: { path: "/auth/status", method: "GET" },
  });
  if (error) throw new Error(await mensagemErroInvoke(error));
  if (!data || typeof data !== "object") throw new Error("Resposta inválida");
  const body = data as Partial<WorkerPortalStatus> & { error?: string };
  if (body.error) throw new Error(mensagemErroProxy(body.error));
  if (body.worker !== "up" || (body.portal !== "up" && body.portal !== "down")) {
    throw new Error("Resposta inválida");
  }
  if (!["active", "absent", "expired", "unknown"].includes(String(body.session))) {
    throw new Error("Resposta inválida");
  }
  return {
    worker: "up",
    portal: body.portal,
    session: body.session as WorkerPortalStatus["session"],
    checked_at: Number(body.checked_at) || Date.now(),
  };
}
