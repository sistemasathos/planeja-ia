# Matriz de permissões — proposta

Estado: aprovada em 03/12/2026. A decisão foi manter este acesso e não gerar migration. A leitura com `USING (true)` continua do órgão inteiro. Nenhuma policy ou grant foi alterado.

Fonte: `docs/security/rls-storage-inventory.md`, o guard de `src/routes/_authenticated.tsx`, o menu em `src/components/layout/nav-config.ts` e `src/hooks/useAuth.tsx`, o proxy em `supabase/functions/m2a-proxy/index.ts` e a exportação em `supabase/functions/system-export/index.ts`.

Um usuário pode acumular papéis. A policy passa se qualquer `has_role` citado for verdadeiro. No menu, `isGestor` significa admin ou gestor. `isAdmin` significa só admin. `consulta` não tem grant próprio: entra como `authenticated` e só passa onde a policy não exige outro papel.

`anon` não fica com grant de tabela no replay das migrations. Sem sessão, o layout `_authenticated` redireciona para `/login` antes da página montar. `service_role` ignora RLS e fica restrito a edge function e rotina de servidor. Em `audit_logs`, esse papel não tem `UPDATE`.

## Escopo

A leitura com `USING (true)` é do órgão inteiro. Não há filtro por secretaria, unidade, dotação ou registro atribuído nessas policies. Esta proposta mantém esse escopo. Isolamento por secretaria não entra em migration enquanto essa regra não for escrita e aprovada.

## Leitura

Quem está na coluna lê a linha inteira, salvo onde a célula diz o contrário.

| Dado | sem sessão | consulta | operador | gestor | admin |
|---|---|---|---|---|---|
| Processos, contratos, itens de contrato, jobs e filhos de importação, jobs de IRP, atas, itens M2A, unidade do servidor, unidades gestoras, numeração | não | sim | sim | sim | sim |
| Demandas e tabelas `tarefa_*`, inclusive `tarefa_eventos` | não | sim | sim | sim | sim |
| Metadados em `app_files` | não | sim | sim | sim | sim |
| Objetos de `contrato-documentos` e de `tarefas-files` | não | sim | sim | sim | sim |
| Objetos de `irp-files` | não | dono, ou admin/gestor, ou a própria linha em `app_files` | igual | sim | sim |
| Atores do contrato, prepostos, snapshot de contratos M2A, logs de envio | não | não | sim | sim | sim |
| Secretarias, pelas colunas liberadas, sem CPF | não | não | sim | sim | sim |
| CPF de secretaria, via `get_secretarias_cpfs` | não | não | não | sim | sim |
| `secretaria_contatos` direto na tabela | não | não | não | não | não |
| Servidores M2A (`m2a_servidores`) | não | não | não | sim | sim |
| Perfil alheio em `profiles` | não | não | não | sim | sim |
| O próprio `profiles` | não | sim | sim | sim | sim |
| Nome e cargo dos ativos, via `equipe_usuarios` | não | sim | sim | sim | sim |
| O próprio papel em `user_roles`; admin lê os demais | não | o próprio | o próprio | o próprio | todos |
| `audit_logs` | não | não | não | sim | sim |
| Preferência de envio M2A | não | a própria linha | a própria linha | a própria linha | a própria linha |
| Dispositivo confiável | não | o próprio | o próprio | o próprio | o próprio |

`equipe_usuarios` é `SECURITY DEFINER`. Devolve id, nome e cargo. Não devolve e-mail, telefone nem endereço. A tela de acompanhamento chama essa função em `src/features/tarefas/hooks.ts`.

## Escrita e exclusão

| Ação | consulta | operador | gestor | admin |
|---|---|---|---|---|
| Inserir e atualizar processo, contrato, item, importação, IRP, atas e itens M2A | não | sim | sim | sim |
| Excluir processo, contrato, item de contrato, job de importação e preposto | não | não | sim | sim |
| Excluir dotação de item, ata e item M2A | não | sim | sim | sim |
| Inserir, atualizar e excluir secretaria, unidade equivalente, unidade de processamento, unidade gestora e vínculo servidor-unidade | não | não | sim | sim |
| Numeração: insert, update e delete | não | não | sim | sim |
| Inserir arquivo em `app_files` com `created_by` da sessão | não | sim | sim | sim |
| Excluir linha de `app_files` | não | não | não | sim |
| Gravar demanda (`tarefas_pode_escrever`) | não | sim | sim | sim |
| Inserir log de envio M2A | não | sim | sim | sim |
| Alterar a própria preferência de envio | sim | sim | sim | sim |
| Inserir ou apagar papel em `user_roles` pela tabela | não | não | não | não |
| Inserir em `audit_logs` pela tabela | não | não | não | não |
| Gravar auditoria por `registrar_auditoria` | não | sim | sim | sim |
| Atualizar ou apagar `audit_logs` | não | não | não | não |

`numeracao.num_delete` cita só admin. `num_update_manager` é `FOR ALL` para admin ou gestor e continua ao lado. Na soma das policies permissivas, gestor também exclui numeração.

