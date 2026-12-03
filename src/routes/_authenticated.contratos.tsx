import {
 createFileRoute,
 Link,
 Outlet,
 useNavigate,
 useRouterState,
} from"@tanstack/react-router";
import { routeHead } from"@/lib/utils/route-head";
import { useQuery, useQueryClient } from"@tanstack/react-query";
import { useEffect, useMemo, useState } from"react";
import { useForm } from"react-hook-form";
import { z } from"zod";
import { zodResolver } from"@hookform/resolvers/zod";
import { AppShell } from"@/components/layout/AppShell";
import { WorkflowGuide } from"@/components/layout/WorkflowGuide";
import { EmptyState } from"@/components/layout/EmptyState";
import { useProgress } from"@/contexts/ProgressContext";
import { supabase } from"@/integrations/supabase/client";
import { Button } from"@/components/ui/button";
import { Input } from"@/components/ui/input";
import { Label } from"@/components/ui/label";
import { Textarea } from"@/components/ui/textarea";
import { Card } from"@/components/ui/card";
import {
 Table,
 TableBody,
 TableCell,
 TableFooter,
 TableHead,
 TableHeader,
 TableRow,
} from"@/components/ui/table";
import { TablePagination } from"@/components/ui/table-pagination";
import {
 Dialog,
 DialogContent,
 DialogHeader,
 DialogTitle,
 DialogFooter,
} from"@/components/ui/dialog";
import {
 Select,
 SelectContent,
 SelectItem,
 SelectTrigger,
 SelectValue,
} from"@/components/ui/select";
import { Switch } from"@/components/ui/switch";
import { Badge } from"@/components/ui/badge";
import {
 DropdownMenu,
 DropdownMenuContent,
 DropdownMenuItem,
 DropdownMenuTrigger,
} from"@/components/ui/dropdown-menu";
import { Checkbox } from"@/components/ui/checkbox";
import {
 AlertDialog,
 AlertDialogAction,
 AlertDialogCancel,
 AlertDialogContent,
 AlertDialogDescription,
 AlertDialogFooter,
 AlertDialogHeader,
 AlertDialogTitle,
} from"@/components/ui/alert-dialog";
 import {
 Plus,
 Search,
 Download,
 MoreHorizontal,
 MoreVertical,
 ExternalLink,
 FileSignature,
 FileText,
 FileUp,
 Send,
 Trash2,
 X,
 Pencil,
 CheckCircle2,
 Circle,
  Printer,
  Megaphone,
  FileArchive,
  Ban,
} from"lucide-react";
import { notify } from"@/lib/notify";
import { logAuditOuAvisa } from"@/lib/audit";
import { normalizeContratoBase } from"@/lib/utils/normalize";
import { getNextContratoNumbers } from"@/lib/contrato-numbering";
import { downloadCSV } from"@/lib/export";
import { Skeleton } from"@/components/ui/skeleton";
import {
 type M2ADocumentoGerado,
} from"@/lib/m2a";
import { downloadM2ADocuments } from"@/lib/m2a";
import { ContractReportGenerator } from"@/components/contratos/ContractReportGenerator";
import { PautaConsolidadaExporter } from"@/components/contratos/PautaConsolidadaExporter";
import { DocumentSelectorDialog, type DocumentTypeOption, M2A_DOC_TYPES } from "@/components/contratos/DocumentSelectorDialog";
import { formatDateBR } from "@/lib/format-date";
import { fetchPage } from "@/lib/supabase-page";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { formatBRL } from "@/lib/utils/normalize";
import {
  CAMPOS_EDICAO_LOTE,
  STATUS_ENVIO_LOTE,
  useLoteContratos,
  type CampoEdicaoLote,
  type StatusEnvioLote,
} from "@/features/contratos/useLoteContratos";
import { agruparSecretarias, mesclarFiltroPorNome } from "@/features/perfil/lib";

export const Route = createFileRoute("/_authenticated/contratos")({
 component: Page,
 head: () =>
 routeHead({
 path:"/contratos",
 title:"Contratos",
 description:"Gerencie contratos públicos, fiscais, prepostos e documentos vinculados ao planejamento.",
 }),
});

const BRL = { format: formatBRL };

const STATUS = ["ativo","encerrado","cancelado","rascunho"] as const;
const M2A_STATUS = ["pendente","processando","sucesso","enviado","erro",
] as const;
const DOCUMENTOS_DOWNLOAD_POSICOES = new Set([4, 5]);

const ENVIO_STATUS_LABELS: Record<string, string> = {
 pendente:"Pendente",
 processando:"Processando",
 sucesso:"Sucesso",
 enviado:"Enviado",
 erro:"Erro",
};

const schema = z.object({
 secretariaId: z.string().uuid("Selecione a secretaria"),
 gerarAutomatico: z.boolean().default(true),
 numeroProcessoBase: z.string().trim().max(20).optional().or(z.literal("")),
 numeroContrato: z.string().trim().max(50).optional().or(z.literal("")),
 preposto: z.string().trim().min(2).max(150),
 objeto: z.string().trim().min(3).max(2000),
 data: z.string().optional().or(z.literal("")),
 fiscal: z.string().trim().min(2).max(150),
 link_contrato: z.string().trim().min(1).max(255),
 status: z.enum(STATUS).default("ativo"),
});

function m2aBadgeClass(s: string) {
 if (["sucesso","enviado"].includes(s))
 return"border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400";
 if (s ==="erro")
 return"border-red-200 bg-red-50 text-red-600 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-400";
 if (s ==="processando")
 return"border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-400";
 return"border-border/60 bg-muted/40 text-muted-foreground dark:text-muted-foreground";
}

function numeroBadgeClass(s: string) {
 if (["sucesso","enviado"].includes(s))
 return"border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200";
 if (s ==="erro")
 return"border-red-300 bg-red-50 text-red-700 dark:border-red-500/40 dark:bg-red-500/15 dark:text-red-300";
 if (s ==="processando")
 return"border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300";
 return"border-input bg-card text-foreground";
}

