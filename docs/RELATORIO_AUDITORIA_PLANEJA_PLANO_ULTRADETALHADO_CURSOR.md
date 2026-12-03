# PLANEJA IA
## Relatório de auditoria técnica e plano ultradetalhado de correção e evolução

**Finalidade:** orientar o Cursor a corrigir fragilidades reais do projeto, com mudanças incrementais, verificáveis e sem comprometer os dados ou os fluxos operacionais existentes.

| Identificação | Valor |
|---|---|
| Repositório | `sistemasathos/planeja-ia` |
| Branch examinada | `main` |
| Commit examinado | `5acdf9243a389d25072414b11abf4def0609c740` |
| Data da revisão | 03/12/2026 |
| Arquitetura principal | React 19 + Vite + TanStack Router + TanStack Query + Supabase + Fastify Worker |
| Escopo | Front-end, organização do código, serviços, Edge Functions, worker, migrações selecionadas, RLS, Storage, exportação/restauração, CI e documentação |
| Natureza da revisão | Auditoria estática do código e das migrações acessíveis pelo GitHub, sem alterações no repositório |

---

# 0. Instruções de leitura e regras obrigatórias para o Cursor

Este documento não é uma lista genérica de boas práticas. Ele foi elaborado a partir do código do repositório indicado na capa e do relato operacional fornecido pelo responsável pelo sistema. Os caminhos citados são caminhos reais do projeto na versão examinada.

## 0.1 Objetivo técnico

Evoluir o Planeja para uma plataforma de planejamento e gestão de contratações públicas que seja:

1. Segura no banco, no navegador, nas Edge Functions e na integração com o M2A.
2. Resiliente a quedas de rede, encerramento de abas, reinicialização do worker e falhas do portal externo.
3. Consistente na gravação dos dados, nos status, nos vínculos de pessoas, dotações, processos e contratos.
4. Simples para o servidor que utiliza o sistema sem conhecimento técnico.
5. Fácil de manter, testar e ampliar sem reescrever o projeto a cada melhoria.
6. Rápida em computadores comuns e conexões de qualidade variável.
7. Rastreável, com auditoria confiável e backups que possam realmente ser restaurados.

## 0.2 Restrições que não podem ser violadas

O Cursor deverá obedecer a estas regras em todas as fases:

- **Não reescrever o sistema do zero.** Preservar React, Vite, TanStack Router, TanStack Query, Supabase/PostgreSQL e o worker Fastify enquanto não houver prova técnica de que algum componente precisa ser substituído.
- **Não migrar para Next.js, outro framework ou outro banco por preferência.** A arquitetura atual é suficiente para os objetivos descritos.
- **Não realizar uma grande reorganização de pastas antes de corrigir os riscos de segurança.** Primeiro proteger; depois estruturar.
- **Não alterar migrações antigas já versionadas.** Criar novas migrações aditivas, com estratégia de compatibilidade e reversão sempre que possível.
- **Não apagar, truncar, renumerar ou sobrescrever registros de produção.** Nenhuma migração de dados pode ser destrutiva por padrão.
- **Não executar `supabase db push`, `supabase config push`, importações, restaurações ou comandos de produção.** O Cursor deve preparar código, migrações e instruções; execução remota exige revisão e autorização humana.
- **Não assumir que a referência de projeto em `supabase/config.toml` está correta.** Ela diverge da referência de produção informada no relato operacional. Resolver isso antes de qualquer comando da CLI.
- **Não colocar `service_role`, credenciais do M2A, `SHARED_SECRET`, senhas ou tokens em `VITE_*`, no navegador, em logs, no repositório ou em arquivos de build.**
- **Não assumir que esconder botão equivale a autorização.** Toda autorização deve existir no banco/servidor, além do controle de interface.
- **Não alterar os contratos JSON entre front-end, Edge Function e worker sem atualizar os três lados e criar testes de contrato.**
- **Não quebrar os fluxos atuais de IRP, processo comum, SRP, contratos, importação, numeração, anexos, relatórios, acompanhamento e integração M2A.**
- **Não converter automaticamente descrições de itens semelhantes em equivalência técnica.** A comparação pode sugerir correspondências; a decisão deve ser validada.
- **Não remover histórico ou dados legados para simplificar a modelagem.** Usar expansão, backfill, verificação e só depois eventual descontinuação.
- **Não fazer commit, push, deploy ou alteração remota automaticamente.** O trabalho deverá ocorrer em branch própria e ser entregue em commits/PRs pequenos, quando o responsável autorizar.

## 0.3 Método de execução exigido

Para cada etapa, o Cursor deve:

1. Ler o arquivo citado e seus importadores/consumidores antes de alterar.
2. Localizar todas as referências ao símbolo, tabela, RPC, status ou endpoint afetado.
3. Descrever o comportamento atual e o comportamento pretendido.
4. Criar testes antes ou junto da correção, não depois de considerar a tarefa encerrada.
5. Implementar a menor alteração coerente possível.
6. Executar lint, verificação TypeScript, build e testes pertinentes.
7. Informar arquivos alterados, comportamento preservado, comportamento modificado, testes executados e limitações.
8. Atualizar `docs/architecture/` quando houver alteração de rota, tabela, policy, RPC, endpoint, fluxo, integração ou publicação.
9. Parar e reportar quando a correção depender de configuração de produção que não esteja disponível. Não inventar valores nem simular que uma chamada foi validada.

**Regra de ouro:** não corrigir uma fragilidade criando outra. Exemplo: não proteger o worker bloqueando o acesso legítimo da Edge Function; não corrigir o backup apagando tabelas; não simplificar a modelagem removendo informação histórica; não trocar um estado de envio sem mapear os registros antigos.

---

# 1. Resultado executivo da auditoria

## 1.1 O projeto foi acessado

O repositório `sistemasathos/planeja-ia` está acessível pela integração GitHub. A árvore da branch `main` no commit examinado contém 520 entradas. Foram identificadas 84 migrações em `supabase/migrations/`, 21 arquivos de rotas em `src/routes/`, as Edge Functions `m2a-proxy`, `trusted-device` e `system-export`, além do worker Fastify em `vps-worker/`.

O repositório permite analisar o código real, não somente o relato operacional. Entretanto, esta é uma auditoria estática: não houve execução local do projeto, acesso autenticado à aplicação em produção, conexão ao banco real, chamada de endpoints do worker, leitura do conteúdo binário da planilha rastreada ou execução dos testes em ambiente de homologação.

## 1.2 Veredito

**A base tecnológica é adequada, mas o sistema precisa de uma rodada de engenharia de confiabilidade e segurança antes de ampliar o conjunto de funcionalidades.**

O problema central não é a escolha do React ou do Supabase. É a falta de garantias uniformes entre camadas que executam uma mesma operação. A interface, o banco, as Edge Functions e o worker possuem responsabilidades que se cruzam, mas nem sempre existe uma regra central que garanta autorização, estado, auditoria e recuperação.

As prioridades mais importantes são:

1. Corrigir o escopo de autenticação HMAC no worker e fechar os caminhos de acesso direto.
2. Vincular criptograficamente cada assinatura ao método, caminho, corpo e identificador único da requisição, com proteção contra replay.
3. Remover o risco de SSRF no download externo do worker.
4. Revisar a integridade da auditoria, que atualmente aceita inserções autenticadas sem validar o autor declarado.
5. Interromper qualquer execução de CLI contra banco remoto até reconciliar a referência do projeto Supabase.
6. Corrigir o mecanismo de backup e restauração, que não inclui todos os grupos operacionais e possui caminhos de restauração perigosos.
7. Impedir que arquivos arbitrários do repositório sejam incorporados ao pacote JavaScript do navegador.
8. Implantar testes automatizados e validação de tipos no CI antes de fazer refatorações amplas.
9. Corrigir as inconsistências do modelo de dotações, pessoas, prepostos, atores e estados de integração sem apagar histórico.
10. Modularizar as páginas grandes e unificar os padrões de busca, tabelas, formulários, feedback e notificações.

## 1.3 Quadro de risco

| ID | Gravidade | Confiança do achado | Área | Síntese |
|---|---|---|---|---|
| F-001 | P0 | Alta no código; impacto em produção a confirmar | Worker/HMAC | `authPlugin` registrado como plugin irmão das rotas; hook pode não protegê-las |
| F-002 | P0 | Alta | Worker/HMAC | Assinatura não inclui método, caminho nem nonce; não evita repetição |
| F-003 | P1 | Alta | Proxy M2A | Proxy recebe `path` e `method` variáveis sem allowlist explícita de endpoints e verbos |
| F-004 | P0 | Alta | Worker/download | `fetchFromUrl` aceita URL externa fornecida no payload sem allowlist de destino |
| F-005 | P1 | Alta | Worker/rede | `HOST` padrão é `0.0.0.0`, ampliando a superfície de exposição se o ambiente não sobrescrever |
| F-006 | P0 condicional | Alta quanto ao empacotamento; conteúdo precisa ser classificado | Build/arquivos | Manifesto do Vite coleta arquivos do repositório; XLSX rastreado não está excluído |
| F-007 | P0 | Alta | Supabase/produção | `supabase/config.toml` diverge da referência de produção informada |
| F-008 | P1 | Alta | RLS | Policies mantêm leitura ampla para `authenticated`; escopo de `consulta` precisa de decisão formal |
| F-009 | P1 | Alta | Storage | Policies por bucket permitem operações amplas a autenticados; escopo de arquivo precisa ser definido |
| F-010 | P1 | Alta | Auditoria/RLS | Policy inicial permite inserir auditoria com `WITH CHECK (true)` e autor informado pelo cliente |
| F-011 | P2 | Alta | Auditoria | `logAudit` não verifica erro e `/logs` lê somente os 200 registros mais recentes |
| F-012 | P1 | Alta | Backup | Grupos de exportação não incluem tabelas relevantes de importação e IRP |
| F-013 | P1 | Alta | Backup/Storage | Inventário de Storage usa `limit: 1000` e `offset: 0` sem paginação |
| F-014 | P1 | Alta | Backup | Backup agendado salva metadados/listagem de arquivos, não o conteúdo binário completo; `irp-files` é ignorado |
| F-015 | P1 | Alta | Restauração | Importador aceita chave publicável como fallback e limpa catálogo M2A por padrão |
| F-016 | P1 | Alta | Restauração | Importador remove colunas ausentes do payload e pode mascarar divergência de schema |
| F-017 | P1 | Alta | Restauração/Auth | Reconciliação de `auth.users` pode substituir contas por colisão; precisa de fluxo protegido |
| F-018 | P2 | Alta | Cron | UI indica horário de backup diferente do cron configurado |
| F-019 | P2 | Alta | Auth | Busca de papéis ignora erro, pode concorrer com restauração de sessão e não controla respostas antigas |
| F-020 | P2 | Alta | Permissões | `isGestor` inclui admin e é usado como proxy de capacidade; `adminOnly` é semanticamente ambíguo |
| F-021 | P2 | Média/alta | Dispositivo confiável | Token longo fica em `localStorage`; endpoint público de validação não mostra rate limit no código examinado |
| F-022 | P1 | Alta | M2A | Estados `sucesso` e `enviado` coexistem e algumas telas os tratam como equivalentes |
| F-023 | P1 | Alta | Operações | Envios demorados dependem de fluxo SSE/navegador, sem job persistente capaz de sobreviver a reinício |
| F-024 | P1 | Alta | M2A | Resultado parcial pode não preservar no evento final todos os documentos já gerados |
| F-025 | P2 | Alta | UX M2A | Ação chamada `Sincronizar` pode fazer leitura ou envio completo conforme existência do ID remoto |
| F-026 | P1 | Alta | Download | ZIPs ficam em memória e em `Map` local do worker; reinício perde o job e tamanho não é limitado adequadamente |
| F-027 | P2 | Alta | Upload/importação | Validações de arquivo precisam ser uniformizadas e ter limites de descompressão/conteúdo |
| F-028 | P1 | Alta | Dados | `secretarias` representa também dotações; UI agrupa por sigla, mas contratos apontam para uma linha específica |
| F-029 | P1 | Alta | Dados | Preposto/fiscal/gestor são repetidos em tabelas e colunas sem operação transacional única |
| F-030 | P2 | Alta | Itens | Falta camada de referência de catálogo sem perda das descrições originais |
| F-031 | P2 | Alta | Processos/contratos | Fichas devem consolidar contexto, pendências, documentos, histórico e integração |
| F-032 | P2 | Alta | Busca | Command Palette pesquisa poucos domínios e tem bug de estado de carregamento quando a busca fica curta |
| F-033 | P2 | Alta | Busca | Filtro `.or()` concatena texto informado pelo usuário sem escape específico da sintaxe PostgREST |
| F-034 | P2 | Alta | Paginação | Paginação por offset ordena só por `created_at`; falta desempate estável e cursor para grandes volumes |
| F-035 | P2 | Alta | Design System | Quadro de tarefas tem família própria de botões/tokens; demais páginas usam outro conjunto e ainda há classes cruas |
| F-036 | P2 | Alta | Dashboard | Painel deve priorizar pendências acionáveis e não apenas contagens/gráficos |
| F-037 | P2 | Alta | UI | Tabelas/formulários precisam de componentes e regras de interação reutilizáveis |
| F-038 | P2 | Alta | Integração/UX | `M2AConnectionProvider` declara sempre `connected`, sem verificar worker ou sessão M2A |
| F-039 | P2 | Alta | Acompanhamento | Eventos não cobrem todas as alterações de documentos, fases e associações filhas |
| F-040 | P1 | Alta | Testes/CI | CI executa build, mas não executa typecheck, suíte geral, teste de segurança ou ponta a ponta |
| F-041 | P2 | Alta | Tipos | `types.ts` tem histórico de acréscimos manuais; precisa ser regenerado e comparado ao banco real |
| F-042 | P2 | Alta | Documentação | Índice de arquitetura diz 79 migrações, árvore atual contém 84; runbooks divergem sobre ambiente do worker |
| F-043 | P2 | Alta | Arquitetura | Providers de QueryClient aparecem em `main.tsx` e `__root.tsx`; a instância é a mesma, mas há wrapper redundante |

**Definição de gravidade:** P0 = risco de segurança, exposição ou operação capaz de comprometer o sistema; P1 = alta prioridade estrutural/operacional; P2 = melhoria relevante com risco de regressão, manutenção ou experiência; P3 = ajuste menor. A classificação não equivale a CVSS e não substitui pentest.

---

# 2. Evidências e diagnóstico por área

Os links abaixo apontam para o commit exato revisado, para evitar que mudanças futuras na branch alterem o contexto da auditoria.

## 2.1 Arquitetura geral e organização do código

### Situação atual

O sistema é uma SPA Vite/React com roteamento por arquivos TanStack Router. Dados e autenticação são atendidos pelo Supabase. A integração M2A ocorre por Edge Function que encaminha chamadas para um worker Fastify independente.

A separação por domínio já existe em `src/features/`, especialmente em `processo-detalhe`, `contrato-detalhe`, `importar-contratos`, `irp`, `tarefas` e `perfil`. Portanto, não é correto dizer que o projeto não possui arquitetura modular. O problema é que o padrão é aplicado de forma desigual.

Arquivos de rota ainda concentram operação e apresentação, em especial:

- `src/routes/_authenticated.contratos.tsx` (aproximadamente 40 KB): consultas, filtros, paginação, criação manual, seleção, alteração em lote, exclusão, publicação, impressão, relatórios, CSV, downloads e sincronização.
- `src/routes/_authenticated.tarefas.tsx` (aproximadamente 32 KB): composição da tela do acompanhamento.
- `src/routes/_authenticated.processos.tsx` (aproximadamente 24 KB): lista e ações de processos.
- `src/components/layout/AppShell.tsx` (aproximadamente 21 KB): shell, navegação, atalhos, ações de exportação/backup, usuário e composição global.
- `src/features/tarefas/components/TarefaSheet.tsx` (aproximadamente 44 KB): painel lateral complexo.
- `vps-worker/src/routes/processos.js` (aproximadamente 54 KB): integração com várias operações do portal.

Os maiores arquivos não precisam ser quebrados só por tamanho. Precisam ser divididos quando misturam regras diferentes, efeitos colaterais, estado de tela e operações com dependências distintas.

### Correção desejada

Adotar arquitetura modular por domínio e por caso de uso, mantendo as rotas atuais e a árvore gerada. Cada rota deve atuar como adaptador: obter parâmetros, montar a página e conectar módulos. A regra de negócio deve ficar em serviços/hooks/use cases, não em componentes de apresentação.

Estrutura-alvo sugerida (não criar todos os diretórios de uma vez):

```text
src/
  app/
    providers/
    permissions/
    router/
    config/
  routes/                     # arquivos TanStack, finos
  features/
    dashboard/
    processos/
      list/
      detail/
      hooks/
      services/
      schemas/
      types/
    contratos/
      list/
      detail/
      import/
      bulk/
      export/
      integration/
      hooks/
      services/
      schemas/
      types/
    irp/
    acompanhamento/
    secretarias/
    fornecedores/
    servidores/
    usuarios/
    perfil/
    auditoria/
    configuracoes/
    notificacoes/
    operacoes/
  entities/                   # conceitos compartilhados com invariantes
  components/
    ui/
    layout/
    forms/
    tables/
    feedback/
    data-display/
  services/
    supabase/
    m2a/
    storage/
    exports/
  hooks/
  lib/
  types/
```

Não duplicar conceitos: `contrato-detalhe` e `contratos/detail` não devem coexistir indefinidamente. A migração deve ser gradual e cada domínio deve ter um ponto de exportação público para evitar imports cruzados de arquivos internos.

### Regra de dependência

- `routes` podem importar páginas/features e componentes compartilhados.
- `features` podem usar `entities`, `services`, `hooks` e `components` compartilhados.
- `entities` não podem importar UI, router ou client Supabase diretamente.
- `components/ui` não podem executar queries, acessar sessão ou chamar M2A.
- `services/m2a` não podem importar React.
- Worker não deve depender do bundle web.
- A comunicação front/Edge/worker precisa de DTOs versionados e testados.

Criar regras ESLint para impedir dependências invertidas e imports em profundidade entre features. Não criar uma camada genérica para cada função trivial.

## 2.2 Worker M2A: autenticação e assinatura

### Evidência

Arquivos:

- [`vps-worker/src/server.js`](https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/vps-worker/src/server.js)
- [`vps-worker/src/auth.js`](https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/vps-worker/src/auth.js)
- [`vps-worker/src/config.js`](https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/vps-worker/src/config.js)
- [`supabase/functions/m2a-proxy/index.ts`](https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/supabase/functions/m2a-proxy/index.ts)

No `server.js`, o código registra `authPlugin` e, em chamadas `app.register` separadas, registra `authRoutes`, `numeracaoRoutes`, `processosRoutes`, `contratosRoutes`, `documentosRoutes`, `processosSrpRoutes`, `processosComumRoutes` e `atasRoutes`.

