# Relato operacional do Planeja

Este texto descreve o sistema como o código e o índice em `docs/architecture/` o mostram em 2026-12-03. Serve para outra IA localizar página, função, objetivo, processo, ligação e ponto fraco. Não é um manual de instalação e não contém senha, segredo nem dado de usuário.

O que foi lido para escrever isto: `docs/architecture/*`, `src/main.tsx`, `src/routes/__root.tsx`, `src/routes/_authenticated.tsx`, `src/routes/login.tsx`, `src/routes/reset-password.tsx`, `src/hooks/useAuth.tsx`, `src/hooks/useTheme.tsx`, `src/index.css`, `src/components/ui/button.tsx`, `src/components/layout/nav-config.ts`, `src/components/layout/AppShell.tsx`, `src/components/layout/ThemeToggle.tsx`, `vps-worker/src/server.js`, `vps-worker/src/auth.js`, `vps-worker/src/config.js`, `supabase/functions/m2a-proxy/index.ts`, e o mapa de rotas em `modules.md` / `critical-flows.md` / `dependencies.md`. Políticas RLS das 80+ migrações SQL não foram relidas linha a linha. Onde o índice resume e o arquivo não foi reaberto nesta passagem, isso está dito.

Endereço público atual: `https://planeja.sistemasathos.com`. O build de produção usa `VITE_BASE_PATH=/`, então o navegador pede arquivos em `/assets`, não em `/planeja-ia/assets`. O repositório se chama `planeja-ia`. O site antigo `https://sistemasathos.github.io/planeja-ia/` deixa de servir o aplicativo quando o domínio próprio está ligado nas Pages deste repositório, porque um único `base` absoluto não cobre a pasta do github.io e a raiz do domínio ao mesmo tempo.

Projeto Supabase de produção: ref `bgvbfobqtqvwudxkpcuh`. O arquivo `supabase/config.toml` declara `project_id = "axscgnytfveheclsstim"`. Comando de CLI que omitir `--project-ref bgvbfobqtqvwudxkpcuh` pode falar com outro projeto.

---

## 1. O que o sistema faz

Planeja é o cadastro e a operação de contratações públicas de uma instituição: processos, contratos, secretarias, fiscais, gestores, fornecedores, quadro de acompanhamento da equipe e conversa com um portal externo de referência de preços (no código, prefixo `M2A` / `m2a`).

Três máquinas participam:

1. O navegador executa uma SPA Vite + React 19. Não há servidor Node na frente do site. GitHub Pages entrega `index.html` e os assets. Rota desconhecida no servidor cai no `404.html`, que é uma cópia do `index.html`, e o TanStack Router decide a tela.
2. Supabase guarda Auth, Postgres, RLS, Storage e três Edge Functions. O front fala com o Postgres pela chave publicável. A chave não é segredo: a RLS é o que limita a linha.
3. Um processo Node (`vps-worker`, Fastify) roda num PC Windows, atrás do hostname `https://worker.sistemasathos.com` (túnel Cloudflare nomeado `planeja-worker`, tarefa `PlanejaWorker`). Só esse processo entra no portal externo. O navegador não chama o worker. Chama a Edge Function `m2a-proxy`, que exige JWT e papel, assina o corpo e encaminha.

O que continua funcionando se o PC do worker dormir: login, quadro, cadastros e contratos já gravados no Supabase. O que para: sincronizar processo, enviar contrato, baixar PDF do portal, criar processo SRP/comum, ler saldo de ata.

---

## 2. Como o processo sobe no navegador

Arquivo de entrada: `index.html` → `src/main.tsx`.

`main.tsx` lê `import.meta.env.BASE_URL` (o `base` do Vite). Tira a barra final e passa como `basepath` do `createRouter`. Sem isso, um site publicado numa subpasta mandaria `/login` para a raiz do domínio e a tela ficaria em branco. Em produção o valor é `/`. Em desenvolvimento local, sem a variável, o Vite usa `/`.

O router usa `src/routeTree.gen.ts`, gerado a partir dos arquivos em `src/routes/`. Não se edita o gerado. `defaultPreload: "intent"` pré-carrega a rota quando o ponteiro se aproxima do link. `scrollRestoration: true` devolve a rolagem.

O React só monta se `#root` ainda estiver vazio (`if (!rootElement.innerHTML)`). Em StrictMode o efeito roda duas vezes em desenvolvimento; a guarda evita um segundo `createRoot`.

Árvore de providers, de fora para dentro:

- `QueryClientProvider` em `main.tsx`, com o singleton de `src/lib/query-client.ts`.
- `__root.tsx` coloca de novo um `QueryClientProvider` com o client do contexto do router. Há dois providers na árvore. O de dentro é o que as rotas enxergam.
- `GlobalErrorBoundary` (`src/components/system/GlobalErrorBoundary.tsx`).
- `AuthProvider` (`src/hooks/useAuth.tsx`).
- `ProgressProvider` (`src/contexts/ProgressContext.tsx`) e, solto na raiz, `GlobalProgressTracker`.
- `M2AConnectionProvider` (`src/contexts/M2AConnectionProvider.tsx`). É um stub: o status fica sempre `connected`. Sobrou da época em que uma extensão Chrome falava com o portal. Hoje a ligação real é o worker.
- `Toaster` (Sonner, `src/components/ui/sonner.tsx`). Avisos de tela passam por `src/lib/notify.ts`.
- `<main id="main-content"><Outlet /></main>`.

Página inexistente: `NotFoundComponent` em `__root.tsx`, título 404, link “Voltar ao início” para `/`. Erro de rota: `ErrorComponent` com a mensagem e o botão “Tentar novamente”, que invalida o router e chama `reset`.

`/` (`src/routes/index.tsx`) espera `useAuth().loading` e manda para `/dashboard` se houver usuário, ou para `/login`.

---

## 3. Visual: de onde saem cor, botão e tema

Há três camadas visuais. Elas não compartilham o mesmo botão.

### 3.1 Tokens globais

`src/index.css` é Tailwind 4 (`@import "tailwindcss"`). A variante `dark` é `&:is(.dark *)`: qualquer elemento sob `<html class="dark">` usa a paleta escura.

As cores não estão espalhadas como `#00a7a8` na maioria das telas. Estão em variáveis CSS, e o `@theme inline` as publica como utilitários (`bg-primary`, `text-muted-foreground`, `border-border`, `bg-destructive`).

Claro (`:root`), intenção declarada no comentário do arquivo: superfície off-white, primário teal institucional, acento teal.

| Token | Papel na tela |
|---|---|
| `--background`, `--foreground` | Fundo da página e texto |
| `--card`, `--popover`, `--surface-elevated` | Cartão e menu flutuante. No claro, branco `#ffffff` |
| `--primary` | Botão principal, link de ênfase. Teal escuro no claro (`oklch(0.42 0.11 215)`), teal mais claro no escuro |
| `--accent`, `--accent-soft`, `--accent-strong` | Acento teal, fundo suave, hover |
| `--cta` | Botão quase preto no claro, quase branco no escuro. Sombra própria |
| `--destructive`, `--success`, `--warning`, `--info` | Estados. O destrutivo do botão não pinta o fundo cheio: ver variante abaixo |
| `--muted`, `--muted-foreground` | Texto secundário e fundo de campo desabilitado |
| `--border`, `--input`, `--ring` | Contorno, campo, foco |
| `--sidebar*` | Menu lateral |
| `--brand-panel` | Painel lateral do login. Claro: `#0c1020`. Escuro: `#05070f` |
| `--hero-gradient` | Faixa do painel geral. Claro: `#0a1f33` → `#00a7a8`. Escuro: termina em `#007879` |
| `--chip-teal/pink/blue/green/amber` | Pastilhas do painel (`StatChip`, `Badge`, `Chip`) |
| `--chart-1` … `--chart-5` | Gráficos Recharts |
| `--radius` | `0.875rem`. Os raios `sm`…`2xl` derivam disso |

