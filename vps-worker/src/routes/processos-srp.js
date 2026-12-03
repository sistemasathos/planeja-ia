// Rota: criação de Processo Administrativo SRP no portal M2A.
// Resposta em SSE (Server-Sent Events) com progresso por fase.

import { orquestrarCriacaoProcesso } from "../m2a/orquestrador-processo-srp.js";
import { openIdempotency, remoteEffect, replaySse, settleIdempotency } from "../idempotency.js";

export async function processosSrpRoutes(app) {
  app.post("/processos/srp/criar", async (req, reply) => {
    const payload = req.body ?? {};
    if (
      !payload ||
      typeof payload !== "object" ||
      !payload.objeto ||
      !Array.isArray(payload.itens) ||
      payload.itens.length === 0 ||
      !Array.isArray(payload.secretariasParticipantes) ||
      !payload.gerenciadora_numero
    ) {
      return reply.code(400).send({
        error:
          "payload inválido (objeto, itens[], secretariasParticipantes[] e gerenciadora_numero obrigatórios)",
      });
    }

    const gate = await openIdempotency(req, reply);
    if (gate.mode === "handled") return;
    if (gate.mode === "replay") {
      replaySse(reply, gate.record);
      return;
    }

    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });

    const send = (event, data) => {
      try {
        reply.raw.write(`event: ${event}\n`);
        reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
      } catch {
        // socket already closed
      }
    };

    const onProgress = (evt) => {
      try {
        send("progress", evt);
      } catch (err) {
        app.log.warn({ err }, "Falha ao enviar SSE progress");
      }
    };

    const hb = setInterval(() => {
      try {
        reply.raw.write(`: heartbeat ${Date.now()}\n\n`);
      } catch {
        clearInterval(hb);
      }
    }, 15000);

    try {
      send("start", { mensagem: "Iniciando criação do processo SRP…" });
      const result = await orquestrarCriacaoProcesso(payload, onProgress);
      const data = { ok: true, ...result };
      await settleIdempotency(gate, { kind: "sse", event: "done", status: 200, data });
      send("done", data);
    } catch (err) {
      app.log.error({ err }, "Falha em orquestrarCriacaoProcesso");
      const data = {
        error: String(err?.message ?? err),
        processoId: err?.processoId,
        dfdId: err?.dfdId,
      };
      await settleIdempotency(
        gate,
        remoteEffect(data) ? { kind: "sse", event: "error", status: 200, data } : null,
      );
      send("error", data);
    } finally {
      clearInterval(hb);
      try {
        reply.raw.end();
      } catch {
        // already ended
      }
    }
  });
}
