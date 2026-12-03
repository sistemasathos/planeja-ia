import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { fetchWorkerPortalStatus } from "@/lib/m2a/status";
import { supabase } from "@/integrations/supabase/client";

export type M2ALinkState =
  | "checking"
  | "worker_down"
  | "portal_down"
  | "session_expired"
  | "session_absent"
  | "session_unknown"
  | "ready";

type M2AConnectionContextValue = {
  status: M2ALinkState;
  connected: boolean;
  lastSeenAt: number | null;
  openHelp: () => void;
  ensureConnected: () => boolean;
};

const M2AConnectionContext = createContext<M2AConnectionContextValue | null>(null);

function toState(portal: "up" | "down", session: string): M2ALinkState {
  if (portal === "down") return "portal_down";
  if (session === "active") return "ready";
  if (session === "expired") return "session_expired";
  if (session === "absent") return "session_absent";
  return "session_unknown";
}

export function M2AConnectionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<M2ALinkState>("checking");
  const [lastSeenAt, setLastSeenAt] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function measure() {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        if (!cancelled) setStatus("checking");
        return;
      }
      try {
        const result = await fetchWorkerPortalStatus();
        if (cancelled) return;
        const next = toState(result.portal, result.session);
        setStatus(next);
        if (next === "ready") setLastSeenAt(result.checked_at);
      } catch {
        if (!cancelled) setStatus("worker_down");
      }
    }
    void measure();
    const timer = window.setInterval(() => void measure(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const value = useMemo<M2AConnectionContextValue>(() => {
    const connected = status === "ready" || status === "session_absent" || status === "session_expired" || status === "session_unknown";
    return {
      status,
      connected,
      lastSeenAt,
      openHelp: () => {},
      ensureConnected: () => connected,
    };
  }, [lastSeenAt, status]);

  return (
    <M2AConnectionContext.Provider value={value}>
      {children}
    </M2AConnectionContext.Provider>
  );
}

const VIEW: Record<M2ALinkState, { label: string; className: string }> = {
  checking: {
    label: "Verificando portal",
    className: "border-border bg-muted text-muted-foreground",
  },
  worker_down: {
    label: "Worker indisponível",
    className: "border-destructive/40 bg-destructive/10 text-destructive",
  },
  portal_down: {
    label: "Portal indisponível",
    className: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200",
  },
  session_expired: {
    label: "Sessão expirada",
    className: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200",
  },
  session_absent: {
    label: "Sem sessão no portal",
    className: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200",
  },
  session_unknown: {
    label: "Sessão não confirmada",
    className: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200",
  },
  ready: {
    label: "Portal acessível",
    className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
};

export function M2AConnectionIndicator() {
  const { status, lastSeenAt } = useM2AConnection();
  const view = VIEW[status];
  const title = lastSeenAt
    ? `${view.label}. Última sessão confirmada em ${new Date(lastSeenAt).toLocaleString("pt-BR")}.`
    : view.label;
  return (
    <span
      className={`inline-flex h-8 items-center rounded-md border px-2.5 text-xs font-medium ${view.className}`}
      title={title}
    >
      <span className="max-w-40 truncate">{view.label}</span>
    </span>
  );
}

export function useM2AConnection() {
  const context = useContext(M2AConnectionContext);
  if (!context) {
    throw new Error("useM2AConnection must be used within M2AConnectionProvider");
  }
  return context;
}
