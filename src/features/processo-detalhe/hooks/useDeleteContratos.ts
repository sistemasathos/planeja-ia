import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/lib/notify";
import { logAuditOuAvisa } from "@/lib/audit";

export function useDeleteContratos(
  processoId: string,
  onSuccess?: () => void,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const { data, error } = await supabase
        .from("contratos")
        .update({ deleted_at: new Date().toISOString() })
        .in("id", ids)
        .select("id");
      if (error) throw error;
      const gravados = (data ?? []).map((row) => row.id);
      if (gravados.length > 0) {
        await logAuditOuAvisa({
          action: "delete",
          entityType: "contrato",
          payload: { ids: gravados, processo_id: processoId },
        });
      }
      return gravados;
    },
    onSuccess: (gravados) => {
      if (gravados.length === 0) {
        notify.error("Nenhum contrato foi excluído.");
      } else {
        notify.success(`${gravados.length} contrato(s) excluído(s)`);
      }
      onSuccess?.();
      qc.invalidateQueries({ queryKey: ["processo-detail", processoId] });
      qc.invalidateQueries({ queryKey: ["contratos"] });
    },
    onError: (e: any) => notify.error(e.message ?? "Falha ao excluir"),
  });
}
