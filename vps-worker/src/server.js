import { pathToFileURL } from "node:url";
import Fastify from "fastify";
import { config } from "./config.js";
import { hmacPreHandler } from "./auth.js";
import { numeracaoRoutes } from "./routes/numeracao.js";
import { processosRoutes } from "./routes/processos.js";
import { authRoutes } from "./routes/auth.js";
import { contratosRoutes } from "./routes/contratos.js";
import { documentosRoutes } from "./routes/documentos.js";
import { processosSrpRoutes } from "./routes/processos-srp.js";
import { processosComumRoutes } from "./routes/processos-comum.js";
import { atasRoutes } from "./routes/atas.js";
import { WORKER_BUILD } from "./build-info.js";

export async function createApp() {
  const app = Fastify({
    logger: { level: config.logLevel },
    bodyLimit: 4 * 1024 * 1024,
  });

  const registeredRoutes = [];
  app.addHook("onRoute", (route) => {
    const methods = Array.isArray(route.method) ? route.method : [route.method];
    for (const method of methods) registeredRoutes.push({ method, url: route.url });
  });
  app.decorate("registeredRoutes", registeredRoutes);

  app.get("/health", async () => ({
    ok: true,
    service: "planeja-m2a-worker",
    build: WORKER_BUILD,
    uptime_s: Math.round(process.uptime()),
  }));

  await app.register(async function privateApi(scope) {
    scope.addContentTypeParser(
      "application/json",
      { parseAs: "string" },
      (req, body, done) => {
        const raw = typeof body === "string" ? body : body.toString("utf8");
        req.rawBody = raw;
        if (!raw) {
          done(null, null);
          return;
        }
        try {
          done(null, JSON.parse(raw));
        } catch (err) {
          err.statusCode = 400;
          done(err);
        }
      },
    );
    scope.addHook("preHandler", hmacPreHandler);
    await scope.register(authRoutes);
    await scope.register(numeracaoRoutes);
    await scope.register(processosRoutes);
    await scope.register(contratosRoutes);
    await scope.register(documentosRoutes);
    await scope.register(processosSrpRoutes);
    await scope.register(processosComumRoutes);
    await scope.register(atasRoutes);
  });

  app.setErrorHandler((err, _req, reply) => {
    app.log.error(err);
    reply.code(err.statusCode ?? 500).send({
      error: err.message || "internal_error",
    });
  });

  return app;
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const app = await createApp();
  try {
    await app.listen({ port: config.port, host: config.host });
    console.log(
      `[worker] build=${WORKER_BUILD} revalidarSaldoEnvio=${process.env.M2A_REVALIDAR_SALDO === "1"}`,
    );
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