O `auth.js` adiciona `preHandler` dentro do plugin. No Fastify, hooks e decorações respeitam o encapsulamento dos plugins. Por padrão, registrar um plugin cria novo escopo; um hook em um plugin filho não protege automaticamente plugins irmãos. A documentação oficial do Fastify descreve esse comportamento: https://fastify.dev/docs/latest/Reference/Plugins/ e https://fastify.dev/docs/latest/Reference/Encapsulation/.

### F-001 — P0: proteção HMAC pode não alcançar as rotas irmãs

**Conclusão:** defeito estrutural confirmado no arranjo de plugins. Não foi executada chamada HTTP sem assinatura contra o processo de produção; portanto, o acesso efetivo em produção ainda precisa ser provado em homologação e no worker atualmente executado.

**Risco:** o hostname público do worker pode aceitar chamadas diretas fora da Edge Function, dependendo do escopo real registrado e da configuração de execução. Como o worker tem rotas capazes de ler e modificar o portal M2A, isso é crítico.

**Correção exigida:**

1. Escolher um único desenho de encapsulamento e documentá-lo.
2. Preferência: registrar todas as rotas privadas dentro de um plugin pai no qual o `preHandler` de autenticação já foi aplicado, ou aplicar o hook no contexto raiz antes do registro das rotas privadas.
3. Outra alternativa válida é envolver o plugin de autenticação com `fastify-plugin` para quebrar encapsulamento de propósito; só fazer isso se a intenção for proteger todos os descendentes e se `/health` tiver exceção explícita e limitada.
4. Não deixar `/health` como exceção baseada apenas em `req.url === "/health"` se houver query string, barra final ou rota de fallback. Comparar método e path normalizados.
5. Criar teste de integração que suba Fastify em memória e percorra cada endpoint privado sem assinatura. Todos devem responder `401` antes de chegar ao handler.
6. Testar também assinatura ausente, inválida, timestamp vencido, body vazio, body JSON e rota não existente.
7. Testar `/health` separadamente e garantir que ele não retorna detalhes internos sensíveis, credenciais, endereço do portal, usuário de serviço ou conteúdo de configuração.

**Critério de aceite:** nenhum endpoint privado pode executar lógica de negócio sem uma requisição autenticada e assinada. Não aceitar como validação somente um teste no front-end ou a inspeção do botão.

### F-002 — P0: HMAC não vincula método/caminho e não impede replay

**Evidência:** a Edge Function assina `timestamp + body`; o worker verifica a mesma combinação. `path` e `method` são enviados fora da assinatura. O worker aceita timestamp com desvio de até cinco minutos e não há nonce/idempotency key com controle de reutilização demonstrado no código.

**Risco:** uma assinatura capturada pode ser reaproveitada dentro da janela ou associada a outro caminho/método caso o atacante consiga alterar o envelope. TLS reduz o risco de captura na rede, mas não substitui vinculação criptográfica nem proteção contra repetição.

**Correção exigida:**

1. Criar um contrato de assinatura versionado. Exemplo conceitual:

   `v1\nTIMESTAMP\nNONCE\nMETHOD\nCANONICAL_PATH_AND_QUERY\nCONTENT_TYPE\nSHA256(RAW_BODY)`

2. Assinar exatamente essa sequência com HMAC-SHA256.
3. O worker deve verificar os bytes originais do corpo ou usar canonicalização idêntica, determinística e coberta por testes. Não depender de serialização incidental de objeto JavaScript depois do parser JSON.
4. Incluir um `X-Request-Id`/nonce aleatório de alta entropia por chamada.
5. Rejeitar nonce já utilizado. O controle precisa ser atômico e compartilhado entre instâncias. Para worker único, pode existir armazenamento persistente com TTL; para mais de uma instância, não usar cache local isolado como única defesa.
6. Reduzir a janela temporal (por exemplo, 60–120 segundos) e manter nonce anti-replay. Timestamp sozinho não impede replay.
7. Usar comparação segura de assinatura, conferir tamanho hexadecimal e formato antes de comparar.
8. Limitar métodos permitidos. Rotas de leitura não devem aceitar `POST` apenas porque o proxy enviou; cada endpoint define seu verbo esperado.
9. Adicionar idempotency key para operações de criação/envio. Repetir a mesma chave deve devolver o resultado da operação anterior, não criar outro processo/contrato.
10. Versionar o formato (`v1`) para permitir atualização coordenada da Edge Function e do worker sem período ambíguo.

**Critério de aceite:** assinatura válida para `POST /contratos/processar` não pode funcionar em `GET /auth/status`, `POST /processos/comum/criar` ou qualquer outro path; a mesma assinatura/nonce só pode ser aceita uma vez.

### F-003 — P0: proxy M2A precisa de allowlist de endpoint

**Evidência:** `m2a-proxy` recebe JSON `{ path, method, body }`, verifica que `path` começa com `/`, rejeita `//` e alguns formatos de esquema, mas não limita endpoint e método a uma lista de operações conhecida.

**Risco:** o proxy funciona como uma ponte genérica para o worker. O controle atual de papel limita quem pode invocar, mas não define quais rotas cada papel pode executar. Se uma rota sensível for adicionada ao worker no futuro, ela poderá ficar automaticamente acessível aos papéis já permitidos.

**Correção exigida:**

1. Definir enumeração de operações no proxy, não path arbitrário. Ex.: `processo.sync`, `processo.srp.create`, `processo.comum.create`, `contrato.send`, `contrato.sync`, `documento.download`, `ata.read`.
2. Cada operação mapeia internamente para método, path e schema permitidos.
3. Validar body por Zod/JSON Schema no proxy e novamente no worker.
4. Rejeitar headers, query params e campos não reconhecidos onde isso for viável.
5. Aplicar limite de tamanho por tipo de operação; `bodyLimit` global de 4 MB não é política suficiente para todos os endpoints.
6. Associar operação a permissão específica, em vez de permitir todos os endpoints a `admin`, `gestor` e `operador` indistintamente.
7. Manter CORS apenas para origens oficiais de produção e homologação. CORS não é mecanismo de autenticação; a verificação JWT e de papel deve continuar obrigatória.

**Critério de aceite:** uma rota criada no worker não fica acessível automaticamente pelo proxy; somente operações registradas e autorizadas podem chegar à origem.

## 2.3 SSRF no fluxo de documentos

### Evidência

Arquivo [`vps-worker/src/routes/documentos.js`](https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/vps-worker/src/routes/documentos.js).

O arquivo descreve dois tipos de fonte: documento do M2A e documento por URL externa. Existe a função `fetchFromUrl(url)` que executa `fetch(url)`. A função `fetchOne` escolhe esse caminho quando `doc.source === "url"` ou `doc.origem === "url"`.

### F-004 — P0: bloquear SSRF antes de manter download externo genérico

**Risco:** um usuário com capacidade de acionar o download pode induzir o worker a solicitar endereços internos, loopback, link-local ou serviços de metadados disponíveis na rede em que o processo roda. O risco aumenta se as rotas do worker não estiverem efetivamente protegidas.

**Correção exigida:**

1. Verificar se a origem `url` é realmente necessária. Se for apenas para signed URLs do próprio Supabase, limitar a origem aos domínios de Storage explicitamente autorizados.
2. Preferir enviar `bucket` + `object_path` ao worker/proxy, em vez de aceitar URL livre. Quando for URL assinada, validar domínio e caminho esperados.
3. Exigir `https:`. Rejeitar `file:`, `ftp:`, `gopher:`, `data:`, `javascript:`, IP literal não permitido, credenciais embutidas e portas inesperadas.
4. Bloquear `localhost`, loopback IPv4/IPv6, redes privadas, link-local, multicast e endpoints de metadados de nuvem.
5. Resolver DNS e validar todos os endereços retornados; tratar DNS rebinding. Evitar validar um domínio e depois permitir que o cliente HTTP resolva novamente para outro IP.
6. Desabilitar redirects automáticos ou seguir manualmente com revalidação integral do destino em cada salto.
7. Restringir o host a uma allowlist clara; usar regra de rede/firewall como segunda defesa.
8. Aplicar timeout curto, limite máximo de bytes, tamanho de resposta, tipo MIME permitido e bloqueio de resposta que não seja o tipo de documento esperado.
9. Não registrar URL assinada ou query string com token no log. Registrar apenas host/identificador seguro.
10. Criar testes com URLs para `127.0.0.1`, `::1`, RFC1918, link-local, hostname resolvendo para IP privado, redirect para IP privado, esquema inválido e domínio permitido.

Referência de segurança: OWASP SSRF Prevention Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html.

**Critério de aceite:** nenhuma URL fornecida pelo usuário pode fazer o worker acessar destinos fora da allowlist. Redirect não pode contornar a validação.

## 2.4 Host e exposição de rede do worker

### F-005 — P1: padrão `HOST=0.0.0.0`

Em `vps-worker/src/config.js`, o host padrão é `0.0.0.0`. Isso expõe o processo em todas as interfaces de rede disponíveis, a menos que o ambiente sobrescreva a variável. O relato operacional descreve um PC Windows atrás de Cloudflare Tunnel, mas a documentação do repositório também descreve VPS/Linux e ingressos públicos.

**Correção:**

- Definir `127.0.0.1` como padrão para execução atrás de túnel local.
- Se produção realmente exigir bind em interface privada, configurar isso explicitamente no ambiente, não no default.
- No firewall, bloquear a porta de entrada externa; o túnel deve ser o ponto de entrada.
- Se Cloudflare Access/Service Auth estiver disponível, adicionar autenticação de serviço como camada complementar à assinatura HMAC.
- Documentar um único desenho de produção: Windows + túnel, VPS Linux ou serviço cloud. Os runbooks atuais não podem sugerir três infraestruturas como se fossem equivalentes.
- Não depender só de mudança de `HOST`; validar `netstat`/listener, regra do firewall e Cloudflare Tunnel no equipamento real.

**Critério de aceite:** processo não fica acessível diretamente pela LAN/WAN quando a arquitetura prevista é túnel local. Testar a partir de outra máquina e de fora da rede, não só por `localhost`.

## 2.5 Arquivos rastreados, manifesto Vite e pacote do navegador

### Evidência

Arquivos:
- [`vite.config.ts`](https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/vite.config.ts)
- [`src/lib/system-export.ts`](https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/src/lib/system-export.ts)
- [`src/components/layout/AppShell.tsx`](https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/src/components/layout/AppShell.tsx)

O `vite.config.ts` percorre `projectRoot` com `collectProjectFiles()` e converte os arquivos selecionados para base64. O filtro exclui diretórios como `.git`, `.workspace`, `dist`, `node_modules`, `electron-release` e `database`, além de `.env`/arquivos locais. Não existe allowlist de extensões ou de diretórios de documentação/fixtures.

O arquivo `CONTRATO GENEROS - BOM JESUS 2.xlsx` aparece rastreado na raiz do repositório e não está coberto pelas exclusões citadas. O manifesto é exposto por `define` como `__PROJECT_FILE_MANIFEST__`, usado por `src/lib/system-export.ts`. `AppShell.tsx` importa `exportFullSystem` estaticamente.

### F-006 — P0 condicional/P1 alto: arquivos desnecessários podem ser incorporados ao bundle

**O que está confirmado:** o XLSX está no repositório, o coletor o incluiria segundo as regras atuais e o manifesto é fornecido ao código de exportação do front-end. O conteúdo do XLSX não foi aberto nesta auditoria; portanto, sua classificação como dado público, teste ou documento operacional ainda precisa ser confirmada.

**Correção imediata:**

1. Inspecionar o conteúdo do XLSX e classificar formalmente como público, teste sintético ou operacional/restrito.
2. Se não for material público e intencionalmente versionado, remover do repositório e avaliar limpeza do histórico Git; uma exclusão em commit novo não remove o arquivo de commits anteriores de um repositório público.
3. Procurar outros arquivos binários, planilhas, relatórios, anexos, exports e documentos rastreados na raiz e em diretórios do projeto.
4. Substituir coleta recursiva por **allowlist explícita** dos arquivos realmente necessários ao pacote de exportação. Não coletar qualquer arquivo novo automaticamente.
5. Não incorporar código-fonte, documentação interna, arquivos de usuário, backups e planilhas no JavaScript principal.
6. Mover exportação de projeto para função/servidor controlado, com autorização e entrega por arquivo temporário privado, ou gerar artefato de release fora do bundle da aplicação.
7. Carregar a funcionalidade de exportação sob demanda com `import()` se a exportação continuar no browser. Isso reduz o bundle inicial, mas não substitui a allowlist nem a classificação de dados.
8. Adicionar um teste de build que inspecione o manifesto e falhe se aparecer caminho fora da allowlist ou arquivo proibido (`.xlsx`, `.csv`, `.json` de backup, `.env`, `.pem`, `.key`, `.sql` com dados, etc.).

**Critério de aceite:** o bundle público não contém manifestos de fontes/arquivos operacionais; o pacote administrativo inclui apenas os arquivos expressamente autorizados e não depende de varrer toda a pasta do desenvolvedor.

## 2.6 Referência Supabase e segurança operacional da CLI

### Evidência

- [`supabase/config.toml`](https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/supabase/config.toml) contém `project_id = "axscgnytfveheclsstim"`.
- O relato operacional fornecido identifica `bgvbfobqtqvwudxkpcuh` como referência de produção.
- `docs/architecture/deploy.md` contém instruções com a referência `bgvbfobqtqvwudxkpcuh` no exemplo de importação.

### F-007 — P0: configuração local aponta para referência divergente

Não concluir automaticamente qual ID é correto. O dado do relato e o arquivo do repositório divergem. É obrigatório confirmar no painel Supabase qual projeto é efetivamente produção e se o outro ID corresponde a homologação, projeto antigo ou engano.

**Correção exigida:**

1. Registrar matriz de ambientes: `local`, `staging/homologação`, `production` com project ref, URL, função e owner.
2. Confirmar project ref no Dashboard com responsável humano.
3. Corrigir `supabase/config.toml` somente depois da confirmação.
4. Criar scripts de CLI com target explícito e uma etapa de preflight que exiba nome/ref do projeto e exija confirmação humana.
5. Não usar `supabase link`, `db push`, `config push`, `migration repair`, `functions deploy` ou importador sem verificar o alvo.
6. Usar `supabase db push --dry-run` quando a versão instalada suportar e conferir o `Target` exibido pela CLI; não usar `--yes` em comandos de produção automatizados.
7. Separar credenciais por ambiente e proibir service role em `.env` do front.
8. Atualizar `docs/architecture/deploy.md` e `.env.example`, sem inserir valores reais de credenciais.

A documentação atual da CLI explica que `db push` aplica todas as migrações pendentes ao projeto remoto vinculado e que o target precisa ser conferido: https://supabase.com/docs/reference/cli/supabase-config.

**Critério de aceite:** nenhum script de produção pode escolher target por suposição. O projeto correto deve ser exibido e confirmado antes de qualquer operação remota.

## 2.7 RLS, Storage e papéis

### Evidência

Migrações verificadas parcialmente:
- `supabase/migrations/20260526180907_d104e10e-6e42-4290-8d0d-6668c9c2e668.sql` (schema inicial e policies iniciais).
- `supabase/migrations/20260601000200_harden_operational_rls.sql` (limitação de escrita em tabelas operacionais).
- `supabase/migrations/20260626125110_58fbccbb-0398-4582-819f-db33a187ba92.sql` (revoke de funções sensíveis).
- `supabase/migrations/20261118120000_perfil_usuario.sql` (perfil e `profile_secretarias`).
- `supabase/migrations/20261118190000_tarefa_identificadores.sql` e `20261118200000_tarefa_tramitacao.sql` (acompanhamento).

A migração de hardening limita escritas por papéis em tabelas operacionais, mas várias leituras continuam com `USING (true)` para `authenticated`. A migração inicial também possui políticas amplas para `irp-files` e políticas de leitura de tabelas compartilhadas.

### F-008 — P1: matriz de leitura ainda não está definida por classificação

Isso não é automaticamente uma vulnerabilidade: o Planeja pode ser concebido como sistema institucional compartilhado, no qual todos os usuários autenticados consultam os mesmos processos e contratos. O problema é não haver uma matriz documental que explique quais dados são globais e quais são restritos.

**Trabalho exigido:**

1. Classificar tabelas e colunas em: público institucional, operacional compartilhado, pessoal/restrito, segredo técnico e histórico de auditoria.
2. Definir o que `consulta` pode ver. O papel de consulta não deve ser tratado como “pode ler absolutamente tudo” sem decisão explícita.
3. Definir escopo de usuário/secretaria para cada entidade quando necessário. `profile_secretarias` já sugere relacionamento de usuário com unidades; confirmar se isso deveria restringir algum dado.
4. Revisar `profiles`, `secretaria_contatos`, CPFs, `contrato_atores`, `audit_logs`, `app_files`, importações, IRP, `m2a_envio_logs`, Storage e funções `SECURITY DEFINER`.
5. Revisar grants além das policies: RLS não substitui privilégios SQL.
6. Revisar todas as 84 migrações em ordem cronológica para entender quais policies foram substituídas, mantidas ou acumuladas. A auditoria desta rodada é seletiva e não equivale à certificação de todas as policies.
7. Criar testes de RLS com usuários de cada papel (admin, gestor, operador, consulta) e também sem sessão.
8. Incluir tentativa de acesso a objeto por UUID de outro usuário/unidade, não apenas testar se a UI esconde o botão.

### F-009 — P1: policies de Storage precisam ser por escopo de documento

A documentação Supabase esclarece que políticas em `storage.objects` controlam upload, download, listagem, movimentação, cópia, atualização, exclusão e criação de URLs assinadas: https://supabase.com/docs/guides/storage/security/access-control.

No schema inicial, buckets como `irp-files` e `contrato-documentos` receberam políticas para `authenticated` amplas por bucket. A migração do quadro usa `tarefas-files` privado, mas sua policy de leitura também permite qualquer autenticado acessar objetos do bucket.

**Correção exigida:**

- Determinar se o arquivo é institucional compartilhado, associado a uma tarefa, pertencente ao autor ou restrito por secretaria.
- Padronizar path seguro (por exemplo, `recurso_id/uuid/arquivo`) e validar o recurso correspondente via policy/RPC.
- Não confiar em prefixo informado pelo navegador sem conferir o vínculo do objeto.
- Limitar upload por tamanho, MIME e extensão; validar tipo real do conteúdo no servidor quando o risco exigir.
- Para documentos restritos, usar buckets privados e URLs assinadas de curta duração emitidas somente após autorização.
- Testar `select`, `insert`, `update`, `delete`, `list` e signed URL por papel e por usuário.
- Nunca tornar bucket público apenas para simplificar download.

**Critério de aceite:** usuário sem autorização não consegue listar, baixar, sobrescrever ou gerar URL assinada para um arquivo de outro escopo, mesmo conhecendo o caminho.

## 2.8 Integridade da auditoria

### Evidência

`supabase/migrations/20260526180907_...sql` cria `audit_logs` com `GRANT SELECT, INSERT` para `authenticated` e policy de INSERT com `WITH CHECK (true)`. O `actor_id` é uma coluna enviada pelo cliente. `src/lib/audit.ts` obtém usuário e insere, mas a policy não força que o autor seja o usuário autenticado.

