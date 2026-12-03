// Rota: criação de Processo Administrativo COMUM (não-SRP) no portal M2A.
// SSE — espelha processos-srp.js. Suporta cancelamento via desconexão do
// cliente (AbortController do socket).

import { orquestrarCriacaoProcessoComum } from "../m2a/orquestrador-processo-comum.js";
import { openIdempotency, remoteEffect, replaySse, settleIdempotency } from "../idempotency.js";

export async function processosComumRoutes(app) {
  app.post("/processos/comum/criar", async (req, reply) => {
    const payload = req.body ?? {};
    if (
      !payload ||
      typeof payload !== "object" ||
      !payload.objeto ||
      !Array.isArray(payload.itens) ||
      payload.itens.length === 0 ||
      !Array.isArray(payload.secretariasParticipantes) ||
      !payload.secretariasParticipantes.length
    ) {
      return reply.code(400).send({
        error:
          "payload inválido (objeto, itens[] e secretariasParticipantes[] obrigatórios)",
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

    // AbortController acionado se o cliente fechar a conexão.
    // IMPORTANTE: escutar em reply.raw (ServerResponse), não em req.raw
    // (IncomingMessage). Em Node moderno, IncomingMessage emite 'close' assim
    // que o corpo da requisição termina de ser lido, mesmo com a conexão
    // ainda aberta — isso fazia o worker abortar logo no início. Só
    // consideramos desconexão real quando a resposta fecha sem ter sido
    // encerrada pelo próprio handler (writableEnded === false).
    const abortCtrl = new AbortController();
    const onClose = () => {
      if (reply.raw.writableEnded) return;
      app.log.warn("Cliente desconectou — cancelando processo comum.");
      abortCtrl.abort();
    };
    reply.raw.on("close", onClose);

    const onProgress = (evt) => {
      try {
        send("progress", evt);
      } catch (err) {
        app.log.warn({ err }, "Falha ao enviar SSE progress (comum)");
      }
    };

    // Heartbeat para impedir buffering e detectar quebra de conexão.
    const hb = setInterval(() => {
      try {
        reply.raw.write(`: heartbeat ${Date.now()}\n\n`);
      } catch {
        clearInterval(hb);
      }
    }, 15000);

    try {
      send("start", { mensagem: "Iniciando criação do processo comum…" });
      const result = await orquestrarCriacaoProcessoComum(
        payload,
        onProgress,
        abortCtrl.signal,
      );
      const data = { ok: true, ...result };
      await settleIdempotency(gate, { kind: "sse", event: "done", status: 200, data });
      send("done", data);
    } catch (err) {
      if (err?.code === "ABORTED" || abortCtrl.signal.aborted) {
        const data = {
          mensagem: "Operação cancelada pelo usuário.",
          processoId: err?.processoId,
          dfdId: err?.dfdId,
        };
        await settleIdempotency(
          gate,
          remoteEffect(data) ? { kind: "sse", event: "cancelled", status: 200, data } : null,
        );
        send("cancelled", data);
      } else {
        app.log.error({ err }, "Falha em orquestrarCriacaoProcessoComum");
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
      }
    } finally {
      clearInterval(hb);
      reply.raw.off("close", onClose);
      try {
        reply.raw.end();
      } catch {
        // already ended
      }
    }
  });
}
