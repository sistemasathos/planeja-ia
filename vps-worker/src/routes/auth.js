import http from "node:http";
import https from "node:https";
import { config } from "../config.js";
import { m2a } from "../m2a-client.js";
import { readPortalStatus } from "../portal-status.js";

function probePortal() {
  return new Promise((resolve) => {
    let parsed;
    try {
      parsed = new URL(config.m2a.baseUrl);
    } catch {
      resolve({ reachable: false });
      return;
    }
    const transport = parsed.protocol === "https:" ? https : http;
    const req = transport.request({
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: parsed.port || undefined,
      path: `${parsed.pathname || "/"}${parsed.search}`,
      method: "GET",
      timeout: 3_000,
      headers: { accept: "*/*" },
    }, (res) => {
      res.resume();
      resolve({ reachable: true });
    });
    req.on("timeout", () => {
      req.destroy();
      resolve({ reachable: false });
    });
    req.on("error", () => resolve({ reachable: false }));
    req.end();
  });
}

async function probeSession() {
  const result = await m2a._raw("GET", "/", { timeout: 3_000, maxRedirects: 2 });
  const finalUrl = String(result.finalUrl || "");
  if (!finalUrl) return "unknown";
  return /(?:\/login\/|\/usuario\/login\/)/i.test(finalUrl) ? "expired" : "active";
}

export async function authRoutes(app) {
  app.post("/auth/refresh", async () => {
    m2a.loggedIn = false;
    await m2a.login();
    return { ok: true, ...m2a.status() };
  });

  app.get("/auth/status", async () => readPortalStatus({
    loggedIn: () => m2a.loggedIn,
    reach: probePortal,
    session: probeSession,
  }));
}