### F-010 — P1: usuário pode fabricar autor e evento de auditoria

A auditoria perde valor probatório se um usuário puder inserir eventos com `actor_id` de outra pessoa ou fabricar payload. A UI de logs é restrita por papel, mas isso não corrige a integridade da origem.

**Precisão sobre o alcance desta conclusão:** o código da migração inicial prova que a policy foi criada com `WITH CHECK (true)`. A migração posterior de agregações de auditoria (`20261029180000_audit_list_aggregates.sql`) não modifica essa policy. Porém, esta rodada não abriu todas as 84 migrações linha a linha; portanto, antes de declarar que a policy está ativa no banco atual, o Cursor deverá verificar `pg_policies` no ambiente isolado e pesquisar todas as migrations por `audit_logs`, `audit_insert`, `DROP POLICY` e `CREATE POLICY`. O risco está confirmado no histórico de schema; o estado efetivo atual precisa dessa verificação adicional.

**Correção exigida:**

1. Revogar INSERT direto de `authenticated` em `audit_logs` ou, como mitigação mínima, obrigar `actor_id = auth.uid()`.
2. Preferir RPC/Edge Function controlada ou triggers para eventos críticos, com campos de autor e horário determinados no servidor.
3. Triggers de auditoria devem usar `SECURITY DEFINER` somente quando necessário, `search_path` seguro e nomes de objetos totalmente qualificados.
4. Proibir UPDATE/DELETE para usuários comuns; considerar retenção e imutabilidade operacional.
5. Definir lista de eventos oficiais e schema de payload por entidade.
6. Sanitizar payload: não armazenar senhas, tokens, cookies, URL assinada, service role, CPF completo ou dados pessoais não necessários.
7. Registrar `request_id`/correlation id para unir UI, Edge Function e worker.
8. Diferenciar evento de usuário (quem solicitou) e serviço (quem executou a operação externa).
9. Em falha de auditoria, não silenciar sem registro alternativo. Para operação crítica, tratar falha de gravação como erro ou gravar via trigger/transação.

### F-011 — P2: `logAudit` não verifica o resultado

`src/lib/audit.ts` aguarda `supabase.from("audit_logs").insert(...)`, mas não verifica `error`. Além disso, `src/routes/_authenticated.logs.tsx` carrega no máximo 200 eventos, sem paginação server-side ou filtros por data/usuário/entidade/ação.

**Correção:** centralizar a escrita; verificar e propagar erro; adicionar paginação server-side, filtros, ordenação estável, detalhe do payload com campos mascarados e exportação auditável. A tela não deve fingir que apresenta histórico completo quando só carrega 200 linhas.

## 2.9 Backup, exportação e restauração

### Evidência

- [`supabase/functions/system-export/index.ts`](https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/supabase/functions/system-export/index.ts)
- [`src/lib/system-export.ts`](https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/src/lib/system-export.ts)
- [`tools/import-database.mjs`](https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/tools/import-database.mjs)

### F-012 — P1: exportação não inclui todos os grupos operacionais

`TABLE_GROUPS` em `system-export/index.ts` contém `base`, `processos`, `contratos`, `m2a` e `tarefas`. Não inclui, entre outras, as tabelas conhecidas `contrato_import_jobs`, `contrato_import_itens`, `contrato_import_dotacoes`, `irp_jobs`, `irp_job_secretarias`, `irp_unidades_processamento`, `app_files` e `m2a_envio_logs`. Algumas exclusões podem ser intencionais, mas não estão formalizadas como política de backup/restauração completa.

A prioridade do cliente (`src/lib/system-export.ts`) prevê `importacao` e `logs`, mas o manifesto do servidor não apresenta esses grupos. A presença de prioridade no cliente não cria grupos no servidor.

**Correção exigida:**

1. Criar inventário único de tabelas: incluídas, excluídas, motivo, dependências, ordem de restauração e tratamento de PII/segredos.
2. Incluir todas as tabelas operacionais necessárias à recuperação: jobs de importação, IRP, logs necessários, metadados de arquivo e relações.
3. Não exportar `trusted_devices` com tokens/hash de autenticação sem uma justificativa formal. Em regra, dispositivos confiáveis devem ser revogados/recriados após restauração, não migrados como sessões válidas.
4. Diferenciar backup de banco, backup de arquivos binários, pacote de código e exportação administrativa. São produtos diferentes.
5. O relatório final deve indicar explicitamente tabelas ausentes/excluídas e nunca chamar um conjunto parcial de “backup completo”.
6. Gerar manifesto versionado com schema version, timestamp, versão do app, project ref lógico (sem segredo), contagem por tabela, quantidade/bytes de arquivos, checksums e warnings.
7. Validar integridade dos dados exportados: se tabela falhou, marcar backup como incompleto e bloquear o status “concluído” sem confirmação explícita.
8. Criar teste automatizado que compare o inventário de tabelas esperado com `TABLE_GROUPS`/`RESTORE_ORDER`.

### F-013 — P1: paginação de arquivos do Storage incompleta

`listBucketEntries` solicita `limit: 1000` e `offset: 0`, sem seguir páginas. Um bucket com mais de 1000 objetos no mesmo prefixo pode ter objetos omitidos sem alarme.

**Correção:** implementar paginação até fim de listagem; testar com mais de 1000 objetos no mesmo prefixo e em subpastas. A contagem final deve coincidir com o inventário do Storage.

### F-014 — P1: backup agendado não guarda conteúdo dos arquivos

`buildFullDatabaseExport` registra paths e tamanhos de Storage, não baixa o conteúdo. `SKIP_BUCKETS` ignora `irp-files`. Portanto, o backup diário atual é uma cópia de dados de tabelas mais inventário limitado de arquivos, e não uma cópia restaurável de todos os documentos.

**Correção:**

- Definir RPO/RTO: quanto de dado pode ser perdido e quanto tempo de restauração é aceitável.
- Definir cópia de conteúdo binário com checksum, upload multipart/chunk e limite por arquivo.
- Definir retenção (diário, semanal, mensal) e versionamento. Não sobrescrever indefinidamente apenas `latest/backup.json`.
- Guardar backup em armazenamento separado do banco principal quando viável.
- Criptografar backup em repouso e em trânsito, controlar acesso e auditar downloads/restaurações.
- Testar restore completo em projeto isolado com os arquivos, não só validar que o JSON foi baixado.
- Verificar se `irp-files` deve ser incluído e sob qual política de dados.

### F-015 — P1: importador aceita anon key e executa limpeza destrutiva por padrão

`tools/import-database.mjs` permite fallback para `VITE_SUPABASE_PUBLISHABLE_KEY` e emite warning se ela for usada. A rotina `resetM2aCatalogTables` limpa tabelas do catálogo M2A e é ativada por padrão, salvo `--no-reset-m2a-catalog`.

**Correção exigida:**

1. Recusar chave publicável/anon em importação efetiva. Permitir apenas `--dry-run` sem service role.
2. Exigir `BACKEND_SERVICE_KEY` ou `SUPABASE_SERVICE_ROLE_KEY` explicitamente, e nunca imprimir o valor.
3. Desabilitar limpeza do catálogo por padrão. Se for realmente necessária, exigir flag positiva `--reset-m2a-catalog`, confirmação de ambiente e backup validado.
4. Adicionar preflight de project ref e resumo das tabelas/linhas antes de escrever.
5. Criar plano de restauração em staging com dados fictícios; não executar em produção como parte da revisão.
6. Usar `--dry-run` que valide schema, FKs, conflitos, tabelas ausentes e estimativa de volume, não apenas conte linhas.
7. Após restaurar, comparar contagem por tabela, relacionamentos órfãos, hashes de arquivos e integridade de relações.

### F-016 — P1: remoção automática de colunas ausentes mascara incompatibilidade

`upsertChunk` tenta até 30 vezes e, quando recebe erro de coluna ausente, remove aquela coluna dos registros e tenta novamente. Isso pode transformar um backup incompatível com o schema remoto em uma importação aparentemente concluída, descartando informação silenciosamente.

**Correção:** modo normal deve falhar e apontar a migração ausente. Criar modo explícito de compatibilidade apenas para casos documentados, com relatório de cada campo descartado, aprovação e snapshot original preservado. Nunca considerar sucesso integral se qualquer campo foi removido.

### F-017 — P1: restauração deve tratar `auth.users` e perfis como operação especial

A rotina `--ensure-auth-users` cria usuários com senhas aleatórias e pode substituir usuário existente por colisão de e-mail/UUID. Essa capacidade é útil em recuperação, mas precisa de procedimento formal e altamente protegido.

**Correção:** separar backup de dados de negócio de restauração de identidades; não sobrescrever ou apagar um usuário Auth por padrão; exigir plano explícito de reconciliação de IDs; registrar cada usuário criado/reconciliado sem expor senha; enviar fluxo de redefinição controlado.

## 2.10 Horário do backup e tarefas agendadas

### F-018 — P2: horário comunicado diverge do cron

Em `system-export/index.ts`, `DAILY_SCHEDULE = "0 21 * * *"` indica 21:00 UTC. O código retorna `21:00 UTC (18h Brasília)` em uma ação, enquanto `AppShell.tsx`/feedback da interface informa 23:55 UTC. Além da divergência, a função chama `ensure_daily_backup_cron` no bootstrap e `setup_daily_backup_cron` na ação de configuração; é necessário confirmar se ambas as RPCs existem e se possuem contrato idêntico.

**Correção:** escolher horário oficial em fuso explícito; guardar timezone e cron em configuração única; retornar o horário formatado pelo servidor; atualizar títulos, tooltip, toast e documentação a partir do mesmo valor; testar horário de verão e America/Fortaleza. Não manter strings de cron duplicadas em múltiplos arquivos.

## 2.11 Autenticação, papéis e dispositivo confiável

### F-019 — P2: estado de papéis pode ficar inconsistente

`src/hooks/useAuth.tsx` dispara `fetchRoles` a partir de `onAuthStateChange` com `setTimeout`, e também executa uma busca durante a inicialização. Erros de `user_roles` são ignorados (`data ?? []`). Não há cancelamento/controle de concorrência nem proteção explícita para resposta antiga de um usuário anterior.

**Correção:**

1. Tratar sessão e carregamento de papéis como estados separados (`loadingSession`, `loadingRoles`, `roleError`).
2. Vincular o resultado ao `user.id` que originou a consulta e descartar respostas antigas.
3. Não usar `setTimeout` para adiar uma query sem justificativa. Se for necessário evitar deadlock do callback Auth, documentar e testar o padrão.
4. Não converter erro de autorização em lista vazia sem indicar erro; diferenciar sem papel de falha de carregamento.
5. Invalidar apenas dados dependentes da identidade/role quando possível. No logout, limpar o cache do usuário anterior sempre.
6. Adicionar testes de login simultâneo, troca de sessão, TOKEN_REFRESHED, logout enquanto query está pendente e restauração de trusted device.

### F-020 — P2: `isGestor` inclui admin e é usado como proxy de autorização

`isGestor` significa `admin || gestor`. A propriedade é usada para filtrar menu e `flattenNavPages`, enquanto o tipo de item ainda se chama `adminOnly`. Isso dificulta entender o que é realmente permitido.

**Correção:** definir permissões nomeadas por capacidade (por exemplo `audit.read`, `system.export`, `users.manage`, `m2a.send`, `processes.restore`) e usar a mesma definição para UI, Edge Functions e policy SQL. Manter roles como agrupadores de permissões, não como regra espalhada em componentes.

A proposta não é criar RBAC excessivamente complexo. O ponto é retirar semântica ambígua de variáveis como `isGestor`.

### F-021 — P2: trusted device precisa de hardening

Arquivos:
- `src/lib/trusted-device.ts`
- `supabase/functions/trusted-device/index.ts`

O token bruto é guardado em `localStorage` (`pj_trusted_token`). A função pública `validate` consome o token e gera link mágico. O token tem alta entropia e seu hash é armazenado, o que é positivo. Porém, não foi encontrada limitação explícita de tentativas/rate limiting no caminho público de validação.

**Correção:**

- Revisar `consume_trusted_device` linha a linha para confirmar consumo atômico, expiração, revogação e uso único.
- Aplicar rate limiting por IP e por fingerprint de token sem armazenar o token bruto em log.
- Responder erros públicos de forma genérica para não enumerar usuários.
- Minimizar retorno de e-mail e de `action_link`; não devolver mais dados do que o necessário.
- Garantir que token consumido não possa ser reutilizado se a geração do magic link falhar; desenhar estados de consumo/recuperação.
- Rever duração de 60 dias e possibilidade de revogação administrativa.
- Considerar impacto de XSS: qualquer script executado no domínio pode ler token no localStorage. Isso não é corrigido somente com CSP; avaliar armazenamento mais restrito e reduzir a duração/escopo.
- Criar CSP e proteção contra XSS como tarefa complementar.

## 2.12 M2A: estados, sincronização e operações persistentes

### F-022 — P1: `status_envio_m2a` não possui vocabulário único

Na tela de contratos são aceitos `pendente`, `processando`, `sucesso`, `enviado` e `erro`. O front apresenta `sucesso` e `enviado` com aparência equivalente em alguns locais. O lote altera apenas parte dos estados. Outros caminhos da ficha e do worker podem tratar os dois como iguais.

**Correção:**

1. Inventariar todos os valores atuais do banco, hooks, SQL, filtros, relatórios e worker.
2. Definir conceito único de integração, por exemplo `pending`, `running`, `succeeded`, `partial`, `failed`, `cancel_requested`, `cancelled`, com rótulos em português na UI.
3. Separar situação administrativa do contrato, resultado da integração e disponibilidade dos documentos.
4. Criar uma máquina de estados com transições permitidas e proibidas. Ex.: `pending -> running -> succeeded|partial|failed`; não permitir voltar para `succeeded` manualmente sem trilha.
5. Migrar valores antigos com tabela de equivalência e relatório de contagem antes/depois.
6. Não remover `enviado` ou `sucesso` antes de mapear a semântica real de cada um.
7. Criar componente único `IntegrationStatusBadge` e helper de transição compartilhado.
8. Eliminar alteração manual de estado que faça o usuário marcar “sucesso” sem executar verificação real. Se for necessário corrigir legado, chamar ação específica com auditoria (`reclassificar resultado`) e permissão.

### F-023 — P1: operação longa precisa ser persistida no servidor

Hoje o envio de contrato usa SSE e o cancelamento do navegador aborta `AbortController`. O estado intermediário é refletido na UI e em updates ao banco. Isso é útil para progresso visual, mas não deve ser o único mecanismo para manter a operação viva.

**Arquitetura-alvo:** criar jobs persistentes de integração:

```text
integration_jobs
  id
  operation_type
  entity_type
  entity_id
  requested_by
  idempotency_key
  status
  progress_percent
  current_step
  attempt_count
  started_at
  heartbeat_at
  completed_at
  last_error_code
  last_error_message
  payload_version
  created_at

integration_job_events
  id
  job_id
  sequence
  step
  event_type
  status
  safe_details
  created_at
```

Essas tabelas são uma proposta de modelo. Antes de criá-las, verificar se `m2a_envio_logs` ou outras tabelas já permitem evolução sem duplicar. O ponto obrigatório é possuir estado persistente e histórico sequencial por execução.

**Regras de operação:**

1. A UI pede uma operação; o servidor valida permissão, registro e estado atual.
2. O servidor cria job com `idempotency_key` e retorna `job_id`.
3. O worker reivindica job com lock/lease, incrementa tentativa e heartbeat.
4. Cada etapa atualiza estado persistente.
5. A UI acompanha por Supabase Realtime ou polling/SSE, mas fechar a aba não cancela a operação.
6. O cancelamento vira `cancel_requested`; o worker para em checkpoint seguro e confirma `cancelled` ou `cannot_cancel_after_commit`.
7. Cada retry verifica estado no M2A antes de repetir criação, vínculo ou documento.
8. Operações parcialmente concluídas retornam detalhes de cada etapa; não apagar documentos produzidos porque uma etapa posterior falhou.
9. Jobs parados são detectados por heartbeat/timeout e marcados para reconciliação; não marcar automaticamente como falha sem verificar o estado remoto.
10. Concorrência do worker deve respeitar a sessão única no M2A. Não elevar paralelismo até provar que a sessão e o portal suportam operações simultâneas.

**Critério de aceite:** usuário pode fechar a aba, voltar depois e ver resultado verdadeiro; reinício do worker não apaga o histórico nem faz o sistema iniciar operação duplicada.

### F-024 — P1: erros parciais precisam preservar resultados reais

O worker possui regras de avisos informativos e falhas parciais. A atualização recente reconhece mensagens como aviso, mas o evento de erro parcial pode não transportar documentos que já foram gerados. O front pode marcar erro e só recuperar documentos em uma sincronização posterior.

**Correção:** definir DTO de resultado contendo `status`, `completed_steps`, `warnings`, `blocking_errors`, `m2a_entity_id`, `generated_documents`, `remote_snapshot_at` e `correlation_id`. Resultado parcial precisa preservar documentos e IDs já criados. O servidor persiste isso antes de enviar evento final.

### F-025 — P1: a lista faz duas operações com o mesmo nome

Em `src/features/contratos/useLoteContratos.ts`, o ramo de contrato com `m2a_contrato_id` consulta/atualiza dados já existentes; o ramo sem ID executa envio completo. A rota ainda chama a ação de forma genérica (`sincronizar`).

**Correção de nomenclatura e UX:**

- `Enviar contrato ao M2A` = criar/continuar envio completo.
- `Atualizar dados do M2A` = ler o que já está no portal.
- `Baixar documentos do M2A` = recuperar arquivo.
- `Ver detalhes da operação` = logs, etapas, avisos e erros.
- Não reutilizar “Sincronizar” para comportamentos diferentes.

Antes de operação em lote, mostrar resumo: selecionados, prontos, impedidos, já enviados, sem ID remoto e possíveis duplicidades. Mostrar previsão de consequência; não iniciar lote silenciosamente.

## 2.13 Documentos e downloads

### F-026 — P1: ZIP em memória e job não persistido

Em `vps-worker/src/routes/documentos.js`, há `preparedZips = new Map()`, TTL local de dez minutos, geração de `jobId` com `Date.now()` + `Math.random()` e buffer agregado por chunks antes da entrega. O job desaparece quando o processo reinicia e não é compartilhado entre instâncias.

**Correção:**

1. Usar `crypto.randomUUID()` ou identificador criptograficamente aleatório.
2. Persistir metadata de job e estado no banco.
3. Guardar o ZIP em arquivo temporário ou bucket privado; não manter arquivos grandes exclusivamente em RAM.
4. Fazer stream com backpressure e limite de bytes/documentos.
5. Definir limite máximo de quantidade de documentos por job, tamanho por arquivo, tamanho total, tempo total e concorrência.
6. Vincular job ao usuário solicitante e à entidade/recurso. Verificar autorização novamente no download final.
7. URL assinada de download curta, ou endpoint autenticado que verifica o job.
8. Expirar e eliminar arquivos temporários de forma verificável; registrar limpeza e erro.
9. Não salvar mensagem HTML de erro do M2A dentro do ZIP como se fosse documento válido.
10. Mostrar relatório de sucesso/falha por documento; nunca ocultar falha inserindo apenas arquivo `ERRO - ...txt` sem resumo na interface.