function normalizeDocumentosM2A(
 value: unknown,
 contrato: { id: string; numero_contrato: string; m2a_contrato_id?: string | null },
): M2ADocumentoGerado[] {
 if (!Array.isArray(value)) return [];
 return (value as any[])
 .map((item, index) => {
 if (!DOCUMENTOS_DOWNLOAD_POSICOES.has(index + 1)) return null;
 if (!item || typeof item !=="object") return null;
 const doc = item as { id_m2a?: unknown; id?: unknown; nome?: unknown };
 const id_m2a = String(doc.id_m2a ?? doc.id ??"").trim();
 const nome = String(doc.nome ?? `Documento ${id_m2a}`).trim();
 if (!/^\d+$/.test(id_m2a)) return null;
 return {
 id_m2a,
 nome: `${nome} - ${contrato.numero_contrato}`,
 contratoId: contrato.id,
 contratoNumero: contrato.numero_contrato,
 m2aContratoId: contrato.m2a_contrato_id ?? undefined,
 };
 })
 .filter(Boolean) as M2ADocumentoGerado[];
}

function Page() {
 const qc = useQueryClient();
 const navigate = useNavigate();
 const pathname = useRouterState({ select: (s) => s.location.pathname });
 const isDetailRoute = pathname !=="/contratos";

 const [search, setSearch] = useState("");
 const debouncedSearch = useDebouncedValue(search, 350);
 const [secFilter, setSecFilter] = useState<string>("__all");
 const [m2aFilter, setM2aFilter] = useState<string>("__all");
 const [pubFilter, setPubFilter] = useState<string>("__all");
 const [contratosPage, setContratosPage] = useState(0);
 const [contratosPageSize, setContratosPageSize] = useState(25);
 const [togglingPub, setTogglingPub] = useState<string | null>(null);
 const [open, setOpen] = useState(false);
 const [deleting, setDeleting] = useState<any | null>(null);
 const [selected, setSelected] = useState<Set<string>>(new Set());
 const [bulkOpen, setBulkOpen] = useState(false);
  const [downloadingDocs, setDownloadingDocs] = useState(false);
  const [selectorOpen, setSelectorOpen] = useState(false);
  const { startTask, updateProgress, finishTask, failTask } = useProgress();
  const { sincronizando, sincronizar, cancelarSincronizacao, alterarEmLote } = useLoteContratos();
  const [loteOpen, setLoteOpen] = useState(false);
  const [campoLote, setCampoLote] = useState<CampoEdicaoLote>("objeto");
  const [valorLote, setValorLote] = useState("");

 const form = useForm<z.infer<typeof schema>>({
 resolver: zodResolver(schema) as any,
 defaultValues: {
 gerarAutomatico: true,
 status:"ativo",
 preposto:"",
 objeto:"",
 fiscal:"",
 link_contrato:"",
 secretariaId:"",
 },
 });
 const gerarAuto = form.watch("gerarAutomatico");

 const { data: secretarias } = useQuery({
 queryKey: ["secretarias-list"],
 enabled: !isDetailRoute,
 queryFn: async () =>
 (
 await supabase
 .from("secretarias")
 .select("id, numero, sigla, nome, m2a_orgao_id")
 .order("numero")
 ).data ?? [],
 });

 const secretariasAgrupadas = useMemo(
 () => agruparSecretarias(secretarias ?? []),
 [secretarias],
 );
 const { data: cadastroFiltro } = useQuery({
 queryKey: ["cadastro-secretarias-filtro"],
 enabled: !isDetailRoute,
 queryFn: async () => {
 const [cadastros, dotacoes] = await Promise.all([
 supabase.from("cadastro_secretarias").select("id, nome"),
 supabase.from("dotacoes").select("cadastro_secretaria_id, secretaria_id"),
 ]);
 if (cadastros.error || dotacoes.error) return null;
 const idsPorCadastro = new Map<string, string[]>();
 for (const dotacao of dotacoes.data ?? []) {
 if (!dotacao.cadastro_secretaria_id) continue;
 const atual = idsPorCadastro.get(dotacao.cadastro_secretaria_id) ?? [];
 atual.push(dotacao.secretaria_id);
 idsPorCadastro.set(dotacao.cadastro_secretaria_id, atual);
 }
 return (cadastros.data ?? []).map((cadastro) => ({
 id: cadastro.id,
 nome: cadastro.nome,
 secretariaIds: idsPorCadastro.get(cadastro.id) ?? [],
 }));
 },
 });
 const filtroPorNome = useMemo(
 () => mesclarFiltroPorNome(secretarias ?? [], cadastroFiltro ?? null),
 [secretarias, cadastroFiltro],
 );
 const idsFiltro =
 secFilter === "__all"
 ? []
 : (filtroPorNome.find((s) => s.id === secFilter)?.ids ?? []);

 const { data: contratosPageData, isLoading } = useQuery({
 queryKey: ["contratos", debouncedSearch, secFilter, idsFiltro.join(","), m2aFilter, pubFilter, contratosPage, contratosPageSize],
 enabled: !isDetailRoute && (secFilter === "__all" || idsFiltro.length > 0),
 queryFn: async () => {
 const { rows, total } = await fetchPage<any>(async (from, to) => {
 let q = supabase
 .from("contratos")
 .select("id, numero_contrato, secretaria_id, secretaria_sigla, secretaria_nome, fornecedor_nome, preposto, objeto, fiscal, data, data_texto_legado, status, status_envio_m2a, m2a_contrato_id, link_contrato, created_at, publicado, publicado_at, publicado_por, impresso_assinado",
 { count: "exact" },
 )
 .is("deleted_at", null)
 .order("created_at", { ascending: false });
 if (debouncedSearch)
 q = q.or(
 `numero_contrato.ilike.%${debouncedSearch}%,objeto.ilike.%${debouncedSearch}%,fornecedor_nome.ilike.%${debouncedSearch}%,preposto.ilike.%${debouncedSearch}%`,
 );
 if (secFilter !=="__all" && idsFiltro.length > 0) q = q.in("secretaria_id", idsFiltro);
 if (m2aFilter !=="__all") q = q.eq("status_envio_m2a", m2aFilter);
 if (pubFilter ==="publicado") q = q.not("publicado_at","is", null);
 else if (pubFilter ==="nao_publicado") q = q.is("publicado_at", null);
 return q.range(from, to);
 }, contratosPage, contratosPageSize);
 const ids = rows.map((c: any) => c.id);
 const totals: Record<string, number> = {};
      if (ids.length) {
        const { data: totais, error: totErr } = await supabase.rpc(
          "get_contratos_valor_total",
          { p_contrato_ids: ids },
        );
        if (totErr) throw totErr;
        for (const row of totais ?? []) {
          totals[row.contrato_id] = Number(row.valor_total ?? 0);
        }
      }

 return {
   rows: rows.map((c: any) => ({ ...c, valor_total: totals[c.id] ?? 0 })),
   total,
 };
 },
  });

 const contratos = useMemo(() => contratosPageData?.rows ?? [], [contratosPageData]);
 const contratosTotal = contratosPageData?.total ?? 0;
 const contratosTotalPages = Math.max(1, Math.ceil(contratosTotal / Math.max(1, contratosPageSize)));

 useEffect(() => {
 setContratosPage(0);
 setSelected(new Set());
 }, [debouncedSearch, secFilter, m2aFilter, pubFilter, contratosPageSize]);

 const stats = useMemo(() => {
 return {
 count: contratosTotal,
 total: contratos.reduce((s: number, c: any) => s + c.valor_total, 0),
 };
 }, [contratos, contratosTotal]);

 const hasFilters = search || secFilter !=="__all" || m2aFilter !=="__all" || pubFilter !=="__all";

 function clearFilters() {
 setSearch("");
 setSecFilter("__all");
 setM2aFilter("__all");
 setPubFilter("__all");
 }

 // Progresso de download em lote agora vem do helper downloadM2ADocuments (sem extensão).

 async function onSubmit(v: z.infer<typeof schema>) {
 const sec = secretarias?.find((s: any) => s.id === v.secretariaId);
 if (!sec) return notify.error("Secretaria inválida");
 let numero = v.numeroContrato ??"";
 if (v.gerarAutomatico) {
 const numeroBase = normalizeContratoBase(v.numeroProcessoBase);
 if (!numeroBase)
 return notify.error("Informe o número base do processo (ex.: 026/2025)");
 const [nextNumber] = await getNextContratoNumbers(supabase, {
 numeroBase,
 secretariaSigla: sec.sigla,
 quantidade: 1,
 });
 const { error: numeracaoError } = await supabase.from("numeracao").upsert(
 {
 secretaria_num: sec.numero,
 contador: nextNumber.sequencia,
 updated_at: new Date().toISOString(),
 },
 {
 onConflict:"secretaria_num",
 },
 );
 if (numeracaoError) {
 return notify.error("Falha ao atualizar contador", {
 description: numeracaoError.message,
 });
 }
 numero = nextNumber.numeroContrato;
 }
 if (!numero) return notify.error("Informe o número do contrato");
 const insert = {
 numero_contrato: numero,
 secretaria_num: sec.numero,
 secretaria_id: sec.id,
 secretaria_nome: sec.nome,
 secretaria_sigla: sec.sigla,
 preposto: v.preposto,
 objeto: v.objeto,
 data: v.data || null,
 fiscal: v.fiscal,
 link_contrato: v.link_contrato,
 status: v.status,
 };
 const { data, error } = await supabase
 .from("contratos")
 .insert(insert)
 .select()
 .single();
 if (error) return notify.error(error.message);
 await logAuditOuAvisa({
 action:"create",
 entityType:"contrato",
 entityId: data.id,
 payload: insert,
 });
 notify.success(`Contrato ${numero} criado`);
 form.reset({
 gerarAutomatico: true,
 status:"ativo",
 preposto:"",
 objeto:"",
 fiscal:"",
 link_contrato:"",
 secretariaId:"",
 });
 setOpen(false);
 qc.invalidateQueries({ queryKey: ["contratos"] });
 }

 async function handleDelete(c: any) {
 const { error } = await supabase
 .from("contratos")
 .update({ deleted_at: new Date().toISOString() })
 .eq("id", c.id);
 if (error) return notify.error(error.message);
 await logAuditOuAvisa({
 action:"delete",
 entityType:"contrato",
 entityId: c.id,
 });
 notify.success("Contrato excluído");
 setDeleting(null);
 setSelected((prev) => {
 const n = new Set(prev);
 n.delete(c.id);
 return n;
 });
 qc.invalidateQueries({ queryKey: ["contratos"] });
 }

 function patchContratoLocal(id: string, patch: Record<string, any>) {
 qc.setQueriesData({ queryKey: ["contratos"] }, (old: any) => {
 if (!Array.isArray(old)) return old;
 return old.map((c: any) => (c.id === id ? { ...c, ...patch } : c));
 });
 }

 async function handleTogglePublicado(c: any) {
 setTogglingPub(c.id);
 try {
 const isPub = !!c.publicado_at || !!c.publicado;
 const { data: userData } = await supabase.auth.getUser();
 const uid = userData.user?.id ?? null;
 const patch = isPub
 ? { publicado: false, publicado_at: null, publicado_por: null }
 : { publicado: true, publicado_at: new Date().toISOString(), publicado_por: uid };
 const { error } = await supabase
 .from("contratos")
 .update(patch)
 .eq("id", c.id);
 if (error) return notify.error(error.message);
 patchContratoLocal(c.id, patch);
 await logAuditOuAvisa({
 action:"update",
 entityType:"contrato",
 entityId: c.id,
 payload: { publicado: !isPub },
 });
 notify.success(isPub ?"Marcado como não publicado" :"Marcado como publicado");
 qc.invalidateQueries({ queryKey: ["processo-detail"] });
 } finally {
 setTogglingPub(null);
 }
 }

 async function handleToggleImpresso(c: any) {
 const next = !c.impresso_assinado;
 const { error } = await supabase
 .from("contratos")
 .update({ impresso_assinado: next })
 .eq("id", c.id);
 if (error) return notify.error(error.message);
 patchContratoLocal(c.id, { impresso_assinado: next });
 await logAuditOuAvisa({
 action:"update",
 entityType:"contrato",
 entityId: c.id,
 payload: { impresso_assinado: next },
 });
 notify.success(next ?"Marcado como impresso/assinado" :"Desmarcado");
 qc.invalidateQueries({ queryKey: ["processo-detail"] });
 }

 async function handleBulkDelete() {
 const ids = Array.from(selected);
 if (!ids.length) return;
 const { data, error } = await supabase
 .from("contratos")
 .update({ deleted_at: new Date().toISOString() })
 .in("id", ids)
 .select("id");
 if (error) return notify.error(error.message);
 const gravados = (data ?? []).map((row) => row.id);
 if (gravados.length === 0) return notify.error("Nenhum contrato foi excluído.");
 await logAuditOuAvisa({
 action:"delete",
 entityType:"contrato",
 payload: { ids: gravados },
 });
 notify.success(`${gravados.length} contrato(s) excluído(s)`);
 setSelected(new Set());
 setBulkOpen(false);
 qc.invalidateQueries({ queryKey: ["contratos"] });
 }

 function toggleAll(checked: boolean) {
 if (checked) setSelected(new Set((contratos ?? []).map((c: any) => c.id)));
 else setSelected(new Set());
 }
 function toggleOne(id: string, checked: boolean) {
 setSelected((prev) => {
 const n = new Set(prev);
 if (checked) n.add(id);
 else n.delete(id);
 return n;
 });
 }

 function exportarCSV() {
 const rows = (contratos ?? []).map((c: any) => ({
 numero_contrato: c.numero_contrato,
 secretaria: c.secretaria_sigla,
 empresa: c.fornecedor_nome ??"",
 objeto: c.objeto,
 fiscal: c.fiscal,
 valor: c.valor_total,
 data: formatDateBR(c.data ?? c.data_texto_legado),
 status: c.status,
 status_m2a: c.status_envio_m2a,
 link: c.link_contrato,
 }));
 downloadCSV(`contratos-${new Date().toISOString().slice(0, 10)}.csv`, rows);
 notify.success(`${rows.length} contratos exportados`);
 }

  async function handleBulkDownloadDocumentos(selectedTypes: DocumentTypeOption[]) {
  const positions = new Set(selectedTypes.map(t => t.position));
  const ids = Array.from(selected);
  if (!ids.length) return;
  const { data: docRows, error: docErr } = await supabase
    .from("contratos")
    .select("id, numero_contrato, m2a_contrato_id, m2a_documentos_gerados")
    .in("id", ids);
  if (docErr) {
    notify.error(docErr.message);
    return;
  }
  const docs = (docRows ?? []).flatMap((contrato: any) => {
    if (!Array.isArray(contrato.m2a_documentos_gerados)) return [];
    return (contrato.m2a_documentos_gerados as any[])
      .map((item, index) => {
        const pos = index + 1;
        if (!positions.has(pos)) return null;
        if (!item || typeof item !== "object") return null;
        const doc = item as { id_m2a?: unknown; id?: unknown; nome?: unknown };
        const id_m2a = String(doc.id_m2a ?? doc.id ?? "").trim();
        const nome = String(doc.nome ?? `Documento ${id_m2a}`).trim();
        if (!/^\d+$/.test(id_m2a)) return null;
        return {
          id_m2a,
          nome: `${nome} - ${contrato.numero_contrato}`,
          contratoId: contrato.id,
          contratoNumero: contrato.numero_contrato,
          m2aContratoId: contrato.m2a_contrato_id ?? undefined,
        };
      })
      .filter(Boolean) as M2ADocumentoGerado[];
  });

  if (!selected.size) return;
  if (!docs.length) {
  notify.error("Nenhuma convocação ou contrato encontrado nos contratos selecionados.",
  );
  setSelectorOpen(false);
  return;
  }

  setDownloadingDocs(true);
  startTask("Compactando documentos",
  `Compactando ${docs.length} documento(s) no servidor...`,
  );
  try {
       await downloadM2ADocuments(docs, {
         archive: true,
         filename: `contratos-documentos-${new Date().toISOString().slice(0, 10)}.zip`,
       }, (e) => {
         if (e.mensagem && (e.status === "documento" || e.status === "compactando" || e.status === "preparado" || e.status === "iniciado")) {
           updateProgress(e.percent ?? 0, e.mensagem, { isIndeterminate: e.percent == null });
         }
         if (e.status === "concluido") {
           finishTask(`${e.total} documento(s) compactado(s).`);
           notify.success(`${e.total} documento(s) enviados para download.`);
           setDownloadingDocs(false);
           setSelectorOpen(false);
         }
         if (e.status === "erro") {
           failTask(e.mensagem ?? "Falha");
           notify.error("Falha no download em lote", { description: e.mensagem });
           setDownloadingDocs(false);
         }
       });
  } catch (err: any) {
  notify.error(err?.message ??"Falha ao gerar ZIP");
  setDownloadingDocs(false);
  }
  }

 if (isDetailRoute) return <Outlet />;

 return (
 <AppShell
 title="Contratos"
 subtitle="Cadastro, numeração automática e consulta"
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline">
                  <Download className="size-4" /> Exportar
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {selected.size > 0 && (
                  <>
                    <ContractReportGenerator
                      contractIds={Array.from(selected)}
                      isBatch
                      asMenuItem
                    />
                    <PautaConsolidadaExporter
                      contractIds={Array.from(selected)}
                      label="Baixar planilha"
                      asMenuItem
                    />
                    <DropdownMenuItem
                      disabled={downloadingDocs}
                      onSelect={() => setSelectorOpen(true)}
                    >
                      <FileArchive className="size-4" /> Baixar arquivos ({selected.size})
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuItem
                  disabled={!contratos?.length}
                  onSelect={exportarCSV}
                >
                  <Download className="size-4" /> CSV simples
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {selected.size > 0 && (
              sincronizando ? (
                <Button size="sm" variant="destructive" onClick={cancelarSincronizacao}>
                  <Ban className="size-4" /> Cancelar sincronização
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() => void sincronizar(Array.from(selected))}
                >
                  <Send className="size-4" /> Sincronizar ({selected.size})
                </Button>
              )
            )}
            {selected.size > 0 && (
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setBulkOpen(true)}
                disabled={sincronizando}
              >
                <Trash2 className="size-4" /> Excluir ({selected.size})
              </Button>
            )}
 <Dialog
 open={open}
 onOpenChange={(v) => {
 setOpen(v);
 if (!v)
 form.reset({
 gerarAutomatico: true,
 status:"ativo",
 preposto:"",
 objeto:"",
 fiscal:"",
 link_contrato:"",
 secretariaId:"",
 });
 }}
 >
 <Button size="sm" asChild>
 <Link to="/importar-contratos">
 <Plus className="size-4" /> Novo contrato
 </Link>
 </Button>
 <DropdownMenu>
 <DropdownMenuTrigger asChild>
 <Button
 size="icon"
 variant="outline"
 className="size-8"
 aria-label="Mais opções de cadastro"
 >
 <MoreHorizontal className="size-4" />
 </Button>
 </DropdownMenuTrigger>
 <DropdownMenuContent align="end">
 <DropdownMenuItem onSelect={() => setOpen(true)}>
 <Pencil className="size-4" /> Cadastro manual
 </DropdownMenuItem>
 {selected.size > 0 && !sincronizando && (
 <DropdownMenuItem
 onSelect={() => {
 setCampoLote("objeto");
 setValorLote("");
 setLoteOpen(true);
 }}
 >
 <Pencil className="size-4" /> Alterar em lote ({selected.size})
 </DropdownMenuItem>
 )}
 </DropdownMenuContent>
 </DropdownMenu>
 <DialogContent className="max-w-3xl gap-0 p-0">
 <DialogHeader className="border-b border-border/60 bg-muted/40 px-5 py-4 dark:bg-muted/30">
 <DialogTitle>Novo contrato</DialogTitle>
 </DialogHeader>
 <form
 onSubmit={form.handleSubmit(onSubmit)}
 className="flex max-h-[80vh] flex-col"
 >
 <div className="flex flex-col gap-5 overflow-y-auto p-5">
 {/* Identificação */}
 <section className="flex flex-col gap-3">
 <h3 className="text-[12px] font-medium uppercase tracking-wider text-muted-foreground">
 Identificação
 </h3>
 <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
 <div className="col-span-3 flex flex-col gap-1.5">
 <Label>Secretaria *</Label>
 <Select
 value={form.watch("secretariaId")}
 onValueChange={(v) =>
 form.setValue("secretariaId", v, {
 shouldValidate: true,
 })
 }
 >
 <SelectTrigger>
 <SelectValue placeholder="Selecione..." />
 </SelectTrigger>
 <SelectContent>
 {secretariasAgrupadas.map((s) => (
 <SelectItem key={s.id} value={s.id}>
 {s.sigla} — {s.label}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 {form.formState.errors.secretariaId && (
 <p className="text-[13px] text-destructive">
 {form.formState.errors.secretariaId.message}
 </p>
 )}
 </div>
 <div className="col-span-3 flex h-[60px] items-center justify-between rounded-lg border border-border/60 bg-muted/40 px-3 dark:bg-muted/30">
 <div>
 <div className="text-[13px] font-medium text-foreground/85">
 Numeração automática
 </div>
 <div className="text-[13px] text-muted-foreground">
 Contador da secretaria
 </div>
 </div>
 <Switch
 checked={gerarAuto}
 onCheckedChange={(v) =>
 form.setValue("gerarAutomatico", v)
 }
 />
 </div>
 {gerarAuto ? (
 <div className="col-span-2 flex flex-col gap-1.5">
 <Label>Nº base do processo *</Label>
 <Input
 placeholder="026/2025"
 {...form.register("numeroProcessoBase")}
 />
 </div>
 ) : (
 <div className="col-span-2 flex flex-col gap-1.5">
 <Label>Nº do contrato *</Label>
 <Input
 placeholder="026/2025GAB04"
 {...form.register("numeroContrato")}
 />
 </div>
 )}
 <div className="col-span-2 flex flex-col gap-1.5">
 <Label>Início vigência</Label>
 <Input type="date" {...form.register("data")} />
 </div>
 </div>
 </section>

 {/* Pessoas e link */}
 <section className="flex flex-col gap-3">
 <h3 className="text-[12px] font-medium uppercase tracking-wider text-muted-foreground">
 Pessoas e referência
 </h3>
 <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
 <div className="col-span-2 flex flex-col gap-1.5">
 <Label>Preposto *</Label>
 <Input {...form.register("preposto")} />
 </div>
 <div className="col-span-2 flex flex-col gap-1.5">
 <Label>Fiscal *</Label>
 <Input {...form.register("fiscal")} />
 </div>
 <div className="col-span-2 flex flex-col gap-1.5">
 <Label>Link / código *</Label>
 <Input
 className="font-mono"
 placeholder="5115"
 {...form.register("link_contrato")}
 />
 </div>
 <div className="col-span-6 flex flex-col gap-1.5">
 <Label>Objeto *</Label>
 <Textarea
 rows={3}
 className="resize-none"
 {...form.register("objeto")}
 />
 </div>
 </div>
 </section>
 </div>
 <DialogFooter className="border-t border-border/60 bg-muted/40 px-5 py-3 dark:bg-muted/30">
 <Button
 type="button"
 variant="ghost"
 onClick={() => setOpen(false)}
 >
 Cancelar
 </Button>
 <Button type="submit" disabled={form.formState.isSubmitting}>
 {form.formState.isSubmitting
 ?"Salvando..."
 :"Salvar contrato"}
 </Button>
 </DialogFooter>
 </form>
 </DialogContent>
 </Dialog>
 </>
 }
 >
 <WorkflowGuide
 steps={[
 {
 label:"Importar",
 description:"Planilha revisada",
 to:"/importar-contratos",
 icon: FileUp,
 state:"done",
 },
 {
 label:"Processos",
 description:"Processo e atas",
 to:"/processos",
 icon: FileText,
 state:"done",
 },
 {
 label:"Contratos",
 description:"Selecionar e revisar",
 to:"/contratos",
 icon: FileSignature,
 state:"active",
 },
 {
 label:"Enviar",
 description:"Portal e PDFs 4/5",
 to:"/contratos",
 icon: Send,
 },
 ]}
 />

 <Card className="mb-4 p-6">
 <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-12">
 <div className="md:col-span-5">
 <Label>Buscar</Label>
 <div className="relative mt-2">
 <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
 <Input
 placeholder="Nº, objeto, empresa..."
 className="pl-9"
 value={search}
 onChange={(e) => setSearch(e.target.value)}
 />
 </div>
 </div>
 <div className="md:col-span-3">
 <Label>Secretaria</Label>
 <Select value={secFilter} onValueChange={setSecFilter}>
 <SelectTrigger className="mt-2">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="__all">Todas</SelectItem>
 {filtroPorNome.map((s) => (
 <SelectItem key={s.id} value={s.id}>
 {s.nome}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>
 <div className="md:col-span-2">
 <Label>Status</Label>
 <Select value={m2aFilter} onValueChange={setM2aFilter}>
 <SelectTrigger className="mt-2">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="__all">Todos</SelectItem>
 {M2A_STATUS.map((s) => (
 <SelectItem key={s} value={s}>
 {ENVIO_STATUS_LABELS[s] ?? s}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>
 <div className="md:col-span-2">
 <Label>Publicação</Label>
 <Select value={pubFilter} onValueChange={setPubFilter}>
 <SelectTrigger className="mt-2">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="__all">Todos</SelectItem>
 <SelectItem value="publicado">Publicados</SelectItem>
 <SelectItem value="nao_publicado">Não publicados</SelectItem>
 </SelectContent>
 </Select>
 </div>
 {hasFilters && (
 <div className="flex items-center justify-between text-xs text-muted-foreground md:col-span-12">
 <span>
 {stats.count} resultado(s) · {BRL.format(stats.total)}
 </span>
 <Button size="sm" variant="ghost" onClick={clearFilters}>
 <X className="size-3.5" /> Limpar filtros
 </Button>
 </div>
 )}
 </div>
 </Card>

 <Card className="overflow-hidden">
 <div>
 <Table>
 <TableHeader>
 <TableRow>
 <TableHead className="w-12 pl-3 sm:pl-4">
 <Checkbox
 checked={
 (contratos?.length ?? 0) > 0 &&
 selected.size === (contratos?.length ?? 0)
 }
 onCheckedChange={(v) => toggleAll(!!v)}
 aria-label="Selecionar todos"
 />
 </TableHead>
 <TableHead className="w-[8.25rem] whitespace-nowrap sm:w-44">
 Contrato
 </TableHead>
 <TableHead className="hidden w-32 whitespace-nowrap md:table-cell">
 Início vigência
 </TableHead>
 <TableHead className="hidden min-w-52 whitespace-nowrap lg:table-cell">
 Empresa
 </TableHead>
 <TableHead className="whitespace-nowrap">Objeto</TableHead>
 <TableHead className="hidden w-28 text-right whitespace-nowrap sm:table-cell">
 Valor
 </TableHead>
 <TableHead className="hidden w-32 whitespace-nowrap md:table-cell">
 Publicação
 </TableHead>
 <TableHead className="w-12 pr-3 text-right whitespace-nowrap sm:pr-4">
 <span className="sr-only">Ações</span>
 </TableHead>
 </TableRow>
 </TableHeader>
 <TableBody>
 {isLoading &&
 Array.from({ length: 6 }).map((_, i) => (
 <TableRow key={`sk-${i}`}>
 {Array.from({ length: 8 }).map((_, j) => (
 <TableCell key={j} className="py-2">
 <Skeleton className="h-4 w-full" />
 </TableCell>
 ))}
 </TableRow>
 ))}
 {!isLoading && (contratos?.length ?? 0) === 0 && (
 <TableRow>
 <TableCell colSpan={8}>
 <EmptyState
 icon={FileSignature}
 title={
 hasFilters
 ?"Nenhum contrato encontrado"
 :"Nenhum contrato cadastrado"
 }
 description={
 hasFilters
 ?"Ajuste a busca ou limpe os filtros para consultar outros contratos."
 :"Crie um contrato manualmente ou importe uma planilha para começar."
 }
 action={
 hasFilters ? (
 <Button
 type="button"
 size="sm"
 variant="outline"
 onClick={clearFilters}
 >
 Limpar filtros
 </Button>
 ) : (
 <Button
 type="button"
 size="sm"
 onClick={() => setOpen(true)}
 >
 <Plus className="size-4" />
 Criar contrato
 </Button>
 )
 }
 />
 </TableCell>
 </TableRow>
 )}
 {contratos.map((c: any) => (
 <TableRow
 key={c.id}
 className="cursor-pointer hover:bg-muted/50"
 data-state={selected.has(c.id) ?"selected" : undefined}
 onClick={() =>
 navigate({ to:"/contratos/$id", params: { id: c.id } })
 }
 >
 <TableCell
 className="pl-3 py-2 sm:pl-4"
 onClick={(e) => e.stopPropagation()}
 >
 <Checkbox
 checked={selected.has(c.id)}
 onCheckedChange={(v) => toggleOne(c.id, !!v)}
 aria-label={`Selecionar ${c.numero_contrato}`}
 />
 </TableCell>
 <TableCell>
 <span
 className={`inline-flex h-8 w-fit items-center rounded-md border px-2.5 font-mono text-[12px] font-semibold shadow-sm ${numeroBadgeClass(c.status_envio_m2a ?? "pendente")}`}
 title={`Status M2A: ${ENVIO_STATUS_LABELS[c.status_envio_m2a ?? "pendente"] ?? "Pendente"}`}
 >
 {c.numero_contrato}
 </span>
 </TableCell>
 <TableCell className="hidden py-2 font-mono text-[13px] text-muted-foreground whitespace-nowrap md:table-cell">
 {formatDateBR(c.data ?? c.data_texto_legado)}
 </TableCell>
 <TableCell
 className="hidden min-w-0 py-2 lg:table-cell"
 title={c.fornecedor_nome ??""}
 >
 <div className="line-clamp-2 text-sm font-medium text-foreground">
 {c.fornecedor_nome ??"Sem empresa"}
 </div>
 </TableCell>
 <TableCell className="min-w-0" title={c.objeto}>
 <div className="line-clamp-2 text-sm font-medium text-foreground">
 {c.objeto}
 </div>
 <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground lg:hidden">
 <span className="truncate">
 {c.fornecedor_nome ??"Sem empresa"}
 </span>
 <span className="md:hidden">
 {formatDateBR(c.data ?? c.data_texto_legado)}
 </span>
 </div>
 <div className="mt-1 flex flex-wrap items-center gap-1.5 sm:hidden">
 <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
 {BRL.format(c.valor_total)}
 </span>
 </div>
 </TableCell>
 <TableCell className="hidden py-2 text-right tabular-nums text-xs font-medium whitespace-nowrap sm:table-cell">
 {BRL.format(c.valor_total)}
 </TableCell>
 <TableCell
 className="hidden py-2 md:table-cell"
 onClick={(e) => e.stopPropagation()}
 >
 <div className="flex items-center justify-center gap-1.5">
 <button
 type="button"
 className={`inline-flex size-9 items-center justify-center rounded-lg border transition-all ${
 c.impresso_assinado
 ? "border-emerald-300 bg-emerald-100 text-emerald-700 shadow-sm hover:bg-emerald-200 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-300"
 : "border-border bg-muted/40 text-muted-foreground hover:border-foreground/30 hover:bg-muted hover:text-foreground"
 }`}
 title={c.impresso_assinado ? "Impresso/Assinado — clique para desmarcar" : "Marcar como impresso/assinado"}
 onClick={() => handleToggleImpresso(c)}
 >
 <Printer className="size-[18px]" strokeWidth={2.25} />
 </button>
 <button
 type="button"
 className={`inline-flex size-9 items-center justify-center rounded-lg border transition-all disabled:opacity-50 ${
 (c.publicado || c.publicado_at)
 ? "border-emerald-300 bg-emerald-100 text-emerald-700 shadow-sm hover:bg-emerald-200 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-300"
 : "border-border bg-muted/40 text-muted-foreground hover:border-foreground/30 hover:bg-muted hover:text-foreground"
 }`}
 title={
 (c.publicado || c.publicado_at)
 ? `Publicado${c.publicado_at ? ` em ${formatDateBR(c.publicado_at)}` :""} — clique para desmarcar`
 :"Marcar como publicado"
 }
 disabled={togglingPub === c.id}
 onClick={() => handleTogglePublicado(c)}
 >
 <Megaphone className="size-[18px]" strokeWidth={2.25} />
 </button>
 </div>
 </TableCell>
 <TableCell
 className="pr-3 py-2 text-right whitespace-nowrap sm:pr-4"
 onClick={(e) => e.stopPropagation()}
 >
 <DropdownMenu>
 <DropdownMenuTrigger asChild>
 <Button
 size="icon"
 variant="ghost"
 className="size-8"
 title="Ações"
 >
 <MoreVertical className="size-4" />
 </Button>
 </DropdownMenuTrigger>
 <DropdownMenuContent align="end">
 <DropdownMenuItem
 onClick={() =>
 navigate({
 to: "/contratos/$id",
 params: { id: c.id },
 })
 }
 >
 <Pencil className="size-4" />
  Abrir
  </DropdownMenuItem>
  <DropdownMenuItem
  onClick={() => {
    setSelected(new Set([c.id]));
    setSelectorOpen(true);
  }}
  >
  <Download className="size-4" />
  Baixar arquivos
  </DropdownMenuItem>
  <DropdownMenuItem
 className="text-destructive focus:text-destructive"
 onClick={() => setDeleting(c)}
 >
 <Trash2 className="size-4" />
 Excluir
 </DropdownMenuItem>
 </DropdownMenuContent>
 </DropdownMenu>
 </TableCell>
 </TableRow>
 ))}
 </TableBody>
 {(contratos?.length ?? 0) > 0 && (
 <TableFooter>
 <TableRow className="sm:hidden">
 <TableCell
 colSpan={4}
 className="px-3 py-3 text-xs text-muted-foreground"
 >
 <div className="flex items-center justify-between gap-3">
 <span>
 <b className="text-foreground">{stats.count}</b>{""}
 contrato(s)
 {selected.size > 0 && (
 <>
 {""}
 · <b className="text-foreground">
 {selected.size}
 </b>{""}
 selecionado(s)
 </>
 )}
 </span>
 <span className="font-semibold tabular-nums text-foreground">
 {BRL.format(stats.total)}
 </span>
 </div>
 </TableCell>
 </TableRow>
 <TableRow className="hidden sm:table-row">
 <TableCell
 colSpan={5}
 className="pl-4 py-2 text-xs text-muted-foreground"
 >
 <b className="text-foreground">{stats.count}</b> contrato(s)
 {selected.size > 0 && (
 <>
 {""}
 · <b className="text-foreground">
 {selected.size}
 </b>{""}
 selecionado(s)
 </>
 )}
 </TableCell>
 <TableCell className="text-right py-2 tabular-nums font-semibold whitespace-nowrap">
 {BRL.format(stats.total)}
 </TableCell>
 <TableCell
 colSpan={2}
 className="py-2 text-right text-[11px] text-muted-foreground pr-4"
 >
 Soma da página
 </TableCell>
 </TableRow>
 </TableFooter>
 )}
 </Table>
 <TablePagination
   page={contratosPage}
   pageSize={contratosPageSize}
   totalPages={contratosTotalPages}
   total={contratosTotal}
   onPageChange={setContratosPage}
   onPageSizeChange={setContratosPageSize}
   label="contrato(s)"
 />
 </div>
 </Card>

 <AlertDialog
 open={!!deleting}
 onOpenChange={(v) => !v && setDeleting(null)}
 >
 <AlertDialogContent>
 <AlertDialogHeader>
 <AlertDialogTitle>
 Excluir contrato {deleting?.numero_contrato}?
 </AlertDialogTitle>
 <AlertDialogDescription>
 O contrato será ocultado das listagens, preservando o histórico
 para auditoria.
 </AlertDialogDescription>
 </AlertDialogHeader>
 <AlertDialogFooter>
 <AlertDialogCancel>Cancelar</AlertDialogCancel>
 <AlertDialogAction
 onClick={() => deleting && handleDelete(deleting)}
 >
 Excluir
 </AlertDialogAction>
 </AlertDialogFooter>
 </AlertDialogContent>
 </AlertDialog>

 <AlertDialog open={bulkOpen} onOpenChange={setBulkOpen}>
 <AlertDialogContent>
 <AlertDialogHeader>
 <AlertDialogTitle>
 Excluir {selected.size} contrato(s)?
 </AlertDialogTitle>
 <AlertDialogDescription>
 Os contratos selecionados serão ocultados das listagens,
 preservando o histórico para auditoria.
 </AlertDialogDescription>
 </AlertDialogHeader>
 <AlertDialogFooter>
 <AlertDialogCancel>Cancelar</AlertDialogCancel>
 <AlertDialogAction onClick={handleBulkDelete}>
 Excluir todos
 </AlertDialogAction>
 </AlertDialogFooter>
 </AlertDialogContent>
 </AlertDialog>

 <Dialog
 open={loteOpen}
 onOpenChange={(aberto) => {
 setLoteOpen(aberto);
 if (!aberto) setValorLote("");
 }}
 >
 <DialogContent>
 <DialogHeader>
 <DialogTitle>Alterar em lote</DialogTitle>
 </DialogHeader>
 <p className="text-sm text-muted-foreground">
 Os {selected.size} contrato(s) selecionados recebem o mesmo valor no campo escolhido.
 Pendente e Sucesso apagam a mensagem de erro. O gestor fica no contrato; o envio ao portal continua com o gestor da secretaria.
 </p>
 <div className="flex flex-col gap-3">
 <div className="flex flex-col gap-1.5">
 <Label>Campo</Label>
 <Select
 value={campoLote}
 onValueChange={(v) => {
 setCampoLote(v as CampoEdicaoLote);
 setValorLote("");
 }}
 >
 <SelectTrigger>
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 {CAMPOS_EDICAO_LOTE.map((campo) => (
 <SelectItem key={campo.id} value={campo.id}>
 {campo.label}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 </div>
 <div className="flex flex-col gap-1.5">
 <Label>Novo valor</Label>
 {campoLote === "status_envio" ? (
 <Select value={valorLote} onValueChange={setValorLote}>
 <SelectTrigger>
 <SelectValue placeholder="Selecione o status" />
 </SelectTrigger>
 <SelectContent>
 {STATUS_ENVIO_LOTE.map((status) => (
 <SelectItem key={status} value={status}>
 {ENVIO_STATUS_LABELS[status] ?? status}
 </SelectItem>
 ))}
 </SelectContent>
 </Select>
 ) : campoLote === "objeto" ? (
 <Textarea
 value={valorLote}
 onChange={(e) => setValorLote(e.target.value)}
 rows={4}
 placeholder="Objeto do contrato"
 />
 ) : (
 <Input
 value={valorLote}
 onChange={(e) => setValorLote(e.target.value)}
 placeholder={CAMPOS_EDICAO_LOTE.find((c) => c.id === campoLote)?.label}
 />
 )}
 </div>
 </div>
 <DialogFooter>
 <Button variant="outline" onClick={() => setLoteOpen(false)}>Cancelar</Button>
 <Button
 disabled={!valorLote.trim()}
 onClick={() => {
 void alterarEmLote(Array.from(selected), campoLote, valorLote).then((ok) => {
 if (ok) setLoteOpen(false);
 });
 }}
 >
 Aplicar
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>

      <DocumentSelectorDialog
        open={selectorOpen}
        onOpenChange={setSelectorOpen}
        onConfirm={handleBulkDownloadDocumentos}
        isDownloading={downloadingDocs}
        selectedCount={selected.size}
      />
    </AppShell>
  );
}