Fonte única: Inter, também para serif e mono. Sombra de cartão: `--shadow-card`. Texto base: `0.9375rem` (15px), não 16px.

### 3.2 Tema claro e escuro

`src/hooks/useTheme.tsx`.

- Chave `localStorage`: `planeja-theme`. Valores aceitos: `light` ou `dark`.
- Se não houver chave, usa `prefers-color-scheme`.
- `applyTheme` faz `document.documentElement.classList.toggle("dark", theme === "dark")` e `colorScheme` igual ao tema.
- `ThemeToggle` (`src/components/layout/ThemeToggle.tsx`) é um `Button` `ghost` `icon`. Escuro mostra o sol (“Ativar tema claro”). Claro mostra a lua. O estado não vai para o Supabase. Cada navegador guarda o seu.

### 3.3 Botão padrão

`src/components/ui/button.tsx`, `class-variance-authority`.

Base comum: `inline-flex`, `rounded-md`, `text-sm`, `font-medium`, ícone interno forçado a `size-4`, desabilitado com `opacity-50` e `pointer-events-none`. Foco: anel `ring-primary/20`.

Variantes:

| variant | Aparência |
|---|---|
| `default` | Fundo `primary`, texto `primary-foreground`, borda da mesma cor, hover 90% |
| `destructive` | Fundo `destructive/10`, texto `destructive`, borda `destructive/20`. Não é um bloco vermelho sólido |
| `outline` | Transparente, borda `input`, hover `muted` |
| `secondary` | Fundo `card`, borda `border` |
| `ghost` | Sem borda, hover `muted` |
| `link` | Texto `primary` com sublinhado no hover |
| `cta` | Fundo `cta`, sombra grande, sobe 1px no hover |
| `soft` | Fundo `accent-soft`, texto `accent-strong` |
| `accent` | Fundo `accent`, sombra teal, hover `accent-strong` |

Tamanhos: `default` h-10, `sm` h-9 texto xs, `lg` h-11, `pill` cápsula, `icon` 36×36. `asChild` troca o elemento por um `Slot` do Radix, para o botão virar um `<Link>` sem aninhar botão em âncora.

A maior parte das telas operacionais usa `size="sm"`. Ação principal (Sincronizar, Novo) fica em `default`. Perigo (Excluir, Cancelar sincronização) fica em `destructive`.

Exceção visível: a lista de contratos pinta status de envio e os botões de publicação/impressão com classes cruas `emerald-*`, `red-*`, `blue-*`, fora dos tokens `--success` / `--destructive`. O quadro de acompanhamento tem um terceiro vocabulário, abaixo.

### 3.4 Quadro de acompanhamento

`src/features/tarefas/tarefas.css` define `--tk-*` em `:root` e `.dark`, porque Sheet, Dialog e menu nascem em portal, fora da coluna. Exemplos: `--tk-canvas #f4f6fa`, `--tk-card #ffffff`, `--tk-ok #15803d`, `--tk-warn #a16207`, `--tk-danger #b91c1c`, `--tk-info #1d4ed8`. Raios próprios (10, 12, 14px), diferentes do `--radius` global.

Os controles dessa tela não usam `Button`. Usam `TkButton`, `TkIconButton`, `TkTooltip`, `tkInput`, `tkSelect`, `TkBadge`, `SituacaoBadge` em `src/features/tarefas/components/ui.tsx`. A cor da etapa do quadro é dado (`tarefa_etapas.cor`), não token. O relatório em texto troca essa cor por um emoji.

### 3.5 O que uma IA deve tratar como falta de padrão

- Três botões (`Button`, `TkButton`, e `<button>` solto no 404 e no erro de rota).
- Status de contrato com paleta Tailwind crua ao lado de tokens semânticos.
- Dois raios e duas famílias de cor (app e quadro).
- `M2AConnectionProvider` ainda na árvore sem efeito.

---

## 4. Sessão, do endereço até a tela logada

### 4.1 Guard

`src/routes/_authenticated.tsx` é o layout de tudo que não é `/`, `/login` e `/reset-password`. O `beforeLoad` roda antes da página:

1. `supabase.auth.getSession()`.
2. Se não houver sessão, `tryRestoreFromTrustedDevice()` (`src/lib/trusted-device.ts`), que fala com a Edge Function `trusted-device`.
3. Se ainda não houver sessão, `redirect` para `/login` com `search.redirect` igual ao caminho pedido (`redirectPathAfterLogin` em `src/lib/utils/app-path.ts`, que respeita o `base`).

O layout em si só renderiza `<Outlet />`. Cada página coloca o próprio `AppShell`. Por isso o menu não existe no login.

O guard olha sessão, não papel. `consulta` entra no sistema. O que o papel bloqueia está na RLS, em botões da UI e na `m2a-proxy`.

### 4.2 AuthProvider

`src/hooks/useAuth.tsx`.

Papéis lidos de `user_roles.role`: `admin`, `gestor`, `operador`, `consulta`.

- `isAdmin`: tem `admin`.
- `isGestor`: tem `admin` ou `gestor`. O nome engana: administrador também é “gestor” para o menu e para a exportação do banco.

`onAuthStateChange`:

- `SIGNED_IN` e `USER_UPDATED`: `queryClient.invalidateQueries()` (refetch de tudo).
- `TOKEN_REFRESHED`: não invalida. Evita recarregar a lista inteira a cada renovação do JWT.
- `SIGNED_OUT`: `cancelQueries` + `clear`.

`signOut`: revoga o dispositivo confiável (`revokeCurrentTrustedDevice`), apaga o token local (`clearTrustedToken`) e chama `supabase.auth.signOut()`. Falha na revogação não impede o logout.

Não há tela de auto-cadastro. Usuário nasce no painel do Supabase (ou por convite fora desta SPA).

### 4.3 Login

`src/routes/login.tsx`. Título do documento: “Entrar”. `noindex`.

Schema: e-mail válido até 255 caracteres, senha com pelo menos 1 caractere. A força da senha não é exigida aqui. É exigida na redefinição.

`onLogin` chama `supabase.auth.signInWithPassword`. Sucesso navega para `redirect` ou para o destino padrão de `redirectPathAfterLogin`. Se o usuário já está logado ao abrir `/login`, um efeito manda embora na hora.

Painel visual: um lado usa `--brand-panel` (bloco escuro de marca), o outro o formulário. Campo senha alterna `Eye` / `EyeOff`. Checkbox “Confiar neste dispositivo (60 dias)” grava, via `trusted-device` ação `issue`, um token que o guard consegue trocar por sessão nova. O prazo de 60 dias está na cópia da tela; a validade efetiva é a da Edge Function, não reaberta nesta passagem.

“Esqueci a senha” abre `RecoverPanel` na mesma rota. `onRecover` chama `supabase.auth.resetPasswordForEmail` com `redirectTo: appOriginPath("/reset-password")`. Esse URL tem de estar na lista de Redirect URLs do Supabase Auth, junto com a Site URL `https://planeja.sistemasathos.com`. Se a Site URL ainda for o github.io, o e-mail manda o usuário para o endereço antigo.

### 4.4 Redefinir senha

