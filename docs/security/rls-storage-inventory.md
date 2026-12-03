# Inventário de RLS, grants, RPCs e Storage

Fonte: as 87 migrations em `supabase/migrations`, em ordem de nome. O replay aplica `CREATE`/`DROP POLICY`, `GRANT`/`REVOKE`, `ENABLE ROW LEVEL SECURITY`, `CREATE TABLE`, `CREATE FUNCTION` e os blocos `DO` que criam as policies de `tarefa_*`. As policies das tabelas anteriores não foram alteradas. `20261203190000_dominio_unidade_dotacao.sql` acrescenta policies nas quatro tabelas novas.

Não há projeto de homologação. `supabase/config.toml` aponta para `axscgnytfveheclsstim`. A produção informada é `bgvbfobqtqvwudxkpcuh`. Nenhum dos dois foi consultado. Este arquivo não é o schema que está no ar.

## Divergências

- O schema efetivo é desconhecido. Migration aplicada pela metade, policy criada no painel ou grant fora do Git não aparece aqui.
- O responsável informou, em 03/12/2026, que aplicou `20261203160000_audit_registrar.sql`. Este replay não foi conferido de novo em `pg_policies`. No arquivo, `audit_logs` não aceita insert de `authenticated`.
- `system-backups` é usado por `supabase/functions/system-export/index.ts` e pelo agendamento no `AppShell`. Nenhuma migration cria esse bucket nem policy para ele.
- `m2a_agentes_planejamento` e `m2a_unidades_orcamentarias` foram criadas e depois removidas em `20260615135012`. Não entram na lista viva.
- Não há `CREATE VIEW` nem `CREATE POLICY ... AS RESTRICTIVE`. Toda policy encontrada é permissiva: no mesmo comando, elas se somam.
- `service_role` ignora RLS na plataforma. O grant `ALL` abaixo não é o que limita esse papel.
- `anon` não fica com privilégio de tabela no replay. O acesso anônimo às tabelas abaixo depende de grant que não está nas migrations.

`src/integrations/supabase/types.ts` nomeia as 44 tabelas vivas, incluindo `cadastro_secretarias`, `unidades_orcamentarias`, `dotacoes` e `dominio_pendencias`. Funções só de trigger (`handle_new_user`, `touch_updated_at`, `tarefas_registrar_evento`, `audit_logs_fixar_origem`, `audit_logs_impedir_alteracao`, `profiles_protect_sensitive_columns`, `audit_redigir`) e as funções internas `nome_secretaria`, `chave_nome_secretaria` e `contagens_operacionais_dominio` não estão no tipo do cliente. `backfill_dominio_orcamentario` e `reconciliar_dominio_orcamentario` estão. O `EXECUTE` delas foi revogado de `public`, `anon` e `authenticated`.

## Como ler a tabela

Grant de `authenticated`: `S` select, `I` insert, `U` update, `D` delete. `service_role` está `ALL`, salvo `audit_logs`, que fica `S`, `I` e `D` — o `UPDATE` foi revogado.

`consulta` não tem grant próprio. Entra como `authenticated`. Onde a policy é `USING (true)`, `consulta` lê. Onde a policy cita só `admin`, `gestor` ou `operador`, `consulta` não passa.

Policy marcada com `*` usa `USING (true)` ou `WITH CHECK (true)`.

