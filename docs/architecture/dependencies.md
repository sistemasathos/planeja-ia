# Dependências entre módulos

## Grafo lógico (runtime web)

```mermaid
flowchart TB
  subgraph browser [Browser SPA]
    Routes[src/routes]
    Features[src/features]
    Components[src/components]
    Lib[src/lib]
    Hooks[src/hooks]
  end
  SB[(Supabase Postgres + Auth)]
  EF[Edge Functions]
  VPS[vps-worker Fastify]

  Routes --> Features
  Routes --> Components
  Features --> Hooks
  Features --> Lib
  Components --> Lib
  Hooks --> Lib
  Lib --> SB
  Lib --> EF
  EF --> VPS
  VPS --> M2A[Portal M2A externo]
```

## Alias de import

- `@/*` → `src/*` (`tsconfig.json`, `vite-tsconfig-paths`).

## Camadas e dependências permitidas (observado)

| De | Para | Exemplos |
|----|------|----------|
| `routes/*` | `features/*`, `components/*`, `hooks/*`, `lib/*`, `@/integrations/supabase/client` | Páginas finas; lógica em features |
| `features/*` | `lib/*`, `hooks/*`, `components/*`, supabase | Sem import cruzado forte entre features (cada vertical isolada) |
| `lib/m2a/*` | `integrations/supabase/client`, eventos window (`M2A_PROGRESS`) | Front **nunca** chama VPS direto |
| `lib/*` (geral) | supabase, utils | `audit`, numbering, import parsers |
| `components/ui/*` | Radix, tailwind | Sem supabase |
| `vps-worker/*` | `m2a-client`, módulos `m2a/` | Independente do bundle Vite |

## Integração Supabase (front)

~50 arquivos importam `@/integrations/supabase/client` (queries/mutations diretas ou RPC). Tipos em `Database` guiam tabelas e funções.

**Papéis:** `useAuth` lê `user_roles`; guards de rota usam sessão, não roles (autorização fina pode estar em RLS/UI).

## Integração M2A

1. **Sync processo:** `lib/m2a/worker.ts` → `supabase.functions.invoke('m2a-proxy')` → VPS `POST /processos/sync` → persiste via hooks (`useSincronizarProcessoM2A`, `useProcessoForm`).
2. **Envio contrato:** `lib/m2a/client.ts` `sendToM2A` → proxy SSE → VPS `POST /contratos/processar` → eventos `M2A_PROGRESS` na window → UI (`EnvioM2ASection`, progress trackers).
3. **Documentos:** `lib/m2a/documents.ts` → proxy → `/documentos/baixar*` no worker.
4. **Numeração:** `requestNumeracaoSync` / rota `/numeracao` UI → worker `GET /numeracao`.
5. **Atas:** `lib/m2a/atas.ts` → proxy → rotas `/atas/...`.
6. **Criação processo IRP:** `lib/m2a/srp.ts`, `comum.ts` → proxy → `/processos/srp/criar`, `/processos/comum/criar`.

**Autenticação proxy → worker:** A função assina HMAC v1 com chave `current`, método, caminho, consulta e hash do corpo. O contrato está em `docs/security/worker-hmac-v1.md`. O worker ainda aceita o formato antigo só com o corpo. Sem assinatura, a rota privada responde 401. `GET /health` não exige assinatura. O proxy só encaminha as operações de `docs/security/m2a-proxy-catalog.md`. Nas criações de processo, no envio de contrato e em `participantes/garantir`, a função envia `Idempotency-Key`: a chave recebida do cliente ou, na ausência, o hash do método, do caminho e do corpo. O nonce da assinatura continua sendo outro valor, novo a cada pedido. O registro está em `docs/security/worker-replay.md`.

## TanStack Query

- Singleton `queryClient` exportado de `lib/query-client.ts`.
- Usado em `main.tsx`, `__root.tsx` (contexto router), `useAuth` (invalidate on auth events).
- Features definem query keys localmente nos hooks (padrão por feature).

## TanStack Router

- File routes em `src/routes/`.
- Contexto router inclui `queryClient`.
- Guard central: `_authenticated.tsx` → depende de `supabase.auth` + `trusted-device`.

## Edge functions — dependências

| Function | Depende de |
|----------|------------|
| `m2a-proxy` | Supabase JWT, papel admin/gestor/operador em cada operação do catálogo, HMAC v1 |
| `trusted-device` | `trusted_devices`, Auth admin API |
| `system-export` | Service role, inventário em `inventory.json` |

## VPS worker — mapa rota → módulo

| Rota | Módulo principal |
|------|------------------|
| `GET /health` | — (público) |
| `POST /auth/refresh`, `GET /auth/status` | `m2a-client` |
| `GET /numeracao` | numeração portal |
| `POST /processos/sync`, `GET /processos/:id/...` | `routes/processos.js`, parsers atas |
| `POST /processos/srp/criar` | `orquestrador-processo-srp.js` |
| `POST /processos/comum/criar` | `orquestrador-processo-comum.js` |
| `POST /contratos/processar` (+ json, diagnosticar, sincronizar) | `orquestrador-contrato.js` |
| `POST /documentos/baixar*` | `routes/documentos.js` |
| `GET/POST /atas/:ataId/...` | `m2a/atas-*.js` |

## Pacotes npm (front) — acoplamento

| Pacote | Uso no projeto |
|--------|----------------|
| `@supabase/supabase-js` | Client, functions invoke |
| `@tanstack/react-query` | Estado servidor |
| `@tanstack/react-router` | Rotas |
| `exceljs`, `file-saver`, `jszip` | Import/export planilhas |
| `jspdf`, `jspdf-autotable` | PDFs |
| `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` | Arrastar e soltar do Kanban (`/tarefas`) |
| `@radix-ui/*`, `tailwindcss` | UI |
| `zod`, `@hookform/resolvers` | Validação forms |

## Dependências externas ignoradas na indexação

`node_modules/`, `dist/`, caches (`.cursorignore`), artefatos lockfile apenas como metadado de versão.

## `database/` backups

Não participam do bundle. `tools/import-database.mjs` e a função `system-export` usam a ordem de `supabase/functions/system-export/inventory.json`. `tools/sync-database-from-backup.mjs` permanece no repositório e termina sem gravar.