`src/routes/reset-password.tsx`. Título “Redefinir senha”. `noindex`.

O Supabase devolve a sessão de recuperação no hash da URL. O SDK consome o hash e emite `PASSWORD_RECOVERY`. A tela só libera o formulário quando esse evento chega ou quando `getSession` já acha sessão. Sem isso, o formulário não grava.

Regras do zod: mínimo 8, máximo 72, uma maiúscula, uma minúscula, um número, confirmação igual. `passwordStrength` dá nota 0–4 (tamanho 8, tamanho 12, maiúscula e minúscula, número, símbolo) só para a barra visual. O símbolo não é obrigatório no schema.

Gravação: `supabase.auth.updateUser({ password })`.

O perfil (`/perfil`) não troca a senha na hora. Dispara este mesmo e-mail.

### 4.5 O que cada papel alcança, pelo que a UI declara

| Papel | Menu Auditoria | Exportar banco no shell | `m2a-proxy` | Escrita do quadro |
|---|---|---|---|---|
| `admin` | sim (`isGestor`) | sim | sim | sim, se a RLS `tarefas_pode_escrever()` seguir o índice |
| `gestor` | sim | sim | sim | sim |
| `operador` | não | não | sim | sim |
| `consulta` | não | não | 403 | leitura, segundo o índice |

A rota `/logs` filtra o item com `adminOnly`, e o filtro do shell usa `isGestor`, não `isAdmin`. Um gestor vê Auditoria. Um operador não vê o item. A página em si, se aberta pelo URL, depende da RLS de `audit_logs`, não deste filtro.

---

## 5. Casca logada

`src/components/layout/AppShell.tsx` envolve o miolo. Grupos do menu nascem de `APP_NAV` (`src/components/layout/nav-config.ts`) e ficam abertos (`planeja:nav-groups:v2` no `localStorage`).

Menu:

- Início: Painel geral `/dashboard`, Acompanhamento `/tarefas`.
- Operação: Processos `/processos` (também acende em `/irp`), Contratos `/contratos` (também acende em `/importar-contratos`).
- Cadastros: Secretarias, Fornecedores, Fiscais, Gestores.
- Sistema: Meu perfil, Configurações, Auditoria (só `isGestor`).

`isNavItemActive` marca o item se o caminho é igual ou começa com o `to` ou com um `activeFor`. `/contratos/uuid` mantém Contratos ativo. `/irp` mantém Processos ativo, embora IRP não tenha item próprio.

Atalho Ctrl/Cmd+K abre `CommandPalette`, que lista as mesmas páginas via `flattenNavPages(isGestor)`.

O bloco do usuário mostra o nome (de `profiles`, via o hook de perfil) e leva a `/perfil`. Sair chama `signOut`.

Exportar o sistema (`handleExportSystem`) só segue se `isGestor`. Confirma, chama `src/lib/system-export.ts`, que pede à Edge Function `system-export` os grupos `base`, `processos`, `contratos`, `m2a` (e o grupo `tarefas`, segundo o fluxo 13). O ZIP é montado no navegador. O backup automático ao abrir o app foi removido. Há caminho paralelo fora do bundle: `database/*.json` e `tools/sync-database-from-backup.mjs`.

`/tarefas` pede `AppShell` com `fill`: cabeçalho e filtros fixos, colunas rolam. As outras rotas rolam a área inteira.

`WorkflowGuide` aparece em contratos, processos e IRP como uma faixa de passos (Importar, Processos, Contratos, Enviar). É navegação, não um estado gravado no banco.

---

## 6. Páginas, na ordem em que o trabalho acontece

Cada bloco traz objetivo, arquivo, o que a pessoa faz, onde o dado mora e o que quebra.

### 6.1 Painel geral `/dashboard`

Arquivo: `src/routes/_authenticated.dashboard.tsx`. Query `dashboard-v2`.

Em paralelo:

- contagem de `processos` com `deleted_at` nulo;
- contagem de `contratos` com `deleted_at` nulo;
- contagem de `secretarias` com `ativa = true`;
- contagem de `irp_jobs`;
- RPC `get_dashboard_contratos_por_secretaria` para o gráfico de barras (Recharts);
- 4 contratos mais recentes (`numero_contrato`, `secretaria_sigla`, `created_at`, `publicado`);
- jobs IRP recentes (`original_filename`, `status`, `created_at`).

Peças: `HeroCard` (gradiente `--hero-gradient`), `BentoKPI`, `AgendaPanel`, `ChartCard`. A agenda não foi reaberta linha a linha nesta passagem; o índice a cita como lembretes.

Objetivo: entrada. Não grava. Não chama o worker.

### 6.2 Acompanhamento `/tarefas`

A palavra da tela, do menu e do título do documento é Acompanhamento. Cada cartão é uma Demanda. O botão de criar diz Nova Demanda. A rota continua `/tarefas`. Tabelas `tarefas`, `tarefa_*`. Bucket `tarefas-files`. Não renomear isso.

Arquivos: `src/routes/_authenticated.tarefas.tsx` e `src/features/tarefas/`.

Objetivo: quadro compartilhado da equipe. Uma demanda atravessa etapas (Pauta e as que a instituição criar).

Dados:

- `tarefa_etapas` — coluna, cor, ordem `posicao`, arquivada ou não.
- `tarefa_campos` — campos da etapa. `usa_como_fase` destaca no cartão. Valores em `tarefas.campos` por id do campo.
- `tarefas` — título, `data_inclusao`, situação, responsável, `processo_id`, `etapa_desde`.
- `tarefa_secretarias`, `tarefa_documentos` (DFD, pesquisa, ETP, certame), `tarefa_fases` (julgamento; trocar a fase em andamento não apaga as outras), `tarefa_contratos`, `tarefa_anexos`, `tarefa_eventos`.
- RPC `equipe_usuarios()` devolve id, nome e cargo de quem está ativo.

Leitura: React Query, refetch ao focar a aba e a cada 60 segundos. Chaves em `TAREFAS_KEYS` dentro de `hooks.ts`.

Arraste: `@dnd-kit` (mouse, toque, teclado), pela alça. `useMoverTarefa` aplica a coluna nova na hora e desfaz se o update falhar. A ordem é um número fracionário (`posicaoEntre`). Se o intervalo entre dois cartões fica menor que 1e-6, a coluna é renumerada. Largura de coluna: 250–280 px, faixa de 5 px (`EtapaColumn`).

Ficha (`TarefaSheet`): salva com checagem de `updated_at`. Conflito vira `ConflitoTarefaError`. Triggers gravam `tarefa_eventos` (criada, movida, situação, responsável, excluída) e `etapa_desde`. O evento `movida` leva os identificadores e documentos já gravados.

Nova Demanda pede título, data de inclusão e etapa. O padrão é Pauta. A etapa escolhida obedece a mesma regra do arraste. Depois a tela pergunta se a pessoa quer criar ou vincular processo. Sim abre `/processos?tarefa=`. O processo criado grava `processo_id`, o link do portal e a data da DFD quando existe `data_abertura`. `/importar-contratos?tarefa=` vincula os contratos gerados em `tarefa_contratos` e volta à demanda.

Regras de troca de etapa, iguais no arraste e na ficha:

- Pesquisa e ETP exigem número e data.
- Publicação pede certame, data e horário, sem obrigar.
- Julgamento e contratação pedem confirmação.
- Cancelar não muda a etapa.
- O documento é gravado antes da troca.
- Etapa fora desse fluxo ainda abre `AvancoEtapaDialog` quando falta identificador.

