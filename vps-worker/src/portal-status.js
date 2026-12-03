const CACHE_MS = 30_000;

let cache = null;
let inflight = null;

export function resetPortalStatusCache() {
  cache = null;
  inflight = null;
}

function view(status) {
  return {
    worker: "up",
    portal: status.portal,
    session: status.session,
    checked_at: status.checked_at,
  };
}

export async function readPortalStatus(deps) {
  const now = deps.now?.() ?? Date.now();
  if (cache && now - cache.checked_at < CACHE_MS) return view(cache);
  if (inflight) return inflight;
  inflight = measure(deps, now).finally(() => {
    inflight = null;
  });
  return inflight;
}

async function measure(deps, now) {
  let portal = "down";
  try {
    const reached = await deps.reach();
    portal = reached?.reachable ? "up" : "down";
  } catch {
    portal = "down";
  }

  let session = "unknown";
  if (portal === "up") {
    if (!deps.loggedIn()) session = "absent";
    else {
      try {
        const value = await deps.session();
        session = value === "expired" || value === "unknown" ? value : "active";
      } catch {
        session = "unknown";
      }
    }
  }

  cache = { portal, session, checked_at: now };
  return view(cache);
}
