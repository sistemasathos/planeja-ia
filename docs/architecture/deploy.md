# Deploy: GitHub Pages + Supabase + Worker M2A

O **GitHub Pages** hospeda só o front estático (Vite/React). **Postgres, Auth, RLS e Edge Functions** ficam no **Supabase**. A automação **M2A** exige o **vps-worker** em um servidor com URL pública (VPS, Railway, etc.). O Git **não** oferece banco relacional; use Supabase ou Postgres próprio + migrações em `supabase/migrations/`.

---

## Parte A — Publicar no GitHub Pages

### Pré-requisitos

- Conta GitHub
- Projeto Supabase já criado (Parte B) — o build **falha** sem `VITE_SUPABASE_*`
- CLI: `gh auth login` (token válido)

### 1. Criar repositório e enviar código

```bash
cd /caminho/planeja-ia
git init -b main
git add -A
git status   # confira: sem .env, sem database/*.json (gitignore)
git commit -m "Initial commit: Planeja IA + deploy GitHub Pages"
gh repo create planeja-ia --public --source=. --remote=origin --push
```

O workflow publica com `VITE_BASE_PATH=/`. O site fica em `https://planeja.sistemasathos.com`.

### 2. Secrets do repositório (Settings → Secrets → Actions)

| Secret | Valor |
|--------|--------|
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | anon/public key (Dashboard → Settings → API) |

Opcional (Settings → Secrets and variables → Actions → **Variables**): `VITE_RELATORIO_ORGAO`, `VITE_RELATORIO_SETOR`, `VITE_RELATORIO_LOGO_URL` (PNG/JPEG) — identificação no cabeçalho do relatório de Acompanhamento; sem valor, não é impressa.

### 3. Ativar GitHub Pages

Settings → **Pages** → Source: **GitHub Actions** (não “Deploy from branch”).

Se o deploy falhar com `Failed to create deployment (status: 404)`, o site ainda não foi criado. Uma vez:

```bash
gh api -X POST repos/SEU_USUARIO/planeja-ia/pages -f build_type=workflow
```

Ou ative manualmente em Settings → Pages.

### 4. Disparar deploy

Push na branch `main` ou Actions → **Deploy GitHub Pages** → Run workflow.

URL final: `https://planeja.sistemasathos.com`

### 5. Domínio planeja.sistemasathos.com

O GitHub entrega este repositório na raiz de `planeja.sistemasathos.com`. Os arquivos ficam em `/assets`, sem a pasta `/planeja-ia`. O `public/CNAME` contém `planeja.sistemasathos.com`. Na Cloudflare, o CNAME `planeja` aponta para `sistemasathos.github.io` e fica só em DNS, sem o proxy laranja.

### 6. Supabase Auth — URLs permitidas

Dashboard → **Authentication** → **URL Configuration**:

- **Site URL:** `https://planeja.sistemasathos.com`
- **Redirect URLs:** `https://planeja.sistemasathos.com/login` e `https://planeja.sistemasathos.com/reset-password`

Sem isso, login/recuperação de senha falham em produção.

### 7. Build local (opcional)

```bash
cp .env.example .env   # preencha VITE_*
bun install
bun run build
bun run preview
```

Preview local e o Pages usam `base: /`.

---

## Parte B — Colocar backend no Supabase

`supabase/config.toml` declara `project_id = "axscgnytfveheclsstim"`. A produção confirmada é `bgvbfobqtqvwudxkpcuh`. São projetos diferentes. Não linkar nem aplicar migração até uma autorização explícita com `--project-ref`. O mapa está em `docs/architecture/topology.md`.

### 1. Instalar CLI

```bash
brew install supabase/tap/supabase
supabase login
```

### 2. Criar projeto na nuvem