### F-027 — P2: upload e importação precisam de validação unificada

O projeto já usa Web Worker para ler planilhas, o que deve ser preservado. Ainda assim, a validação precisa ser idêntica entre IRP e importação de contratos:

- Extensão e MIME declarados.
- Assinatura real do arquivo.
- Tamanho máximo do arquivo comprimido.
- Limite de linhas, colunas, células e tamanho descompactado.
- Planilha com fórmulas/links externos/macros inesperadas.
- Planilha vazia ou malformada.
- Validação de valores monetários, quantidade, unidade, CNPJ e textos.
- Identificação de duplicidade de arquivo/job.
- Preview antes da autorização de geração.
- Relatório das linhas inválidas com localização na planilha.

Não abrir nem executar macros. Não aceitar fórmulas como se fossem valores confiáveis sem política explícita.

## 2.14 Processos, contratos, dotações e pessoas

### F-028 — P1: `secretarias` está sendo usada como secretaria e dotação

A UI usa `agruparSecretarias` para agrupar registros por sigla e exibir uma secretaria única. Porém, o contrato guarda um único `secretaria_id`, e a integração M2A lê os códigos fiscais, gestores, órgão, UO e dotação daquela linha específica. Assim, uma seleção institucional pode acabar vinculada a códigos de uma linha/dotação que não representa a escolha orçamentária pretendida.

**Correção de longo prazo:** separar conceito institucional de alocação orçamentária:

```text
unidades_administrativas
  id, nome, sigla, ativa

dotacoes_orcamentarias
  id, unidade_administrativa_id, numero, codigo_dotacao,
  unidade_gestora, orgao, unidade_orcamentaria, ativa

configuracoes_integracao_m2a
  id, dotacao_id, m2a_orgao_id, m2a_dot_orgao_id,
  m2a_uo_id, m2a_dot_id, fiscal_id, gestor_id
```

O contrato deve ter referências explícitas à unidade administrativa e à dotação efetivamente utilizada. Se um contrato tiver várias dotações em itens distintos, a associação deve refletir isso em `contrato_item_dotacoes`, sem inferir uma dotação principal arbitrária.

**Plano de migração:**

1. Gerar relatório dos registros atuais agrupados por sigla, nome, número e IDs M2A.
2. Identificar colisões e casos em que a mesma sigla possui várias linhas com fiscal/gestor/códigos distintos.
3. Criar tabelas novas sem remover as antigas.
4. Backfill das unidades administrativas com chave de equivalência auditável.
5. Backfill de dotações preservando o `secretaria_id` original como `legacy_secretaria_id` ou referência de origem durante transição.
6. Criar validação de integridade e relatório de órfãos/duplicados.
7. Adaptar cadastro e envio para gravar explicitamente a dotação.
8. Rodar em homologação comparando o payload M2A antigo e o novo.
9. Só descontinuar a representação antiga depois de cobertura de todos os fluxos e decisão do responsável.

### F-029 — P1: pessoa, fiscal, gestor e preposto precisam de fonte de verdade

O repositório usa `m2a_servidores`, `m2a_servidor_unidade`, `secretaria_contatos`, `fornecedores_prepostos`, `contratos.preposto`, `contratos.fiscal` e `contrato_atores`. Parte da duplicidade é legítima porque os dados precisam ser preservados historicamente; o problema é não haver distinção clara entre cadastro principal e snapshot no contrato.

**Modelo recomendado:**

- Pessoa/servidor: registro de identidade e vínculo institucional, com histórico de lotação/função.
- Fornecedor/preposto: preposto associado a um fornecedor; pode existir mais de um e pode mudar.
- Ator de contrato: vínculo de uma pessoa ao contrato, tipo/função, período de vigência e snapshot de nome/documentos.
- O contrato preserva o nome e a função conforme formalizados na época, mesmo que o cadastro de servidor seja atualizado depois.

**Regras:**

1. Cadastro principal não deve atualizar contratos históricos automaticamente.
2. Mudança de fiscal/gestor no cadastro não altera contratos existentes sem ação explícita.
3. `contratos.preposto` e `contrato_atores` devem ter uma regra documentada para leitura/escrita e transição.
4. Edição em lote deve ser atômica, ou ter job com resultado individual e rollback/compensação. Hoje alterações em `contratos` e `contrato_atores` podem falhar parcialmente.
5. Para o envio ao M2A, apresentar claramente se o código de fiscal/gestor vem da secretaria/dotação, do ator do contrato ou da preferência do usuário. Não mostrar campo editável que aparenta alterar o portal quando a integração ignora o campo.

### F-030 — P1: catálogo de itens de contratação ainda precisa de camada de referência

O sistema importa descrições de planilhas e espelha itens do M2A. Não se deve substituir os textos originais por uma descrição única. Recomenda-se criar um catálogo normalizado para pesquisa e estatística, mantendo cada descrição original.

**Modelo sugerido:**

```text
catalogo_itens
  id, codigo_referencia, descricao_padronizada,
  especificacao_referencia, categoria, tipo, unidade_medida_id, ativo

unidades_medida
  id, sigla, descricao, categoria

itens_referencias_alternativas
  id, catalogo_item_id, descricao_alternativa, origem, validade

itens_origens
  id, catalogo_item_id, descricao_original, especificacao_original,
  unidade_original, origem_sistema, origem_id, processo_id, contrato_id

sugestoes_correspondencia
  id, item_origem_id, catalogo_item_sugerido_id,
  score, justificativa, status_revisao, revisado_por, revisado_em
```

**Comportamento:**

- Busca por texto/código/unidade.
- Sugestão de itens semelhantes com score e justificativa.
- Aprovação humana de equivalência técnica.
- Unidades e conversões explícitas e dimensionalmente coerentes.
- Preservação de lote, quantidade, valor e especificações originais.
- Histórico da decisão de associação.

**Proibições:** não juntar itens por nome aproximado; não converter caixa/unidade/litro/quilo sem fator explícito; não transformar tamanhos, marcas, potência, volume ou especificações em equivalentes por similaridade textual.

## 2.15 Processos e fichas operacionais

### F-031 — P2: detalhes devem apresentar contexto, não apenas dados

A ficha de processo deve ser uma central de informação com dados gerais, documentos, itens/atas, contratos vinculados, sincronizações, histórico e pendências. A ficha do contrato deve separar identificação, responsáveis, itens/dotações, documentos/publicação e integração M2A.

O foco é não obrigar o operador a ir à lista, abrir outra tela e voltar para descobrir se o processo foi sincronizado ou se documentos foram gerados.

**Proposta para ficha do processo:**

- Cabeçalho com número, ano, modalidade, objeto e status.
- Secretaria/unidade administrativa e dotação quando relevante.
- Indicador de integridade cadastral: completo, incompleto ou inconsistente.
- Seções: Dados gerais; Itens e atas; Documentos; Contratos vinculados; Integração; Histórico.
- Bloco de pendências com ação contextual.
- Histórico com usuário, horário, operação, status e correlação.

**Proposta para ficha do contrato:**

- Identificação administrativa.
- Fornecedor e preposto.
- Processo e ata vinculados.
- Dotações por item.
- Fiscal, gestor, suplente e portaria.
- Vigência, publicação e impresso/assinado.
- Documentos locais e documentos remotos.
- Integração M2A com operação mais recente e tentativas.

A ficha deve distinguir estado administrativo e integração. Um contrato ativo pode estar com integração em falha; esses estados não são intercambiáveis.

## 2.16 Busca, filtros e paginação

### F-032 — P2: Command Palette não é uma busca global completa

Arquivo `src/components/layout/CommandPalette.tsx` pesquisa contratos, processos e secretarias, com no máximo seis resultados por entidade, além das páginas. Não pesquisa fornecedores/prepostos, acompanhamento/demandas, pessoas, itens ou documentos. Para secretaria, o resultado leva para a lista, e não para o registro encontrado.

Há ainda um problema de estado: quando a consulta fica com menos de dois caracteres, a função limpa resultados mas não reseta `loading` imediatamente. Uma resposta antiga cancelada por `active=false` também não corrige esse estado.

**Correção:**

1. Criar `GlobalSearchService` tipado por entidade, com limite de resultados, ordenação, debounce e cancelamento.
2. Pesquisar no mínimo: processos, contratos, secretarias/unidades, fornecedores, prepostos, fiscais/gestores, demandas, atas e itens, conforme permissão.
3. Cada resultado precisa ter `kind`, `id`, `title`, `subtitle`, `route` e metadados de contexto.
4. A seleção de secretaria deve abrir o detalhe/edição do registro exato, se houver; não apenas a lista.
5. Se não existir rota de detalhe para cadastro, criar navegação com filtro pré-aplicado ou modal de detalhes.
6. Tratar erro, vazio, carregamento e cancelamento. Ao reduzir consulta abaixo do mínimo, `loading=false` e abortar requests antigos.
7. Respeitar RLS e permissões do servidor; a busca global não deve executar consultas privilegiadas.
8. Não pesquisar CPF integral por padrão; permitir pesquisa parcial apenas com permissão adequada e necessidade comprovada.
9. Usar parâmetros da URL para filtros e detalhes quando for útil compartilhar/reabrir consulta.
10. Registrar métricas de tempo de busca e erros, sem gravar termos potencialmente sensíveis em log.

### F-033 — P2: filtro PostgREST deve escapar a sintaxe

Em `_authenticated.contratos.tsx`, o termo debounced é interpolado em uma expressão `.or(...)` com vários `ilike`. Embora o SDK encaminhe via PostgREST e não seja SQL concatenado tradicional, caracteres especiais da gramática de filtros podem alterar/quebrar a expressão.

**Correção:** sanitização específica para a gramática PostgREST; preferencialmente centralizar em função testada ou RPC de busca. Não reaproveitar uma regex genérica para todos os campos. Testar vírgula, parênteses, aspas, `%`, `_`, barra, apóstrofo, acentos, emoji e texto longo.

### F-034 — P2: paginação por offset precisa de ordenação determinística

`fetchPage` faz `range(page * pageSize, ...)`; a lista de contratos ordena só por `created_at DESC`. Dois registros com o mesmo timestamp podem trocar de posição. Inserções concorrentes entre páginas também podem produzir repetição ou lacuna.

**Correção:**

- Sempre usar desempate por ID (`created_at DESC, id DESC`).
- Para volumes maiores, avaliar cursor/keyset pagination.
- Não misturar total exato caro com consulta de cada tecla sem necessidade.
- Para exportação, definir snapshot lógico dos IDs ou intervalo temporal, e não exportar parcialmente a página visível quando o rótulo indicar todos os filtrados.
- Mostrar claramente se o CSV exporta página atual ou todos os resultados filtrados.
- Medir planos de consulta antes de criar índices.

**Índices:** avaliar índices B-tree para campos de igualdade/ordenação e `pg_trgm`/GIN para `ILIKE` parcial; medir com `EXPLAIN ANALYZE` e cardinalidade real. Não criar índice em todos os campos sem justificar custo de escrita e armazenamento.

## 2.17 Notificações e feedback

### Situação atual

`Sonner` e `notify` fornecem feedback temporário. `ProgressContext` exibe operações longas. Isso atende feedback imediato, mas não substitui uma caixa de entrada persistente.

**Evolução recomendada:**

1. Toast para resultado imediato (salvo, alterado, baixado, falha de validação).
2. Notificação persistente para eventos que precisam ser lembrados (falha de integração, pendência, importação aguardando revisão, operação parcialmente concluída, tarefa atribuída).
3. Criar tabela de notificações somente após definir destinatário, tipo, retenção, leitura, deduplicação e vínculo com entidade.
4. A notificação nunca é a fonte da verdade. Ela aponta para estado persistido da operação/registo.
5. Central com filtros por não lidas/tipo/período e link direto para o registro.
6. Evitar notificar cada passo técnico de uma integração como evento independente para o usuário final; agrupar etapas em resumo.
7. Não mostrar detalhes internos, stack trace, IDs de segredo ou mensagens HTML do portal.

## 2.18 Design System e experiência para usuário comum

### F-035 — P2: unificar linguagem visual sem desmontar o quadro

O projeto possui `Button` global em `src/components/ui/button.tsx` e família própria no módulo de tarefas (`TkButton`, `TkIconButton`, tokens `--tk-*`). Há classes cruas de status em contratos, componentes de erro/404 com botão manual e raios/paletas diferentes.

**Correção:**

1. Criar tokens semânticos únicos: `primary`, `surface`, `surface-elevated`, `muted`, `border`, `success`, `warning`, `danger`, `info`, `focus`.
2. Padronizar variantes/tamanhos de botão, campos, badges, tabela, diálogo, popover, tooltip, menu, empty state, skeleton e banners de erro.
3. Converter as cores de status em mapa semântico único. Proibir classe Tailwind arbitrária para representar `success/error/warning` quando houver token.
4. Preservar o layout especializado de Kanban, mas fazê-lo consumir tokens e primitivas comuns. Não forçar a remoção imediata dos componentes `Tk*` quando isso causar regressão no quadro.
5. Definir densidade confortável e compacta para tabelas.
6. Usar rótulos claros; não mostrar termos `SSE`, `HMAC`, `payload`, `worker`, `RPC`, `job` para servidor comum.
7. A ação principal deve ser visualmente evidente; ações raras devem ficar em menu contextual.
8. Ícones de ação devem ter `aria-label` e tooltip; foco de teclado visível.
9. Todos os fluxos de arraste devem ter alternativa por menu/botão/teclado.
10. Aplicar critérios WCAG 2.2 AA para contraste, foco, labels, estados e alvo interativo.

### F-036 — P2: Dashboard precisa priorizar trabalho pendente

Não transformar o painel em uma coleção de gráficos. O painel deve responder:

- O que requer minha atenção?
- O que está parado e por quê?
- Quais integrações falharam?
- Quais processos estão em etapas críticas?
- Quais contratos exigem ação?

O dashboard pode exibir contagens e gráficos, mas deve priorizar listas de pendências acionáveis e link para a tela específica. Não inventar “atrasado” sem regra de prazo configurada.

### F-037 — P2: tabelas e formulários devem ser desenhados em torno da tarefa

Criar padrões compartilhados:

**Tabela:** pesquisa, filtros combináveis, ordenação, paginação server-side, seleção múltipla, ações por linha, colunas configuráveis, densidade, empty state, loading, erro e exportação contextual.

**Formulário:** grupos de assunto, obrigatoriedade clara, validação inline, mensagens próximas do campo, prevenção de duplo envio, preservação do rascunho em falhas, confirmação para ações críticas, autocompletar a partir de cadastros e indicação de salvamento.

Não fazer o usuário digitar fiscal/preposto/secretaria se o dado já existe no cadastro. Se o campo for texto livre por necessidade histórica, indicar isso e preservar snapshot.

## 2.19 Falsos indicadores de saúde

### F-038 — P2: `M2AConnectionProvider` sempre conectado

`src/contexts/M2AConnectionProvider.tsx` define estado fixo `connected`, `ensureConnected: () => true` e renderiza indicador verde “Worker M2A”. Isso afirma uma condição que não foi medida.

**Correção:** remover provider se não houver consumidor, ou substituir por serviço de status real com estados diferentes:

- Worker não verificado.
- Worker indisponível.
- Worker disponível.
- Sessão M2A expirada.
- Portal M2A indisponível.
- Operação em andamento.

O health do processo não prova sessão autenticada no portal. Criar endpoint de diagnóstico controlado que faça verificação mínima e segura, sem expor usuário/senha/HTML do portal. Atualizar timestamp do último sucesso.

## 2.20 Provider React Query duplicado

### F-043 — P2: dois wrappers, uma instância

`src/main.tsx` cria `QueryClientProvider` com singleton `queryClient`, e `src/routes/__root.tsx` cria outro provider com o mesmo objeto via contexto do router. Isso não corresponde a dois QueryClients independentes, mas é duplicação desnecessária de provider e responsabilidade.

**Correção:** deixar um único owner do provider (preferencialmente a raiz do app ou o root route, não ambos), sem trocar a instância. Testar AuthProvider, router context, error cache e invalidações após remover o wrapper redundante.

## 2.21 Auditoria de acompanhamento

### F-039 — P2: histórico não cobre toda a tramitação

As triggers de `tarefas_registrar_evento()` registram criação, movimentação, situação, responsável e exclusão/restauração de `tarefas`. A migração também cria `tarefa_documentos`, `tarefa_fases` e `tarefa_contratos`, mas não foi identificada na migração examinada uma trilha equivalente para cada alteração dessas tabelas filhas.

**Correção:** decidir se `tarefa_eventos` representa apenas tramitação principal ou histórico integral da demanda. Se for histórico integral, registrar:

- Edição de título e objeto.
- Alteração de secretaria/responsável.
- Documento incluído/alterado/removido.
- Número/data/horário do documento alterado.
- Fase de julgamento alterada.
- Contrato associado/desassociado.
- Campo configurável alterado.
- Anexo incluído/removido.

Evitar duplicar eventos de trigger e de UI. Preferir uma origem de evento por alteração, com payload estruturado e IDs. Nunca incluir conteúdo binário de anexos no histórico.

## 2.22 Configuração e documentação

### F-042 — P2: documentação de arquitetura está defasada

`docs/architecture/overview.md` e `docs/architecture/deploy.md` mencionam 79 migrações, mas a árvore examinada contém 84. A documentação do worker descreve VPS Linux, enquanto o relato operacional fornecido descreve PC Windows com Cloudflare Tunnel. `deploy.md` fala em VPS/Railway e em exposição HTTPS. Os runbooks precisam refletir a instalação real e o ambiente de homologação.

**Correção:** gerar relatório automático de inventário das migrations/rotas/Edge Functions e atualizar os índices. Documentar deployment efetivo e uma alternativa de desenvolvimento, separando claramente:

- Topologia real de produção.
- Topologia local para desenvolvimento.
- Topologia de homologação.
- Procedimento de atualização do worker.
- Procedimento de rotação de secret.
- Procedimento de recuperação após falha.

Não guardar credenciais no runbook. Exibir placeholders e nomes das variáveis apenas.

---

## 2.23 Testes e pipeline de entrega

### F-040 — P1: build não é uma suíte de qualidade

O workflow `.github/workflows/deploy-github-pages.yml` instala dependências, executa `bun run build`, copia `index.html` para `404.html` e publica. `package.json` não oferece uma suíte geral de testes, nem script `typecheck`. O `vps-worker/package.json` tem `start` e `dev`, sem comando de teste. Existem scripts de teste/diagnóstico isolados, mas não formam uma barreira de CI.

**Correção:** seguir a Fase 4: lint, TypeScript, testes unitários, integração, teste de worker, build e smoke tests precisam ser gates do deploy. Não publicar código que não passou nas validações.

## 2.24 Tipos gerados e schema

