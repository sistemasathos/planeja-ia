import { createFileRoute, redirect } from "@tanstack/react-router";
import { routeHead } from "@/lib/utils/route-head";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { ScrollText } from "lucide-react";
import { formatDateTimeBR } from "@/lib/format-date";

export const Route = createFileRoute("/_authenticated/logs")({
  beforeLoad: async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      throw redirect({ to: "/login", search: { redirect: "/logs" } });
    }
    const { data } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id);
    const roles = (data ?? []).map((r) => String(r.role));
    if (!roles.includes("admin") && !roles.includes("gestor")) {
      throw redirect({ to: "/dashboard" });
    }
  },
  component: Page,
  head: () =>
    routeHead({
      path: "/logs",
      title: "Auditoria",
      description:
        "Logs de auditoria e operações realizadas pelos usuários no Planeja IA.",
      noindex: true,
    }),
});

type AuditRow = {
  id: string;
  created_at: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  request_payload: unknown;
  profiles: { nome: string } | { nome: string }[] | null;
};

function nomeDoAtor(row: AuditRow): string {
  const perfil = row.profiles;
  if (!perfil) return "—";
  const nome = Array.isArray(perfil) ? perfil[0]?.nome : perfil.nome;
  return nome || "—";
}

function Page() {
  const { data, isLoading } = useQuery({
    queryKey: ["audit"],
    queryFn: async () =>
      ((
        await supabase
          .from("audit_logs")
          .select("id, created_at, action, entity_type, entity_id, request_payload, profiles!audit_logs_actor_id_fkey(nome)")
          .order("created_at", { ascending: false })
          .limit(200)
      ).data ?? []) as unknown as AuditRow[],
  });

  const columns: DataTableColumn<AuditRow>[] = [
    {
      id: "quando",
      header: "Quando",
      width: "w-44",
      sortable: true,
      sortAccessor: (r) => new Date(r.created_at).getTime(),
      cell: (r) => (
        <span className="text-xs text-muted-foreground">
          {formatDateTimeBR(r.created_at)}
        </span>
      ),
    },
    {
      id: "autor",
      header: "Autor",
      width: "w-40",
      sortable: true,
      sortAccessor: (r) => nomeDoAtor(r),
      cell: (r) => <span className="text-xs">{nomeDoAtor(r)}</span>,
    },
    {
      id: "acao",
      header: "Ação",
      width: "w-40",
      sortable: true,
      sortAccessor: (r) => r.action,
      cell: (r) => (
        <Badge variant="secondary" className="font-mono text-[10px]">
          {r.action}
        </Badge>
      ),
    },
    {
      id: "entidade",
      header: "Entidade",
      width: "w-32",
      sortable: true,
      sortAccessor: (r) => r.entity_type,
      cell: (r) => <span className="text-xs">{r.entity_type}</span>,
    },
    {
      id: "payload",
      header: "Payload",
      cell: (r) => (
        <span className="block max-w-xl truncate font-mono text-[11px] text-muted-foreground">
          {JSON.stringify(r.request_payload)}
        </span>
      ),
    },
  ];

  return (
    <AppShell
      title="Auditoria"
      subtitle="As 200 ações mais recentes. Gestores e administradores. A lista não é o histórico completo."
    >
      <DataTable<AuditRow>
        data={data ?? []}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        pagination={{ pageSize: 50 }}
        emptyState={
          <EmptyState
            icon={ScrollText}
            title="Sem registros de auditoria"
            description="As ações sensíveis realizadas no sistema aparecerão aqui."
          />
        }
      />
    </AppShell>
  );
}
