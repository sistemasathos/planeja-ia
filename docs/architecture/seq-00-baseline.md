# SEQ-00 — baseline

**Branch:** `dev`  
**Commit:** `5acdf9243a389d25072414b11abf4def0609c740`  
**Mensagem:** `correcao`  
**Data do commit:** 2026-12-03 10:11:29 -0300  
**`origin/main`:** o mesmo commit. `git rev-list --left-right --count origin/main...HEAD` = `0 0`.  
**Produção:** nenhum deploy, push, link ou migração remota nesta tarefa.

O commit auditado e o `HEAD` são o mesmo. A árvore de trabalho tem alterações locais anteriores a esta tarefa. Elas foram preservadas e não foram revisadas como commit.

## Gerenciadores

| Parte | Comando de instalação que o repositório já usa | Lockfile |
|---|---|---|
| Front e workflow de Pages | `bun install --frozen-lockfile` | `bun.lock` |
| Worker | `npm` no diretório `vps-worker` | `vps-worker/package-lock.json` |

Há também `package-lock.json` na raiz. O workflow `.github/workflows/deploy-github-pages.yml` instala com Bun. Nenhum lockfile foi alterado. Bun 1.4.2, Node v26.8.2 e npm 11.19.1 estavam disponíveis. `node_modules` do front e do worker já existiam; nada foi reinstalado.

## Scripts que existem no commit auditado

Front:

- `dev`, `build`, `build:dev`, `preview`, `lint`, `format`
- `test:pauta`
- `import:db`, `import:db:dry`, `import:db:groups`

Não existem `typecheck`, `test` nem `check`.

Worker no commit: `start` e `dev`. Não existe `test` nesse commit.

## Scripts que só existem na árvore de trabalho

- Front: `test:export-inventory`
- Worker: `test`

## Comandos executados nesta árvore

| Comando | Resultado |
|---|---|
| `bun run lint` | FALHOU. 1 erro e 3 avisos. Erro: `src/features/processo-detalhe/components/ContratosVinculadosTab.tsx:134` `prefer-const` em `list`. Avisos de `react-hooks/exhaustive-deps` em `DocumentosEditor.tsx:142`, `useSincronizarProcessoM2A.ts:112` e `_authenticated.irp.tsx:77`. Esses arquivos não estão no diff local. |
| `bun run build` | PASSOU em 8,94 s. Aviso do Vite: chunks acima de 500 kB. Não havia `.env` na raiz. |
| `npm test` em `vps-worker` | PASSOU. 7 testes. Esse script não existe no commit auditado. |
| `node scripts/test-export-inventory.mjs` | PASSOU. 39 tabelas e 1 exclusão. O script não existe no commit auditado. |
| `bun run test:pauta` | NÃO EXECUTADO. O script chama `npx ts-node`, e `ts-node` não está nas dependências. |

`import:db`, `import:db:dry` e `import:db:groups` não foram executados. São rotinas de escrita ou leitura de banco, fora do registro de baseline.

## Árvore de trabalho preservada

Modificados: `docs/architecture/dependencies.md`, `index-status.md`, `modules.md`, `package.json`, `src/components/layout/AppShell.tsx`, `src/lib/audit.ts`, `src/lib/system-export.ts`, `src/routes/_authenticated.logs.tsx`, `supabase/functions/m2a-proxy/index.ts`, `supabase/functions/system-export/index.ts`, `vite.config.ts`, `vps-worker/package.json`, `vps-worker/src/auth.js`, `vps-worker/src/config.js`, `vps-worker/src/routes/documentos.js`, `vps-worker/src/server.js`.

Não rastreados: `docs/ANEXO_EXECUCAO_SEQUENCIAL_PLANEJA_CLAUDE.md`, `docs/RELATORIO_AUDITORIA_PLANEJA_PLANO_ULTRADETALHADO_CURSOR.md`, `docs/relatorio-funcionamento.md`, `scripts/test-export-inventory.mjs`, `supabase/functions/system-export/inventory.json`, `vps-worker/src/hmac.js`, `vps-worker/test/`.

Essas alterações não foram produzidas por SEQ-00, não foram commitadas e não contam como conclusão das tarefas seguintes.