### F-041 — P2: tipos Supabase podem divergir do schema

O arquivo `src/integrations/supabase/types.ts` tem tamanho relevante e o relato técnico informa que tabelas de tarefas/perfil foram acrescentadas manualmente em passagem anterior. Não foi feita comparação com o schema real de produção nesta auditoria.

**Correção:** em ambiente confirmado de homologação, gerar tipos via CLI e comparar o diff. Não sobrescrever manualmente tipos de produção. Separar tipos de domínio e DTOs dos tipos gerados do Supabase. Adicionar etapa de CI que detecte mudança de schema sem atualização do arquivo de tipos, quando tecnicamente possível.

## 2.25 Provider redundante de React Query

### F-043 — P2: dois wrappers, uma instância

`src/main.tsx` e `src/routes/__root.tsx` fornecem `QueryClientProvider` com a mesma instância singleton. Isso não prova dois caches independentes, mas duplica a responsabilidade e torna mais difícil compreender a árvore de providers.

**Correção:** manter um único provider e a mesma instância; depois executar testes de queries, AuthProvider, router context, invalidação, logout e error boundary. Não trocar de QueryClient durante a limpeza.


# 3. Plano de execução para o Cursor

A ordem abaixo é deliberada. Segurança, backup e testes vêm antes de alterações de dados e UI. O Cursor não deve pular diretamente para a Fase 5 ou 6 porque são visualmente mais agradáveis.

## Fase 0 — Congelamento de risco, baseline e verificação de ambiente

**Objetivo:** estabelecer o estado inicial, impedir comandos no projeto errado e preparar um ambiente de homologação.

### Tarefas

1. Confirmar branch e commit de trabalho. Criar branch de auditoria/correção a partir do commit atual, sem alterar `main`.
2. Verificar `git status`, arquivos rastreados, arquivos ignorados e artefatos locais. Não adicionar backups nem arquivos de usuários ao Git.
3. Gerar inventário atual de:
   - Rotas TanStack.
   - Features e seus exports.
   - Edge Functions.
   - Endpoints Fastify.
   - Tabelas e views nas migrations.
   - RPCs/functions SQL.
   - Buckets e policies Storage.
   - Status textuais usados por cada entidade.
   - Scripts de build/deploy/test.
4. Verificar se `CONTRATO GENEROS - BOM JESUS 2.xlsx` é fixture sintética, arquivo público ou material operacional. Não abrir nem anexar o conteúdo em log; apenas classificar e remover do bundle/repositório se restrito.
5. Resolver com o responsável a referência correta do projeto Supabase. Não presumir que `axscgnytfveheclsstim` ou `bgvbfobqtqvwudxkpcuh` é o alvo correto sem confirmação.
6. Criar ambiente de homologação com banco e usuários de teste, sem cópia de PII real. Se não for possível, mascarar dados e garantir acesso restrito.
7. Criar documentação `docs/architecture/audit-baseline.md` com commit, ferramentas/versões, inventário e limitações.
8. Criar um checklist de operações proibidas no desenvolvimento: nenhum `db push` remoto, importação, `reset`, deploy ou chamada de criação de processo M2A em produção.

### Arquivos de referência

- `supabase/config.toml`
- `docs/architecture/deploy.md`
- `docs/architecture/index-status.md`
- `package.json`
- `vps-worker/package.json`
- `.github/workflows/deploy-github-pages.yml`
- `vite.config.ts`

### Critérios de aceite

- Ambiente alvo escrito e conferido.
- Branch isolada criada.
- Nenhum comando remoto executado.
- Arquivos operacionais classificados.
- Inventário do sistema gerado com quantidade real e commit de origem.

---

## Fase 1 — Contenção imediata de segurança

**Objetivo:** fechar as vulnerabilidades estruturais antes de reorganizar módulos.

### 1.1 Corrigir autenticação de todas as rotas do worker

Arquivos: `vps-worker/src/server.js`, `vps-worker/src/auth.js`.

Implementar o contexto autenticado global ou pai das rotas privadas. A escolha deve ser explícita e testada. O health check deve ser a única rota pública prevista, caso realmente necessário.

Criar tabela de endpoints e regra de autorização antes de liberar produção.

### 1.2 Criar contrato HMAC v1

Arquivos: `vps-worker/src/auth.js`, `vps-worker/src/server.js`, `supabase/functions/m2a-proxy/index.ts`, cliente proxy em `src/lib/m2a/`.

Criar helper de assinatura/verificação compartilhável por testes. Não tentar compartilhar código TypeScript/Deno/Node por import direto sem considerar runtime; pode ser pacote isolado com implementação equivalente e testes de fixtures comuns.

Definir canonicalização e teste de fixture:

```text
v1
<timestamp>
<nonce>
<HTTP_METHOD>
<canonical_path_and_query>
<content_type>
<sha256(raw_body)>
```

O exemplo acima define a forma conceitual; o Cursor deverá fechar detalhes de encoding, newline, URL encoding e normalização do método/caminho em documentação do contrato.

Implementar:
- Nonce de uso único.
- Janela curta de timestamp.
- Comparação de MAC constante no tempo.
- Verificação de método/path/body.
- Rejeição de assinatura duplicada.
- Idempotency key para criação e envio.
- Limites de corpo e timeout.
- Redação de headers e corpo sensível nos logs.

### 1.3 Eliminar SSRF no worker

Arquivo: `vps-worker/src/routes/documentos.js`.

Remover `fetchFromUrl` genérico ou convertê-lo para uma operação que aceita apenas fonte conhecida. Se a funcionalidade depende de signed URL do Supabase, validar o host esperado e preferir receber bucket/object path. Não permitir que `doc.url` arbitre destino de rede.

### 1.4 Restringir o proxy

Arquivo: `supabase/functions/m2a-proxy/index.ts`.

Trocar envelope genérico por operação conhecida, com método e path internos, ou adotar allowlist rigorosa. Validar o papel para cada operação. CORS deve aceitar somente domínios oficiais e homologação; JWT e role seguem obrigatórios.

### 1.5 Corrigir bind de rede

Arquivo: `vps-worker/src/config.js`.

Padrão para `127.0.0.1` se o processo for alcançado pelo Cloudflare Tunnel local. Se a topologia exigir outro bind, fazer configuração explícita. Não abrir porta pública para compensar erro de túnel.

### 1.6 Corrigir integridade da auditoria

Migração nova, por exemplo `supabase/migrations/<timestamp>_harden_audit_log_insert.sql`.

Rever grants/policies atuais e remover inserção livre, ou ao menos validar `actor_id`. Preferir evento emitido por trigger/RPC confiável nas operações críticas. Criar testes de spoofing.

### 1.7 Corrigir manifesto Vite

Arquivos: `vite.config.ts`, `src/lib/system-export.ts`, `src/components/layout/AppShell.tsx`.

Remover a varredura recursiva do build. Usar allowlist estrita ou exportação server-side. Carregar exportação sob demanda. Verificar assets gerados para confirmar que o XLSX e arquivos não autorizados não estão incorporados.

### Critérios de aceite da Fase 1

- Todos os endpoints privados negam acesso sem HMAC válido.
- Assinatura não pode ser reutilizada nem reaproveitada em outro caminho/método.
- URL de destino não pode apontar para IP/rede não autorizada.
- `m2a-proxy` só encaminha operações conhecidas.
- Worker não escuta em interface pública por padrão.
- Usuário autenticado não consegue fabricar log em nome de outro usuário.
- Build não contém arquivo operacional fora de allowlist.
- Os testes negativos e positivos estão no CI.

**Não liberar a correção em produção sem teste de compatibilidade da Edge Function com o worker atualizado.** A atualização deve ocorrer em sequência controlada, com estratégia de versionamento HMAC v1 e rollback.

---

## Fase 2 — Segurança de banco, Storage, Auth e papéis

**Objetivo:** transformar as regras de acesso em contrato verificável, não em convenções espalhadas na UI.

### 2.1 Matriz de autorização

Criar `docs/security/permission-matrix.md` e uma matriz de testes com as roles:

- `admin`
- `gestor`
- `operador`
- `consulta`
- sem sessão

Para cada recurso e ação, definir `read`, `create`, `update`, `delete`, `restore`, `export`, `send`, `manage`, além de restrições por unidade/dotação.

### 2.2 Revisão integral das migrations

O trabalho precisa passar pelas 84 migrations em ordem cronológica, não somente pelas cinco já amostradas nesta auditoria.

Criar um inventário de policy por tabela:

| Tabela | RLS ativada? | Grants | SELECT | INSERT | UPDATE | DELETE | Escopo | Observação |
|---|---|---|---|---|---|---|---|---|

Para cada tabela:
- Verificar policy repetida ou sobreposta.
- Verificar policy permissiva mais ampla que a pretendida.
- Verificar se `FOR ALL` soma permissão que outra policy tentou restringir (policies permissivas podem acumular).
- Verificar `TO public`, `anon` e `authenticated`.
- Verificar função `SECURITY DEFINER`, `search_path`, grants e owner.
- Verificar se `USING` e `WITH CHECK` estão ambos presentes quando necessário.
- Verificar views e RPCs que contornam RLS.

### 2.3 Testes RLS automatizados

Criar suíte que configure JWT/contexto de cada role no Supabase local. Não confiar em teste via interface. Testar direto no PostgREST, SQL e Storage.

Casos obrigatórios:
- Leitura de tabela operacional por `consulta`.
- Alteração por `consulta`.
- Alteração de papel por `operador`.
- Leitura de CPF/contatos por papéis diferentes.
- Leitura de documentos do bucket privado por usuário fora do escopo.
- Listagem de bucket.
- Criação de signed URL.
- Acesso por path conhecido de outro usuário.
- RPC `SECURITY DEFINER` sem sessão e com papel insuficiente.
- Tentativa de alterar `profiles.ativo`, `profiles.email`, `user_roles`.

### 2.4 Auth e perfil

Corrigir o hook de autenticação (F-028/F-029/F-020). Não criar uma tela administrativa de usuários automaticamente antes de definir a regra de convite, desativação, reativação e remoção.

Se a tela de usuário for criada, ela deve ter:
- Convite por e-mail.
- Papel/permissões concedidas.
- Vínculo com secretarias/unidades.
- Estado ativo/inativo.
- Revogação de dispositivos confiáveis.
- Data do último acesso.
- Histórico de mudança de papel.
- Ação de reenvio de convite/recuperação de senha com trilha.

MFA deve ser avaliado para admin/gestor e configurado por política; não impor de forma que bloqueie contas atuais sem procedimento de recuperação.

### Critérios de aceite

- Matriz de acesso aprovada pelo responsável.
- Policies antigas entendidas e substituições documentadas.
- Testes por papel executam no CI.
- Storage respeita escopo real do arquivo.
- Functions `SECURITY DEFINER` têm revisão de privilégio.
- Nenhuma tela é considerada mecanismo primário de segurança.

---

## Fase 3 — Backup, exportação e restauração confiáveis

**Objetivo:** provar que o Planeja pode ser recuperado, não apenas que consegue gerar um ZIP.

### 3.1 Inventário de backup

Criar documento/manifesto com:
- Todas as tabelas relevantes.
- Ordem de restauração e FKs.
- Tabelas excluídas e motivo.
- Buckets e arquivos.
- Dados que não devem ser restaurados (por exemplo sessões/dispositivos confiáveis).
- Política de retenção.
- Criptografia.
- Checksums.
- RPO e RTO.

### 3.2 Separar produtos de exportação

Não chamar tudo de “backup completo”. Criar nomenclatura:

1. `exportacao_administrativa`: pacote solicitado para inspeção/transferência de dados.
2. `backup_database`: snapshot completo das tabelas operacionais definidas.
3. `backup_storage`: conteúdo binário e metadata dos objetos.
4. `backup_codigo`: artefato de release/versionado, sem dados de usuários.

### 3.3 Exportação por servidor

A geração de backup grande não deve depender do navegador carregar todo JSON/base64/ZIP. Criar job server-side com stream ou chunks, arquivo final em bucket privado e metadados. A UI acompanha progresso e baixa quando estiver pronto.

### 3.4 Corrigir importador

- Exigir service role para operação efetiva.
- Desativar reset de catálogo por padrão.
- Rejeitar coluna ausente em modo normal.
- Incluir staging e relatório de diferenças.
- Verificar FKs e contagens.
- Nunca sobrescrever usuário Auth automaticamente.
- Criar rollback por estratégia de snapshot, não por DELETE improvisado.

### 3.5 Teste de restauração

O teste só é considerado concluído quando:
1. Criar projeto isolado de homologação.
2. Restaurar schema e dados.
3. Restaurar arquivos Storage.
4. Regenerar tipos.
5. Fazer login de usuário de teste.
6. Abrir processo e contrato históricos.
7. Abrir anexos/documentos.
8. Consultar histórico e tarefas.
9. Validar numeração e associações.
10. Executar fluxo M2A de teste apenas se houver ambiente M2A seguro para isso.
11. Comparar contagem, FKs, checksums e warnings.

### Critérios de aceite

- Backup integral não contém warnings não resolvidos.
- Todos os grupos esperados estão no manifesto.
- Storage tem paginação completa.
- Conteúdo binário incluído conforme política.
- Restore em ambiente isolado funciona e tem relatório.
- Importador não usa publishable key em operação efetiva.
- Nenhuma rotina destrutiva ocorre sem flag positiva e confirmação humana.

---

## Fase 4 — Qualidade automatizada, CI e observabilidade

**Objetivo:** colocar uma rede de proteção antes da refatoração de páginas e dos modelos de dados.

### 4.1 Scripts de qualidade

Adicionar scripts no `package.json` principal:

```json
{
  "scripts": {
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:e2e": "playwright test",
    "check": "bun run lint && bun run typecheck && bun run test && bun run build"
  }
}
```

O exemplo deve ser ajustado à configuração real e não deve ser copiado sem instalar/configurar os pacotes e corrigir os testes existentes.

No worker, adicionar `test`, `test:watch` se necessário e `lint`/`check` próprios. O projeto tem scripts manuais de diagnóstico, mas não uma suíte geral executada pelo CI.

### 4.2 Corrigir lint

Rever `eslint.config.js`:
- Não deixar `no-explicit-any` e `no-unused-vars` desativados para todo o projeto sem justificativa.
- Aplicar regras gradualmente por diretório para não transformar a fase de correção numa migração gigantesca.
- Não esconder imports sem uso com `void ImportName` como convenção geral. Remover ou documentar caso seja API deliberada.
- Proibir imports circulares e violações de dependência entre camadas.

### 4.3 CI

Arquivo: `.github/workflows/deploy-github-pages.yml`.

Separar workflow de validação e workflow de deploy. Antes de deploy em `main`, executar:
1. Instalar dependências congeladas.
2. `lint`.
3. `typecheck`.
4. Testes unitários.
5. Testes de integração locais necessários.
6. Build.
7. Auditoria básica de dependências e secret scanning.

Testes Playwright de fumaça em ambiente preview/homologação devem validar login, navegação, tabelas e formulários com dados fictícios. Não autenticar contra produção no CI usando credenciais de usuário real.

### 4.4 Testes de fluxo prioritários

Criar testes para:

**Auth**
- Login correto/incorreto.
- Recuperação de senha.
- Sessão restaurada.
- Trusted device expirado/revogado.
- Logout limpa cache/token.
- Mudança de usuário não carrega dados do usuário anterior.

**Processos**
- Listagem/paginação/filtros.
- Criação via IRP.
- Sync M2A.
- Soft delete/restauração.
- Detalhe e histórico.

**Contratos**
- Cadastro manual.
- Numeração concorrente.
- Importação de planilha.
- Edição em lote sem parcialidade silenciosa.
- Envio completo.
- Sincronização de contrato com ID existente.
- Download de documentos.
- Exportações.
- Publicado/impresso.

**IRP**
- Upload, parsing em worker, erro de planilha, mapeamento de colunas, divisão por secretaria, SRP, processo comum, consolidação e cancelamento.

**Acompanhamento**
- Criar demanda, mover por drag and drop, mover por teclado/menu, registrar identificadores, documentos, fase, associação de contratos, conflito de edição e histórico.

**Segurança**
- F-001 a F-010, matriz de RLS e SSRF.

### 4.5 Observabilidade

Criar `correlation_id` para conectar front-end, Edge Function e worker. Registrar:
- request id.
- operation/job id.
- entidade alvo.
- usuário solicitante (UUID, sem dados secretos).
- etapa.
- duração.
- status.
- código de erro seguro.
- versão do worker.

Não gravar credenciais, cookies, token HMAC, corpo integral de dados pessoais, URL assinada ou resposta HTML inteira do portal.

### Critérios de aceite

- CI bloqueia deploy se lint/typecheck/test/build falhar.
- Testes principais executam sem portal real.
- Worker tem testes unitários e de integração.
- Falhas entre camadas podem ser correlacionadas por ID.
- Sem logs com segredos/PII indevida.

---

## Fase 5 — Integridade do domínio e migrações progressivas

**Objetivo:** corrigir a origem das inconsistências de secretaria/dotação, pessoas, atores, itens e estados.

### 5.1 Levantamento de dados antes de migrar

Criar relatórios read-only de:
- Secretarias agrupadas por sigla com divergência de códigos M2A.
- Contratos associados a cada linha de secretaria.
- Itens com dotações múltiplas e quantidades.
- Prepostos duplicados entre fornecedor/contrato.
- Fiscais/gestores que só existem como texto.
- Status M2A e contagens de cada valor.
- Registros sem relação válida/processo/secretaria/fornecedor.

### 5.2 Abordagem expand-and-contract

Para cada alteração de modelo:
1. Criar estrutura nova sem apagar coluna antiga.
2. Backfill idempotente.
3. Validar contagens e regras.
4. Fazer dual-read/compatibilidade temporária, se necessário.
5. Mudar gravação para modelo novo.
6. Monitorar divergência.
7. Parar gravação antiga.
8. Remover campo antigo só em fase posterior, depois de confirmar uso zero e autorização.

### 5.3 Dotações

Implementar unidade administrativa separada de dotação. Adaptar:
- `/secretarias`.
- Filtro de contratos.
- Cadastro manual.
- Importação de contratos.
- Dotações dos itens.
- Construção de payload M2A.
- Preferências de envio.
- Relatórios.

A tela deve mostrar nome da secretaria e dotação como escolha contextual. Não esconder que uma unidade possui várias dotações.

### 5.4 Pessoas e atores

Padronizar os vínculos. A pessoa/cadastro principal não pode substituir o snapshot contratual. Uma alteração de fiscal em lote deve usar operação atômica no banco/RPC ou job transacional; não fazer update em `contratos` e depois inserts/updates em `contrato_atores` independentes sem compensação.

### 5.5 Status M2A

Criar tabela/módulo de estados e transições. Mapear `sucesso`/`enviado`, validar semântica histórica e atualizar UI/relatórios. Não aceitar “Sucesso” manual sem verificação da operação real.

### 5.6 Tipos Supabase