Na contratação, salvar ou soltar o cartão chama `vincularContratosDoProcesso`. A ficha mostra o botão de abrir ou adicionar, não a lista solta.

Face do cartão: título. Números de DFD e pesquisa ficam nos detalhes, não na frente. A data mostrada é `data_inclusao`.

Filtros (`FiltrosBar`): busca com debounce em título, número e objeto do processo; modalidade, tipo, secretaria, responsável e situação, cada um com pesquisa e várias marcas. A demanda entra se combina com qualquer valor marcado. Cada marca vira um chip e entra na exportação. O interruptor ao lado alterna quadro e lista (`vista=lista` na search da rota). A escolha também fica em `localStorage` `planeja:demandas:vista`. Na lista, cada etapa mostra o título e um círculo da situação. O clique abre a ficha.

Exportação (`relatorio.ts`, `RelatorioMenu`): imprimir A4, PDF (`jspdf-autotable`), Excel (`exceljs`) e texto. Título e nome do arquivo: `ACOMPANHAMENTO DE PROCESSOS` e a data `DD-MM-AAAA`. No texto, cada demanda é o emoji da cor da etapa e o título. PDF e Excel mantêm colunas, inclusive secretaria. A coluna Desde fica ao lado de Situação (entrada na etapa e dias). Situação em dia, atenção e travada sai colorida. Cabeçalho com órgão, setor e logo só aparece se `VITE_RELATORIO_ORGAO`, `VITE_RELATORIO_SETOR` e `VITE_RELATORIO_LOGO_URL` existirem. Sem variável, o cabeçalho institucional não é impresso. Não inventar nome de órgão.

Links só `http` ou `https` (`urlSegura`, `rel="noopener noreferrer"`). Anexo: bucket privado `tarefas-files`, até 25 MB, URL assinada de 60 segundos.

O quadro não administra etapas. Isso é `/configuracoes`.

### 6.3 Configurações `/configuracoes`

`src/routes/_authenticated.configuracoes.tsx`. Objetivo: desenhar o quadro, não operar a demanda.

Criar, renomear, cor, ordem, campos, arquivar e restaurar etapas. A ordem das etapas ativas é arraste e grava `posicao`. Etapa só é excluída se a coluna está vazia. Arquivar também exige coluna vazia. Escrita, segundo o índice, para admin, gestor e operador. Consulta não grava.

### 6.4 Processos `/processos` e `/processos/$id`

Lista: `src/routes/_authenticated.processos.tsx`. Detalhe: `src/routes/_authenticated.processos.$id.tsx`, que monta `src/features/processo-detalhe/`.

Objetivo: o processo administrativo (número, ano, modalidade, URL no portal) e os contratos que nascem dele.

Novo processo não é um formulário vazio nesta lista. O botão abre `/irp`. O histórico de importações IRP fica na lateral de `/irp`. O detalhe do processo tem “Abrir importação IRP” quando `irp_jobs.processo_id` aponta para ele.

Hooks do detalhe:

| Hook | Função |
|---|---|
| `useProcessoDetalhe` | Lê o processo |
| `useProcessoForm` | Edita e dispara sync |
| `useSincronizarProcessoM2A` | Traz documentos e itens do portal para o Planeja |
| `useEnviarContratosM2A` | Envia os contratos daquele processo, um a um, com espera de até 8 minutos e cancelamento que devolve a linha a `pendente` |
| `useDownloadDocumentos` | ZIP via `downloadM2ADocuments` |
| `useItensConsolidados` | Itens somados |
| `useDeleteContratos` | Exclusão |
| `useContratoFlags` | Marcas de UI |
| `useProcessoSectionsNav` | Abas |

Sync do processo, passo a passo:

1. A pessoa informa a URL ou o id do processo no portal.
2. `fetchProcessoFromWorker` (`src/lib/m2a/worker.ts`) invoca `m2a-proxy` com `POST /processos/sync`.
3. O worker (`vps-worker/src/routes/processos.js`) lê o portal e devolve `M2aSyncPayload`.
4. `useSincronizarProcessoM2A` / `useProcessoForm` gravam `processos`, `m2a_atas`, `m2a_itens`, contratos e snapshots. O merge fino de cada coluna não foi relido nesta passagem.

A lista de processos também exporta pauta (`PautaConsolidadaExporter` com `processoIds`). O cabeçalho do detalhe repete esse exportador.

`ContratosBulkActionsBar` no detalhe já tem Enviar. Esse envio é o pipeline completo (`sendToM2A`), diferente do botão Sincronizar da lista de contratos quando o contrato já tem id. Ver 6.6.

Soft delete: processos usam `deleted_at`. Existe RPC `restore_soft_deleted_process`. A tela de restauração não foi reaberta aqui.

### 6.5 IRP `/irp` e colunas `/irp-colunas`

`src/routes/_authenticated.irp.tsx`, feature `src/features/irp/`, peças compartilhadas em `src/components/irp/`.

Objetivo: ler uma planilha de intenção de registro de preços, separar por secretaria e, se a pessoa pedir, criar o processo no portal (SRP ou comum).

Passos na tela:

1. Upload. `useIrpUploadAnalise` chama `analisar()` em `src/lib/irp.ts`. A planilha é lida no Web Worker (`src/lib/workbook.ts` → `xlsx-parse.worker.ts`, com fallback no thread principal via `xlsx-matrix.ts`).
2. O job vai para `irp_jobs`, com `irp_job_secretarias` e `irp_unidades_processamento`.
3. `?job=` reabre uma importação. A rota antiga `/historico` foi removida.
4. `gerarPlanilhaSecretaria` devolve uma planilha por secretaria (`useIrpDownloads`).
5. `useEnviarProcessoM2A` escolhe `criarProcessoSrpM2A` (`src/lib/m2a/srp.ts`) ou o fluxo comum (`src/lib/m2a/comum.ts`). O proxy aponta para `POST /processos/srp/criar` ou `POST /processos/comum/criar`.

O que o worker faz no SRP, já descrito no fluxo 7 de `critical-flows.md` e confirmado como comportamento do orquestrador:

- Gera intenções na DFD nova. Se o portal recusar e a tabela já tiver linhas, segue.
- Lista intenções, lê órgão e UO em `atualizar/{id}/?detail=true`.
- Disponibiliza com `data_aviso` = 1 dia útil após a DFD e `data_consolidacao` = 8 dias úteis depois.
- Manifesta todas, preenche quantidades item a item, finaliza e consolida.
- A gerenciadora é a coluna escolhida no cabeçalho (`gerenciadora_chave`). DFD e quantitativos usam essa coluna. Não caem na primeira da lista.
- DFD e IRP de FUNDEB, FMS e FUNDO leem a coluna de soma (AE, AO, AX; UO `12904`, `12906`, `12909`), uma vez.
- Se a unidade de fornecimento da planilha não existe no catálogo do item, o worker cria com o nome completo em `POST /catalogo/unidadefornecimento/incluir/` e usa o id devolvido.
- Apuração por lote (`criterio_apuracao=2`) cria os lotes vazios logo após atualizar o processo. Aborta se o processo já tem item. O texto vem da coluna LOTE, ou `LOTE N` quando a célula só tem o número. Só depois da justificativa vincula os itens, com um CSRF da página do processo.
- Reordenar itens (`alterar_sequencial`) nasce desligado. Ligado, o portal empurra os lotes para depois dos itens.
- O SSE do SRP manda heartbeat a cada 15 s. Se o stream fechar sem `done`, o Planeja libera a tela.
- POST com sessão expirada não reenvia o body. O cliente faz login e devolve `M2A_CSRF_STALE`. Quem chamou busca CSRF de novo e repete o POST uma vez.
- HTTP 400 na consolidação é rejeição do portal. O corpo é registrado e o lote segue para a próxima intenção.

