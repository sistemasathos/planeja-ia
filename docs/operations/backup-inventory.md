# Inventário de backup e exportação

Versão 2, 2026-12-03. A exportação manual e o agendado gravam o mesmo formato de JSON. O importador lê `inventory.json`.

Fontes: as 40 tabelas de `src/integrations/supabase/types.ts`, as chaves estrangeiras desse arquivo, as migrations citadas abaixo, `supabase/functions/system-export/inventory.json`, `supabase/functions/system-export/index.ts`, `src/lib/system-export.ts` e `tools/import-database.mjs`. O schema publicado não foi relido.

A ordem é uma só: `inventory.json`. A função e o importador leem esse arquivo. O navegador pede os grupos na ordem que a função devolve.

## Artefato

O produto é `exportacao_administrativa`. `file_content_included` é `false`. O JSON traz as linhas das 39 tabelas e, para storage, caminho e tamanho. Não traz bytes.

O botão grava `jobs/{id}/backup.json`. O cron grava `latest/backup.json` e substitui o objeto anterior. Os dois passam por `withChecksum`: o SHA-256 cobre o JSON sem o campo `checksum_sha256`. O metadado e a resposta também levam `schema_version`, `app_version`, `complete`, avisos, tamanho e data. `complete` fica falso quando falta grupo, uma tabela volta `status: "error"` ou a listagem de storage é interrompida. Tabela vazia com `status: "ok"` e `count: 0` não é falha.

A URL assinada dura 60 segundos e não entra na auditoria.

## Quem dispara

| Caminho | Autenticação | O que grava |
|---|---|---|
| Botão Exportar sistema | admin ou gestor, em `canExportDatabase` | `jobs/{id}/backup.json` e a URL assinada |
| `setup-daily-backup` | admin na função; o RPC é `ensure_daily_backup_cron`, só `service_role` | Agenda `daily-system-backup` |
| `store-backup` | header `x-cron-secret` comparado pelo SHA-256 com `BACKUP_CRON_SECRET` | `latest/backup.json` |

Sem `BACKUP_CRON_SECRET`, `ensureDailyCron` não chama o banco e `setup-daily-backup` responde erro. Não foi consultado se o job existe no projeto publicado.

A expressão fica em `inventory.json`: `0 21 * * *`. A tela mostra `21:00 UTC`, derivado dessa expressão. A função SQL de dois argumentos ainda agenda outro horário até a migration `20261203180000` ser aplicada. O botão não chama essa função.

## Retenção, cifra, RPO e RTO vigentes

Não há outro prazo no código.

| Item | O que está escrito |
|---|---|
| Retenção do agendado | Uma geração. `latest/backup.json` é substituído |
| Cifra | O bucket é criado com `public: false`. Não há chave nem cifra adicional no código |
| RPO do schedule | Um dia, às 21:00 UTC, se o secret existir e o job tiver sido criado |
| RTO | Não há número |

Senha, service role, `BACKUP_CRON_SECRET`, cookie e token não entram no JSON nem no ZIP de dados.

## Auth

`auth.users` não está no pacote. Entram `profiles` e `user_roles`, e os dois apontam para `auth.users` (`20260526180907`). Também apontam para `auth.users`: `m2a_envio_preferencias.user_id` (`20260610021541`) e `contratos.publicado_por` (`20260611123714`).

`trusted_devices` fica de fora. A razão em `inventory.json` é a que vale: a tabela guarda segredo de sessão; depois da restauração o dispositivo é criado de novo.

`tools/import-database.mjs` só grava com `--apply` e com service role. Sem isso, mostra o plano. Não usa a chave anon. `--ensure-auth-users` cria usuário só com `--confirm-auth=CRIAR-USUARIOS-AUTH`, não confirma o e-mail e, se o e-mail já existe com outro UUID, para sem apagar ninguém. Perfil sem usuário Auth correspondente também para a gravação. As demais tabelas entram por upsert. `audit_logs` entra só por insert das linhas cujo `id` ainda não existe: `service_role` não tem `UPDATE` nessa tabela, e a linha antiga não é reescrita.

## Tabelas

`S` entra em `inventory.json`. `I` entra em `DEFAULT_RESTORE_ORDER`. A coluna Pai lista só referência dentro de `public`. Referência a `auth.users` está na seção Auth.

A ordem de `inventory.json` é: base, processos, arquivos, irp, contratos, importação, m2a, tarefas, logs. `app_files` fica antes de `irp_jobs` e de `irp_job_secretarias`.

