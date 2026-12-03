const CHAVE_SENSIVEL =
  /(^|_)(cpf|cnpj|email|e_mail|telefone|celular|endereco|senha|password|token|secret|authorization|cookie|api_key)($|_)/i;
const CHAVE_RESERVADA = new Set(["actor_id", "created_at", "ip_address", "user_agent"]);

const PROFUNDIDADE_MAXIMA = 6;
const TAMANHO_MAXIMO = 24000;
export const IDS_POR_EVENTO = 80;

export function redigirAuditoria(valor: unknown, profundidade = 0): unknown {
  if (profundidade > PROFUNDIDADE_MAXIMA) return null;
  if (Array.isArray(valor)) {
    return valor.map((item) => redigirAuditoria(item, profundidade + 1));
  }
  if (!valor || typeof valor !== "object") return valor;

  const saida: Record<string, unknown> = {};
  for (const [chave, item] of Object.entries(valor)) {
    if (CHAVE_RESERVADA.has(chave.toLowerCase()) || CHAVE_SENSIVEL.test(chave)) continue;
    saida[chave] = redigirAuditoria(item, profundidade + 1);
  }
  return saida;
}

export function payloadDeAuditoria(
  payload: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const redigido = redigirAuditoria(payload ?? {});
  if (!redigido || typeof redigido !== "object" || Array.isArray(redigido)) return {};
  const objeto = redigido as Record<string, unknown>;
  const texto = JSON.stringify(objeto);
  if (texto.length <= TAMANHO_MAXIMO) return objeto;
  return {
    omitido: "payload acima de 24000 caracteres",
    chaves: Object.keys(payload ?? {}),
  };
}

export function partirIds(ids: readonly string[]): string[][] {
  const partes: string[][] = [];
  for (let i = 0; i < ids.length; i += IDS_POR_EVENTO) {
    partes.push(ids.slice(i, i + IDS_POR_EVENTO));
  }
  return partes;
}