`user_roles_admin_all` é `FOR ALL` para admin. O grant de `authenticated` nessa tabela é só `SELECT`, então o admin autenticado não insere papel por essa policy.

A limpeza de `audit_logs` vencido continua em `cleanup_logs_e_jobs`, só com admin no corpo e só para `service_role` no `EXECUTE`.

## Dados pessoais

| Dado | Quem chega nele |
|---|---|
| CPF de secretaria | admin ou gestor, só por `get_secretarias_cpfs` e `upsert_secretaria_contato` |
| CPF de servidor no catálogo M2A | admin ou gestor, pela tabela `m2a_servidores` |
| Nome e CNPJ de fornecedor em `m2a_atas` | qualquer autenticado lê, porque o select é `USING (true)`; a escrita por `sync_m2a_atas_fornecedor_from_snapshot` também está aberta a qualquer autenticado |
| E-mail e telefone do próprio perfil | o dono da linha |
| E-mail e telefone de outro perfil | admin ou gestor, pelo select de `profiles` |
| Nome e cargo dos ativos | qualquer autenticado, por `equipe_usuarios` |

## Exportação, restauração, portal e papéis

| Ação | Onde a trava está | sem sessão | consulta | operador | gestor | admin |
|---|---|---|---|---|---|---|
| Abrir página autenticada | `_authenticated` `beforeLoad` | não | sim | sim | sim | sim |
| Ver Auditoria no menu e abrir `/logs` | menu `adminOnly` e `beforeLoad` da rota | não | não | não | sim | sim |
| Exportar tabelas | botão chama `exportFullSystem` só se `isGestor`; a função `canExportDatabase` exige admin ou gestor | não | não | não | sim | sim |
| Agendar backup diário | botão só com `isAdmin`; `ensure_daily_backup_cron` não tem `EXECUTE` para `authenticated` | não | não | não | não | a tela chama; o grant da função não está em `authenticated` |
| Enviar ou ler o portal | `m2a-proxy` exige admin, gestor ou operador na tabela `user_roles` | 401 | 403 | sim | sim | sim |
| Restaurar processo com `deleted_at` | corpo da função exige admin; `EXECUTE` foi revogado de `authenticated` em `20260630205738` e não voltou | não | não | não | não | não, pela sessão |
| Conceder ou tirar papel | não há insert de `authenticated` em `user_roles` | não | não | não | não | não, pela sessão |

`src/lib/m2a/snapshot.ts` chama `sync_m2a_snapshot`, que exige admin, gestor ou operador, e em seguida chama `sync_m2a_atas_fornecedor_from_snapshot`. Essa segunda função é `SECURITY DEFINER`, não chama `has_role` e está com `EXECUTE` para `authenticated`. Uma sessão `consulta` que invoque a RPC direto atualiza `fornecedor_nome` e `fornecedor_cnpj` em `m2a_atas`.

`restore_soft_deleted_process` existe no tipo gerado e não tem chamada em `src/`.

## Arquivos

| Bucket | Ler | Gravar | Substituir | Excluir |
|---|---|---|---|---|
| `irp-files` | dono, admin, gestor, ou linha própria em `app_files` com o mesmo caminho | dono | dono, admin ou gestor | dono, admin ou gestor |
| `contrato-documentos` | qualquer autenticado do bucket | qualquer autenticado do bucket | qualquer autenticado do bucket | admin ou gestor |
| `tarefas-files` | qualquer autenticado do bucket | quem `tarefas_pode_escrever` aceita | o mesmo | o mesmo |
| `system-backups` | sem policy nas migrations | sem policy nas migrations | sem policy nas migrations | sem policy nas migrations |

O delete largo de `contrato-documentos` em `20260526202342` fica dentro de `EXCEPTION WHEN duplicate_object`. O nome já existe desde `20260526194323`, então a policy que permanece exige admin ou gestor.

Nenhuma policy de arquivo olha a secretaria do registro. O acesso desta tabela é o aprovado. Apertar `contrato-documentos` ou `tarefas-files` exige outra decisão.

## Decisão de 03/12/2026

Não há migration nova. A leitura `USING (true)` permanece do órgão. `sync_m2a_atas_fornecedor_from_snapshot` permanece chamável por qualquer autenticado. `EXECUTE` de `restore_soft_deleted_process` permanece fora de `authenticated`.

Policies permissivas de nomes diferentes continuam somadas. A `*_operational` antiga permanece. Removê-la sem teste no Postgres pode mudar um `FOR ALL` que ainda alarga a ação.

`20261203190000_dominio_unidade_dotacao.sql` não mexe nessas policies. `cadastro_secretarias`, `unidades_orcamentarias` e `dotacoes` seguem a leitura de secretaria: admin, gestor ou operador. A escrita é admin ou gestor. `dominio_pendencias` é leitura de admin ou gestor. `consulta` não lê essas tabelas. `backfill_dominio_orcamentario` não tem `EXECUTE` para `authenticated`.