[supabase.com/dashboard](https://supabase.com/dashboard) → New project → anote **Project URL**, **anon key**, **service_role key**.

### 3. Linkar este repositório

```bash
cd planeja-ia
supabase link --project-ref SEU_PROJECT_REF
```

### 4. Aplicar schema (79 migrações)

```bash
supabase db push
```

Isso cria tabelas (`processos`, `contratos`, `irp_*`, `m2a_*`, …), RLS e RPCs como `get_pauta_consolidada_full`, `next_contrato_number*`, etc.

### 5. Deploy das Edge Functions

```bash
supabase functions deploy m2a-proxy
supabase functions deploy trusted-device
supabase functions deploy system-export
```

### 6. Secrets das Edge Functions

Dashboard → **Edge Functions** → cada função → Secrets, ou:

```bash
supabase secrets set \
  M2A_WORKER_URL=https://sua-vps.example.com \
  M2A_WORKER_SHARED_SECRET=$(openssl rand -hex 32)
```

| Secret | Uso |
|--------|-----|
| `M2A_WORKER_URL` | URL pública do `vps-worker` |
| `M2A_WORKER_SHARED_SECRET` | Mesmo valor que `SHARED_SECRET` no worker |
| `BACKUP_CRON_SECRET` | (opcional) `system-export` agendado |

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` são injetados automaticamente no runtime Deno.

### 7. Regenerar tipos (após mudanças de schema)

```bash
supabase gen types typescript --linked > src/integrations/supabase/types.ts
```

### 8. Primeiro usuário e papéis

1. Auth → Users → invite ou sign-up pelo app.
2. Inserir papel em `user_roles` (SQL Editor), ex.:

```sql
insert into user_roles (user_id, role)
values ('UUID-DO-USUARIO', 'admin');
```

Roles usadas no app: `admin`, `gestor`, `operador`, `consulta`.

### 9. Restaurar dados (opcional)

**Não** versionar `database/*.json` (PII). Import local com **service role**:

```bash
export BACKEND_URL=https://bgvbfobqtqvwudxkpcuh.supabase.co
export BACKEND_SERVICE_KEY=sua_service_role_key   # Dashboard → Settings → API

# Plano, sem escrita. Este é o padrão de import:db, import:db:dry e import:db:groups.
bun run import:db:dry

# Gravar de verdade. Exige a service role. Não apaga catálogo nem cria usuário Auth.
bun run import:db:apply

# Apagar o catálogo M2A só com as duas confirmações, além de --apply:
# --reset-m2a-catalog --confirm-reset=APAGAR-CATALOGO-M2A
```

A função `system-export` e `tools/import-database.mjs` leem a ordem de `supabase/functions/system-export/inventory.json`. O conteúdo do artefato está em `docs/operations/backup-inventory.md`.

**Auth:** `profiles.id` e `user_roles.user_id` referenciam `auth.users`. Crie os usuários no painel antes, ou use `--skip profiles,user_roles`. `--ensure-auth-users` só cria com `--confirm-auth=CRIAR-USUARIOS-AUTH` e não confirma e-mail. Conflito de e-mail interrompe e não apaga o usuário existente.

Script: `tools/import-database.mjs` (substitui `sync-database-from-backup.mjs`).

### 10. Funcionalidades que dependem do banco

Ex.: **Pauta Consolidada** — UI `PautaConsolidadaExporter` chama RPC `get_pauta_consolidada_full`, mapeia com `prepararDadosPautaConsolidada` e gera Excel com `exportarPautaConsolidadaExcel` (`src/lib/excel-export.ts`). Requer migrações com essas RPCs aplicadas e dados coerentes em `contratos` / itens / secretarias.

---

## Parte C — Worker M2A

Necessário para sync de processo, envio de contrato, documentos e numeração.

O processo de produção roda no PC Windows, na tarefa `PlanejaWorker`, escutando `127.0.0.1:8080`. O túnel nomeado `planeja-worker` publica `https://worker.sistemasathos.com`. Esse hostname entra no secret `M2A_WORKER_URL`. O navegador não chama esse endereço.

```bash
cd vps-worker
cp .env.example .env   # M2A_*, SHARED_SECRET igual ao secret da edge
npm ci
node src/server.js
```

O front publicado em `https://planeja.sistemasathos.com` já acompanha a `main` pelo workflow de Pages, depois que o `Validate` passa. O PC do worker não entra nesse workflow. Uma vez cadastrada, a tarefa `PlanejaAtualizarMain` roda `vps-worker/scripts/atualizar-main.ps1` a cada 5 minutos, no mesmo usuário do Git e da tarefa `PlanejaWorker`. O script busca `origin/main`, avança só em fast-forward, reinstala dependência quando `package-lock.json` muda e reinicia `PlanejaWorker`. O arquivo `vps-worker/.env` permanece no PC. Cópia com alteração local, branch diferente de `main` ou histórico divergente fica registrada em `vps-worker/data/atualizacao.log` e não é sobrescrita.

```powershell
schtasks /Create /TN PlanejaAtualizarMain /SC MINUTE /MO 5 /F /TR "powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\caminho\planeja-ia\vps-worker\scripts\atualizar-main.ps1"
```

O caminho do `-File` é o clone real nesse PC. A primeira cópia da `main` que contém o script ainda é manual. As seguintes passam pela tarefa.

---

## Parte D — “Banco no Git” (o que faz sentido)

| O quê | Onde |
|-------|------|
| **Schema + RLS** | `supabase/migrations/*.sql` no Git → `supabase db push` |
| **Dados** | Backup JSON local (`database/`) ou export Supabase — **não** substituem Postgres no GitHub |
| **Postgres próprio** | Hospede Postgres (Railway, Neon, VM), rode migrações com `supabase db push` apontando para DB URL, ou aplique SQL manualmente |

GitHub **Pages** + **Actions** não hospedam Postgres. A stack em uso é **Pages (front) + Supabase `bgvbfobqtqvwudxkpcuh` + worker no PC Windows**.

---

## Checklist pós-deploy

- [ ] Login em `https://planeja.sistemasathos.com/login`
- [ ] Dashboard carrega dados
- [ ] Export Pauta Consolidada (processos/contratos) gera `.xlsx`
- [ ] Edge `m2a-proxy` responde (envio M2A — requer worker + credenciais M2A)

---

## Manutenção

- Alterações de schema: nova migration → `supabase db push` → regen `types.ts`
- Alterações de front: push `main` → workflow Pages
- Atualizar `index-status.md` se mudar arquitetura de deploy
