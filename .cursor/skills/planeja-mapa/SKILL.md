---
name: planeja-mapa
description: Localiza páginas, rotas, hooks e endpoints do Planeja antes de abrir arquivos. Use ao procurar uma tela, rota TanStack, hook, função ou endpoint do worker em planeja-ia, inclusive /contratos, sincronização M2A, exportação e vps-worker.
---

# Mapa do Planeja

Consultar o índice antes de vasculhar o repositório.

1. Ler `docs/architecture/overview.md` e, conforme o assunto, `modules.md`, `critical-flows.md` e `dependencies.md`.
2. Achar a rota em `src/routeTree.gen.ts` e o arquivo em `modules.md`.
3. Buscar o símbolo com grep. Abrir só o trecho que falta no índice.
4. Se a mudança alterar rota, tabela, export público, endpoint do worker ou edge function, atualizar o doc afetado e a data em `docs/architecture/index-status.md`.

## Contratos

| O quê | Onde |
|-------|------|
| Lista `/contratos` | `src/routes/_authenticated.contratos.tsx` |
| Sincronizar, alterar em lote | `src/features/contratos/useLoteContratos.ts` |
| Filtro por secretaria (nome, sem sigla e sem dotação) | `mesclarFiltroPorNome` em `src/features/perfil/lib.ts`; cadastro manual segue `agruparSecretarias` |
| Exportar PDF e XLSX | `src/components/contratos/ContractReportGenerator.tsx` |
| Planilha da pauta | `src/components/contratos/PautaConsolidadaExporter.tsx` |
| Ficha: enviar ao portal | `src/features/contrato-detalhe/hooks/useEnviarContratoM2A.ts` → `sendToM2A` → `POST /contratos/processar`. `bad_signature` vira frase em `src/lib/m2a/proxy-error.ts` |
| Ficha: ler o que já está no portal | `src/features/contrato-detalhe/hooks/useSincronizarContratoM2A.ts` → `POST /contratos/sincronizar` |
| Aviso que não interrompe o envio | `isIgnorableInformative` em `vps-worker/src/m2a/utils.js`; `tentarEtapa` em `vps-worker/src/m2a/orquestrador-contrato.js` |

Contrato que já tem `m2a_contrato_id`: a lista lê itens e documentos, como a ficha. Contrato sem id: a lista faz o envio completo. O listener da lista só grava esse envio completo.