Depois das migrações aprovadas em homologação, regenerar `src/integrations/supabase/types.ts` usando project ref confirmado explicitamente. Não acrescentar propriedades manualmente ao arquivo gerado sem registrar o processo. Se precisar de tipos locais de view/RPC, separar em arquivo complementar.

### Critérios de aceite

- Nenhum contrato perdeu vínculo histórico.
- Toda dotação migrada tem correspondência rastreável.
- Relatório de registros não mapeados é zero ou possui exceções aprovadas.
- Dados de pessoas antigas continuam visualizáveis em contratos históricos.
- Transições de status são validadas por testes.
- Tipos gerados correspondem ao schema de homologação.

---

## Fase 6 — Jobs M2A e operações recuperáveis

**Objetivo:** fazer as operações demoradas sobreviverem à desconexão do usuário e a reinícios do worker.

### 6.1 Projeto técnico

Antes de codificar, escrever `docs/architecture/integration-jobs.md`, contendo:
- Estados e transições.
- Estratégia de lease/lock.
- Número máximo de tentativas.
- Regras de backoff.
- Idempotência por operação.
- Comportamento de cancelamento.
- Timeout e heartbeat.
- Tratamento de resultados parciais.
- Como a UI acompanha o job.
- Como reconciliar job interrompido com o estado M2A.

### 6.2 Estados recomendados

`queued`, `claimed`, `running`, `cancel_requested`, `succeeded`, `partial`, `failed`, `cancelled`, `needs_reconciliation`.

`needs_reconciliation` é importante quando o worker caiu depois de enviar POST, mas antes de gravar a resposta. Não é seguro assumir nem falha nem sucesso; deve consultar estado remoto antes de repetir.

### 6.3 Worker

- O worker deve reivindicar job com lock/lease.
- Ao iniciar, criar heartbeat.
- Ao processar etapa, persistir evento.
- Ao falhar, gravar código e mensagem sanitizada.
- Ao receber cancelamento, parar no checkpoint seguro.
- Ao reiniciar, procurar jobs cujo heartbeat expirou e reconciliar antes de repetir.
- Evitar duas operações simultâneas usando a mesma sessão M2A se o portal não suportar.

### 6.4 Front-end

A tela deve:
- Iniciar job.
- Mostrar nome do registro, etapa e progresso.
- Permitir sair da página sem cancelar job.
- Mostrar operações ativas em uma central.
- Reabrir detalhe do job.
- Mostrar resultados individuais no lote.
- Permitir repetir somente itens falhos/reconciliados.

### 6.5 Segurança e consistência

- Job vinculado a `requested_by`, operação e entidade.
- Server-side authorization ao consultar job.
- Idempotency key única.
- Não aceitar job id de outro usuário sem permissão.
- Não expor payload ou segredo em UI/log.
- Reenvio consulta M2A antes de criar novos objetos.

### Critérios de aceite

- Fechar a aba não cancela job.
- Reiniciar worker não perde job nem o reexecuta cegamente.
- Reenvio não cria duplicidade remota.
- Cancelamento não é comunicado como rollback se o portal já recebeu uma etapa.
- Operação parcial apresenta documentos/IDs já criados.

---

## Fase 7 — Refatoração modular das páginas e componentes

**Objetivo:** tornar a manutenção previsível, sem mudar regras de negócio.

### 7.1 Contratos primeiro

A rota `src/routes/_authenticated.contratos.tsx` é o primeiro alvo porque concentra muitos casos de uso e está entre os maiores arquivos do front-end.

Divisão sugerida:

```text
src/features/contratos/
  list/
    ContratosPage.tsx
    ContratosToolbar.tsx
    ContratosFilters.tsx
    ContratosTable.tsx
    ContratosSelectionBar.tsx
    useContratosList.ts
  detail/
    ... (aproveitar feature existente e consolidar export)
  manual-create/
    ManualContractDialog.tsx
    manualContractSchema.ts
    useCreateManualContract.ts
  bulk/
    BulkContractActions.tsx
    BulkEditDialog.tsx
    useBulkContractUpdate.ts
  export/
    useContractExports.ts
  integration/
    useContractSync.ts
    useContractSend.ts
    IntegrationStatusBadge.tsx
```

**Sequência de extração:**
1. Extrair constantes, schema e helpers puros.
2. Extrair query da lista.
3. Extrair filtros e toolbar.
4. Extrair tabela e linhas.
5. Extrair cadastro manual.
6. Extrair ações em lote.
7. Extrair exportação.
8. Extrair integrações/feedback.
9. Reduzir route file a composição.

Após cada extração, executar testes e comparar comportamento visual/funcional. Não alterar nomes de rotas nem query keys sem plano de invalidação.

### 7.2 Processos

Repetir abordagem: separar lista, filtros, criação via IRP, pauta, seleção, ações e detalhe. `processo-detalhe` já existe; consolidar export público e evitar duplicidade.

### 7.3 Acompanhamento

Separar composição do quadro, lista, filtros, ficha/detalhe, modal de tramitação, configuração de etapas, eventos e anexos. Preservar `@dnd-kit`, a regra de posicionamento e a checagem de `updated_at`.

### 7.4 AppShell

O shell deve cuidar de layout, navegação, perfil, busca e pontos globais. Ação de exportação/backup grande deve carregar módulo sob demanda e não importar libs pesadas para cada página.

### Critérios de aceite

- Rotas permanecem compatíveis.
- Nenhuma função de negócio é duplicada durante a migração.
- Componentes de UI não fazem acesso direto ao Supabase.
- Hooks não contêm JSX e não fazem navegação sem intenção explícita.
- Serviços não importam React.
- Testes de regressão da lista/fluxo continuam passando.

---

## Fase 8 — Busca global, tabelas e formulários

**Objetivo:** reduzir tempo e erros de operação do usuário comum.

### 8.1 Busca global

Implementar busca nas entidades selecionadas na matriz de permissões. A pesquisa precisa ser capaz de encontrar um processo, contrato, fornecedor, secretaria/dotação, demanda, servidor e item usando números, siglas ou parte do texto.

Criar componente Command Palette com:
- Debounce controlado.
- AbortController/controle de request antigo.
- Estado loading/empty/error.
- Resultados agrupados por entidade.
- Atalhos de teclado.
- Navegação para registro exato.
- Permissão já aplicada no backend.
- Consulta mínima de duas letras, ajustável para números curtos conforme entidade.

### 8.2 Busca e filtros por tela

Padronizar componente de filtro. Estado pode ser serializado na URL para preservar consulta e permitir reabertura. Filtros salvos devem ter nome, proprietário e escopo (pessoal ou compartilhado), sem duplicar filtro em `localStorage` e URL sem prioridade definida.

### 8.3 Tabelas

Criar base que suporte:
- Paginação server-side.
- Ordenação determinística.
- Seleção apenas da página ou seleção global explicitamente indicada.
- Filtros aplicados.
- Exportação da seleção ou todos os filtrados.
- Densidade confortável/compacta.
- Preferência de colunas.
- Ações por linha contextualizadas.
- Estados de loading/empty/error.

### 8.4 Formulários

Definir schema comum por entidade e fluxos coerentes:
- Obrigatórios e opcionais visíveis.
- Máscaras em telefone, CNPJ e identificadores.
- Autocomplete de fornecedor, preposto, fiscal e gestor.
- Seleção de secretaria e dotação em sequência.
- Validação sem apagar o que foi digitado.
- Proteção contra duplo clique.
- Conflito de edição exibindo informação atualizada, não sobrescrevendo silenciosamente.
- Ação de salvar rascunho quando operação permitir.

### Critérios de aceite

- Busca global abre o registro correto.
- Não há estado spinner infinito.
- Caracteres especiais não quebram a consulta.
- Paginação não duplica nem perde registros em teste concorrente.
- Exportação informa claramente escopo.
- Campos de relacionamento reduzem texto duplicado e erros de seleção.

---

## Fase 9 — Design System e experiência operacional

**Objetivo:** padronizar a interface sem redesenho cosmético que atrapalhe o fluxo.

### 9.1 Tokens

A direção visual pode preservar a identidade atual. Como referência inicial de paleta, o projeto pode continuar com azul institucional, fundo neutro, cartões claros e texto escuro. Não é necessário trocar a identidade só para criar consistência.

Criar tokens semânticos e mapear:

| Token | Significado | Uso |
|---|---|---|
| `primary` | Ação principal | Botão primário, foco, link principal |
| `surface` | Superfície principal | Página/card |
| `surface-elevated` | Elemento acima da superfície | Popover/dialog/menu |
| `muted` | Informação secundária | Ajuda, placeholder, fundo neutro |
| `border` | Separação | Inputs, cards, tabela |
| `success` | Concluído/validado | Badge, mensagem |
| `warning` | Atenção necessária | Pendência ou ressalva |
| `danger` | Falha/ação destrutiva | Erro/exclusão |
| `info` | Informação neutra | Estado em andamento/instrução |
| `focus` | Foco de teclado | Outline acessível |

Os status semânticos devem ser iguais em lista, detalhe, dashboard, Kanban, relatório e modal.

### 9.2 Componentes compartilhados

- `Button` com variantes únicas.
- `IconButton` com aria-label.
- `Field`/`FormField`.
- `SearchInput`.
- `FilterBar`.
- `DataTable`.
- `StatusBadge`.
- `EmptyState`.
- `ErrorState`.
- `LoadingState`.
- `ConfirmDialog`.
- `OperationProgress`.
- `NotificationCenter`.

Não criar um segundo sistema de botões no módulo de tarefas. Migrar `TkButton` gradualmente para as primitivas comuns, mantendo peculiaridades de densidade/layout como variante ou composição.

### 9.3 Jornada operacional

A navegação deve seguir a atividade do usuário, não a organização interna do código:

- Visão geral: painel e minhas pendências.
- Planejamento: acompanhamento e IRP.
- Contratações: processos e contratos.
- Cadastros: secretarias/unidades, fornecedores, servidores.
- Administração: usuários, permissões, configurações, auditoria.

Manter a nomenclatura conhecida do órgão. O fluxo não deve impor sequência legal fixa; deve mostrar progresso/pendência e permitir exceções documentadas.

### 9.4 Dashboard

KPIs podem ficar, mas a primeira dobra deve ter pendências acionáveis e operações recentes. Definir o que significa “atrasado” e “travado” por regra clara. O servidor deve ver o que precisa fazer, não apenas gráficos.

### Critérios de aceite

- Botões, inputs, badges, tabelas, dialogs e feedback compartilham tokens.
- Quadro segue funcional e acessível por teclado.
- Tema escuro mantém contraste.
- A interface não usa status incompatíveis ou mensagens técnicas desnecessárias.
- Usuário encontra próxima ação em processo/contrato sem navegar por telas sem contexto.

---

## Fase 10 — Performance, telemetria e escala

**Objetivo:** melhorar desempenho com evidência mensurável.

### 10.1 Bundle

- Analisar build atual com visualizador de bundle.
- Separar módulos pesados (Excel, PDF, ZIP, parsing de planilha, exportação total) por dynamic import.
- Não importar `jszip`, `file-saver`, `exceljs`, `jspdf` ou parser pesado em rotas que não usam.
- Confirmar que `PROJECT_FILES` não entra no chunk autenticado.
- Medir tamanho inicial gzip/brotli e tamanho dos chunks.

### 10.2 React Query

- Remover provider duplicado mantendo um único QueryClient.
- Definir `staleTime`, `gcTime`, retry e refetch por domínio.
- Não invalidar cache global em todas as alterações quando a alteração afeta apenas uma query.
- Usar keys consistentes e escopadas por usuário quando dados são pessoais.
- Cancelar consultas em troca de filtro/usuário.

### 10.3 Banco

- Medir consultas com `EXPLAIN (ANALYZE, BUFFERS)` em homologação com volume representativo.
- Criar índices apenas com plano/consulta que justifique.
- Usar `select` de colunas necessárias.
- Evitar chamadas extras por linha; agrupar IDs e RPCs.
- Paginar grandes listagens.
- Separar count exato de dados se o count for o gargalo.
- Evitar baixar milhares de linhas para filtrar no front.

### 10.4 Worker

- Medir tempo por etapa M2A.
- Medir fila, concorrência, heartbeat, falhas e duração.
- Criar timeout específico por endpoint.
- Não usar health simples para afirmar sessão M2A ativa.
- Evitar buffers ilimitados e resposta ZIP integral em RAM.

### 10.5 Métricas Web

Acompanhar LCP, INP e CLS em homologação e produção com consentimento e sem dados de conteúdo. Medir em computadores de especificação modesta e rede instável.

### Critérios de aceite

- Tamanho de bundle inicial medido antes/depois.
- Páginas principais com orçamento de performance definido.
- Consultas críticas possuem plano medido.
- Worker informa saúde real e estado da fila sem expor segredo.
- Downloads não provocam OOM em volume representativo.

---

# 4. Revisão página por página e comportamento esperado

Esta seção transforma os achados em instruções de experiência e manutenção por módulo. A análise é feita a partir do código e das rotas existentes. Não equivale a uma inspeção visual autenticada em produção; layouts finais devem ser validados no navegador em diferentes resoluções e papéis.

## 4.1 `/dashboard` — Painel geral

Arquivo: `src/routes/_authenticated.dashboard.tsx`.

### O que preservar

- Consultas agregadas do dashboard.
- KPIs de processos/contratos/secretarias/IRP.
- Gráfico por secretaria.
- Contratos e jobs recentes.
- Atalhos contextuais.

### Fragilidades e melhoria

1. Não aumentar a quantidade de gráficos sem uma pergunta operacional a responder.
2. Incluir um bloco principal “Precisa de atenção” com alertas acionáveis e link direto para a ficha correta.
3. Diferenciar alertas pessoais (responsabilidade do usuário) de alertas globais (institucionais).
4. Contar processos e contratos excluindo soft delete, como já é feito nas consultas descritas; qualquer nova consulta deve manter o mesmo filtro.
5. A contagem de importações IRP deve apresentar significado claro: job pendente, em análise, com erro ou concluído. Não apresentar toda importação histórica como pendência.
6. O dashboard deve distinguir “worker disponível” de “sessão M2A ativa”.
7. As consultas devem retornar somente agregados e campos necessários, não trazer tabelas inteiras para calcular contagens no browser.
8. Usar cache coerente, invalidando quando o processo/contrato muda, sem refetch global desnecessário.
9. KPIs devem ter tooltip/descrição do que contam e período aplicado.
10. O card/agenda deve ter vazio informativo e não ocupar a primeira dobra se não houver itens úteis.

### Critérios de aceite

- O usuário entende quais ações exigem atenção e abre o registro com um clique.
- Contagens têm regra formal e não incluem excluídos.
- Falha do worker é apresentada sem confundir com falha do banco ou do login M2A.

## 4.2 `/tarefas` — Acompanhamento

Arquivos:
- `src/routes/_authenticated.tarefas.tsx`
- `src/features/tarefas/`
- `src/features/tarefas/components/TarefaSheet.tsx`
- `src/features/tarefas/hooks.ts`
- `src/features/tarefas/tarefas.css`

### O que preservar

- Quadro compartilhado.
- Etapas configuráveis.
- Campos por etapa.
- Drag and drop com mouse, toque e teclado.
- Ordenação fracionária e renumeração quando necessário.
- Controle de concorrência por `updated_at`.
- Documentos por etapa, fases de julgamento, contratos vinculados e anexos.
- Filtro de várias marcas e alternância quadro/lista.
- Relatórios PDF, XLSX, texto e impressão.

### Fragilidades e melhoria

1. A ficha é complexa e deve ser organizada em seções com hierarquia previsível: identificação; unidade/secretaria; responsável; etapa e datas; documentos; fases; contratos; anexos; histórico.
2. Se uma etapa exigir número/data, o sistema deve indicar o requisito antes da tentativa de movimentação, não somente mostrar erro após a ação.
3. Os requisitos de transição devem ficar em regras de domínio centralizadas, e não duplicadas entre arraste e ficha.
4. O sistema deve diferenciar `bloqueado por falta de documento`, `aguardando responsável`, `em análise` e `parado por dependência`. O cálculo de “travada” precisa de regra explícita.
5. Manter alternativa de mover etapa por teclado e menu. Drag and drop nunca pode ser a única forma.
6. Em conflito de atualização, apresentar quem atualizou e quais campos mudaram, e oferecer recarregar/comparar. Não sobrescrever o registro mais recente sem decisão.
7. A consulta automática de 60 segundos e o refetch ao focar a aba precisam ser medidos. Com muitas demandas, considerar consulta incremental/Realtime para reduzir trabalho repetido.
8. Filtros devem continuar na URL, mas definir precedência entre `vista=lista`, localStorage e estado interno. A URL deve ganhar quando o usuário abre um link.
9. Exportação deve esclarecer se inclui todos os resultados filtrados ou somente a seleção/página.
10. Identificadores no cartão devem mostrar os principais números de processo/documento sem poluir a frente. O usuário deve conseguir configurar quais campos são destaque.
11. Cor de etapa é configuração do usuário, mas badges de estado devem manter significado semântico e contraste; não usar cor da etapa para comunicar sucesso/erro do sistema.
12. Anexos devem ter validação, autorização de Storage e UX de download resiliente.
13. A linha do tempo precisa registrar alterações dos documentos/fases/contratos, não somente alterações da linha pai.
14. A mudança de etapa deve registrar o estado final confirmado pelo banco, não depender apenas da posição otimista do cartão.

### Critérios de aceite

- Arraste e movimentação alternativa chegam ao mesmo use case.
- Regra de cada etapa tem teste unitário.
- Conflito de edição não causa perda silenciosa.
- Histórico é coerente com documentos e fases.
- Relatório contém dados filtrados e selecionados conforme rótulo.

## 4.3 `/configuracoes` — Configuração do quadro

Arquivo: `src/routes/_authenticated.configuracoes.tsx`.

A configuração do Kanban deve permanecer separada da operação de demandas. Melhorias:

- Apresentar aviso de impacto antes de arquivar etapa/campo.
- Impedir exclusão de etapa com tarefas, como já existe, mas explicar por que e sugerir arquivar/mover.
- Ao renomear etapa, preservar identificador interno e histórico.
- Ao arquivar campo, não apagar valores históricos.
- Ao mudar ordem, atualizar posição de forma transacional e resolver colisões.
- Permitir pré-visualização da etapa e seus campos.
- Restringir alteração a permissões formais, não somente esconder botões.

## 4.4 `/processos` e `/processos/$id`

Arquivos:
- `src/routes/_authenticated.processos.tsx`
- `src/routes/_authenticated.processos.$id.tsx`
- `src/features/processo-detalhe/`

### O que preservar

- Criação de processo pelo fluxo de IRP, quando aplicável.
- URL/ID de referência no portal.
- Sync de processo, atas, itens, contratos e snapshots.
- Download dos documentos.
- Pauta consolidada.
- Soft delete e restauração administrativa.

### Melhorias