| Tabela | Classe | S | I | Pai em public |
|---|---|---|---|---|
| `profiles` | perfil | sim | sim | nenhum |
| `user_roles` | papel | sim | sim | nenhum |
| `secretarias` | operacional | sim | sim | nenhum |
| `secretaria_unidades_equivalentes` | operacional | sim | sim | `secretarias` |
| `profile_secretarias` | pessoal | sim | sim | `profiles`, `secretarias` |
| `secretaria_contatos` | pessoal, CPF | sim | sim | `secretarias` |
| `fornecedores_prepostos` | pessoal, CNPJ | sim | sim | nenhum |
| `numeracao` | operacional | sim | sim | nenhum |
| `m2a_unidades_gestoras` | catálogo M2A | sim | sim | nenhum |
| `m2a_servidores` | pessoal, catálogo M2A | sim | sim | nenhum |
| `m2a_servidor_unidade` | catálogo M2A | sim | sim | `m2a_servidores`, `m2a_unidades_gestoras` |
| `processos` | operacional | sim | sim | `profiles`, `secretarias` |
| `irp_unidades_processamento` | operacional | sim | sim | `secretarias` |
| `irp_jobs` | operacional | sim | sim | `profiles`, `processos`, `m2a_unidades_gestoras`, `m2a_servidores`, `app_files` |
| `irp_job_secretarias` | operacional | sim | sim | `irp_jobs`, `secretarias`, `m2a_servidores`, `app_files` |
| `contratos` | operacional | sim | sim | `processos`, `secretarias`, `profiles` |
| `contrato_itens` | operacional | sim | sim | `contratos` |
| `contrato_item_dotacoes` | operacional | sim | sim | `contrato_itens`, `secretarias` |
| `contrato_atores` | pessoal | sim | sim | `contratos` |
| `contrato_documentos` | metadado de arquivo | sim | sim | `contratos` |
| `contrato_import_jobs` | operacional | sim | sim | `processos` |
| `contrato_import_itens` | operacional | sim | sim | `contrato_import_jobs` |
| `contrato_import_dotacoes` | operacional | sim | sim | `contrato_import_jobs`, `contrato_import_itens` |
| `m2a_atas` | cache M2A | sim | sim | `processos` |
| `m2a_itens` | cache M2A | sim | sim | `processos` |
| `m2a_contratos_snapshot` | cache M2A | sim | sim | `processos` |
| `m2a_envio_preferencias` | pessoal | sim | sim | `secretarias` |
| `tarefa_etapas` | operacional | sim | sim | nenhum |
| `tarefa_campos` | operacional | sim | sim | `tarefa_etapas` |
| `tarefas` | operacional | sim | sim | `tarefa_etapas`, `processos`, `profiles` |
| `tarefa_secretarias` | operacional | sim | sim | `tarefas`, `secretarias` |
| `tarefa_anexos` | operacional | sim | sim | `tarefas` |
| `tarefa_documentos` | operacional | sim | sim | `tarefas` |
| `tarefa_fases` | operacional | sim | sim | `tarefas` |
| `tarefa_contratos` | operacional | sim | sim | `tarefas`, `contratos` |
| `tarefa_eventos` | auditoria | sim | sim | `tarefas` |
| `app_files` | metadado de arquivo | sim | sim | `profiles` |
| `m2a_envio_logs` | auditoria | sim | sim | `contratos` |
| `audit_logs` | auditoria | sim | sim | `profiles` |
| `trusted_devices` | sessão | não | não | nenhum em `public`; `user_id` aponta para `auth.users` |

`tarefa_documentos`, `tarefa_fases` e `tarefa_contratos` têm a chave nas migrations `20261118200000`. O `Relationships` gerado desses três está vazio. A migration é a fonte.

`upload_file_id` e `output_file_id` aceitam nulo. Quando estão preenchidos, a chave para `app_files` é imediata. O grupo `arquivos` vem antes de `irp`.

`GROUP_FILES` segue `group_order`. O modo `--groups` abre os nove JSON, inclusive `irp.json`, `importacao.json`, `arquivos.json` e `logs.json`. Arquivo ausente é ignorado com aviso.

O importador não apaga o catálogo M2A. Isso só ocorre com `--apply`, `--reset-m2a-catalog` e `--confirm-reset=APAGAR-CATALOGO-M2A`, e o script imprime a contagem de cada tabela antes de apagar.

Não há `database/*.json` neste workspace. `docs/architecture/deploy.md` manda não versionar esses arquivos.

## Buckets

| Bucket | Classe | JSON | Motivo da exclusão, quando há |
|---|---|---|---|
| `irp-files` | arquivo binário | não | `storage_excluded`: o pacote não copia o conteúdo. O metadado pode continuar em `app_files` e em `irp_jobs.upload_file_id` |
| `contrato-documentos` | arquivo binário | caminho e tamanho | o byte permanece no bucket |
| `tarefas-files` | arquivo binário | caminho e tamanho | o byte permanece no bucket |
| `system-backups` | destino | não entra no próprio pacote | evita o backup copiar a si mesmo |

Um bucket com nome fora desses quatro entra no índice se `listBuckets` o devolver. A listagem pagina de mil em mil, para em 10 mil itens ou no oitavo nível e marca `truncated`. O schema publicado não foi listado.

## Fora do pacote, com a razão

| Objeto | Razão |
|---|---|
| `trusted_devices` | Segredo de sessão. Não restaurar o token |
| `auth.users`, senha, sessão, refresh token | Estado de autenticação. O pacote não recria login |
| `BACKUP_CRON_SECRET`, service role, chave anon | Segredo de operação. Fica só no ambiente |
| Conteúdo de `irp-files` | Volume e a regra já escrita em `inventory.json`. Sem o arquivo, o job de IRP perde a planilha |
| Conteúdo binário | O JSON guarda o índice. O navegador não recebe base64 das linhas nem dos arquivos |
| Gerações anteriores de `latest/backup.json` | O upload substitui o objeto. Não há arquivo do dia anterior |
| Cópia do código-fonte | O artefato é só o JSON de dados |

## O que continua de fora da prova

O schema e os buckets publicados não foram relidos. A função SQL de dois argumentos só fica na mesma expressão depois da migration `20261203180000`. A gravação do importador recusa artefato incompleto, `schema_version` diferente e chave estrangeira que não aparece no próprio arquivo, salvo flag explícita. Coluna desconhecida no destino interrompe, salvo `--allow-unknown-columns`, que relata o nome e só então omite.
