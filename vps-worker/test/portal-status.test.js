import { test } from "node:test";
import assert from "node:assert/strict";
import { readPortalStatus, resetPortalStatusCache } from "../src/portal-status.js";

test("worker vivo distingue portal fora, sessão ausente, expirada e ativa", async () => {
  resetPortalStatusCache();
  let reaches = 0;
  const down = await readPortalStatus({
    now: () => 1_000,
    loggedIn: () => false,
    reach: async () => {
      reaches += 1;
      return { reachable: false };
    },
    session: async () => "active",
  });
  assert.deepEqual(Object.keys(down).sort(), ["checked_at", "portal", "session", "worker"]);
  assert.equal(down.portal, "down");
  assert.equal(down.session, "unknown");
  assert.equal(JSON.stringify(down).includes("<"), false);

  resetPortalStatusCache();
  const absent = await readPortalStatus({
    now: () => 2_000,
    loggedIn: () => false,
    reach: async () => ({ reachable: true }),
    session: async () => {
      throw new Error("não devia consultar sessão");
    },
  });
  assert.equal(absent.portal, "up");
  assert.equal(absent.session, "absent");

  resetPortalStatusCache();
  const expired = await readPortalStatus({
    now: () => 3_000,
    loggedIn: () => true,
    reach: async () => ({ reachable: true }),
    session: async () => "expired",
  });
  assert.equal(expired.session, "expired");

  resetPortalStatusCache();
  let sessions = 0;
  const active = await readPortalStatus({
    now: () => 4_000,
    loggedIn: () => true,
    reach: async () => ({ reachable: true }),
    session: async () => {
      sessions += 1;
      return "active";
    },
  });
  const cached = await readPortalStatus({
    now: () => 4_000 + 10_000,
    loggedIn: () => true,
    reach: async () => {
      throw new Error("cache deveria evitar outra consulta");
    },
    session: async () => "expired",
  });
  assert.equal(active.session, "active");
  assert.equal(cached.session, "active");
  assert.equal(sessions, 1);
  assert.equal(reaches, 1);
});