| Tabela | Classe | authenticated | Policies que permanecem |
|---|---|---|---|
| `profiles` | pessoal | SIU | dono insere e atualiza o próprio id; select do próprio, de admin ou de gestor |
| `profile_secretarias` | pessoal | SIUD | dono ou admin; select também de gestor |
| `user_roles` | pessoal | S | select do próprio ou de admin; `user_roles_admin_all` é `FOR ALL` para admin, mas o grant de `authenticated` é só `S` |
| `trusted_devices` | segredo | SUD | dono lê, revoga e apaga; insert não está no grant de `authenticated` |
| `secretarias` | operacional | IUD e select por coluna | `sec_modify_gestor` é `FOR ALL` para admin ou gestor; `sec_select_auth` é select para admin, gestor ou operador |
| `cadastro_secretarias` | operacional | SIUD | select para admin, gestor ou operador; insert, update e delete para admin ou gestor |
| `unidades_orcamentarias` | operacional | SIUD | igual a `cadastro_secretarias` |
| `dotacoes` | operacional | SIUD | igual a `cadastro_secretarias` |
| `dominio_pendencias` | operacional | S | select para admin ou gestor; escrita só pela função `backfill_dominio_orcamentario` |
| `secretaria_contatos` | pessoal | SIUD | `deny direct access` com `USING (false)` e `WITH CHECK (false)` |
| `secretaria_unidades_equivalentes` | operacional | SIUD | admin ou gestor nas quatro ações |
| `processos` | operacional | SIUD | select `*`; delete admin ou gestor; insert e update para admin, gestor ou operador |
| `contratos` | operacional | SIUD | igual a `processos` |
| `contrato_itens` | operacional | SIUD | select `*`; delete admin ou gestor; insert e update operacionais |
| `contrato_item_dotacoes` | operacional | SIUD | duas policies por insert, update e delete; a efetiva é admin, gestor ou operador |
| `contrato_atores` | pessoal | SIUD | select admin, gestor ou operador; insert, update e delete têm a policy operacional e outra de outro nome |
| `contrato_documentos` | arquivo | SIUD | select `*`; insert, update e delete duplicados como em `contrato_atores` |
| `numeracao` | operacional | SIUD | select `*`; `num_update_manager` é `FOR ALL` para admin ou gestor, ao lado de insert, update e delete |
| `fornecedores_prepostos` | pessoal | SIUD | select, insert e update para admin, gestor ou operador; delete admin ou gestor |
| `contrato_import_jobs` | operacional | SIUD | select `*`; delete admin ou gestor; insert e update operacionais |
| `contrato_import_itens` | operacional | SIUD | select `*`; policies de escrita duplicadas |
| `contrato_import_dotacoes` | operacional | SIUD | select `*`; policies de escrita duplicadas |
| `irp_jobs` | operacional | SIUD | select `*`; policies de escrita duplicadas |
| `irp_job_secretarias` | operacional | SIUD | select `*`; policies de escrita duplicadas |
| `irp_unidades_processamento` | operacional | SIUD | select `*`; `uni_modify` é `FOR ALL` para admin ou gestor |
| `m2a_unidades_gestoras` | operacional | SIUD | select `*`; `FOR ALL` de escrita para admin ou gestor |
| `m2a_servidores` | pessoal | SIUD | `FOR ALL` e select só para admin ou gestor |
| `m2a_servidor_unidade` | operacional | SIUD | select `*`; `FOR ALL` de escrita para admin ou gestor |
| `m2a_atas` | operacional | SIUD | select `*`; insert e update duplicados; delete operacional |
| `m2a_itens` | operacional | SIUD | igual a `m2a_atas` |
| `m2a_contratos_snapshot` | operacional | SIUD | select admin, gestor ou operador; insert e update duplicados |
| `m2a_envio_logs` | auditoria | SI | select e insert para admin, gestor ou operador |
| `m2a_envio_preferencias` | operacional | SIUD | as quatro ações só na linha do próprio usuário |
| `audit_logs` | auditoria | S | select admin ou gestor; insert só `service_role` neste replay |
| `app_files` | arquivo | SIUD | select `*`; delete admin; insert do próprio autor se for admin, gestor ou operador |
| `tarefa_etapas`, `tarefa_campos`, `tarefas`, `tarefa_secretarias`, `tarefa_anexos`, `tarefa_documentos`, `tarefa_fases`, `tarefa_contratos` | operacional | SIUD | select `*`; escrita por `tarefas_pode_escrever()`, que é admin, gestor ou operador |
| `tarefa_eventos` | auditoria | S | select `*` |

`secretarias`: `20260611123442` revoga `SELECT` da tabela e devolve `SELECT` das colunas então existentes, sem CPF. `20260611134222` apaga `m2a_gestor_cpf` e `m2a_fiscal_cpf`. O CPF passa a viver em `secretaria_contatos`, sem leitura direta.

## Policies que se somam

A migration `20260601000200` criou policies `*_operational` e `*_delete_manager`. Migrations posteriores criaram policies de outro nome e não removeram essas. Como são permissivas, a mais estreita não aperta a mais larga.

Nas tabelas de contrato, importação, IRP e cache M2A, o par que permanece pede admin, gestor ou operador para insert e update, e admin ou gestor para delete. `consulta` não entra por essas policies. O select `*` dessas tabelas, sim, inclui `consulta`.

`numeracao.num_delete` pede admin. `num_update_manager` é `FOR ALL` para admin ou gestor e continua no replay. Para delete, a `FOR ALL` é a mais larga.

`m2a_servidores_select_privileged` e `m2a_servidores_modify` ficam as duas em admin ou gestor. Operador não lê essa tabela neste replay. A migration `20260615135820` diz que o CPF de servidor não fica visível para operador.

`user_roles_admin_all` não entrega insert ao admin autenticado: o grant de `authenticated` nessa tabela é só select.

## Leitura `USING (true)`

