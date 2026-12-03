import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/lib/notify";
import { logAudit } from "@/lib/audit";
import { useProgress } from "@/contexts/ProgressContext";
import {
  buildM2AContractPayload,
  extractM2AProcessoId,
  isNumericM2AId,
  listenAllM2AProgress,
  sendToM2A,
  type M2AAutomationPayload,
  type M2AProgressEvent,
} from "@/lib/m2a";

export const STATUS_ENVIO_LOTE = ["pendente", "sucesso", "erro"] as const;
export type StatusEnvioLote = (typeof STATUS_ENVIO_LOTE)[number];

type SecretariaEnvio = {
  nome: string | null;
  m2a_orgao_id: string | null;
  m2a_dot_orgao_id: string | null;
  m2a_uo_id: string | null;
  m2a_dot_id: string | null;
  m2a_fiscal_codigo: string | null;
  m2a_gestor_codigo: string | null;
};

type ContratoEnvio = {
  id: string;
  numero_contrato: string;
  objeto: string | null;
  data: string | null;
  data_fim: string | null;
  preposto: string | null;
  m2a_contrato_id: string | null;
  m2a_ata_id: string | null;
  secretaria_nome: string | null;
  secretarias: SecretariaEnvio | SecretariaEnvio[] | null;
  processos: { m2a_url: string | null } | { m2a_url: string | null }[] | null;
};

type ItemEnvio = {
  contrato_id: string;
  numero_item: string | null;
  ordem_item: number | null;
  descricao: string | null;
  m2a_item_id: string | null;
  quantidade: number | string | null;
};

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function faltando(contrato: ContratoEnvio, secretaria: SecretariaEnvio | null) {
  const faltas: string[] = [];
  const url = one(contrato.processos)?.m2a_url;
  if (!url || !extractM2AProcessoId(url)) faltas.push("link do processo");
  if (!isNumericM2AId(contrato.m2a_ata_id)) faltas.push("ata");
  if (!contrato.data) faltas.push("data");
  if (!isNumericM2AId(secretaria?.m2a_orgao_id)) faltas.push("unidade gestora");
  if (!isNumericM2AId(secretaria?.m2a_dot_orgao_id)) faltas.push("órgão da dotação");
  if (!isNumericM2AId(secretaria?.m2a_uo_id)) faltas.push("unidade orçamentária");
  if (!isNumericM2AId(secretaria?.m2a_dot_id)) faltas.push("dotação");
  if (!isNumericM2AId(secretaria?.m2a_fiscal_codigo)) faltas.push("fiscal");
  if (!isNumericM2AId(secretaria?.m2a_gestor_codigo)) faltas.push("gestor");
  return faltas;
}

async function carregarContratos(ids: string[]) {
  const contratos: ContratoEnvio[] = [];
  const itens: ItemEnvio[] = [];
  for (let i = 0; i < ids.length; i += 40) {
    const slice = ids.slice(i, i + 40);
    const { data, error } = await supabase
      .from("contratos")
      .select(
        "id, numero_contrato, objeto, data, data_fim, preposto, m2a_contrato_id, m2a_ata_id, secretaria_nome, secretarias:secretaria_id(nome, m2a_orgao_id, m2a_dot_orgao_id, m2a_uo_id, m2a_dot_id, m2a_fiscal_codigo, m2a_gestor_codigo), processos:processo_id(m2a_url)",
      )
      .in("id", slice)
      .is("deleted_at", null);
    if (error) throw new Error(error.message);
    contratos.push(...((data ?? []) as ContratoEnvio[]));

    const { data: itensData, error: itensError } = await supabase
      .from("contrato_itens")
      .select("contrato_id, numero_item, ordem_item, descricao, m2a_item_id, quantidade")
      .in("contrato_id", slice);
    if (itensError) throw new Error(itensError.message);
    itens.push(...((itensData ?? []) as ItemEnvio[]));
  }
  return { contratos, itens };
}

