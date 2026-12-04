import { FunctionsHttpError } from "@supabase/supabase-js";

export const MENSAGEM_ASSINATURA_WORKER =
  "A assinatura do worker não confere. O segredo do PC e o da função publicada estão diferentes, ou o PC ainda verifica a assinatura antiga.";

export function mensagemErroProxy(text: string): string {
  const raw = text.trim();
  if (!raw) return raw;
  if (raw === "bad_signature") return MENSAGEM_ASSINATURA_WORKER;
  if (raw.startsWith("{") || raw.startsWith("[")) {
    try {
      const parsed = JSON.parse(raw) as { error?: unknown };
      if (parsed?.error === "bad_signature") return MENSAGEM_ASSINATURA_WORKER;
    } catch {
      return raw;
    }
  }
  return raw;
}

export async function mensagemErroInvoke(error: unknown): Promise<string> {
  const fallback =
    error instanceof Error && error.message.trim()
      ? error.message
      : "Falha no m2a-proxy";
  if (error instanceof FunctionsHttpError) {
    try {
      const raw = await error.context.text();
      if (typeof raw === "string" && raw.trim()) return mensagemErroProxy(raw);
    } catch {
      /* corpo já lido */
    }
  }
  return mensagemErroProxy(fallback);
}