1. A lista precisa deixar claro que “Novo processo” pode abrir IRP; para processo comum, indicar o caminho correto sem sugerir um formulário inexistente.
2. A ficha deve mostrar origem do processo (IRP/importação/manual/portal), identificador local e identificador M2A.
3. Exibir data e hora da última sincronização, resultado, quantidade de itens/atas atualizados e eventuais divergências.
4. Não tratar sincronização como operação silenciosa. Apresentar resumo de atualizações, conflitos e dados preservados.
5. Se o portal remover ou alterar item, registrar diferença; não apagar dado local sem regra.
6. Diferenciar objeto e modalidade cadastrados localmente dos valores retornados pelo portal, com origem de cada dado.
7. Os links externos devem usar validação segura e abrir em nova aba com `noopener noreferrer`.
8. A restauração de processo deve deixar claro o papel exigido e registrar auditoria.
9. Testar associações de contrato após soft delete/restauração.
10. Dividir o arquivo de lista e o worker `processos.js` por casos de uso, mantendo um orquestrador central e contratos tipados.

### Critérios de aceite

- Sync repetida não duplica ata/item/contrato.
- Ficha mostra origem e última operação.
- Divergência do portal é explícita.
- Soft delete não remove o histórico nem cria órfãos.

## 4.5 `/irp` e `/irp-colunas`

Arquivos:
- `src/routes/_authenticated.irp.tsx`
- `src/routes/_authenticated.irp-colunas.tsx`
- `src/features/irp/`
- `src/lib/irp.ts`
- `src/lib/workbook.ts`
- `src/lib/xlsx-parse.worker.ts`
- `vps-worker/src/m2a/orquestrador-processo-srp.js`
- `vps-worker/src/m2a/orquestrador-processo-comum.js`

### O que preservar

- Parsing em Web Worker.
- Fallback controlado quando worker não estiver disponível.
- Mapa configurável de colunas.
- Separação por secretaria/unidade.
- Planilhas exportadas por secretaria.
- Fluxo SRP e processo comum.
- Seleção de gerenciadora, soma de quantitativos e unidades de fornecimento.
- Heartbeat SSE e reautenticação/CSRF uma vez em caso de sessão expirada.

### Melhorias

1. Apresentar resumo antes da geração: linhas lidas, válidas, ignoradas, sem unidade, secretaria sem item, soma estimada e problemas.
2. Cada erro deve apontar linha/coluna original e motivo claro.
3. Versão do mapeamento deve ficar salva com o job para que uma importação antiga seja reproduzível mesmo se a configuração mudar.
4. Não usar mapeamento atual para reabrir job antigo sem saber que o mapeamento original mudou.
5. Ação “criar no portal” precisa de confirmação com modalidade/tipo, gerenciadora, data e quantidade de intenções.
6. Em falha parcial, registrar para cada secretaria/intenções se criou DFD, disponibilizou, recebeu manifestações e consolidou.
7. A operação deve virar job persistente, seguindo F-023.
8. O fallback de parsing no main thread não pode congelar a página para arquivos grandes. Se worker falhar, exibir estado/limite e permitir retentar.
9. Sanitizar texto de célula e proteger contra fórmulas no XLSX exportado, evitando CSV/Excel formula injection em campos que comecem com `=`, `+`, `-`, `@` quando forem abertos em planilhas.
10. `/irp-colunas` precisa mostrar preview de uma linha da planilha e validação antes de salvar mapeamento.

### Critérios de aceite

- Job armazena versão do mapa.
- Erros por linha/célula são rastreáveis.
- SRP/comum retomam operação sem repetir etapas confirmadas.
- Usuário sabe exatamente o que será enviado ao portal.

## 4.6 `/contratos` — Lista e operações em lote

Arquivos:
- `src/routes/_authenticated.contratos.tsx`
- `src/features/contratos/useLoteContratos.ts`
- `src/features/contrato-detalhe/`
- `src/components/contratos/ContractReportGenerator.tsx`
- `src/components/contratos/PautaConsolidadaExporter.tsx`

### Melhorias funcionais

1. Separar visualmente busca, filtros, indicadores, tabela e barra de ações.
2. Mostrar seleção como escopo claro: “12 selecionados desta página” ou “todos os 1.250 resultados filtrados”. Não criar seleção global implícita.
3. Filtros persistidos na URL com número de página e ordenação.
4. Mostrar status administrativo e status M2A em colunas/badges diferentes.
5. Separar botões Enviar/Atualizar/Ver erro/Baixar documentos, conforme F-025.
6. Criar preview de alteração em lote com campo, valor, quantidade de contratos e impacto (incluindo se altera apenas cadastro local ou integração).
7. Para lote de fiscal/gestor/preposto, escolher pessoa/preposto de cadastro, não texto arbitrário, quando houver registro confiável.
8. Fazer lote por transação/RPC, ou job com resultado individual e compensação. Não deixar contrato parcialmente atualizado entre `contratos` e `contrato_atores`.
9. Se o usuário alterar status manualmente, marcar que houve reclassificação administrativa e preservar última execução real.
10. Exportação PDF/XLSX deve informar se considera seleção ou todos os filtrados.
11. CSV de página visível precisa usar escaping de campos, proteger contra fórmula e ter cabeçalhos consistentes.
12. Soft delete deve ter motivo opcional e auditoria; exclusão não deve ser confundida com cancelamento do contrato.
13. Paginação com tie-breaker e filtros seguros.
14. Data de contrato deve usar `formatDateBR`, sem `new Date("YYYY-MM-DD")` direto.
15. Indicadores de valor devem declarar escopo. Hoje o total calculado a partir de `contratos` usa as linhas da página atual; se a UI chamar isso de valor total geral filtrado, o rótulo está incorreto. Confirmar o rótulo renderizado e adequar: total da página ou agregação de todos os filtrados.

### Critérios de aceite

- Nenhum botão faz comportamento diferente conforme existência do ID sem explicar.
- Lote mostra resultados por contrato.
- Operações locais e M2A são distinguidas.
- Total de valor tem escopo explícito.

## 4.7 `/contratos/$id` — Ficha do contrato

Arquivo principal: `src/features/contrato-detalhe/`.

### Melhorias

- Cabeçalho com número, fornecedor, objeto, secretaria e situação administrativa.
- Substatus de integração M2A abaixo, sem misturar conceitos.
- Abas: Dados gerais; Itens e dotações; Responsáveis; Documentos; Publicação/execução; Integração; Histórico.
- Em responsáveis, distinguir fiscal titular, suplente, gestor, preposto e ordenador. Exibir fonte do dado e período quando disponível.
- Em itens, mostrar alocação por dotação e conferir soma de quantidades alocadas contra quantidade total do item, quando a regra for aplicável.
- Documento deve ter origem (local/M2A), versão, data, MIME, tamanho e hash quando disponível.
- “Atualizar dados do M2A” não deve alterar campo local sem mostrar diferença.
- “Enviar” deve exibir pré-validação: processo, ata, órgão, UO, dotação, fiscal, gestor, preposto, itens, quantidades e documentos.
- Erro parcial deve abrir painel com etapas concluídas, avisos e bloqueios.
- Mudança manual de status deve exigir motivo, permissão e auditoria.
- Dados já publicados no portal devem ser identificados como remotos, não editáveis localmente quando houver restrição externa.

## 4.8 `/importar-contratos`

Arquivos: `src/routes/_authenticated.importar-contratos.tsx`, `src/features/importar-contratos/`, `useImportarPlanilha.ts`, `useValidacaoPreGeracao`, `useAutorizarGeracao.ts`.

### Melhorias

1. Pipeline em etapas: selecionar arquivo, validar planilha, revisar colunas, revisar itens, revisar dotações, validar fornecedor/ata/saldo, prévia de contratos e autorizar geração.
2. Mostrar quantidade de contratos previstos e totais por unidade/dotação antes de autorizar.
3. Identificar linhas duplicadas e itens com unidade incompatível.
4. Preservar `source_row` e origem de cada dado.
5. Guardar status e erros do job de importação de forma persistente.
6. Impedir autorização duplicada com idempotency key/job status.
7. Gravação final de contrato + itens + dotações + atores + numeração precisa ser atômica ou executada como job com compensação e estado de falha recuperável.
8. Não consumir numeração irreversivelmente sem indicar se houve sucesso de geração. Se lacuna de numeração for regra aceitável, documentar; não tentar reutilizar número depois de ter sido publicado.
9. Ao vincular a uma demanda, verificar que todos os contratos foram associados e que a volta para a demanda preservou contexto.
10. Revalidar saldo no momento de autorização ou envio conforme regra real do processo; comunicar ao usuário qual foi a última validação.

## 4.9 `/secretarias`

Arquivo: `src/features/secretarias/`.

### Melhorias

- Deixar claro que o cadastro institucional possui subunidades/dotações.
- Mostrar sigla e nome da unidade, com grupo expansível de dotações.
- Exibir quais códigos M2A estão configurados e quais estão ausentes.
- Exibir fiscal/gestor associado à dotação usada, não só à secretaria genérica.
- Permitir equivalências de nomes com trilha de alterações.
- Evitar CPF completo na lista; abrir dados restritos conforme permissão.
- Ao desativar unidade/dotação, mostrar contratos/processos que continuam vinculados.

## 4.10 `/fornecedores`

Arquivo: `src/routes/_authenticated.fornecedores.tsx`.

A tela atual guarda empresa e preposto. Evoluir para cadastro de fornecedor com:
- Razão social/nome.
- CNPJ normalizado, quando houver.
- Nome fantasia.
- Contatos permitidos.
- Um ou mais prepostos.
- Situação/ativo.
- Origem e histórico.
- Vínculos com contratos/processos.

Não criar cadastro redundante de empresa em toda importação. CNPJ deve ter unicidade conforme regras e dados legados, com tratamento de registros sem CNPJ.

## 4.11 `/fiscais` e `/gestores`

As rotas usam catálogo M2A (`m2a_servidores`, `m2a_unidades_gestoras`, `m2a_servidor_unidade`). Manter distinção entre espelho do portal e ator de contrato. Exibir última sincronização do catálogo, unidade vinculada e cargo/capacidade. Não permitir alterar catálogo remoto diretamente se a função real for somente consulta.

## 4.12 `/perfil`

Arquivo: `src/features/perfil/` e `src/routes/_authenticated.perfil.tsx`.

- Manter edição de dados próprios.
- Não permitir autoalteração de e-mail/ativo/role.
- Mostrar unidades/secretarias vinculadas e unidade principal.
- Permitir visualizar dispositivos confiáveis e revogar individualmente, se a modelagem permitir.
- Deixar claro que alteração de senha é feita por fluxo de recuperação.
- Não expor CPF ou dados de outros usuários.

## 4.13 `/logs` — Auditoria

Arquivo: `src/routes/_authenticated.logs.tsx`.

- Paginação server-side.
- Filtro por período, ação, entidade, usuário e correlation id.
- Detalhe estruturado do evento.
- Mascaramento de dados pessoais/sensíveis.
- Exportação autorizada com registro de auditoria.
- Indicar filtros ativos e total filtrado.
- Não retornar payload JSON integral na célula como string truncada sem estrutura.

## 4.14 `/login` e `/reset-password`

Arquivos: `src/routes/login.tsx`, `src/routes/reset-password.tsx`, `src/hooks/useAuth.tsx`.

- Preservar o fluxo sem auto-cadastro se esse for o modelo institucional.
- Mensagens de erro não devem revelar existência de conta.
- Validar redirects para domínios/paths permitidos.
- Testar recovery em URL real de produção/homologação.
- Evitar duplicidade de restauração de sessão com Trusted Device.
- Considerar MFA para papéis privilegiados.
- Manter usuário informado quando sessão expira durante importação/envio; permitir salvar estado local seguro ou recuperar job persistido.

---

# 5. Padrões de implementação que o Cursor deve aplicar

## 5.1 Operações de escrita

Para cada mutação importante, documentar:
- Entidade afetada.
- Pré-condições.
- Autorização.
- Validações.
- Transação/atomicidade.
- Idempotência.
- Auditoria.
- Efeito sobre cache.
- Mensagem de sucesso/falha.
- Reversão/compensação.

Componente React não deve fazer duas ou mais gravações relacionadas em sequência se elas precisarem ser atômicas. Criar RPC com `SECURITY INVOKER` ou serviço server-side conforme necessidade, preferindo `SECURITY INVOKER` quando RLS deve continuar se aplicando. Se for `SECURITY DEFINER`, justificar, restringir EXECUTE e fixar `search_path` seguro.

## 5.2 Queries

- Uma query deve ter chave estável e tipada.
- Definir o escopo por usuário quando dado é pessoal.
- Usar abort/cancelamento em busca e filtro.
- Aplicar `deleted_at IS NULL` em listagens de processos/contratos quando for esperado.
- Usar ordenação estável.
- Usar `select` explícito de campos.
- Não converter erro em array vazio sem comunicar falha.
- Evitar `any`; quando o tipo é incerto, validar entrada e tipar resultado.

## 5.3 Datas e números

- Datas administrativas sem horário devem ser tratadas como `date`, não como instante UTC.
- Usar helpers do projeto (`formatDateBR`, `formatDateTimeBR`) e testar timezone `America/Fortaleza`.
- Não usar `new Date("YYYY-MM-DD")` para data civil sem ajuste apropriado.
- Valores monetários devem usar `numeric` no banco e parse/format decimal consistente; não calcular em float binário sem controle.
- Quantidade e conversão de unidade devem ser validadas com escala/precisão apropriada.

## 5.4 Erros

Criar taxonomia de erros segura:
- `VALIDATION_ERROR`
- `AUTH_REQUIRED`
- `FORBIDDEN`
- `NOT_FOUND`
- `CONFLICT`
- `RATE_LIMITED`
- `UPSTREAM_UNAVAILABLE`
- `UPSTREAM_REJECTED`
- `PARTIAL_SUCCESS`
- `TIMEOUT`
- `INTERNAL_ERROR`

A UI exibe mensagem amigável; log interno mantém código, correlation id e detalhe sanitizado. Nunca devolver stack trace, HTML completo, credenciais ou SQL para usuário final.

## 5.5 Feedback

- `notify.success` para confirmação simples.
- `notify.warning` para ressalva que não bloqueia.
- `notify.error` para falha real.
- Diálogo quando há confirmação ou alteração irreversível.
- Job persistente quando operação passa de poucos segundos ou atravessa serviços.
- Central de notificações para evento que pode exigir ação posterior.

Não exibir toast a cada passo de um lote longo. Mostrar progresso no painel de operação e resumo final.

---

# 6. Matriz de testes de regressão

Os testes abaixo devem formar a referência para a evolução contínua. O Cursor pode dividir a criação em etapas, mas não pode considerar o sistema protegido somente por build.

## 6.1 Segurança

| Caso | Usuário/entrada | Resultado esperado |
|---|---|---|
| Worker sem assinatura | Request a qualquer rota privada | `401`; handler não executado |
| HMAC inválido | Assinatura alterada | `401` |
| HMAC com path alterado | Assinatura válida para path A, enviada para B | `401` |
| HMAC com método alterado | Assinatura válida para POST, enviada como GET | `401` |
| Replay | Mesmo nonce duas vezes | Segunda chamada rejeitada |
| Timestamp expirado | Timestamp fora da janela | Rejeitada |
| Proxy path desconhecido | Operação não cadastrada | `400/403`; worker não recebe |
| SSRF loopback | URL para `127.0.0.1` | Rejeitada antes do fetch |
| SSRF IPv6 | URL para `::1`/link-local | Rejeitada |
| SSRF redirect | Host permitido redireciona para rede interna | Redirect rejeitado |
| RLS consulta | Perfil consulta tenta UPDATE | Negado |
| RLS anon | Sem JWT consulta tabelas | Negado |
| Audit spoof | Usuário A envia `actor_id` B | Negado/autor definido no servidor |
| Storage cross-scope | Usuário A acessa arquivo do escopo B | Negado |
| Secret scan | Build/repo contém segredo de teste sentinela | CI falha |
| Manifesto proibido | XLSX/CSV/arquivo operacional fora allowlist | Build/teste falha |

## 6.2 Auth e permissões

| Caso | Ação | Resultado esperado |
|---|---|---|
| Login válido | Credenciais válidas | Sessão e papéis do mesmo usuário |
| Login inválido | Senha errada | Mensagem genérica e sem enumeração |
| Troca de usuário | Logout/login em outro usuário | Cache anterior limpo |
| TOKEN_REFRESHED | Renovar sessão | Não perder dados válidos nem usar papéis velhos |
| Role query falha | Banco indisponível | Estado de erro explícito, não role vazia silenciosa |
| Usuário inativo | Tentar acessar | Bloqueio server-side conforme política |
| Trusted token vencido | Restaurar | Token limpo e login normal disponível |
| Trusted token repetido | Validar duas vezes | Segunda validação rejeitada |
| Admin route | Consulta tenta URL diretamente | Acesso negado no guard e no backend |

## 6.3 Processos e IRP

| Caso | Resultado esperado |
|---|---|
| Upload XLSX inválido | Mensagem com motivo e sem job de geração |
| XLSX > limite | Rejeitado antes de consumo excessivo de memória |
| Import duplicada | Detectada por checksum/job e sem duplicar processo |
| Mapeamento alterado | Job antigo continua com snapshot do mapa original |
| Linha sem unidade | Exibida como erro/aviso na revisão |
| SRP criado e conexão cai | Job persiste; reconciliação antes de repetir |
| Consolidação falha | Resultado parcial por unidade/secretaria |
| Sync repetida | Sem duplicar atas/itens/contratos |
| Soft delete | Registros saem da lista sem perder filhos/histórico |
| Restore | Só papel autorizado restaura e gera evento |

## 6.4 Contratos

| Caso | Resultado esperado |
|---|---|
| Cadastro manual | Contrato e atores gravados conforme regra transacional |
| Numeração concorrente | Dois cadastros não recebem o mesmo número |
| Importação autorizada duas vezes | Segunda execução retorna job já concluído/impede duplicidade |
| Dotação múltipla | Payload usa dotação correta por item |
| Fiscal diferente por dotação | Envio usa o fiscal da dotação escolhida |
| Preposto atualizado | Contrato histórico preserva snapshot anterior |
| Lote falha após update parcial | Estado consistente ou job registra cada sucesso/falha com recuperação |
| Contrato com ID M2A | Ação atualiza dados existentes, sem recriar |
| Contrato sem ID M2A | Ação inicia envio completo com pré-validação |
| Operação M2A parcial | IDs/documentos de etapas concluídas são preservados |
| Cancelamento | Não comunicar rollback se o portal já recebeu etapa |
| Reenvio | Consulta estado remoto e não duplica contrato |
| Download múltiplo | ZIP com resumo de documentos e erros reais |

## 6.5 Acompanhamento

| Caso | Resultado esperado |
|---|---|
| Criar demanda | Evento de criação com autor |
| Arrastar cartão | Mesmo use case de mover etapa por menu/teclado |
| Identificador obrigatório ausente | Movimento bloqueado com indicação do campo |
| Conflito atualizado por outro usuário | UI informa conflito sem sobrescrever |
| Documento alterado | Evento de histórico apropriado |
| Fase alterada | Evento de histórico apropriado |
| Contrato associado | Histórico mostra vínculo |
| Anexo sem permissão | Storage nega acesso |
| Reordenação repetida | Posição permanece única/ordenável |
| Filtro/lista/kanban | Resultado e contagem consistentes |

