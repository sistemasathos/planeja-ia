import { createFileRoute } from "@tanstack/react-router";
import { routeHead } from "@/lib/utils/route-head";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { supabase } from "@/integrations/supabase/client";
import { normalizeText } from "@/lib/utils/normalize";
import { logAuditOuAvisa } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { HandCoins, Search, Plus, Save, Trash2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/fornecedores")({
  component: Page,
  head: () =>
    routeHead({
      path: "/fornecedores",
      title: "Fornecedores",
      description:
        "Cadastro de fornecedores, com dados de contato e vínculos com atas e contratos.",
    }),
});

type FornecedorRow = {
  id?: string;
  fornecedor_nome: string;
  fornecedor_nome_norm: string;
  fornecedor_cnpj: string | null;
  preposto_nome: string;
  ativo: boolean;
};

function buildNomeNorm(value: string) {
  return normalizeText(value).replace(/\s+/g, "").trim();
}

function emptyRow(): FornecedorRow {
  return {
    fornecedor_nome: "",
    fornecedor_nome_norm: "",
    fornecedor_cnpj: null,
    preposto_nome: "",
    ativo: true,
  };
}

function Page() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<FornecedorRow>(emptyRow());
  const [deleting, setDeleting] = useState<FornecedorRow | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["fornecedores-prepostos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("fornecedores_prepostos")
        .select("id, fornecedor_nome, fornecedor_nome_norm, fornecedor_cnpj, preposto_nome, ativo")
        .order("fornecedor_nome");
      if (error) throw error;
      return data as FornecedorRow[];
    },
  });

  const filtered = useMemo(() => {
    const q = buildNomeNorm(search);
    if (!q) return rows;
    return rows.filter((row) =>
      buildNomeNorm(
        [row.fornecedor_nome, row.preposto_nome, row.fornecedor_cnpj]
          .filter(Boolean)
          .join(""),
      ).includes(q),
    );
  }, [rows, search]);

  async function saveCurrent() {
    const fornecedorNome = editing.fornecedor_nome.trim();
    const prepostoNome = editing.preposto_nome.trim();
    const fornecedorNomeNorm =
      buildNomeNorm(fornecedorNome) || editing.fornecedor_nome_norm;

    if (!fornecedorNome || !prepostoNome || !fornecedorNomeNorm) {
      return notify.error("Fornecedor e preposto são obrigatórios.");
    }

    const payload = {
      fornecedor_nome: fornecedorNome,
      fornecedor_nome_norm: fornecedorNomeNorm,
      fornecedor_cnpj: editing.fornecedor_cnpj?.trim() || null,
      preposto_nome: prepostoNome,
      ativo: editing.ativo,
    };

    const result = editing.id
      ? await supabase
          .from("fornecedores_prepostos")
          .update(payload)
          .eq("id", editing.id)
          .select("id")
          .single()
      : await supabase.from("fornecedores_prepostos").insert(payload).select("id").single();

    if (result.error) return notify.error(result.error.message);

    await logAuditOuAvisa({
      action: editing.id ? "update" : "insert",
      entityType: "fornecedor_preposto",
      entityId: result.data.id,
      payload: {
        fornecedor_nome: payload.fornecedor_nome,
        preposto_nome: payload.preposto_nome,
        ativo: payload.ativo,
      },
    });

    notify.success("Cadastro salvo.");
    setEditing(emptyRow());
    qc.invalidateQueries({ queryKey: ["fornecedores-prepostos"] });
  }

  async function removeRow(row: FornecedorRow) {
    if (!row.id) return;
    const { error } = await supabase
      .from("fornecedores_prepostos")
      .delete()
      .eq("id", row.id);
    if (error) return notify.error(error.message);

    await logAuditOuAvisa({
      action: "delete",
      entityType: "fornecedor_preposto",
      entityId: row.id,
      payload: {
        fornecedor_nome: row.fornecedor_nome,
        preposto_nome: row.preposto_nome,
      },
    });

    notify.success("Cadastro removido.");
    if (editing.id === row.id) setEditing(emptyRow());
    setDeleting(null);
    setSelected((current) => {
      const next = new Set(current);
      if (row.id) next.delete(row.id);
      return next;
    });
    qc.invalidateQueries({ queryKey: ["fornecedores-prepostos"] });
  }

  async function removeSelected() {
    const ids = Array.from(selected);
    if (ids.length === 0) return;
    const { data, error } = await supabase
      .from("fornecedores_prepostos")
      .delete()
      .in("id", ids)
      .select("id");
    if (error) return notify.error(error.message);
    const gravados = (data ?? []).map((row) => row.id);
    if (gravados.length === 0) return notify.error("Nenhum cadastro foi removido.");
    await logAuditOuAvisa({
      action: "delete",
      entityType: "fornecedor_preposto",
      payload: { ids: gravados },
    });
    notify.success(`${gravados.length} cadastro(s) removido(s).`);
    if (editing.id && selected.has(editing.id)) setEditing(emptyRow());
    setSelected(new Set());
    setBulkOpen(false);
    qc.invalidateQueries({ queryKey: ["fornecedores-prepostos"] });
  }

  const columns = useMemo<DataTableColumn<FornecedorRow>[]>(
    () => [
      {
        id: "fornecedor",
        header: "Fornecedor",
        sortable: true,
        sortAccessor: (r) => r.fornecedor_nome?.toLowerCase() ?? "",
        cell: (row) => (
          <div className="font-medium">
            <div className="truncate">{row.fornecedor_nome}</div>
            <div className="mt-0.5 truncate text-[11px] font-normal text-muted-foreground sm:hidden">
              {row.preposto_nome || "Sem preposto"}
            </div>
            <div className="mt-0.5 truncate text-[11px] font-normal text-muted-foreground md:hidden">
              {row.fornecedor_cnpj ?? "Sem CNPJ"}
            </div>
          </div>
        ),
      },
      {
        id: "preposto",
        header: "Preposto",
        responsive: "hidden sm:table-cell",
        sortable: true,
        sortAccessor: (r) => r.preposto_nome?.toLowerCase() ?? "",
        cell: (row) => row.preposto_nome,
      },
      {
        id: "cnpj",
        header: "CNPJ",
        responsive: "hidden md:table-cell",
        cell: (row) => row.fornecedor_cnpj ?? "—",
      },
    ],
    [],
  );

  return (
    <AppShell
      title="Fornecedores"
      subtitle="Cadastro de fornecedor e preposto padrão para geração automática"
      actions={
        selected.size > 0 ? (
          <Button size="sm" variant="destructive" onClick={() => setBulkOpen(true)}>
            <Trash2 className="size-4" /> Excluir ({selected.size})
          </Button>
        ) : null
      }
    >
      <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
        <Card className="border-border/60">
          <CardHeader className="pb-3">
            <CardTitle>{editing.id ? "Editar vínculo" : "Novo vínculo"}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label>Fornecedor *</Label>
              <Input
                value={editing.fornecedor_nome}
                onChange={(event) =>
                  setEditing((current) => ({
                    ...current,
                    fornecedor_nome: event.target.value,
                    fornecedor_nome_norm: buildNomeNorm(event.target.value),
                  }))
                }
                placeholder="FORTAL COMERCIO LTDA EPP"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Preposto *</Label>
              <Input
                value={editing.preposto_nome}
                onChange={(event) =>
                  setEditing((current) => ({
                    ...current,
                    preposto_nome: event.target.value,
                  }))
                }
                placeholder="NOME DA PESSOA FÍSICA"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>CNPJ (opcional)</Label>
              <Input
                value={editing.fornecedor_cnpj ?? ""}
                onChange={(event) =>
                  setEditing((current) => ({
                    ...current,
                    fornecedor_cnpj: event.target.value,
                  }))
                }
                placeholder="00.000.000/0001-00"
              />
            </div>
            <div className="flex gap-2 pt-1">
              <Button className="flex-1" onClick={saveCurrent}>
                {editing.id ? (
                  <>
                    <Save className="size-4" /> Salvar
                  </>
                ) : (
                  <>
                    <Plus className="size-4" /> Adicionar
                  </>
                )}
              </Button>
              {editing.id && (
                <Button
                  variant="outline"
                  onClick={() => setEditing(emptyRow())}
                  className="px-4"
                >
                  Limpar
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="overflow-hidden border-border/60">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Search className="size-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="h-9"
                placeholder="Buscar fornecedor, preposto ou CNPJ..."
              />
            </div>
          </CardHeader>
          <CardContent className="p-0 pb-3">
            <DataTable<FornecedorRow>
              data={filtered}
              columns={columns}
              isLoading={isLoading}
              getRowId={(row, i) => row.id ?? `row-${i}`}
              selection={{
                selected,
                onChange: setSelected,
                getRowAriaLabel: (row) => `Selecionar ${row.fornecedor_nome}`,
              }}
              rowActions={(row) => (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="shrink-0"
                    onClick={() => setEditing(row)}
                  >
                    Editar
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="shrink-0 text-destructive hover:text-destructive"
                    onClick={() => setDeleting(row)}
                    aria-label="Excluir"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </>
              )}
              pagination={{ pageSize: 25 }}
              emptyState={
                <EmptyState
                  icon={HandCoins}
                  title="Nenhum fornecedor encontrado"
                  description="Ajuste a busca ou cadastre um novo fornecedor e preposto."
                />
              }
            />
          </CardContent>
        </Card>
      </div>

      <AlertDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir fornecedor?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.fornecedor_nome} será removido da lista de prepostos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleting && removeRow(deleting)}>
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Excluir fornecedores selecionados?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {selected.size} cadastro(s) serão removidos da lista de prepostos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={removeSelected}>
              Excluir selecionados
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
