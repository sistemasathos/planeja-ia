# Topologia

Registro de SEQ-01. Nenhum secret aparece aqui. `supabase/config.toml` não foi alterado. Nenhum `supabase link`, `db push`, deploy ou teste remoto foi executado.

## Ambientes

| Ambiente | O que existe | Referência |
|---|---|---|
| Produção | Supabase usado pelo site público | `bgvbfobqtqvwudxkpcuh` |
| CLI local | `project_id` em `supabase/config.toml` | `axscgnytfveheclsstim` |
| Homologação | Nenhuma referência no repositório | não identificada |
| Desenvolvimento | Vite na porta 3000 neste Mac | sem projeto Supabase próprio |

Os dois project refs são projetos diferentes. A CLI, se omitir `--project-ref`, usa o `project_id` do `config.toml`. Esse arquivo continua com `axscgnytfveheclsstim`.

## Produção confirmada

| Peça | Valor | Onde está no código |
|---|---|---|
| Site | `https://planeja.sistemasathos.com` | `public/CNAME`, `src/lib/utils/route-head.ts`, workflow com `VITE_BASE_PATH=/` |
| Repositório Pages | `sistemasathos/planeja-ia` | `.github/workflows/deploy-github-pages.yml` |
| DNS do site | CNAME `planeja` para `sistemasathos.github.io`, só DNS | `docs/architecture/deploy.md` |
| Supabase | `https://bgvbfobqtqvwudxkpcuh.supabase.co` | exemplo de importação em `docs/architecture/deploy.md` |
| Worker | `https://worker.sistemasathos.com` | hostname público do túnel; a URL real fica no secret `M2A_WORKER_URL` |
| Máquina do worker | PC Windows, tarefa `PlanejaWorker` | processo Node escuta em `127.0.0.1:8080` |
| Túnel | Cloudflare nomeado `planeja-worker` | alcança o loopback da mesma máquina |
| Portal externo | `M2A_BASE_URL` | exemplo versionado: `http://precodereferencia.m2atecnologia.com.br` |

Não há projeto de homologação nomeado. Restauração e teste de RLS que exijam banco isolado continuam sem alvo.

## Variáveis

Valores reais ficam fora do Git. A tabela lista só o nome, o arquivo de exemplo e quem lê.

| Nome | Onde se configura | Quem lê |
|---|---|---|
| `VITE_SUPABASE_URL` | `.env` do front; secret do Actions | `src/integrations/supabase/client.ts`, `src/lib/m2a/client.ts`, `src/lib/m2a/documents.ts` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `.env` do front; secret do Actions | os mesmos clientes |
| `VITE_BASE_PATH` | workflow, valor `/` | Vite |
| `VITE_RELATORIO_ORGAO`, `VITE_RELATORIO_SETOR`, `VITE_RELATORIO_LOGO_URL` | variables do Actions | relatório de Acompanhamento |
| `M2A_BASE_URL`, `M2A_USERNAME`, `M2A_PASSWORD`, `SHARED_SECRET` | `vps-worker/.env` na máquina do worker | `vps-worker/src/config.js` |
| `PORT`, `HOST`, `LOG_LEVEL`, `M2A_MAX_CONCURRENCY` | `vps-worker/.env` | `vps-worker/src/config.js` |
| `GEMINI_API_KEY` | `vps-worker/.env`, opcional | `vps-worker/src/config.js` |
| `M2A_WORKER_URL`, `M2A_WORKER_SHARED_SECRET` | secrets da Edge Function | `supabase/functions/m2a-proxy/index.ts` |
| `BACKUP_CRON_SECRET` | secret da função `system-export` | `supabase/functions/system-export/index.ts` |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | injetados pelo runtime da função | `m2a-proxy`, `trusted-device`, `system-export` |
| `BACKEND_URL`, `BACKEND_SERVICE_KEY` | ambiente do script de importação | `tools/import-database.mjs` com `--apply`. A chave anon não entra |

`M2A_WORKER_SHARED_SECRET` e `SHARED_SECRET` são o mesmo segredo nos dois lados. O navegador não recebe esse valor.

O código de `system-export` lê `BACKUP_CRON_SECRET`. O nome `CRON_SECRET`, citado antes em `deploy.md`, não é o nome lido pela função.
