# Módulos e responsabilidades

Contagem aproximada: **252** arquivos `.ts`/`.tsx` em `src/`, **373** arquivos fonte no repo (excl. `node_modules`, `dist`). Componentes `ui/*` tratados como biblioteca shadcn (55 arquivos), sem inventário de cada export.

## `src/routes/` — rotas TanStack Router

| Arquivo | Path HTTP | Notas |
|---------|-----------|--------|
| `index.tsx` | `/` | Redireciona para `/dashboard` ou `/login` |
| `login.tsx` | `/login` | Auth email/senha (sem auto-cadastro); `search.redirect` |
| `reset-password.tsx` | `/reset-password` | Recuperação de senha |
| `_authenticated.tsx` | layout | `beforeLoad`: sessão Supabase + `tryRestoreFromTrustedDevice` |
| `_authenticated.dashboard.tsx` | `/dashboard` | KPIs / agenda |
| `_authenticated.processos.tsx` | `/processos` | Lista processos |
| `_authenticated.processos.$id.tsx` | `/processos/$id` | Detalhe → feature `processo-detalhe` |
| `_authenticated.contratos.tsx` | `/contratos` | Lista; filtro pelo nome da secretaria, sem sigla e sem dotação. O cadastro manual continua por sigla. Menu Exportar. ⋯ → Alterar em lote (`useLoteContratos`). Sincronizar lê o portal quando já há `m2a_contrato_id` |
| `_authenticated.contratos.$id.tsx` | `/contratos/$id` | Detalhe → `contrato-detalhe` |
| `_authenticated.importar-contratos.tsx` | `/importar-contratos` | Novo contrato por planilha (botão em `/contratos`); voltar → `/contratos` |
| `_authenticated.irp.tsx` | `/irp` | Novo processo por IRP (botão em `/processos`); `?job=` reabre uma importação; voltar → `/processos` |
| `_authenticated.irp-colunas.tsx` | `/irp-colunas` | Config colunas IRP / órgãos M2A |
| `_authenticated.secretarias.tsx` | `/secretarias` | CRUD secretarias |
| `_authenticated.fornecedores.tsx` | `/fornecedores` | Prepostos/fornecedores |
| `_authenticated.fiscais.tsx` | `/fiscais` | Catálogo servidores (cargo FISCAL) |
| `_authenticated.gestores.tsx` | `/gestores` | Catálogo servidores (cargo GESTOR) |
| `_authenticated.tarefas.tsx` | `/tarefas` | Quadro da equipe (feature `tarefas`); `search` guarda filtros em lista, `tarefa` (painel aberto) e `vista=lista` |
| `_authenticated.configuracoes.tsx` | `/configuracoes` | Etapas do quadro: criar, renomear, cor, ordem, campos, arquivar e restaurar |
| `_authenticated.perfil.tsx` | `/perfil` | Meu perfil (feature `perfil`) |
| `_authenticated.logs.tsx` | `/logs` | Audit logs (gestor/admin) |

Gerado: `src/routeTree.gen.ts` (não editar manualmente).

## `src/features/` — domínio por vertical