`/irp-colunas` configura o mapa de colunas da planilha para órgãos e unidades. Hook `useIrpSecretariasM2A`. Módulo `src/lib/m2a/orgaos-mapping.ts`.

Fragilidade: este fluxo é o mais longo do worker e o menos coberto por teste automatizado. Não há pasta de testes relevante no repositório.

### 6.6 Contratos `/contratos` e `/contratos/$id`

Lista: `src/routes/_authenticated.contratos.tsx`. Ainda concentra busca, filtro, seleção, exportação, lote e o formulário de cadastro manual. A feature `src/features/contratos/` hoje tem o hook `useLoteContratos.ts`. O detalhe mora em `src/features/contrato-detalhe/`.

Objetivo: consultar o contrato, numerar, marcar publicação e impressão, exportar, alterar em lote e trazer do portal o que já foi gravado.

Colunas que a lista pede: `numero_contrato`, `secretaria_id`, `secretaria_sigla`, `secretaria_nome`, `fornecedor_nome`, `preposto`, `objeto`, `fiscal`, `data`, `data_texto_legado`, `status`, `status_envio_m2a`, `m2a_contrato_id`, `link_contrato`, `created_at`, `publicado`, `publicado_at`, `publicado_por`, `impresso_assinado`. Some `deleted_at`. Ordena por `created_at` descrescente. Paginação via `fetchPage` (`src/lib/supabase-page.ts`), 25 por página.

Dois status convivem e não devem ser misturados:

- Vigência `status`: `ativo`, `encerrado`, `cancelado`, `rascunho`. O lote não mexe nisto.
- Envio `status_envio_m2a`: `pendente`, `processando`, `sucesso`, `enviado`, `erro`. O lote mexe em `pendente`, `sucesso` e `erro`.

Busca com debounce de 350 ms em número, objeto, empresa e preposto (`ilike`).

Filtro Secretaria não lista cada dotação. Cada dotação é uma linha em `secretarias` (mesmo `sigla`, `nome` com sufixo depois de ` - `). `agruparSecretarias` (`src/features/perfil/lib.ts`) junta pela sigla, escolhe uma linha principal (prefere órgão vinculado, nome sem ` - `, nome mais curto, menor número) e o filtro usa `.in("secretaria_id", ids)` com todas as linhas da sigla. O rótulo é sigla + nome sem o trecho depois de ` - `. O mesmo agrupamento vale no select do cadastro manual, que grava o id da linha principal, não uma dotação solta.

Filtros Status (envio) e Publicação (publicado / não publicado, olhando `publicado_at`).

Seleção por checkbox. O cabeçalho, quando há seleção:

- Menu Exportar: PDF e XLSX do relatório (`ContractReportGenerator`, RPC `get_multiple_contracts_report_data` ou `get_contract_report_data`), planilha de pauta (`PautaConsolidadaExporter`, RPC `get_pauta_consolidada_full`), baixar arquivos (ZIP dos documentos nas posições 4 e 5 de `m2a_documentos_gerados`), CSV da página visível (`downloadCSV` em `src/lib/export.ts`). Sem seleção, o menu ainda oferece o CSV.
- Sincronizar, ou Cancelar sincronização.
- Excluir (soft delete, `deleted_at`).

O menu ⋯ ao lado de Novo contrato:

- Cadastro manual abre o diálogo.
- Alterar em lote, se há seleção e não está sincronizando.

Novo contrato em si é um link para `/importar-contratos`. O cadastro à mão ficou no ⋯ de propósito.

Alterar em lote (`useLoteContratos.alterarEmLote`):

| Campo | Onde grava |
|---|---|
| Objeto | `contratos.objeto` |
| Preposto | `contratos.preposto` e `contrato_atores` tipo `preposto` (atualiza se existe, insere se não) |
| Fiscal | `contratos.fiscal` e `contrato_atores` tipo `fiscal` |
| Gestor | só `contrato_atores` tipo `gestor`. Não existe coluna `contratos.gestor` |
| Status de envio | `status_envio_m2a`. Pendente e sucesso zeram `ultimo_erro_m2a`. Erro não apaga a mensagem |

Valor vazio não grava. Auditoria `contratos.edicao_lote` com ids e campo, sem o texto novo no payload. O envio ao portal continua usando `secretarias.m2a_fiscal_codigo` e `m2a_gestor_codigo`, não o nome digitado no lote. Mudar o gestor na lista não troca a pessoa no portal.

Sincronizar na lista, dois caminhos no mesmo botão (`useLoteContratos.sincronizar`):

- Se `m2a_contrato_id` é numérico: o mesmo caminho da ficha. `fetchSincronizarContrato` → `POST /contratos/sincronizar`. Atualiza quantidades dos itens locais que casam, vincula documentos locais pelo nome e grava `m2a_documentos_gerados`. Sucesso põe `status_envio_m2a = sucesso`, `enviado_m2a_em` e limpa `ultimo_erro_m2a`. Não refaz fiscal, gestor nem preposto. Por isso a ficha “devolve os documentos” e o envio completo, antes da correção, não devolvia.
- Se não há id: monta `buildM2AContractPayload` e chama `sendToM2A` (`POST /contratos/processar`). Exige link do processo, ata numérica, data, unidade gestora, órgão da dotação, UO, dotação, fiscal, gestor e ao menos um item. Falta vira `erro` com texto em português e o lote segue para o próximo. Espera até 8 minutos. Cancelar aborta o `sendToM2A` corrente, devolve a linha em voo para `pendente` e não envia o resto.

O listener `listenAllM2AProgress` desta lista só grava contrato cujo id está no mapa de espera do envio completo. Uma leitura da ficha, ou um envio feito dentro do contrato, não é regravada por esse listener. Antes, o listener pegava qualquer `concluido`/`erro` da janela e podia marcar erro num contrato que a ficha tinha lido com sucesso.

Cadastro manual (`onSubmit` na própria rota): escolhe a secretaria agrupada, pode ligar numeração automática. A base (ex.: `026/2025`) passa por `normalizeContratoBase` e `getNextContratoNumbers` (`src/lib/contrato-numbering.ts`), que usa a RPC `next_contrato_number*`. O contador também é espelhado em `numeracao` com conflito em `secretaria_num`. Grava `contratos` com sigla, nome, número e status de vigência. Não envia ao portal.

Na linha: atalho de impresso/assinado (`impresso_assinado`) e de publicação (`publicado`, `publicado_at`, `publicado_por`). Menu da linha: Abrir, Baixar arquivos, Excluir.

Data de vigência na lista usa `formatDateBR` (`src/lib/format-date.ts`). Data só com dia, sem hora, não deve passar por `new Date("YYYY-MM-DD")`, porque isso cai em UTC e mostra o dia anterior no Brasil. O formatador do projeto existe para evitar isso. Qualquer tela nova que formate `contratos.data` precisa usar o mesmo caminho.

### 6.7 Ficha do contrato `/contratos/$id`

Rota fina: `src/routes/_authenticated.contratos.$id.tsx`. A página de verdade está em `src/features/contrato-detalhe/`.

`useContratoDetalhe` lê o contrato, itens, atores, documentos e a secretaria com os códigos do portal (`m2a_orgao_id`, `m2a_dot_orgao_id`, `m2a_uo_id`, `m2a_dot_id`, `m2a_fiscal_codigo`, `m2a_gestor_codigo` e os nomes). CPF de fiscal e gestor vem de RPC, só para admin/gestor; para os outros papéis a falha é silenciosa.

