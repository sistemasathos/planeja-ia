// Rotas de consulta e ajuste de atas de registro de preço.
import {
  listarParticipantesAta,
  garantirParticipantes,
} from "../m2a/atas-participantes.js";
import { cotaParticipantesAta } from "../m2a/atas-participantes-itens.js";
import { consumoDaAta } from "../m2a/atas-consumo.js";
import {
  saldosPorSecretaria,
  invalidateSaldoAtaCache,
} from "../m2a/atas-saldos-por-secretaria.js";
import { openIdempotency, settleIdempotency } from "../idempotency.js";

function validarAtaId(ataId, reply) {
  if (!/^\d+$/.test(String(ataId))) {
    reply.code(400).send({ error: "ataId inválido" });
    return false;
  }
  return true;
}

export async function atasRoutes(app) {
  // GET /atas/:ataId/participantes — status (incluído sim/não) dos participantes.
  app.get("/atas/:ataId/participantes", async (req, reply) => {
    const { ataId } = req.params;
    if (!validarAtaId(ataId, reply)) return;
    try {
      const participantes = await listarParticipantesAta(ataId);
      return { ataId, participantes };
    } catch (err) {
      return reply.code(500).send({ error: err.message });
    }
  });

  // GET /atas/:ataId/participantes-itens — cota alocada por secretaria+item.
  app.get("/atas/:ataId/participantes-itens", async (req, reply) => {
    const { ataId } = req.params;
    if (!validarAtaId(ataId, reply)) return;
    try {
      return await cotaParticipantesAta(ataId);
    } catch (err) {
      return reply.code(500).send({ error: err.message });
    }
  });

  // GET /atas/:ataId/consumo — soma de quantidades contratadas por (secretaria, item).
  app.get("/atas/:ataId/consumo", async (req, reply) => {
    const { ataId } = req.params;
    if (!validarAtaId(ataId, reply)) return;
    try {
      const processoId = req.query?.processo_id ?? req.query?.m2a_processo_id ?? null;
      return await consumoDaAta(ataId, { processoId });
    } catch (err) {
      return reply.code(500).send({ error: err.message });
    }
  });

  // GET /atas/:ataId/saldos-por-secretaria?refresh=1 — cota − consumo.
  app.get("/atas/:ataId/saldos-por-secretaria", async (req, reply) => {
    const { ataId } = req.params;
    if (!validarAtaId(ataId, reply)) return;
    const forceRefresh = String(req.query?.refresh ?? "") === "1";
    const processoId = req.query?.processo_id ?? req.query?.m2a_processo_id ?? null;
    try {
      return await saldosPorSecretaria(ataId, { forceRefresh, processoId, origem: "rota /atas/saldos-por-secretaria" });
    } catch (err) {
      return reply.code(500).send({ error: err.message });
    }
  });

  // POST /atas/:ataId/participantes/garantir
  app.post("/atas/:ataId/participantes/garantir", async (req, reply) => {
    const { ataId } = req.params;
    if (!validarAtaId(ataId, reply)) return;
    const { data, alvos, ugsDisponiveis } = req.body || {};
    if (!data || !Array.isArray(alvos) || alvos.length === 0) {
      return reply.code(400).send({ error: "data e alvos[] obrigatórios" });
    }
    const gate = await openIdempotency(req, reply);
    if (gate.mode === "handled") return;
    if (gate.mode === "replay") {
      return reply.code(gate.record.status || 200).send({ ...(gate.record.data ?? {}), replayed: true });
    }
    try {
      const result = await garantirParticipantes({
        ataId,
        data,
        alvos,
        ugsDisponiveis: ugsDisponiveis || [],
      });
      invalidateSaldoAtaCache(ataId);
      await settleIdempotency(gate, { kind: "json", status: 200, data: result });
      return result;
    } catch (err) {
      await settleIdempotency(gate, null);
      return reply.code(500).send({ error: err.message });
    }
  });
}