Cada feature segue **components/** + **hooks/** + `lib.ts` (helpers locais).

### `tarefas`

| Arquivo | Responsabilidade |
|---------|------------------|
| `lib.ts` | Tipos (`ProcessoResumo`, `CriterioFiltro`), posição fracionária, `urlSegura`, cores sugeridas de etapa, `filtrarTarefas` (busca inclui número/objeto do processo), identificadores por etapa (`identificadoresDaEtapa`, `identificadoresPendentes`, `mesclarIdentificadores`) |
| `hooks.ts` | Queries/mutations (`TAREFAS_KEYS`), anexos, busca de processos |
| `relatorio.ts` | `montarRelatorio` (grupos + indicadores + critérios), `relatorioVazio`, `relatorioTexto`, `exportarRelatorioPdf`, `imprimirRelatorio` (A4), `exportarRelatorioExcel`; identificação opcional via `VITE_RELATORIO_ORGAO/SETOR/LOGO_URL` |
| `tarefas.css` | Tokens visuais do módulo (`--tk-*`, claro/escuro) e `.tk-scroll` |
| `components/ui.tsx` | Primitivos do módulo: `TkButton`/`TkIconButton`/`TkTooltip`, classes `tkInput`/`tkSelect`/`tkMenu*`, `TkField`, `TkBadge`, `SituacaoBadge`/`SituacaoOpcao`, `TkEmpty`, `TkPanelHeader`, `useConfirmDialog` |
| `components/` | `TarefasBoard` (DnD, altura restante da página), `EtapaColumn` (`COLUNA_LARGURA` 250–280 px, faixa de 5 px), `TarefaCard` (título no cartão; números de DFD e pesquisa só nos detalhes), `TarefaSheet`, `AvancoEtapaDialog`, `EtapaDialog`, `CamposDialog`, `FiltrosBar` (chips de critérios), `ProcessoPicker`, `RelatorioMenu` |

### `perfil`

`hooks.ts` (`usePerfil`, `useSalvarPerfil`, `useNomeUsuario`, `useSecretariasOpcoes`) e `lib.ts` (schema zod, `maskTelefone`, `iniciais`). Componente compartilhado: `components/layout/SecretariasMultiSelect.tsx` (aceita `triggerClassName`/`contentClassName`/`itemClassName`). `components/ui/sheet.tsx` e `dialog.tsx` aceitam `hideClose` para cabeçalhos com botão de fechar próprio.

### `contrato-detalhe`

| Hook | Responsabilidade |
|------|------------------|
| `useContratoDetalhe` | Query contrato + relações |
| `useContratoForm` | Form principal, payload M2A |
| `useEnviarContratoM2A` | `sendToM2A` / progresso |
| `useSincronizarContratoM2A` | Lê itens e documentos já gravados no portal (`POST /contratos/sincronizar`) |
| `useItemMutations` | Itens e dotações |

Componentes notáveis: `EnvioM2ASection`, abas atores/documentos/itens.

### `importar-contratos`

| Hook | Responsabilidade |
|------|------------------|
| `useImportarPlanilha` | Upload + parse (`contratoImport`) |
| `useImportQueries` | Jobs `contrato_import_jobs` |
| `useValidacaoPreGeracao` | Validação M2A pré-geração |
| `useAutorizarGeracao` | Autoriza criação de contratos |
| `useContratosDerivados` | Preview agrupamento |
| `useDeleteImportJob` | Remove job |
| `useItemMutations` | Revisão itens importados |
| `usePrepostosState` | Estado prepostos |

### `irp`

| Hook | Responsabilidade |
|------|------------------|
| `useIrpUploadAnalise` | Upload + `analisar()` |
| `useIrpDetalhe` | Job IRP |
| `useIrpJobsList` | Lista jobs |
| `useIrpSalvarResultado` | Persistência resultado |
| `useEnviarProcessoM2A` | Criação processo SRP/comum |
| `useIrpSecretariasM2A` | Config secretarias no job |
| `useIrpDownloads` | Downloads planilhas |
| `useIrpUnidades` | Unidades processamento |
| `useIrpImportRows` | Linhas importadas |

### `processo-detalhe`

| Hook | Responsabilidade |
|------|------------------|
| `useProcessoDetalhe` | Query processo |
| `useProcessoForm` | Edição + sync M2A |
| `useSincronizarProcessoM2A` | Sync documentos/itens M2A (`lib/m2a/sincronizar-contrato`) |
| `useEnviarContratosM2A` | Envio em lote |
| `useDownloadDocumentos` | `downloadM2ADocuments` |
| `useItensConsolidados` | Itens consolidados |
| `useDeleteContratos` | Exclusão contratos |
| `useContratoFlags` | Flags UI |
| `useProcessoSectionsNav` | Navegação abas |

### `secretarias`

| Hook | Responsabilidade |
|------|------------------|
| `useSecretariasQuery` | Lista/filtros |
| `useSecretariaMutations` | CRUD |
| `useSecretariaForm` / `useSecretariaGroupForm` | Formulários |
| `useSecretariasFilters` | Filtros UI |
| `useSecretariaDeleteDialog` | Confirmação delete |

## `src/lib/` — lógica compartilhada

| Módulo | Exports principais |
|--------|-------------------|
| `audit.ts` | `logAudit(opts)`, `logAuditOuAvisa(opts)` — RPC `registrar_auditoria`; falha de gravação aparece na tela |
| `contrato-numbering.ts` | `parseContratoSequencia`, `getNextContratoNumbers` |
| `contratoImport.ts` | `parseContratoXlsx`, `agruparContratos`, tipos `ParsedItem`, `ContratoPreliminar` |
| `irp.ts` | `analisar`, `gerarPlanilhaSecretaria`, tipos `AnaliseIRP` |
| `excel-export.ts` | `exportarRelatorioContratoExcel`, `exportarPautaConsolidadaExcel`, `prepararDadosPautaConsolidada` (exceljs lazy) |
| `export.ts` | `downloadCSV` |
| `workbook.ts` | `readXlsxMatrix` — worker `xlsx-parse.worker.ts` + fallback |
| `xlsx-matrix.ts` | Parse ExcelJS → matriz (usado pelo worker e fallback) |
| `error-handler.ts` | `handleGlobalError` |
| `notify.ts` | Toasts Sonner |
| `query-client.ts` | `queryClient` singleton |
| `system-export.ts` | Exportação administrativa: job na edge `system-export`, download do JSON pronto |
| `trusted-device.ts` | `tryRestoreFromTrustedDevice`, revoke/clear |
| `numeracao-m2a.ts` | Sync numeração (usa client M2A) |
| `validators/*` | Zod/schemas IRP, secretaria, parse |
| `utils/*` | `routeHead`, CPF, normalize |

### `src/lib/m2a/` (barrel: `@/lib/m2a`)

| Arquivo | Papel |
|---------|--------|
| `client.ts` | SSE via proxy: `sendToM2A`, `diagnoseM2A`, `listenM2AProgress`, `requestNumeracaoSync`, tipos progresso |
| `proxy-error.ts` | Traduz `bad_signature` para a frase de assinatura no SSE e no `functions.invoke` |
| `worker.ts` | `fetchProcessoFromWorker` → POST `/processos/sync` |
| `payload.ts` | `buildM2AContractPayload`, normalização itens |
| `sync.ts` | Tipos payload sync processo (`M2aSyncPayload`, …) |
| `snapshot.ts` | Snapshot contratos portal |
| `srp.ts` | `criarProcessoSrpM2A` |
| `comum.ts` | `criarProcessoComumM2A` |
| `documents.ts` | `downloadM2ADocuments`: um arquivo em `/documentos/baixar`; lote em `/documentos/baixar/jobs`, com consulta do andamento e download do ZIP |
| `sse.ts` | `consumeSseBuffer`, `readSseStream` |
| `sincronizar-contrato.ts` | Sync itens/docs M2A (hooks de processo e contrato) |
| `atas.ts` | Participantes, saldos por secretaria (via worker) |
| `orgaos-mapping.ts` | Mapeamento órgãos/UO IRP |
| `normSec.ts` | Normalização nome secretaria |

## `src/hooks/`

| Arquivo | Exports |
|---------|---------|
| `useAuth.tsx` | `AuthProvider`, `useAuth` — roles `admin \| gestor \| operador \| consulta` via `user_roles` |
| `useM2ACatalog.ts` | `useUnidadesGestoras`, `useServidores`, `filterServidoresByUnidade` |
| `useM2APreferences.ts` | Preferências envio M2A por UG |
| `useM2ASync.ts` | Orquestra sync numeração/processos |
| `useTheme.tsx` | Tema claro/escuro |
| `use-mobile.tsx` | Breakpoint mobile |

## `src/contexts/`

- `M2AConnectionProvider` — mede worker, portal e sessão. Verde só com sessão confirmada.
- `ProgressContext` — tracker global de operações longas.

## `src/components/` (domínio)

- `layout/` — `AppShell`, `CommandPalette`, barras de ação, workflow.
- `contratos/` — editores, export pauta, relatório.
- `dashboard/` — KPIs, calendário, lembretes.
- `irp/` — modais/cards IRP compartilhados.
- `importar/` — helpers importação.
- `m2a/` — `ServidoresCatalogPage`.
- `system/` — `GlobalErrorBoundary`.
- `ui/` — shadcn/Radix (reutilizável, sem lógica de negócio).

## `src/integrations/supabase/`

| Arquivo | Papel |
|---------|--------|
| `client.ts` | Browser client tipado `Database` |
| `types.ts` | Schema gerado: tabelas, enums, RPC |

## Postgres (via `types.ts`) — tabelas

**Operacionais:** `processos`, `contratos`, `contrato_itens`, `contrato_item_dotacoes`, `contrato_atores`, `contrato_documentos`, `secretarias`, `cadastro_secretarias`, `unidades_orcamentarias`, `dotacoes`, `dominio_pendencias`, `secretaria_contatos`, `secretaria_unidades_equivalentes`, `numeracao`, `profiles` (+ `telefone`, `cargo`, `endereco`), `profile_secretarias`, `user_roles`, `audit_logs`, `trusted_devices`, `app_files`, `fornecedores_prepostos`.

**Tarefas (Kanban):** `tarefa_etapas`, `tarefa_campos`, `tarefas` (`data_inclusao`), `tarefa_secretarias`, `tarefa_documentos` (DFD, pesquisa, ETP, certame e dados livres), `tarefa_fases` (fases do julgamento), `tarefa_contratos`, `tarefa_anexos` (metadados; arquivos no bucket privado `tarefas-files`), `tarefa_eventos`. RPC `equipe_usuarios()` (id/nome/cargo de ativos). RLS: leitura para autenticados; escrita para admin/gestor/operador (`tarefas_pode_escrever()`).

**Importação:** `contrato_import_jobs`, `contrato_import_itens`, `contrato_import_dotacoes`.

**IRP:** `irp_jobs`, `irp_job_secretarias`, `irp_unidades_processamento`.

**M2A cache/catálogo:** `m2a_unidades_gestoras`, `m2a_servidores`, `m2a_servidor_unidade`, `m2a_atas`, `m2a_itens`, `m2a_contratos_snapshot`, `m2a_envio_logs`, `m2a_envio_preferencias`.

**RPC relevantes:** `next_contrato_number*`, `get_contract_report_data`, `get_pauta_consolidada_*`, `get_contratos_valor_total`, `get_dashboard_contratos_por_secretaria`, `get_secretarias_cpfs`, `has_role`, `consume_trusted_device`, `restore_soft_deleted_process`, `backfill_dominio_orcamentario`, `reconciliar_dominio_orcamentario`, …

## `supabase/functions/`

| Function | Papel |
|----------|--------|
| `m2a-proxy` | Autentica JWT e papel; só encaminha o catálogo `docs/security/m2a-proxy-catalog.md`; assina HMAC v1 e envia `Idempotency-Key` nas criações e no envio |
| `trusted-device` | `issue` / `validate` / `revoke` tokens dispositivo confiável |
| `system-export` | Exportação administrativa (`inventory.json`): base, processos, arquivos, IRP, contratos, importação, M2A, tarefas e logs. `trusted_devices` fica de fora. O artefato não traz bytes de storage |

## `vps-worker/`

- `src/server.js` — registra plugins e rotas.
- `src/auth.js` e `src/hmac.js` — HMAC v1 (`X-Signature-Version`, nonce, método e caminho) e o formato antigo só com corpo. O hook fica no contexto pai das rotas privadas (`createApp`); `/health` fica de fora e devolve só `ok`, `service`, `build` e `uptime_s`. `HOST` padrão é `127.0.0.1`. Download por URL só aceita a URL assinada do bucket `contrato-documentos` no host exato do projeto, ligada ao IP público já conferido, sem redirecionamento.
- `src/replay-store.js` — nonce e resultado idempotente em `vps-worker/data/replay` (ou `REPLAY_STORE_DIR`). Sem esse diretório, a rota privada responde 503.
- `src/m2a/*` — orquestradores portal M2A (contrato, processo SRP/comum, atas, IRP API).
- `src/routes/*` — endpoints listados em `dependencies.md`.

## `database/` + `tools/`

- `database/database-backup.json`, `database/groups/*.json` — snapshots para restore/dev. Não estão neste workspace.
- `tools/import-database.mjs` — plano por padrão. `--apply` grava com service role, na ordem de `inventory.json`. Não apaga catálogo nem usuário Auth sem confirmação explícita.

## `scripts/`

Testes manuais de export pauta (`test-pauta-export.ts`, `.cjs`), referência colunas (`pauta-column-reference.cjs`).