`useContratoForm` edita número, ata, datas, objeto, preposto, fiscal (texto) e id do portal. Salvar não envia.

`ContratoHeader`:

- “Sincronizar da M2A” → `useSincronizarContratoM2A`. Exige `m2a_contrato_id`. Lê itens e documentos. Não cria contrato no portal.
- Enviar → `useEnviarContratoM2A` → `sendToM2A`. No `concluido` grava sucesso, data, id e `m2a_documentos_gerados`. No `erro` grava `erro`, a mensagem, o id se veio, e não mexe nos documentos.
- Troca manual de `status_envio_m2a` no próprio cabeçalho.
- `ContractReportGenerator` de um contrato (botões PDF e XLSX, não o menu da lista).

Abas: atores (`AtoresEditor` e `ContratoAtoresTab`), documentos, itens (`useItemMutations`, dotações em `contrato_item_dotacoes`).

Atores exibidos: fiscal e gestor vêm primeiro do nome gravado na secretaria; o fiscal cai para `contratos.fiscal` se a secretaria não tem nome. Preposto vem de `contratos.preposto`. Tipos aceitos no editor: `fiscal`, `fiscal_suplente`, `gestor`, `preposto`, `ordenador`.

### 6.8 Importar contratos `/importar-contratos`

`src/routes/_authenticated.importar-contratos.tsx` e `src/features/importar-contratos/`.

Objetivo: uma planilha vira vários contratos, depois de revisão.

1. `useImportarPlanilha` lê o XLSX no worker e `parseContratoXlsx` / `agruparContratos` (`src/lib/contratoImport.ts`) montam `ContratoPreliminar`.
2. Persiste `contrato_import_jobs`, `contrato_import_itens`, `contrato_import_dotacoes`.
3. `useValidacaoPreGeracao` cruza ata, fornecedor e saldo no portal antes de criar.
4. `useAutorizarGeracao` cria as linhas em `contratos`, itens e `contrato_item_dotacoes`, e avança a numeração.
5. `usePrepostosState` segura o preposto durante a revisão. `useDeleteImportJob` apaga o job.

Se a URL tem `?tarefa=`, os contratos gerados entram em `tarefa_contratos` e a navegação volta à demanda.

A revalidação de saldo no envio do contrato está desligada por padrão (`M2A_REVALIDAR_SALDO` precisa ser `1` e o payload pedir `revalidarSaldo`). A checagem que importa é esta, na importação.

### 6.9 Secretarias `/secretarias`

Feature `src/features/secretarias/`. A tela agrupa linhas pela sigla (`groupRows` em `lib.ts`) e mostra “N dotação(ões)”. Uma secretaria institucional é o grupo. Cada dotação é uma linha com número, sigla, nome, `ativa` e os ids do portal: unidade gestora, órgão da dotação, UO, dotação, fiscal e gestor (código e nome).

CPF não fica na tabela `secretarias`. Vai por RPC `upsert_secretaria_contato` para `secretaria_contatos`, papéis `fiscal` e `gestor`. Há `secretaria_unidades_equivalentes` para nome alternativo.

O envio de contrato lê esses códigos da linha ligada em `contratos.secretaria_id`. Se o contrato aponta para uma dotação e outra linha da mesma sigla tem o fiscal certo, o envio usa a linha errada. O filtro da lista de contratos já agrupa. O vínculo do contrato ainda é uma linha só.

### 6.10 Fornecedores `/fornecedores`

`src/routes/_authenticated.fornecedores.tsx`. Cadastro de `fornecedores_prepostos` (empresa e `preposto_nome`). Objetivo: reaproveitar o preposto na importação e no contrato. Não é o ator `contrato_atores`, embora os dois guardem nome de preposto. Duplicar o nome nos dois lugares é um ponto de divergência.

### 6.11 Fiscais `/fiscais` e gestores `/gestores`

As duas rotas usam o catálogo `m2a_servidores` / `m2a_unidades_gestoras` (`useM2ACatalog`, `ServidoresCatalogPage`). Fiscais filtram cargo FISCAL. Gestores filtram GESTOR. `m2a_servidor_unidade` liga servidor e unidade. Isto é espelho do portal para escolher pessoa na secretaria. Não é a lista de `contrato_atores`.

### 6.12 Meu perfil `/perfil`

Feature `src/features/perfil/`. `profiles`: nome, telefone (máscara BR em `maskTelefone`), cargo, endereço. `profile_secretarias` guarda as secretarias da pessoa, de novo agrupadas por sigla (`agruparSecretarias`). Trigger `profiles_protect_sensitive_columns` impede quem não é admin de alterar `ativo` e `email`. Troca de senha sai por e-mail para `/reset-password`.

### 6.13 Auditoria `/logs`

`src/routes/_authenticated.logs.tsx`. Lê `audit_logs`. Item de menu só para `isGestor`. `logAudit` (`src/lib/audit.ts`) grava `actor_id`, `action`, `entity_type`, `entity_id`, `request_payload`, `user_agent`. Não é chamado em toda mutação. Onde foi visto nesta passagem: exclusão de contrato, edição em lote, exportações de sistema. Outras telas podem gravar ou não. Uma IA que for padronizar auditoria precisa grep por `logAudit` em vez de supor cobertura.

---

## 7. Como um contrato chega ao portal

Este é o caminho do envio completo. A leitura (“Sincronizar da M2A” e a lista quando já existe id) não passa por aqui.

### 7.1 No navegador

`useEnviarContratoM2A` ou, na lista, o ramo sem id de `useLoteContratos`:

1. Confere ids numéricos da secretaria e do processo.
2. `buildM2AContractPayload` (`src/lib/m2a/payload.ts`) junta contrato, itens, dotação, unidade gestora, fiscal, gestor, nome da secretaria, preposto.
3. Marca `status_envio_m2a = processando` e limpa `ultimo_erro_m2a`.
4. `sendToM2A` (`src/lib/m2a/client.ts`) abre SSE pela `m2a-proxy` em `POST /contratos/processar`.
5. Cada evento vira `CustomEvent` `M2A_PROGRESS` na `window`. `listenAllM2AProgress` / `listenM2AProgress` escutam.
6. `concluido` traz `m2a_contrato_id` e `documentosM2A`. `erro` traz `code` (por exemplo `M2A_CONTRATO_PARCIAL`) e o id, se o cabeçalho já existia.
7. A função devolvida por `sendToM2A` aborta o `AbortController`. O proxy repassa `req.signal`. O worker vê o fechamento.

Preferência de envio por usuário e unidade (`m2a_envio_preferencias`: `fiscal_id`, `gestor_id`, `data_padrao`) pode substituir o código da secretaria no envio da ficha. A lista, no ramo de envio completo, usa direto o código da secretaria.

### 7.2 Na borda

`supabase/functions/m2a-proxy/index.ts`.

1. OPTIONS devolve CORS.
2. Exige `Authorization: Bearer`. `getClaims` valida o JWT.
3. Com a service role, lê `user_roles`. Só `admin`, `gestor`, `operador`. `consulta` recebe 403.
4. Exige os segredos `M2A_WORKER_URL` e `M2A_WORKER_SHARED_SECRET`. Eles não viajam no git. Push no GitHub não atualiza a função nem os segredos.
5. O body é `{ path, method, body }`. `path` tem de começar com `/` e não pode ser esquema (`//` ou `/http:`).
6. Assina `HMAC_SHA256(`${timestamp}.${rawBody}`)` em hex. Manda `X-Timestamp` e `X-Signature`.
7. Se o `fetch` lança, a função responde JSON 502 “Falha ao contatar o worker”. Se o worker responde, o status e o content-type são encaminhados. O gateway do Supabase pode marcar 5xx com `EDGE_FUNCTION_ERROR` e ainda assim entregar o corpo.