export function useLoteContratos() {
  const qc = useQueryClient();
  const { startTask, updateProgress, finishTask, failTask } = useProgress();
  const [sincronizando, setSincronizando] = useState(false);
  const cancelado = useRef(false);
  const cancelarAtual = useRef<(() => void) | null>(null);
  const espera = useRef(new Map<string, (evento: M2AProgressEvent) => void>());
  const erros = useRef(0);

  useEffect(() => {
    return listenAllM2AProgress((evento) => {
      if (evento.etapa !== "concluido" && evento.etapa !== "erro") return;
      const id = evento.contratoId;
      if (!id) return;
      void (async () => {
        if (evento.etapa === "concluido") {
          await supabase
            .from("contratos")
            .update({
              status_envio_m2a: "sucesso",
              enviado_m2a_em: new Date().toISOString(),
              m2a_contrato_id: evento.m2a_contrato_id ?? null,
              m2a_documentos_gerados: (evento.documentosM2A ?? []) as never,
              ultimo_erro_m2a: null,
            })
            .eq("id", id);
        } else {
          await supabase
            .from("contratos")
            .update({
              status_envio_m2a: "erro",
              ultimo_erro_m2a: evento.mensagem,
              ...(evento.m2a_contrato_id
                ? { m2a_contrato_id: evento.m2a_contrato_id }
                : {}),
            })
            .eq("id", id);
        }
        const resolver = espera.current.get(id);
        if (resolver) {
          espera.current.delete(id);
          resolver(evento);
        }
      })();
    });
  }, []);

  const cancelarSincronizacao = useCallback(() => {
    cancelado.current = true;
    cancelarAtual.current?.();
    cancelarAtual.current = null;
    for (const [id, resolver] of espera.current.entries()) {
      espera.current.delete(id);
      void supabase
        .from("contratos")
        .update({ status_envio_m2a: "pendente" })
        .eq("id", id);
      resolver({
        type: "M2A_PROGRESS",
        contratoId: id,
        etapa: "erro",
        mensagem: "Sincronização cancelada.",
      });
    }
    notify.info("Cancelando sincronização…");
  }, []);

  const sincronizar = useCallback(
    async (ids: string[]) => {
      if (!ids.length || sincronizando) return;
      setSincronizando(true);
      cancelado.current = false;
      erros.current = 0;
      startTask(
        "Sincronizando contratos",
        `Preparando ${ids.length} contrato(s)...`,
        { onCancel: cancelarSincronizacao },
      );
      let cancelados = 0;
      try {
        const { contratos, itens } = await carregarContratos(ids);
        const porId = new Map(contratos.map((c) => [c.id, c]));
        const itensPorContrato = new Map<string, ItemEnvio[]>();
        for (const item of itens) {
          const lista = itensPorContrato.get(item.contrato_id) ?? [];
          lista.push(item);
          itensPorContrato.set(item.contrato_id, lista);
        }

        for (let index = 0; index < ids.length; index += 1) {
          const id = ids[index];
          if (cancelado.current) {
            cancelados += 1;
            continue;
          }
          const contrato = porId.get(id);
          const secretaria = contrato ? one(contrato.secretarias) : null;
          const faltas = contrato ? faltando(contrato, secretaria) : ["contrato"];
          const itensContrato = itensPorContrato.get(id) ?? [];
          if (!contrato || faltas.length || itensContrato.length === 0) {
            const motivo = !contrato
              ? "Contrato não encontrado."
              : itensContrato.length === 0
                ? "Contrato sem itens para envio."
                : `Cadastro incompleto: ${faltas.join(", ")}.`;
            await supabase
              .from("contratos")
              .update({ status_envio_m2a: "erro", ultimo_erro_m2a: motivo })
              .eq("id", id);
            erros.current += 1;
            updateProgress(
              (index / ids.length) * 100,
              `${contrato?.numero_contrato ?? "Contrato"}: ${motivo}`,
            );
            continue;
          }

          let payload;
          try {
            payload = buildM2AContractPayload({
              contratoId: id,
              m2aProcessoUrl: one(contrato.processos)?.m2a_url,
              m2aAtaId: contrato.m2a_ata_id,
              contrato: {
                numero_contrato: contrato.numero_contrato,
                m2a_contrato_id: contrato.m2a_contrato_id,
                objeto: contrato.objeto,
                data: contrato.data,
                data_fim: contrato.data_fim,
                preposto: contrato.preposto,
              },
              itens: itensContrato.map((item) => ({
                numero_item: item.numero_item,
                ordem_item: item.ordem_item,
                descricao: item.descricao,
                m2a_item_id: item.m2a_item_id,
                quantidade: item.quantidade,
              })),
              dotacao: {
                orgao: secretaria?.m2a_dot_orgao_id,
                unidade_orcamentaria: secretaria?.m2a_uo_id,
                despesa_projeto_atividade: secretaria?.m2a_dot_id,
              },
              unidadeGestoraId: secretaria?.m2a_orgao_id,
              fiscalId: secretaria?.m2a_fiscal_codigo,
              gestorId: secretaria?.m2a_gestor_codigo,
              secretariaNome: secretaria?.nome ?? contrato.secretaria_nome,
            });
          } catch (error) {
            erros.current += 1;
            const motivo = error instanceof Error ? error.message : "Falha ao montar o envio.";
            await supabase
              .from("contratos")
              .update({ status_envio_m2a: "erro", ultimo_erro_m2a: motivo })
              .eq("id", id);
            continue;
          }

          await supabase
            .from("contratos")
            .update({ status_envio_m2a: "processando", ultimo_erro_m2a: null })
            .eq("id", id);
          updateProgress(
            (index / ids.length) * 100,
            `Sincronizando ${contrato.numero_contrato} (${index + 1} de ${ids.length})...`,
          );

          const terminou = new Promise<M2AProgressEvent>((resolve) => {
            espera.current.set(id, resolve);
            window.setTimeout(() => {
              if (!espera.current.has(id)) return;
              espera.current.delete(id);
              void supabase
                .from("contratos")
                .update({
                  status_envio_m2a: "erro",
                  ultimo_erro_m2a: "A sincronização não respondeu a tempo.",
                })
                .eq("id", id);
              resolve({
                type: "M2A_PROGRESS",
                contratoId: id,
                etapa: "erro",
                mensagem: "A sincronização não respondeu a tempo.",
              });
            }, 8 * 60 * 1000);
          });
          cancelarAtual.current = sendToM2A(payload as M2AAutomationPayload);
          const evento = await terminou;
          cancelarAtual.current = null;
          if (cancelado.current) cancelados += 1;
          else if (evento.etapa !== "concluido") erros.current += 1;
        }

        const falhas = erros.current;
        const enviados = Math.max(ids.length - falhas - cancelados, 0);
        if (cancelado.current) {
          failTask(
            cancelados > 0
              ? `Sincronização cancelada. ${cancelados} contrato(s) não foram enviados.`
              : "Sincronização cancelada.",
          );
        } else if (falhas > 0) {
          const resumo = `${enviados} sincronizado(s), ${falhas} com erro.`;
          failTask(resumo);
          notify.error("Sincronização concluída com falhas.", { description: resumo });
        } else {
          finishTask(`Sincronização concluída: ${enviados} contrato(s).`);
          notify.success(`${enviados} contrato(s) sincronizado(s).`);
        }
      } catch (error) {
        const motivo = error instanceof Error ? error.message : "Falha ao sincronizar.";
        failTask(motivo);
        notify.error(motivo);
      } finally {
        setSincronizando(false);
        await qc.invalidateQueries({ queryKey: ["contratos"] });
      }
    },
    [cancelarSincronizacao, failTask, finishTask, qc, sincronizando, startTask, updateProgress],
  );

  const alterarStatus = useCallback(
    async (ids: string[], status: StatusEnvioLote) => {
      if (!ids.length) return;
      const patch =
        status === "erro"
          ? { status_envio_m2a: status }
          : { status_envio_m2a: status, ultimo_erro_m2a: null };
      const { error } = await supabase.from("contratos").update(patch).in("id", ids);
      if (error) {
        notify.error("Não foi possível alterar o status.", { description: error.message });
        return false;
      }
      await logAudit({
        action: "contratos.status_envio_lote",
        entityType: "contrato",
        payload: { ids, status_envio_m2a: status },
      });
      await qc.invalidateQueries({ queryKey: ["contratos"] });
      notify.success(`Status de ${ids.length} contrato(s) alterado para ${status}.`);
      return true;
    },
    [qc],
  );

  return { sincronizando, sincronizar, cancelarSincronizacao, alterarStatus };
}