Para qualquer `authenticated`, inclusive `consulta`: `app_files`, `contrato_documentos`, `contrato_import_dotacoes`, `contrato_import_itens`, `contrato_import_jobs`, `contrato_itens`, `contratos`, `irp_job_secretarias`, `irp_jobs`, `irp_unidades_processamento`, `m2a_atas`, `m2a_itens`, `m2a_servidor_unidade`, `m2a_unidades_gestoras`, `numeracao`, `processos` e as nove tabelas `tarefa_*` listadas acima.

Não há, nestas migrations, filtro por secretaria nessas leituras. Este inventário não decide se essa leitura compartilhada deve continuar.

## Funções

`SECURITY DEFINER` com `EXECUTE` para `authenticated`. O `search_path` está fixo. A função atravessa RLS e a checagem abaixo está no corpo da última definição:

| Função | Quem chama | Checagem no corpo |
|---|---|---|
| `has_role(uuid, app_role)` | `authenticated`, `service_role` | lê `user_roles` |
| `get_secretarias_cpfs(uuid[])` | `authenticated`, `service_role` | admin ou gestor; devolve CPF |
| `upsert_secretaria_contato(uuid, text, text)` | `authenticated`, `service_role` | admin ou gestor; grava CPF |
| `equipe_usuarios()` | `authenticated`, `service_role` | qualquer sessão; devolve id, nome e cargo dos ativos |
| `sync_m2a_snapshot(uuid, jsonb)` | `authenticated`, `service_role` | admin, gestor ou operador |
| `sync_m2a_atas_fornecedor_from_snapshot(uuid)` | `authenticated`, `service_role` | sem checagem de papel; qualquer sessão autenticada atualiza nome e CNPJ do fornecedor em `m2a_atas` |
| `registrar_auditoria(text, text, uuid, jsonb, text)` | `authenticated` | admin, gestor ou operador; o responsável informou que a migration entrou em 03/12/2026 |

`SECURITY DEFINER` sem `EXECUTE` para `authenticated`: `cleanup_logs_e_jobs` (o corpo exige admin), `consume_trusted_device`, `dedupe_m2a_itens`, `ensure_daily_backup_cron`, `handle_new_user`, `next_contrato_number`, `next_contrato_number_for_base`, `next_contrato_numbers_batch`, `next_contrato_numbers_batch_for_base`, `profiles_protect_sensitive_columns`, `setup_daily_backup_cron`, `tarefas_registrar_evento`.

`ensure_daily_backup_cron` e `setup_daily_backup_cron` recebem `p_secret text`. `search_path` inclui `public, extensions`.

`get_pauta_consolidada_data(uuid)` fica só com `service_role`. As outras RPCs de relatório (`get_contract_report_data`, `get_multiple_contracts_report_data`, `get_pauta_consolidada_full`, `get_contratos_valor_total`, `get_dashboard_contratos_por_secretaria`, `sync_m2a_contract_dates_from_snapshot`) são invoker: RLS da sessão vale. `search_path` de `touch_updated_at`, `get_contract_report_data` e `get_multiple_contracts_report_data` foi fixado em `public` por `ALTER FUNCTION` em `20260610022550`, depois da última substituição desses três.

`restore_soft_deleted_process(uuid)` é invoker, `search_path public`, e o corpo só segue se `has_role(..., 'admin')`. `20260630205738` revoga `EXECUTE` de `PUBLIC`, `anon` e `authenticated`. Nenhuma migration posterior devolve esse grant. `service_role` conserva o grant de `20260611133348`. Não há chamada em `src/`, só o tipo gerado.

`set_updated_at` continua com `EXECUTE` para `PUBLIC`.

## Storage

Os três buckets criados nas migrations são privados (`public = false`).

| Bucket | Limite | Select | Insert | Update | Delete |
|---|---|---|---|---|---|
| `irp-files` | não definido na migration | dono, admin, gestor, ou linha em `app_files` do mesmo autor e caminho | dono | dono, admin ou gestor | dono, admin ou gestor |
| `contrato-documentos` | não definido na migration | qualquer autenticado do bucket | qualquer autenticado do bucket | qualquer autenticado do bucket | admin ou gestor |
| `tarefas-files` | 25 MB | qualquer autenticado do bucket | `tarefas_pode_escrever()` | `tarefas_pode_escrever()` | `tarefas_pode_escrever()` |

Nenhuma dessas policies olha a secretaria do registro. `contrato-documentos` não exige o dono do objeto. `system-backups` não está neste conjunto.

## O que este inventário não faz

A proposta que apenas descreve este acesso, sem policy nova, está em `docs/security/permission-matrix.md`. Leitura por secretaria continua sem decisão.