Um 502 em texto puro `error code: 502` com servidor de borda da Cloudflare é o túnel sem resposta válida do processo, não o JSON do Fastify.

### 7.3 No worker

`vps-worker/src/server.js`. Fastify, limite de body 4 MB. `GET /health` é público e devolve `{ ok, service: "planeja-m2a-worker", build, revalidar_saldo_envio, uptime_s }`. O `build` vem de `src/build-info.js`.

`config.js` exige, na subida, `M2A_BASE_URL`, `M2A_USERNAME`, `M2A_PASSWORD`, `SHARED_SECRET`. Sem uma delas o processo nem escuta. `PORT` padrão 8080. `HOST` padrão no código é `127.0.0.1`. No PC que fica ligado, o túnel aponta para `127.0.0.1:8080` e a porta não é aberta no roteador. `M2A_MAX_CONCURRENCY` padrão 2. `GEMINI_API_KEY` é opcional. `M2A_REVALIDAR_SALDO=1` liga a rechecagem de saldo dentro do envio.

Login no portal (`vps-worker/src/m2a-client.js`): GET em `/usuario/login/` com perfil `1`. Neste portal esse caminho responde 301 para `/autenticacao/login/`. O POST vai para a URL final do formulário, com `perfil`, `csrfmiddlewaretoken`, `username`, `password`. Se a URL final continua sendo a página de login, a exceção é `M2A_LOGIN_FAILED` com status, URL e o texto de `.errorlist` / `.alert` / `.help-block` quando existe. Isso é credencial ou CSRF recusado, não falta de rede. O log escreve o usuário e esconde a senha. Timeout do axios: 60 s.

`request()` entra numa fila e faz login se `loggedIn` é falso. `GET /auth/status` devolve `loggedIn`, `lastLoginAt` e o tamanho da fila. `POST /auth/refresh` força o login.

Orquestrador `processarContratoCompleto` (`vps-worker/src/m2a/orquestrador-contrato.js`), na ordem:

1. Acha ou cria o cabeçalho do contrato no portal. Se já existe `m2a_contrato_id`, retoma. Se não, cria e busca o id pelo número.
2. Módulo 3: vincula fiscal, gestor e preposto (`vincularFiscal`, `vincularGestor`, `vincularPreposto` em `contrato.js`). Preposto vazio aborta.
3. Módulo 4: inclui itens da ata.
4. Saldo em tempo de envio só se o ambiente e o payload pedirem. Senão, não roda.
5. Módulo 5: quantidades. Aviso de quantidade vira falha parcial desta etapa.
6. Módulo 6: dotação, pulada se a quantidade não confirmou.
7. Módulo 7: documentos da entidade. Roda mesmo quando um vínculo anterior falhou, porque `tentarEtapa` não é crítico por padrão.
8. Auditoria: relê no portal o que a etapa disse que falhou. Se o ator, o item ou o documento está lá, a falha sai da lista.
9. Se sobra falha real, lança `M2A_CONTRATO_PARCIAL` com o id. O evento `erro` não carrega `documentosM2A`, mesmo que o módulo 7 tenha rodado. A ficha então não grava os PDFs. A leitura posterior (`/contratos/sincronizar`) os recupera.
10. Se não sobra falha, emite `concluido` com os documentos.

`isIgnorableInformative` (`vps-worker/src/m2a/utils.js`) trata como aviso, e não como falha, a mensagem inteira quando cada trecho separado por `|` é um destes: “não existe fiscal/gestor/preposto ativo”, “contrato ainda não foi publicado no PNCP”, “existem N alertas”, ou “controle contratual deve ser realizado por Quantidade ou por Valor”. Também trata “já existe / já vinculado”. `ensureActorLinked`, `ensureOperationAccepted` e `throwIfFormRejected` usam a mesma lista para nem lançar. `tentarEtapa` ainda classifica a exceção, para o caso de o processo no Windows estar com um `utils.js` antigo que ainda lança. Uma rejeição de verdade, no mesmo texto, continua erro.

O arquivo novo no Mac não muda o PC sozinho. O Windows precisa receber `utils.js` e `orquestrador-contrato.js` e a tarefa `PlanejaWorker` precisa reiniciar. Sem isso, um envio completo ainda pode devolver `M2A_CONTRATO_PARCIAL` para o aviso de quantidade ou valor. A leitura da lista, para contrato que já tem id, não depende desse restart.

### 7.4 Encapsulamento do HMAC

`auth.js` registra um `preHandler` dentro de `app.register(authPlugin)`. No Fastify, hook de plugin não atravessa para plugins irmãos registrados depois (`authRoutes`, `contratosRoutes`, etc.). `/health` está fora, de propósito. As outras rotas podem responder sem `X-Signature` se o encapsulamento se mantiver. Uma observação anterior neste projeto: `GET /auth/status` respondeu 200 sem assinatura. Isso precisa ser reverificado no processo que está no ar antes de tratar como corrigido. A `m2a-proxy` continua sendo a porta do navegador, mas o hostname do worker é público. Quem descobrir a URL fala com a origem se o hook não alcançar a rota.

A comparação do HMAC também re-serializa `req.body` com `JSON.stringify`. Se a ordem das chaves ou o espaço diferir do raw que a proxy assinou, a assinatura falha mesmo com o segredo certo. Hoje os dois lados usam `JSON.stringify` do mesmo objeto, então o caso feliz fecha. Um proxy intermediário que regrave o JSON quebraria.

### 7.5 Mapa de rotas do worker

| Rota | Para que |
|---|---|
| `GET /health` | Vida do processo, sem segredo |
| `POST /auth/refresh`, `GET /auth/status` | Sessão no portal |
| `GET /numeracao` | Números no portal. A tela `/numeracao` do Planeja foi removida. A RPC local continua |
| `GET /processos/:id`, `POST /processos/sync`, `GET .../atas`, `.../itens`, `.../contratos` | Espelho do processo |
| `POST /processos/srp/criar` | Cria processo SRP |
| `POST /processos/comum/criar` | Cria processo comum |
| `POST /contratos/processar` | Envio completo, SSE |
| `POST /contratos/processar/json` | O mesmo pipeline com resposta JSON |
| `POST /contratos/diagnosticar` | Diagnóstico sem gravar o fluxo feliz |
| `POST /contratos/sincronizar` | Lê itens e documentos de um id já existente |
| `POST /documentos/baixar`, `.../stream`, `GET .../arquivo/:jobId`, `POST .../diagnostico` | PDF e ZIP |
| `GET/POST /atas/:ataId/...` | Participantes, itens, consumo, saldo por secretaria, garantir participante |

Cliente HTTP do portal: axios, concorrência limitada, cache de CSRF e de HTML de contrato. Erro de formulário é lido do HTML (alertas Django), não de uma API JSON. Por isso uma frase de “verificação” vira exceção se não estiver na lista de avisos.

---

## 8. Banco, do ponto de vista de quem modela

Fonte usada: `src/integrations/supabase/types.ts` e o índice. Não a leitura de cada migration.