## 6.6 Exportação e restauração

| Caso | Resultado esperado |
|---|---|
| Tabela ausente no backup | Backup marcado incompleto |
| Bucket com 1001 objetos | Os 1001 objetos são inventariados |
| Arquivo maior que limite | Erro claro, sem memória ilimitada |
| Backup sem `irp-files` | Exclusão explicitamente registrada e justificada |
| Restore com anon key | Falha antes de qualquer escrita |
| Restore com coluna ausente | Falha ou modo compatibilidade explicitamente habilitado |
| Restore com reset não confirmado | Nada é apagado |
| Restore isolado | Contagens, FKs e arquivos verificados |
| Cron | Horário do código, UI e metadata coincide |

---

# 7. Arquitetura-alvo simplificada

O desenho abaixo mostra as responsabilidades recomendadas. Não exige mudar stack.

```mermaid
flowchart LR
  U[Usuário] --> FE[React SPA]
  FE --> AUTH[Supabase Auth]
  FE --> API[Supabase PostgREST / RPC]
  FE --> EDGE[Edge Functions]
  API --> DB[(PostgreSQL + RLS)]
  API --> ST[(Storage privado)]
  EDGE --> JOBS[(Jobs persistentes)]
  EDGE --> PROXY[Proxy de operações autorizadas]
  PROXY --> WORKER[Fastify Worker autenticado]
  WORKER --> M2A[Portal M2A]
  WORKER --> JOBS
  JOBS --> FE
  DB --> AUDIT[Eventos de auditoria]
  WORKER --> AUDIT
```

## 7.1 Responsabilidade por camada

| Camada | Deve fazer | Não deve fazer |
|---|---|---|
| React/Pages | Apresentação, validação de formulário, navegação e feedback | Ser autoridade de permissão ou manter operação crítica viva |
| Hooks | Coordenar estado e cache do front | Implementar acesso privilegiado ou segredo |
| Services | Comunicar com Supabase/Edge/worker por contratos definidos | Conhecer detalhes de apresentação |
| RPC/Edge | Validar operação, autorização, consistência e criação de job | Expor service role ou endpoint genérico sem allowlist |
| PostgreSQL/RLS | Garantir integridade, constraints, autorização e transação | Depender de botão escondido |
| Worker | Executar integração M2A e persistir etapa/resultado | Aceitar URL/path arbitrário ou depender da aba do usuário |
| Auditoria | Registrar evento seguro e confiável | Aceitar autor/payload arbitrário do navegador |
| Storage | Armazenar arquivos com política e expiração | Permitir acesso por path conhecido sem checagem |

## 7.2 Contrato de uma operação externa

Toda operação M2A deve ter:
- `operation_id` persistente.
- `idempotency_key`.
- `requested_by`.
- `entity_type`/`entity_id`.
- `operation_type`.
- `payload_version`.
- estado atual.
- etapa atual.
- tentativas.
- timestamps/heartbeat.
- resultado remoto.
- warnings.
- erros bloqueantes.
- documentos/IDs produzidos.
- correlation id.

A UI recebe um identificador e consulta estado. Não considera o recebimento de SSE como prova de persistência.

---

# 8. Divisão recomendada em PRs

Para evitar uma alteração gigantesca e de difícil revisão, dividir as entregas em pull requests pequenos. A ordem pode ser ajustada após os testes, mas dependências de segurança não podem ser invertidas.

| PR | Conteúdo | Deve depender de |
|---|---|---|
| PR-01 | Fix worker auth scope + testes Fastify | Nenhum |
| PR-02 | HMAC v1 com path/method/nonce/replay + testes Edge/worker | PR-01 |
| PR-03 | SSRF allowlist + schemas/limits de download | PR-01/02 |
| PR-04 | Proxy allowlist e autorização por operação | PR-02 |
| PR-05 | Bind seguro e runbook real do worker | Confirmação da topologia |
| PR-06 | Auditoria protegida e logging confiável | Matriz RLS inicial |
| PR-07 | Projeto Supabase target guard + runbooks | Confirmação do project ref |
| PR-08 | Backup inventory, Storage pagination, integridade | PR-07 |
| PR-09 | Importador sem fallback anon/reset automático | PR-08 |
| PR-10 | Testes, typecheck, lint e CI | Pode começar em paralelo, mas deploy depende de PR-01 a 09 conforme escopo |
| PR-11 | Jobs persistentes M2A e reconciliação | PR-01 a 04, PR-06 |
| PR-12 | Dicionário de status + compatibilidade | PR-11 |
| PR-13 | Diagnóstico de secretarias/dotações e relatório de migração | PR-10 |
| PR-14 | Modelo expand-and-contract de unidades/dotações | PR-13 |
| PR-15 | Prepostos/atores/transações | PR-10, PR-13/14 conforme dependência |
| PR-16 | Command Palette e busca global | PR-10 |
| PR-17 | Componentes de tabela/formulário/Design System | PR-10 |
| PR-18 | Refatoração de contratos em módulos | PR-17 e testes de fluxo |
| PR-19 | Refatoração de processos/IRP/acompanhamento | PR-10, PR-17 |
| PR-20 | Catálogo de itens e matching revisado por usuário | PR-13/14, PR-10 |
| PR-21 | Notificações persistentes/central | PR-11, PR-06 |
| PR-22 | Performance, bundle, queries e dashboards técnicos | Base estabilizada |

Um PR pode conter mais de uma tarefa se forem inseparáveis, mas não misturar migração de banco, refatoração visual e mudanças de segurança sem necessidade.

---

# 9. Métricas de sucesso

Definir baseline antes de otimizar. Não inventar meta numérica sem observar volume real. Registrar medida inicial e alvo aprovado.

| Métrica | Como medir | Por que importa |
|---|---|---|
| Tamanho JS inicial | Bundle analyzer, gzip/brotli | Evita download de exportadores e planilhas em todas as páginas |
| LCP/INP/CLS | Web Vitals | Qualidade percebida e interação |
| Tempo de abertura da lista | Medição em rede/equipamento representativo | Produtividade diária |
| P95 das consultas | Logs/observabilidade e EXPLAIN | Identificar gargalos reais |
| Erros de formulário | Telemetria sanitizada por tipo | Detectar campos/confusões recorrentes |
| Falha de integração | Percentual por operação e etapa | Confiabilidade M2A |
| Tempo de operação M2A | Mediana/P95 por processo/contrato/download | Planejamento e UX de operações longas |
| Jobs sem heartbeat | Consulta de jobs | Detectar operação parada |
| Reenvios duplicados | Contagem de idempotency collisions/duplicidade remota | Integridade no portal |
| Backup íntegro | Percentual de tabelas/arquivos e restore test | Recuperação real |
| RLS denial tests | Resultado automatizado por papel | Garantia de autorização |
| Cobertura de fluxos críticos | Testes ponta a ponta por fluxo | Prevenção de regressão |
| Eventos auditáveis | Percentual das operações críticas | Rastreabilidade |

---

# 10. Instrução inicial pronta para colar no Cursor

O Cursor deve receber primeiro o prompt abaixo e executar apenas a etapa que for autorizada. Este relatório é a fonte de escopo; não é autorização para publicar ou alterar produção.

```text
Você está trabalhando no repositório sistemasathos/planeja-ia.
Leia integralmente o arquivo RELATORIO_AUDITORIA_PLANEJA_PLANO_ULTRADETALHADO_CURSOR.md antes de alterar qualquer código.

OBJETIVO
Corrigir fragilidades reais do Planeja de forma incremental, preservando os fluxos existentes. O relatório contém evidências, arquivos, prioridades, critérios de aceite e ordem recomendada.

REGRAS INEGOCIÁVEIS
1. Não reescreva o projeto e não troque o stack.
2. Não execute comandos remotos Supabase, deploy, importação, reset ou alteração no banco de produção.
3. Não altere migrations antigas; crie migrations novas e aditivas.
4. Não apague dados, não limpe tabelas nem remova campos sem plano de compatibilidade e autorização.
5. Não coloque secrets no front-end, VITE_*, logs ou repositório.
6. Não considere UI escondida como autorização.
7. Não altere contrato JSON front/Edge/worker sem atualizar os três lados e adicionar teste de contrato.
8. Não faça commit/push/merge/deploy sem pedido explícito.
9. Não modifique comportamento operacional que já existe sem listar impactos e criar testes de regressão.
10. Não invente configuração de produção. A referência `supabase/config.toml` diverge da referência de produção descrita no relatório; trate como bloqueio até confirmação humana.

MÉTODO
Antes de cada correção:
- Leia arquivos e importadores/consumidores.
- Procure referências do símbolo/endpoint/status/tabela.
- Descreva comportamento atual, risco e mudança proposta.
- Crie testes negativos e positivos.
- Implemente o menor patch coerente.
- Execute lint, typecheck, testes e build disponíveis.
- Informe arquivos alterados, testes executados e limitações.

PRIMEIRA TAREFA AUTORIZADA
Comece pela Fase 0 e Fase 1 do relatório, mas execute em subetapas pequenas. Primeiro faça somente diagnóstico de ambiente/inventário e análise de `vps-worker/src/server.js`, `vps-worker/src/auth.js`, `supabase/functions/m2a-proxy/index.ts` e `vps-worker/src/routes/documentos.js`. Não altere ainda o worker nem a Edge Function até apresentar:
1. árvore de plugins e escopo real esperado;
2. lista completa de endpoints privados e públicos;
3. desenho da nova autenticação;
4. contrato HMAC v1 proposto;
5. allowlist de operações e URLs;
6. testes que serão adicionados;
7. risco de deploy coordenado do proxy e worker;
8. plano de rollback.

Depois da análise, implemente primeiro o teste automatizado que demonstra que as rotas privadas atualmente podem escapar do hook (se confirmado pelo Fastify em teste). Em seguida corrija o escopo e prove que todos os endpoints privados retornam 401 sem assinatura. Não use o endpoint real de produção para teste destrutivo.

Ao terminar, apresente um relatório de implementação: problema, causa raiz, arquivos alterados, testes, resultados, compatibilidade, passos pendentes de configuração manual e itens que não foram executados. Pare antes de deploy.
```

---

# 11. Prompts de execução por fase

Estes prompts podem ser usados em conversas separadas do Cursor para manter escopo limitado.

## Prompt A — Worker e HMAC

```text
Implemente apenas F-001, F-002, F-003, F-004 e F-005 do relatório.
Leia o worker e a Edge Function completos antes de alterar. Mapeie todos os endpoints e seus métodos. Corrija o escopo Fastify para que toda rota privada seja autenticada; deixe público somente o health mínimo. Implemente assinatura HMAC v1 vinculada a timestamp, nonce, método, path/query canônico, content-type e hash do corpo bruto. Implemente anti-replay com armazenamento atômico e idempotência para operações de criação. Restrinja o proxy a operações explícitas e bloqueie SSRF/redirect/DNS rebinding. Defina bind seguro. Crie testes unitários e de integração para cada condição positiva e negativa. Não altere schema do negócio, não deploye, não edite secrets e não faça commit. Apresente um plano de migração Edge/worker com rollback e aguarde antes de qualquer configuração de produção.
```

## Prompt B — Auditoria, RLS e Storage

```text
Implemente apenas F-008, F-009, F-010 e F-011. Faça inventário de todas as 84 migrations em ordem e produza matriz de grants/policies por tabela, view, RPC e bucket. Diferencie leitura compartilhada intencional de acesso excessivo. Não mude policies até propor a matriz por role e escopo, com os impactos para admin, gestor, operador e consulta. Corrija a possibilidade de fabricar audit_logs, adicione testes RLS e de Storage, proteja signed URLs e não exponha CPF/token. Crie migrations novas e aditivas. Não execute em produção. Faça relatório de tabelas/policies alteradas e de qualquer exceção aprovada.
```

## Prompt C — Backup e restauração

```text
Implemente F-012 a F-018. Faça inventário de todas as tabelas operacionais e buckets e compare com TABLE_GROUPS, RESTORE_ORDER, PRIORITY_ORDER, GROUP_FILES e o importador. Elimine fallback de publishable/anon key em restauração efetiva. Desative qualquer reset por padrão. Não descarte colunas ausentes silenciosamente. Corrija paginação de Storage, conteúdo binário, retenção, checksum e relatório de backup incompleto. Faça um restore de teste apenas em projeto local ou homologação identificado; não use produção. Atualize horário/copy de cron a partir de uma única configuração. Não alterar dados reais nem publicar.
```

## Prompt D — Testes e CI

```text
Implemente F-040 e prepare F-041. Adicione typecheck, testes unitários, testes de integração, Playwright de fumaça e testes de worker ao pipeline. Comece com fluxos críticos existentes e não desabilite regras de lint globalmente. Corrija os erros necessários sem usar `any` como solução padrão. Separe workflow de validação e deploy. Não publicar até o pipeline passar. Liste cobertura por fluxo e limitações.
```

## Prompt E — Dados e integrações

```text
Implemente diagnóstico e plano expand-and-contract para F-022 a F-030. Não altere tabela de produção diretamente. Gere relatórios read-only de status existentes, secretarias/dotações, pessoas/atores/prepostos e itens. Proponha migrações aditivas, backfill idempotente, validação e rollback. Preserve snapshots históricos. Padronize estados e ações de envio. Só implemente catálogo de itens com correspondência sugerida e revisão humana; não faça merge automático por semelhança textual. Apresente dados não mapeáveis antes de migrar.
```

## Prompt F — UX, busca e modularização

```text
Depois que segurança e testes estiverem estabilizados, implemente F-031 a F-039 e a Fase 7 a 9. Comece por contratos, a maior rota operacional. Extraia componentes/hooks/serviços sem alterar os resultados. Padronize tabelas, filtros, status, formulários, feedback e navegação. Amplie Command Palette com busca global segura e navegação para o registro exato. Corrija paginação e filtro PostgREST. Unifique tokens visuais preservando o Kanban e acessibilidade por teclado. Não faça redesign de todas as telas de uma vez: entregar módulo por módulo com screenshots antes/depois e testes de regressão.
```

---

# 12. Condições de encerramento do projeto de correção

Não considerar o Planeja “revisado” apenas porque os arquivos foram reorganizados ou o build passou. O projeto pode ser considerado pronto para uma nova rodada de funcionalidades quando:

1. Worker privado protegido por autenticação e HMAC v1 anti-replay.
2. Proxy sem path arbitrário e com autorização por operação.
3. Download externo sem SSRF.
4. Rede do worker restrita e health real.
5. Auditoria não pode ser falsificada pelo cliente e cobre operações críticas.
6. Matriz RLS/Storage aprovada e testada por papel.
7. Configuração Supabase de cada ambiente é inequívoca.
8. Backup inclui as tabelas/arquivos definidos, aponta exclusões e tem restore testado.
9. Importador não usa chave pública e não apaga dados por padrão.
10. CI executa lint, typecheck, testes e build.
11. Jobs M2A persistem, reconciliam e não duplicam operações.
12. Estados de integração possuem transições consistentes.
13. Dotações e unidades administrativas têm vínculos sem ambiguidade.
14. Pessoas/prepostos/atores têm fonte principal e snapshot histórico.
15. Busca global, tabelas e formulários seguem padrões compartilhados.
16. Usuário entende ação, status, erro e próxima etapa sem conhecer termos internos.
17. Métricas de desempenho e confiabilidade têm baseline e acompanhamento.
18. Documentação e inventário de arquitetura refletem o código implantado.

---

# 13. Limitações e verificações humanas pendentes

Esta auditoria foi feita com leitura do repositório GitHub na branch/commit indicados. Ela não comprova diretamente a configuração viva do Supabase, Cloudflare, GitHub Pages ou do computador que executa o worker.

Precisam de confirmação humana/operacional:

- Qual project ref é efetivamente produção e o que representa o `project_id` divergente.
- Se o worker em produção já recebeu arquivos mais recentes que o commit examinado.
- Se o serviço real está em Windows atrás de Cloudflare Tunnel ou em VPS Linux; a documentação não está uniforme.
- Se os endpoints privados atualmente respondem sem HMAC. A estrutura Fastify sugere o risco; teste em homologação deve confirmar a resposta.
- Se o workbook `CONTRATO GENEROS - BOM JESUS 2.xlsx` contém dados públicos, sintéticos ou restritos.
- Se todos os usuários autenticados devem consultar dados operacionais de todas as secretarias ou se existe escopo por unidade.
- Se `irp-files` deve fazer parte do backup integral e da política de retenção.
- Se os dois RPCs de cron (`ensure_daily_backup_cron` e `setup_daily_backup_cron`) coexistem e têm a mesma configuração.
- Semântica histórica real dos status `sucesso` e `enviado`.
- Compatibilidade do portal M2A com retries, idempotência, concorrência e reconciliação.
- Volume real de registros, arquivos, usuários simultâneos e tamanho médio de exportações.

**Não usar esta auditoria estática como certificado de segurança.** A correção deve ser acompanhada de testes em ambiente isolado, validação de configuração e, para os pontos críticos, pentest/revisão independente.

---

# 14. Referências técnicas

## Código do Planeja (commit auditado)

- Repositório: https://github.com/sistemasathos/planeja-ia/tree/5acdf9243a389d25072414b11abf4def0609c740
- Worker server: https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/vps-worker/src/server.js
- Worker auth: https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/vps-worker/src/auth.js
- Worker config: https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/vps-worker/src/config.js
- Worker documentos: https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/vps-worker/src/routes/documentos.js
- Edge M2A proxy: https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/supabase/functions/m2a-proxy/index.ts
- Edge system export: https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/supabase/functions/system-export/index.ts
- Edge trusted device: https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/supabase/functions/trusted-device/index.ts
- Vite config: https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/vite.config.ts
- Config Supabase: https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/supabase/config.toml
- Contratos route: https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/src/routes/_authenticated.contratos.tsx
- Contratos bulk: https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/src/features/contratos/useLoteContratos.ts
- Command Palette: https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/src/components/layout/CommandPalette.tsx
- Audit helper: https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/src/lib/audit.ts
- Audit migration base: https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/supabase/migrations/20260526180907_d104e10e-6e42-4290-8d0d-6668c9c2e668.sql
- Operational RLS hardening: https://github.com/sistemasathos/planeja-ia/blob/5acdf9243a389d25072414b11abf4def0609c740/supabase/migrations/20260601000200_harden_operational_rls.sql

## Documentação oficial

- Fastify Plugins: https://fastify.dev/docs/latest/Reference/Plugins/
- Fastify Encapsulation: https://fastify.dev/docs/latest/Reference/Encapsulation/
- Supabase Storage Access Control: https://supabase.com/docs/guides/storage/security/access-control
- Supabase CLI config/db push: https://supabase.com/docs/reference/cli/supabase-config
- Supabase config as code: https://supabase.com/docs/guides/local-development/config-as-code
- OWASP SSRF Prevention Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html

---

**Fim do relatório.**