Operação: `processos`, `contratos`, `contrato_itens`, `contrato_item_dotacoes`, `contrato_atores`, `contrato_documentos`, `secretarias`, `secretaria_contatos`, `secretaria_unidades_equivalentes`, `numeracao`, `profiles`, `profile_secretarias`, `user_roles`, `audit_logs`, `trusted_devices`, `app_files`, `fornecedores_prepostos`.

Importação: `contrato_import_jobs`, `contrato_import_itens`, `contrato_import_dotacoes`.

IRP: `irp_jobs`, `irp_job_secretarias`, `irp_unidades_processamento`.

Espelho do portal: `m2a_unidades_gestoras`, `m2a_servidores`, `m2a_servidor_unidade`, `m2a_atas`, `m2a_itens`, `m2a_contratos_snapshot`, `m2a_envio_logs`, `m2a_envio_preferencias`.

Quadro: tabelas `tarefa_*` já citadas. RLS de leitura para autenticados e escrita via `tarefas_pode_escrever()`, segundo o índice de 2026-11-18. Conferir na migration antes de mudar política.

Exclusão de processo e de contrato é `deleted_at`, não `DELETE`. Listas filtram `deleted_at is null`. Um join que esqueça o filtro mostra morto.

RPCs que a UI chama de fato: `next_contrato_number*`, `get_contract_report_data`, `get_multiple_contracts_report_data`, `get_pauta_consolidada_full`, `get_dashboard_contratos_por_secretaria`, `get_secretarias_cpfs` / contatos, `equipe_usuarios`, `has_role`, `consume_trusted_device`, `restore_soft_deleted_process`, `upsert_secretaria_contato`. A lista completa está em `types.ts`.

`types.ts` foi gerado e depois teve tabelas de tarefa e perfil acrescentadas à mão em 2026-11-18. Pode divergir do banco. Regenerar com `supabase gen types` antes de confiar numa coluna nova.

---

## 9. Ligações externas, em uma linha cada

| De | Para | Como |
|---|---|---|
| Navegador | Supabase Auth e PostgREST | `src/integrations/supabase/client.ts`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` |
| Navegador | Edge `m2a-proxy`, `trusted-device`, `system-export` | `functions.invoke` ou fetch com o JWT |
| `m2a-proxy` | `https://worker.sistemasathos.com` | HTTPS + HMAC |
| Worker | Portal | HTTP do `M2A_BASE_URL`, cookie de sessão, CSRF, HTML |
| GitHub Actions | GitHub Pages | `.github/workflows/deploy-github-pages.yml`, Bun, `VITE_BASE_PATH` |
| Cloudflare | Worker | CNAME do hostname do worker para o túnel, origem `http://127.0.0.1:8080` |
| Cloudflare | Site | CNAME `planeja` para `sistemasathos.github.io`, DNS apenas, e o domínio cadastrado nas Pages do repositório `planeja-ia` |

O front não importa o worker. O worker não importa o React. Os dois se encontram no contrato do JSON do proxy e nos eventos SSE.

---

## 10. Fragilidades que uma revisão deve olhar primeiro

Estão em ordem de efeito, não de facilidade.

1. O hook de assinatura do worker pode não cobrir as rotas, por causa do `app.register` separado. Confirmar no processo em execução com um GET sem assinatura em `/auth/status` e um POST sem assinatura em `/contratos/sincronizar`. Se responderem 200/400 em vez de 401, o hostname público aceita chamada direta.
2. Dois verbos “sincronizar”. Na lista, com id, é leitura. Na ficha, o botão diz “Sincronizar da M2A” e também é leitura. O envio completo se chama Enviar na ficha e, na lista, ainda se chama Sincronizar quando falta o id. Quem opera não distingue.
3. O aviso de quantidade ou valor já está na lista de avisos do código-fonte. O processo Windows só muda quando os arquivos chegam e a tarefa reinicia. Até lá, envio completo pode continuar gravando `erro` e deixando os PDFs só no portal.
4. `M2A_CONTRATO_PARCIAL` não devolve `documentosM2A`. O módulo 7 pode ter gerado o PDF e a tela marca erro sem documento. A leitura posterior corrige. O evento de erro poderia carregar os documentos já produzidos.
5. Gestor e fiscal do lote são texto local. O portal usa o código da secretaria. A tela não diz isso com a mesma força em todos os campos.
6. `secretarias` é dotação. Filtro e perfil agrupam. `contratos.secretaria_id`, numeração (`secretaria_num`) e códigos do portal apontam para uma linha. Duas dotações da mesma sigla podem ter fiscais diferentes.
7. Preposto existe em `contratos.preposto`, `contrato_atores` e `fornecedores_prepostos`. O lote escreve os dois primeiros. O cadastro de fornecedores não acompanha.
8. `status_envio_m2a` tem `sucesso` e `enviado`. O lote não oferece `enviado`. Relatórios e badges tratam os dois como iguais em parte das telas.
9. Guard de rota não olha papel. Botão escondido não é autorização. A revisão de RLS é o que falta neste relato.
10. `supabase/config.toml` não aponta para o ref de produção. CLI sem `--project-ref` é perigosa. Não usar `--env-file` com o `.env` do worker: ele tem usuário e senha do portal.
11. `types.ts` pode estar atrás das migrations de tarefa e perfil.
12. Não há suíte de teste. Regressão de envio só aparece no portal.
13. `HOST` padrão `0.0.0.0` no código. O desenho operacional é `127.0.0.1`. Um `.env` que esqueça `HOST` escuta na rede local.
14. Login do portal continua na página de login quando a senha do `.env` do Windows está errada (`M2A_LOGIN_FAILED`, `finalUrl` ainda em `/autenticacao/login/`). O health pode estar `ok` ao mesmo tempo. Health não prova sessão no portal.
15. Três sistemas visuais e páginas-rota grandes (`_authenticated.contratos.tsx`) misturam busca, mutação e diálogo. A feature de detalhe já está separada. A lista não.
16. `M2AConnectionProvider` afirma conexão que ele não mede.
17. Datas só-dia passam easymente por `new Date` e mudam o dia. Há formatador; nem toda tela nova vai usá-lo se a regra não estiver na revisão.
18. Site URL e Redirect URLs do Auth precisam ser `https://planeja.sistemasathos.com`, `/login` e `/reset-password`. Divergência manda o e-mail de senha para o host antigo.
19. Auditoria é opt-in por chamada. Não há trilha única de “quem alterou o objeto”.
20. O quadro e o restante do app não compartilham botão, raio nem token de cor. Uma padronização visual que unifique à força o quadro quebra o CSS `--tk-*` dos portais.

---

## 11. O que este relato não fecha

- Texto de cada policy RLS e de cada trigger, fora os citados (`profiles_protect_sensitive_columns`, `tarefas_pode_escrever`, eventos de tarefa).
- Corpo das funções SQL de numeração e de pauta, além do nome e de quem chama.
- Cada componente em `src/components/ui/` (são primitivos shadcn/Radix sem regra de negócio).
- Conteúdo das linhas em `database/*.json`.
- Se o processo Windows que está ligado hoje já contém o `isIgnorableInformative`. O fonte local contém. O processo remoto só contém depois da cópia e do restart.
- Comportamento ao vivo do HMAC nas rotas irmãs do plugin. A estrutura do `server.js` permite o furo. A confirmação é um request sem assinatura.

Para achar o arquivo de uma mudança, a ordem é: este relato, depois `docs/architecture/modules.md`, depois `src/routeTree.gen.ts`, depois grep do símbolo. A skill `.cursor/skills/planeja-mapa/SKILL.md` repete esse atalho para o agente que edita o repositório.
