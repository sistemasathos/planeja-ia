# ANEXO 15 — Plano sequencial de execução para Claude/Cursor

**Projeto:** Planeja IA  
**Repositório auditado:** `sistemasathos/planeja-ia`  
**Base da auditoria:** branch `main`, commit `5acdf9243a389d25072414b11abf4def0609c740`, em 03/12/2026  
**Finalidade deste anexo:** converter o diagnóstico do relatório principal em uma fila executável, com tarefas pequenas, dependências explícitas, critérios de conclusão e bloqueios.  
**Estado inicial de todas as tarefas:** `PENDENTE`. Nenhuma correção descrita abaixo deve ser considerada realizada até que o código seja alterado, os testes sejam executados e as evidências sejam apresentadas.

---

## 15.1 Como usar este plano sem sobrecarregar o Claude

O relatório principal contém o diagnóstico amplo. Este anexo é a ordem operacional. **Não peça ao Claude para executar o relatório inteiro, uma fase inteira ou várias tarefas de uma vez.** Envie somente o prompt da tarefa atual. A tarefa seguinte só começa depois que a anterior cumprir seus critérios de aceite.

**Precedência:** as fases da seção 3 e os prompts A–F da seção 11 do relatório principal são referências de escopo, não comandos para execução em lote. Para executar, use exclusivamente a fila `SEQ-00` a `SEQ-31` deste anexo. Não executar uma fase inteira nem um prompt A–F de uma só vez. Como o relatório principal tem algumas referências cruzadas/identificadores repetidos, os códigos `SEQ-XX` e os caminhos dos arquivos são a referência operacional.

### Regra de execução obrigatória

1. Trabalhar em uma branch de correção, nunca diretamente em `main`.
2. Executar somente uma tarefa `SEQ-XX` por rodada.
3. Não antecipar tarefas futuras “aproveitando” que um arquivo já está aberto.
4. Não reescrever páginas, trocar bibliotecas, alterar schema ou mudar regras de negócio fora do escopo da tarefa atual.
5. Antes de editar, conferir o estado atual do repositório e reler os arquivos e consumidores citados.
6. Não inferir que uma correção foi concluída porque o código parece correto. Executar os testes previstos.
7. Não marcar uma tarefa como concluída se algum teste obrigatório não foi executado, falhou ou depende de um ambiente ainda não validado.
8. Quando faltar uma decisão do responsável, parar naquele ponto, apresentar as opções e não escolher uma regra de negócio por conta própria.
9. Não executar `supabase db push`, migração remota, importação, restauração, deploy, rotação de secret ou mudança de configuração em produção sem autorização humana expressa.
10. Não alterar nem apagar dados reais para facilitar testes. Usar ambiente local ou homologação identificada.
11. Não adicionar dados pessoais, credenciais, tokens, cookies, URLs assinadas ou payloads sensíveis aos testes, logs, prints ou documentação.
12. Ao terminar, apresentar o relatório de conclusão padronizado indicado na seção 15.4 e aguardar a próxima instrução.

### O que significa “concluído”

Uma tarefa só pode receber o estado `CONCLUÍDA` quando todos os itens aplicáveis forem verdadeiros:

- A implementação está presente no diff da branch atual.
- O comportamento anterior relevante foi mapeado e preservado ou a mudança foi explicitamente autorizada.
- Os testes novos e os testes de regressão pertinentes foram executados.
- `lint`, `typecheck` e `build` passaram, quando aplicáveis ao repositório afetado.
- A documentação e os tipos foram atualizados, quando a tarefa alterar contrato, rota, tabela, policy, RPC, endpoint ou configuração.
- Não há erro conhecido omitido do relatório.
- Não houve deploy ou alteração de produção não autorizada.

Use os estados `PENDENTE`, `EM EXECUÇÃO`, `BLOQUEADA`, `CONCLUÍDA` e `CONCLUÍDA COM RESSALVA`. `CONCLUÍDA COM RESSALVA` não libera a tarefa dependente quando a ressalva afeta segurança, dados, contratos ou funcionamento.

---

## 15.2 Ordem geral e dependências

| Ordem | Tarefa | Resultado obrigatório | Depende de |
|---:|---|---|---|
| 00 | SEQ-00 | Baseline, branch e estado do repositório registrados | Nenhuma |
| 01 | SEQ-01 | Ambientes e projeto Supabase identificados sem ambiguidade | SEQ-00 |
| 02 | SEQ-02 | Testes mínimos e comandos de validação preparados | SEQ-00 |
| 03 | SEQ-03 | Manifesto do Vite restrito a arquivos explicitamente permitidos | SEQ-00 |
| 04 | SEQ-04 | Todas as rotas privadas do worker protegidas por autenticação | SEQ-02 |
| 05 | SEQ-05 | Protocolo HMAC v1 validado nos dois lados | SEQ-04 |
| 06 | SEQ-06 | Requisições repetidas bloqueadas e operações idempotentes | SEQ-05 |
| 07 | SEQ-07 | Proxy M2A limitado a endpoints, métodos e payloads autorizados | SEQ-05 |
| 08 | SEQ-08 | SSRF bloqueado no download e em qualquer busca externa do worker | SEQ-02 |
| 09 | SEQ-09 | Rede, health check e status M2A representam estados reais | SEQ-04 a SEQ-08 |
| 10 | SEQ-10 | Auditoria não pode ser fabricada pelo cliente | SEQ-02 |
| 11 | SEQ-11 | Inventário de RLS, grants, RPCs e Storage concluído | SEQ-00 |
| 12 | SEQ-12 | Matriz de permissões aprovada e aplicada em migrations novas | SEQ-11 |
| 13 | SEQ-13 | Buckets e arquivos protegidos por escopo | SEQ-11, SEQ-12 |
| 14 | SEQ-14 | Auth, trusted device, perfil e papéis coerentes | SEQ-11, SEQ-12 |
| 14A | SEQ-14A | Gestão administrativa de usuários definida e, se aprovada, implementada | SEQ-12, SEQ-14 |
| 15 | SEQ-15 | Inventário de backup/restauração fechado | SEQ-01, SEQ-11 |
| 16 | SEQ-16 | Exportação inclui todos os dados definidos e reporta incompletude | SEQ-15 |
| 17 | SEQ-17 | Importação/restauração sem fallback público ou limpeza destrutiva | SEQ-15, SEQ-16 |
| 18 | SEQ-18 | Restore comprovado em ambiente isolado | SEQ-16, SEQ-17 |
| 19 | SEQ-19 | Diagnósticos read-only de dotações, atores, itens e status produzidos | SEQ-02 |
| 19A | SEQ-19A | Modelo de domínio para unidades, dotações, pessoas e itens aprovado | SEQ-19 |
| 19B | SEQ-19B | Unidades/dotações separadas em modelo aditivo e dados reconciliados | SEQ-19A |
| 19C | SEQ-19C | Pessoas/atores normalizados sem apagar snapshots históricos | SEQ-19A, SEQ-19B |
| 19D | SEQ-19D | Catálogo de referência de itens especificado e integrado sem equivalência automática | SEQ-19A, SEQ-19B |
| 20 | SEQ-20 | Modelo de estados M2A e transições especificado e aprovado | SEQ-19 a SEQ-19D |
| 21 | SEQ-21 | Escritas relacionadas e operações em lote com consistência transacional | SEQ-20 |
| 22 | SEQ-22 | Jobs M2A persistentes e recuperáveis implementados | SEQ-05, SEQ-06, SEQ-20, SEQ-21 |
| 22A | SEQ-22A | Provider React Query duplicado removido com regressão verificada | SEQ-02, SEQ-22 |
| 23 | SEQ-23 | Rota de contratos modularizada sem alteração funcional | SEQ-02, SEQ-21, SEQ-22A |
| 24 | SEQ-24 | Processos e detalhes modularizados sem alteração funcional | SEQ-23 |
| 25 | SEQ-25 | Fluxos de IRP/importação e acompanhamento simplificados e testados | SEQ-21, SEQ-22 |
| 26 | SEQ-26 | Tokens e primitivas visuais compartilhados definidos | SEQ-23 |
| 27 | SEQ-27 | Páginas redesenhadas por jornada, uma por vez | SEQ-26 |
| 28 | SEQ-28 | Busca global, filtros, tabelas e paginação padronizados | SEQ-23, SEQ-24, SEQ-26 |
| 29 | SEQ-29 | Notificações e feedback de operações padronizados | SEQ-22, SEQ-26 |
| 30 | SEQ-30 | Performance medida e gargalos corrigidos por evidência | SEQ-23 a SEQ-29 |
| 31 | SEQ-31 | Documentação, runbooks e inventário final sincronizados | Todas as anteriores |

**Não reordenar por preferência estética.** Em particular, não iniciar redesign geral, refatoração extensa ou nova funcionalidade antes da contenção de segurança e da rede de testes.

---

# 15.3 Tarefas de execução

## SEQ-00 — Congelar o ponto de partida e preparar branch

**Objetivo:** garantir que o Claude não trabalhe sobre alterações locais desconhecidas nem misture correções com trabalho anterior.

**Arquivos/áreas:** Git, `package.json`, `vps-worker/package.json`, `docs/architecture/`.

**Instruções:**
1. Mostrar `git status`, branch, commit atual e diferença em relação a `origin/main`.
2. Confirmar se o código atual ainda corresponde ao commit auditado ou listar commits posteriores.
3. Identificar o gerenciador de pacotes correto em cada parte: Bun no front e npm no worker, respeitando os lockfiles existentes.
4. Criar branch de trabalho a partir do estado aprovado pelo responsável. Não apagar alterações locais.
5. Registrar comandos de instalação e validação que realmente existem. Não inventar `test`, `typecheck` ou `check` antes de configurá-los.
6. Registrar baseline de lint, build e testes existentes, sem tentar corrigir falhas nesta tarefa.

**Não fazer:** editar funcionalidades, migrations, configurações de produção ou lockfiles sem necessidade.

**Testes/validação:** `git status`, `git log -1`, instalação congelada se segura, `bun run lint`, `bun run build` e os scripts existentes. Registrar falhas preexistentes exatamente.

**Aceite:** branch identificada; estado inicial salvo; baseline de comandos e falhas preexistentes documentado.

**Bloqueio:** se houver alterações locais não compreendidas ou diferença não revisada em relação ao commit, parar e pedir decisão.

---

## SEQ-01 — Confirmar a topologia real e a referência Supabase

**Objetivo:** eliminar a ambiguidade entre a referência presente em `supabase/config.toml`, a referência informada como produção, o ambiente de homologação e a máquina que executa o worker.

**Arquivos/áreas:** `supabase/config.toml`, `.env.example`, `vps-worker/.env.example`, `docs/architecture/deploy.md`, `.github/workflows/`.

**Instruções:**
1. Listar as referências de projeto encontradas no código/documentação, sem exibir secrets.
2. Separar explicitamente `local`, `homologação` e `produção`.
3. Identificar com o responsável se o worker atual roda em Windows com Cloudflare Tunnel, VPS Linux ou outra topologia. A documentação atual não é suficiente para escolher.
4. Identificar os nomes das variáveis, onde são configuradas e quem as consome. Nunca imprimir seus valores.
5. Verificar a origem de cada `project_id`, URL Supabase, URL do worker e domínio do portal.
6. Corrigir apenas documentação e configuração local que tenham sido confirmadas pelo responsável. Não alterar secrets nem fazer link/push da CLI.

**Não fazer:** executar `supabase link`, `supabase db push`, `supabase secrets set`, deploy, rotação de credenciais ou teste que escreva no banco remoto.

**Testes/validação:** revisão do diff e execução de checagens locais sem conectar a produção.

**Aceite:** documento curto de topologia validado pelo responsável; `supabase/config.toml` não é alterado até confirmação explícita do project ref correto.

**Bloqueio:** se o responsável não confirmar qual projeto é produção, marcar `BLOQUEADA`. Não adivinhar pelo nome ou por URL antiga.

---

## SEQ-02 — Criar a rede mínima de testes antes das correções

**Objetivo:** impedir que as primeiras correções de segurança dependam de verificação manual.

**Arquivos/áreas:** `package.json`, `vps-worker/package.json`, configuração de testes, novos arquivos `*.test.*`.

**Instruções:**
1. Verificar se Vitest, Node test runner, Playwright ou outra ferramenta já está instalada. Não adicionar três frameworks concorrentes.
2. Adotar a menor combinação compatível: testes unitários para front/serviços; Node test runner ou Vitest para worker; Playwright somente para fluxos de navegador que realmente exigem DOM.
3. Criar comandos explícitos para `typecheck`, `test` e testes do worker, sem alterar regras de lint globalmente.
4. Criar testes iniciais do HMAC, path/method, autenticação, URL externa, auditoria e export/restore usando mocks/fixtures sem dados reais.
5. Criar workflow de validação separado do deploy em `.github/workflows/`: instalar com lockfile congelado, executar lint, typecheck, testes do front, testes do worker e build. O workflow de deploy só poderá depender da validação aprovada; não adicionar secrets de produção ao job de testes.
6. Criar fixtures sintéticas para usuário, papéis, contrato, processo, item, dotação e resposta M2A.
7. Garantir que testes não importem `.env` real nem atinjam produção.

**Não fazer:** refatorar o código de produção para “facilitar” os testes; criar testes que apenas confirmem mocks sem testar a regra real.

**Testes/validação:** executar a suíte criada e os comandos baseline. Configurar ambiente isolado para testes que exigem Supabase local.

**Aceite:** existe comando repetível, documentado, que executa os testes novos sem credenciais de produção.

**Bloqueio:** dependência que só pode ser testada em produção deve ser documentada como validação humana, nunca simulada como concluída.

---

## SEQ-03 — Impedir que o build exponha arquivos arbitrários do repositório

**Objetivo:** remover a coleta ampla de arquivos feita pelo Vite e impedir que planilhas, backups, dumps, documentos, artefatos ou arquivos não destinados ao navegador entrem no manifesto exportado.

**Arquivos-alvo:** `vite.config.ts`, `src/lib/system-export.ts`, `.gitignore`, `.cursorignore`, `CONTRATO GENEROS - BOM JESUS 2.xlsx` (somente para classificação, sem apagar automaticamente).

**Instruções:**
1. Ler `collectProjectFiles`, `shouldIncludeInProjectExport` e todos os consumidores de `__PROJECT_FILE_MANIFEST__`.
2. Identificar qual é a finalidade legítima do ZIP “Exportar sistema”: código-fonte, migrações, documentos de execução, ou tudo isso. Não assumir que ele precisa copiar todos os arquivos do diretório.
3. Substituir a varredura geral por allowlist explícita de pastas e extensões necessárias ao pacote de código. Preferir lista de inclusões conhecida; não usar lista de exclusões como mecanismo principal.
4. Excluir sempre `.env*` reais, chaves, arquivos de dados, planilhas operacionais, backups, uploads, `database/`, pastas temporárias, artefatos, `node_modules`, caches e arquivos de usuário.
5. Classificar a planilha rastreada na raiz. Não a incluir no manifesto do front. Remoção do repositório exige aprovação do responsável.
6. Adicionar teste que falha quando um arquivo com nome/extensão proibida aparece no manifesto.
7. Adicionar verificação do artefato de build para procurar nomes/fragmentos de arquivos que não deveriam estar no bundle.
8. Se a exportação do projeto precisar incluir arquivos adicionais, estes devem ser enumerados conscientemente e versionados como allowlist.

**Não fazer:** remover arquivo de usuário sem aprovação; substituir o manifesto por outro mecanismo que exponha o mesmo conjunto amplo; inserir dados reais no teste.

**Testes/validação:** `bun run build`; teste do manifesto; inspecionar `dist/` e provar que XLSX/backup/.env não estão embutidos.

**Aceite:** manifesto contém somente arquivos permitidos e teste negativo impede regressão.

---

## SEQ-04 — Corrigir o escopo de autenticação do Fastify

**Objetivo:** garantir que toda rota operacional do worker passe pelo hook de autenticação. O código auditado registra `authPlugin` e os grupos de rotas como plugins irmãos; hooks em um escopo encapsulado não devem ser presumidos como globais.

**Arquivos-alvo:** `vps-worker/src/server.js`, `vps-worker/src/auth.js`, arquivos de rotas em `vps-worker/src/routes/`.

**Instruções:**
1. Ler a documentação de encapsulamento Fastify e confirmar o comportamento no teste, não apenas pela aparência do código.
2. Mapear todos os endpoints, métodos e exceções. `GET /health` pode continuar público apenas com resposta mínima e sem detalhes operacionais.
3. Escolher uma solução Fastify suportada: encapsular autenticação e rotas privadas no mesmo contexto ou usar plugin com encapsulamento removido de forma explícita e documentada.
4. Garantir que `/auth/status`, `/auth/refresh`, `/numeracao`, `/processos/*`, `/contratos/*`, `/documentos/*` e `/atas/*` sejam privados.
5. Se houver endpoints públicos adicionais, justificar individualmente e limitar dados retornados.
6. Adicionar teste de integração por endpoint ou grupo: sem assinatura deve ser `401`; com assinatura válida deve passar para validação de payload/negócio.

**Não fazer:** tornar todas as rotas públicas para contornar erros de testes; confiar apenas em CORS; considerar o fato de o proxy ser privado como proteção suficiente.

**Testes/validação:** Fastify inject tests; chamada sem headers; assinatura ausente, malformada e inválida; rota health; rota operacional positiva.

**Aceite:** nenhuma rota operacional pode ser alcançada sem autenticação válida.

**Bloqueio:** só avançar para HMAC v1 quando a proteção de rotas estiver comprovada por teste.

---

## SEQ-05 — Implementar contrato criptográfico HMAC v1 entre Edge Function e worker

**Objetivo:** assinar uma requisição específica, não apenas o corpo. O formato deve ser idêntico em `m2a-proxy` e no worker.

**Arquivos-alvo:** `supabase/functions/m2a-proxy/index.ts`, `vps-worker/src/auth.js`, `vps-worker/src/config.js` e testes de contrato.

**Instruções:**
1. Definir primeiro uma especificação curta, por exemplo `docs/security/worker-hmac-v1.md`.
2. O material assinado deve vincular, no mínimo: versão, timestamp, nonce, método HTTP, path e query canônicos, hash SHA-256 do corpo bruto e identificador da chave. Incluir `Content-Type` quando aplicável.
3. Definir canonicalização idêntica nos dois lados: maiúsculas/minúsculas do método, encoding de query, barras, query parameters repetidos, corpo vazio e JSON. Não assinar objeto já parseado se o formato serializado original puder mudar.
4. Implementar captura do corpo bruto no Fastify de forma compatível com a versão usada.
5. Comparar HMAC com comparação em tempo constante e validar formato/tamanho do digest antes de comparar.
6. Definir janela curta de validade e tolerância de relógio configurável.
7. Prever rotação de chave com `key_id` e período de coexistência controlada. Não inserir a chave no front-end.
8. Criar testes cruzados: assinatura produzida em Deno/Edge é validada pelo Node e vice-versa; um byte, método, path, query ou timestamp alterado invalida a assinatura.
9. Documentar ordem de atualização Edge/worker e rollback. Durante transição, não deixar rota operacional cair para modo sem autenticação.

**Não fazer:** criar protocolo caseiro sem especificação; reutilizar `SHARED_SECRET` no navegador; logar assinatura ou segredo; alterar payloads M2A sem necessidade.

**Testes/validação:** vetores de teste fixos e testes de integração Edge↔worker em ambiente local.

**Aceite:** método, caminho/query e corpo fazem parte da assinatura e os testes cruzados passam.

---

## SEQ-06 — Anti-replay e idempotência de operações

**Objetivo:** impedir que uma requisição capturada seja reapresentada dentro da janela temporal e evitar duplicação em tentativas legítimas.

**Arquivos/áreas:** worker `auth.js`, Edge `m2a-proxy`, armazenamento persistente escolhido, contratos das operações de criação.

**Instruções:**
1. Usar nonce único e guardar sua utilização de forma atômica com TTL. O armazenamento deve funcionar com a topologia de produção e com múltiplas instâncias, se houver. Não usar `Map` em memória como única proteção de replay.
2. Definir o comportamento quando o armazenamento anti-replay está indisponível: falhar fechado para endpoints privados.
3. Separar nonce HMAC (único por requisição HTTP) de `Idempotency-Key` (estável ao repetir a mesma operação lógica).
4. Mapear operações não idempotentes, em especial criação de processo/contrato, geração de documentos e envio M2A.
5. Implementar registro idempotente no nível de operação para que retry autorizado não crie duplicata.
6. Definir retenção e limpeza de nonce/chaves idempotentes.
7. Criar teste: mesma requisição/nonce é rejeitada; mesma operação com nova assinatura e mesma idempotency key retorna o resultado anterior ou estado reconciliado; nova operação com chave distinta funciona.

**Não fazer:** assumir que a janela de 5 minutos substitui anti-replay; reusar nonce em retry; garantir idempotência apenas no botão da UI.

**Testes/validação:** replay simultâneo, concorrência e reinício do worker.

**Aceite:** replay bloqueado de forma persistente e retry lógico não duplica registros nem ações remotas.

---

## SEQ-07 — Restringir o `m2a-proxy` a operações conhecidas

**Objetivo:** remover encaminhamento arbitrário de `path` e `method`.

**Arquivo-alvo:** `supabase/functions/m2a-proxy/index.ts` e chamadas em `src/lib/m2a/`.

**Instruções:**
1. Inventariar todas as chamadas do front para o proxy (`path`, método e shape de body).
2. Criar catálogo explícito por operação: nome lógico, verbo, rota permitida/padrão, papel exigido, schema Zod/validação Deno e limite de body.
3. Preferir `operation` lógica a aceitar caminho arbitrário. Se preservar `path` temporariamente, validar por allowlist estrita e rota parametrizada sem curingas abrangentes.
4. Rejeitar métodos não esperados, caminhos com `..`, `//`, encoding ambíguo, URL absoluta, query não permitida e body com campos inesperados.
5. Validar papéis no servidor para cada operação. Não depender de botões ocultos.
6. Adicionar rate limit e limites por operação, sem bloquear fluxo legítimo.
7. Preservar SSE e binários com headers e streaming controlados.

**Não fazer:** bloquear toda integração; liberar genericamente todos os caminhos atuais; expor URL do worker ou assinatura no front.

**Testes/validação:** para cada operação permitida, sucesso; para verbo/path/body desconhecidos, `400/403`; operador/consulta/admin conforme matriz.

**Aceite:** somente rotas previamente enumeradas são encaminhadas.

---

## SEQ-08 — Eliminar SSRF no download de documentos

**Objetivo:** impedir que o worker faça requisições para hosts/IPs arbitrários fornecidos no payload.

**Arquivo-alvo:** `vps-worker/src/routes/documentos.js` e chamadores `src/lib/m2a/documents.ts`/serviços relacionados.

**Instruções:**
1. Mapear `fetchFromUrl`, `fetchOne` e todos os produtores de `source: "url"`/`origem: "url"`.
2. Definir destinos de negócio permitidos. Preferir transmitir `bucket + object path` ou identificador interno, em vez de URL arbitrária.
3. Se signed URL for indispensável, validar HTTPS, hostname exato permitido, porta padrão, caminho esperado, validade, tamanho e tipo de conteúdo.
4. Desativar redirects automáticos ou validar cada destino após redirect; não permitir redirect para host/IP privado.
5. Bloquear loopback, redes privadas, link-local, multicast, reserved, IPv6 local e metadata endpoints. Validar DNS/IP com proteção a DNS rebinding e reconectar ao endereço validado.
6. Definir timeout, limite máximo de bytes e extensão/MIME aceitos.
7. Não aceitar protocolos `file:`, `ftp:`, `gopher:`, `data:` ou semelhantes.
8. Sanitizar logs e não persistir URLs assinadas.

**Testes/validação:** localhost, `127.0.0.1`, `169.254.169.254`, IP privado, IPv6 loopback, URL com userinfo, porta não permitida, redirect externo, DNS rebinding, host legítimo e arquivo válido.

**Aceite:** destino fora da política é rejeitado antes de qualquer conexão; destinos legítimos continuam baixando.

---

## SEQ-09 — Corrigir bind, health check e indicador de conexão M2A

**Objetivo:** diferenciar worker em execução, worker alcançável, sessão M2A autenticada e portal externo disponível.

**Arquivos-alvo:** `vps-worker/src/config.js`, `vps-worker/src/server.js`, `src/contexts/M2AConnectionProvider.tsx`, `src/components/layout/AppShell.tsx` e indicador M2A.

**Instruções:**
1. Confirmar a topologia real em SEQ-01 antes de mudar o bind. Usar loopback como padrão seguro quando worker e túnel estão na mesma máquina; se houver necessidade de bind público, exigir configuração explícita e firewall/reverse proxy.
2. Manter `/health` público e mínimo: processo vivo, build/versão e uptime, sem credenciais, nome de usuário M2A, sessão ou detalhes internos.
3. Criar status protegido separado para sessão M2A e comunicação com portal, com timeout curto e sem retornar HTML/cookie.
4. Substituir estado fixo `connected` do `M2AConnectionProvider` por estados medidos e timestamp do último sucesso, ou remover provider/indicador se não houver consumidor útil.
5. Não usar estado verde para “não verificado”.
6. Incluir rate limit no diagnóstico ativo e cache de status para não martelar o portal.

**Testes/validação:** worker vivo com M2A fora; worker fora; sessão expirada; portal indisponível; túnel fora; status saudável.

**Aceite:** interface distingue estados verdadeiros e nunca afirma conexão M2A sem verificação.

---

## SEQ-10 — Tornar a trilha de auditoria confiável

**Arquivos-alvo:** `src/lib/audit.ts`, policies/migrations de `audit_logs`, `src/routes/_authenticated.logs.tsx` e mutações críticas.

**Instruções:**
1. Mapear todos os chamadores de `logAudit` e os campos gravados.
2. Definir origem confiável para `actor_id`: `auth.uid()` no banco/RPC/trigger, nunca confiar no UUID informado pelo browser.
3. Criar migration nova para substituir a policy permissiva `audit_insert` por mecanismo que não permita forjar autor, payload privilegiado ou data.
4. Preferir RPC/trigger restrita que derive o ator da sessão e valide a ação/entidade; se usar `SECURITY DEFINER`, justificar, fixar `search_path`, revogar EXECUTE desnecessário e restringir argumentos.
5. Proibir usuário comum de alterar/excluir eventos históricos.
6. Atualizar `logAudit` para tratar falha de gravação conforme criticidade. A falha de auditoria em operação sensível deve ser visível e não ser silenciosamente ignorada; não transformar uma falha de log secundário em sucesso falso.
7. Remover segredos e minimizar PII do payload.
8. Garantir rastreio de operações em lote sem um evento enganoso que não informe quais itens foram efetivamente alterados.

**Testes/validação:** tentativa de inserir actor_id de outro usuário; alterar event; excluir evento; criar log por operador; evento real; falha de auditoria.

**Aceite:** cliente não fabrica identidade/horário de auditoria; operações críticas têm trilha verificável.

---

## SEQ-11 — Inventariar integralmente RLS, grants, RPCs e Storage (sem corrigir ainda)

**Objetivo:** produzir a matriz real de permissões antes de mudar policies.

**Áreas:** todas as 84 migrations auditadas, schema de homologação/local, funções SQL, views, buckets e `src`.

**Instruções:**
1. Ler as migrations em ordem e extrair `ENABLE ROW LEVEL SECURITY`, grants, policies, `SECURITY DEFINER`, funções e triggers.
2. Validar o inventário contra o schema efetivo em homologação. O arquivo de migration não é prova suficiente do estado atual se houver migrations aplicadas parcialmente.
3. Listar as tabelas por domínio: profiles/roles, secretarias, processos, contratos, itens/dotações, atores, IRP, importação, M2A cache/logs, tarefas, auditoria, arquivos.
4. Para cada tabela, registrar SELECT/INSERT/UPDATE/DELETE por `anon`, `authenticated`, `service_role` e papéis da aplicação.
5. Verificar policies permissivas sobrepostas: policies permissivas podem se somar. Identificar `FOR ALL`, `USING (true)`, `WITH CHECK (true)` e policies antigas que não foram removidas.
6. Examinar RPCs e views que possam contornar RLS e validar `search_path`, owner, `EXECUTE` e argumentos.
7. Examinar buckets `irp-files`, `contrato-documentos`, `tarefas-files`, `system-backups` e demais existentes.
8. Marcar dado público interno, dado operacional, dado pessoal/restrito, dado de auditoria, arquivo de usuário e segredo.

**Não fazer:** alterar policy ou presumir que todas as leituras devem ser bloqueadas por secretaria. A matriz exige decisão de negócio.

**Entrega:** `docs/security/rls-storage-inventory.md` com evidência, não apenas recomendações.

**Aceite:** todas as tabelas, RPCs, views e buckets em uso constam do inventário; divergências entre migration e homologação estão listadas.

---

## SEQ-12 — Aprovar e implementar matriz de permissões em pequenas partes

**Objetivo:** transformar a matriz em policies sem derrubar fluxos legítimos.

**Dependência obrigatória:** revisão humana do inventário SEQ-11 e da matriz proposta.

**Instruções:**
1. Criar `docs/security/permission-matrix.md` com ações e roles `admin`, `gestor`, `operador`, `consulta` e sem sessão.
2. Definir separadamente acesso de leitura, escrita, exclusão, restauração, exportação, envio M2A, gestão de papéis e acesso a dados pessoais.
3. Definir se o escopo é todo o órgão, secretaria, unidade/dotação ou registro atribuído. Não inventar isolamento por secretaria sem aprovação.
4. Implementar as migrations em grupos pequenos: primeiro roles/perfil; depois tabelas operacionais; depois importação/IRP; depois logs/RPCs. Uma migration por domínio lógico com teste específico.
5. Reaplicar regras também no backend/RPC/Edge Function.
6. Evitar `FOR ALL` quando ações exigem privilégios diferentes.
7. Manter compatibilidade com `service_role` apenas para processos server-side necessários.
8. Depois de aplicar as migrations somente em ambiente local/homologação, regenerar `src/integrations/supabase/types.ts` a partir da referência explicitamente confirmada. Não editar tipos gerados manualmente e não apontar a CLI para produção.

**Testes/validação:** testes diretos no Postgres/PostgREST para cada role e tentativa proibida; teste de caminho legítimo para operador/gestor/admin.

**Aceite:** matriz aprovada, migrations aditivas, testes positivos e negativos passando.

**Bloqueio:** se a regra de acesso por secretaria/unidade não estiver decidida, não aplicar policy que possa apagar acesso atual.

---

## SEQ-13 — Corrigir policies dos buckets e ciclo de vida dos arquivos

**Objetivo:** não permitir que qualquer usuário autenticado leia/baixe arquivo privado de outro escopo.

**Áreas:** policies Storage, upload, listagem, signed URL, download e tabela `app_files`/metadados.

**Instruções:**
1. Associar cada objeto a um registro proprietário, entidade, bucket e caminho canônico.
2. Definir quem pode inserir, listar, ler, gerar URL assinada, substituir e excluir.
3. Criar policies com escopo por usuário/entidade/role, de acordo com matriz aprovada. Não usar apenas `bucket_id = ...` quando arquivos têm escopos diferentes.
4. Garantir que signed URL só seja emitida depois de verificar a autorização do usuário sobre o registro associado.
5. Validar tipo, tamanho, extensão, nome e checksum; nome do arquivo não deve ser considerado prova do conteúdo.
6. Impedir path traversal e troca de bucket/path via parâmetros do cliente.
7. Preservar anexos e documentos já existentes; fazer inventário de objetos sem metadados antes de backfill.

**Testes/validação:** usuário A não lista/abre arquivo do usuário B quando o escopo não permite; URL assinada expira; arquivo autorizado abre; exclusão segue matriz.

**Aceite:** policies e funções de download aplicam o mesmo escopo definido para o registro.

---

## SEQ-14 — Endurecer Auth, trusted device e gestão de papéis

**Arquivos-alvo:** `src/hooks/useAuth.tsx`, `src/lib/trusted-device.ts`, `supabase/functions/trusted-device/index.ts`, migrations de profiles/roles/trusted devices, login e reset.

**Instruções:**
1. Mapear o ciclo de login, refresh, logout, recuperação, restore e revogação.
2. Garantir que troca de usuário cancele queries e limpe cache antes de exibir dados do próximo usuário.
3. Tratar erro de `fetchRoles`; não converter indisponibilidade do backend em `roles=[]` sem distinção entre “sem papel” e “não foi possível carregar papel”.
4. Evitar atualizações assíncronas de roles fora de ordem quando ocorrerem eventos Auth concorrentes.
5. Validar expiração, rotação, uso único, revogação individual/global, armazenamento do token e emissão de magic link no Trusted Device.
6. Verificar se o token longo fica exposto a XSS por armazenamento em `localStorage`; comparar opções de cookie HttpOnly via fluxo backend ou reduzir risco com política CSP, sanitização e tempo de vida menor. Não mudar o modelo sem plano de sessão.
7. Corrigir acesso a roles e operações administrativas no servidor, não somente no menu.
8. Validar redirects para paths internos permitidos.
9. Planejar MFA para papéis privilegiados sem bloquear contas atuais antes de ter recuperação testada.

**Testes/validação:** login, logout, troca de usuário, role fetch fail, token válido/expirado/revogado/consumido, redirect malicioso, usuário inativo e mudança de papel.

**Aceite:** estado de autenticação é determinístico, não mantém dados de sessão anterior e as permissões são verificadas server-side.

---

## SEQ-14A — Definir e, se aprovado, implementar gestão administrativa de usuários

**Objetivo:** cobrir o ciclo de vida de contas institucionais sem abrir auto-cadastro nem permitir escalada de privilégios.

**Dependência:** SEQ-12 e SEQ-14. A necessidade da tela e o processo institucional precisam ser confirmados.

**Áreas:** roles, profiles, Supabase Auth, rotas/admin UI, convites e auditoria.

**Instruções:**
1. Confirmar se o sistema deve permitir que administradores convidem, ativem, inativem e alterem papéis de usuários pela interface.
2. Se aprovado, definir matriz de campos editáveis e quem pode executar cada ação.
3. Criar fluxo de convite por e-mail; não criar auto-cadastro público se o modelo institucional não o prevê.
4. Permitir atribuir um ou mais papéis conforme matriz e vincular secretarias/unidades, com principal quando aplicável.
5. Mostrar estado da conta, data de convite/último acesso se disponível e dispositivos confiáveis revogáveis.
6. A alteração de e-mail, ativo e role deve ocorrer apenas por serviço autorizado; nunca por update direto do próprio usuário.
7. Desativar acesso e revogar sessões/dispositivos conforme política; não apagar histórico de contratos, tarefas ou autoria.
8. Toda concessão/revogação de permissão deve gerar auditoria confiável.
9. Não mostrar senhas nem permitir administrador ler senha; recuperação usa fluxo oficial.

**Não fazer:** criar usuário com senha previsível; conceder admin automaticamente; apagar conta Auth automaticamente por conflito de e-mail; remover registros históricos do usuário desativado.

**Testes/validação:** admin autorizado; gestor/operador/consulta tentando administrar usuários; convite; e-mail duplicado; inativação; revogação de trusted devices; audit event.

**Aceite:** somente implementar a tela se o responsável aprovar; permissões efetivas são aplicadas no servidor e ficam auditadas.

---

## SEQ-15 — Fechar inventário de backup e política de retenção

**Objetivo:** decidir exatamente o que é backup e o que é exportação de código/dados.

**Arquivos-alvo:** `supabase/functions/system-export/index.ts`, `src/lib/system-export.ts`, `tools/import-database.mjs`, `tools/sync-database-from-backup.mjs`, `database/`, buckets e schema.

**Instruções:**
1. Inventariar todas as tabelas e FKs do schema efetivo.
2. Comparar com `TABLE_GROUPS`, `RESTORE_ORDER`, `PRIORITY_ORDER`, `GROUP_FILES`, `DEFAULT_RESTORE_ORDER` e o gerador de restore script.
3. Atenção especial a tabelas como `contrato_import_jobs`, `contrato_import_itens`, `contrato_import_dotacoes`, `irp_jobs`, `irp_job_secretarias`, `irp_unidades_processamento`, `app_files`, `audit_logs` e `m2a_envio_logs`. Confirmar existência, necessidade e classificação antes de incluir.
4. Definir separadamente dados operacionais, dados de auditoria, perfis/roles, estado de autenticação, trusted devices, cache M2A e arquivos binários.
5. Definir o que é excluído por segurança/volume e registrar o motivo; nenhum arquivo pode desaparecer da política sem decisão.
6. Definir retenção, criptografia em repouso, acesso ao bucket de backup, RPO/RTO e restauração de Auth users.
7. Criar manifesto único, versionado, usado pelo export e restore.

**Não fazer:** incluir service role, senhas, tokens, cookies ou dados que não podem ser restaurados; chamar backup de completo se houver exclusões silenciosas.

**Entrega:** `docs/operations/backup-inventory.md` com cada tabela/bucket, regra, motivo e ordem.

**Aceite:** todos os objetos de negócio estão classificados, incluindo os que serão excluídos com justificativa.

---

## SEQ-16 — Corrigir exportação, paginação do Storage e backup agendado

**Arquivos-alvo:** `supabase/functions/system-export/index.ts`, `src/lib/system-export.ts`, UI de exportação em `AppShell.tsx`.

**Instruções:**
1. Alimentar export e restore a partir do manifesto aprovado em SEQ-15.
2. Adicionar grupos ausentes e ordenar as tabelas por dependência real de FK. Não inserir tabelas sem confirmação de existência.
3. Corrigir `listBucketEntries`: paginação completa, recursão controlada, proteção contra loops, limites e continuidade.
4. Corrigir o caminho de download binário sem converter arquivos grandes para string byte a byte quando isso provocar consumo excessivo de memória.
5. Definir export por job no servidor para backups grandes; o navegador deve acompanhar estado e baixar o artefato pronto, não carregar todo banco/base64 em memória.
6. Fazer o backup falhar como incompleto quando houver erro de tabela/bucket. Não gravar `count: 0` como se fosse tabela vazia sem estado explícito de falha.
7. Registrar checksum, tamanho, versão de schema, versão do app, lista de avisos e data.
8. Alinhar cron, timezone e UI. Existe divergência entre `DAILY_SCHEDULE`, `scheduled_at` e a mensagem do AppShell. Usar configuração única e exibir horário derivado dela.
9. Validar quem pode exportar, quem pode configurar cron e como o cron autentica. Comparar segredo em forma segura e não expor conteúdo do backup.

**Testes/validação:** mais de 1000 arquivos fictícios em Storage; arquivos grandes e pequenos; erro de uma tabela; erro de bucket; job interrompido; cron e horário exibidos.

**Aceite:** export informa claramente completo/incompleto; não omite páginas; o backup é verificável por manifesto/checksum.

---

## SEQ-17 — Tornar importação/restauração segura e não destrutiva

**Arquivos-alvo:** `tools/import-database.mjs`, `tools/sync-database-from-backup.mjs`, `src/lib/system-export.ts` (script gerado), `package.json`.

**Instruções:**
1. Remover fallback de `VITE_SUPABASE_PUBLISHABLE_KEY`/anon key como chave para importação/restauração efetiva. Exigir secret administrativo dedicado e nunca imprimir valor.
2. Fazer o modo padrão ser `dry-run`/planejamento ou exigir flag explícita para aplicar alterações.
3. Tornar reset/limpeza de catálogo M2A desativado por padrão; exigir backup prévio, confirmação textual e relatório de linhas afetadas quando uma limpeza realmente for necessária.
4. Remover a lógica automática que apaga Auth user com e-mail conflitante para recriar com UUID do backup. Em conflito, parar e gerar instrução de reconciliação manual.
5. Não marcar e-mails como confirmados automaticamente sem processo aprovado.
6. Rejeitar colunas desconhecidas por padrão. Se existir modo de compatibilidade, ele deve produzir relatório e exigir flag explícita, nunca descartar coluna silenciosamente.
7. Validar schema version, FKs, unique keys e quantidade antes da escrita.
8. Fazer import em staging e transação por lote/domain quando possível; registrar checkpoint e resultado por tabela.
9. Proteger script legado `sync-database-from-backup.mjs`: tornar impossível executar silenciosamente com chave pública ou sem credencial válida; preferir removê-lo apenas depois de garantir que não há consumidores.
10. Corrigir também `createRestoreScript()` gerado no cliente, que atualmente usa fallback para chave pública e retorna código de saída de sucesso quando não há chave.

**Testes/validação:** dry-run sem rede de escrita; chave ausente; anon key; service role ausente; conflito de e-mail; coluna ausente; FK quebrada; reexecução idempotente; modo destrutivo desativado.

**Aceite:** restauração exige credencial privilegiada explícita, não deleta Auth user e não limpa tabelas por padrão.

---

## SEQ-18 — Provar recuperação em projeto isolado

**Objetivo:** comprovar que o conjunto de backup e restore funciona antes de confiar nele.

**Ambiente:** Supabase local ou projeto de homologação recém-identificado. Nunca produção.

**Instruções:**
1. Criar banco isolado com schema/migrations aplicados.
2. Restaurar manifesto aprovado e dados sintéticos/de teste.
3. Restaurar arquivos binários e validar checksums.
4. Tratar Auth users de forma controlada e sem substituir contas reais.
5. Validar processo, contrato, itens, dotações, atores, IRP, importação, tarefas, histórico, anexos e documentos.
6. Abrir app e navegar pelos registros restaurados.
7. Registrar diferença de contagens, FKs órfãs, arquivos ausentes, avisos e tempo total.
8. Executar ao menos um restore de ponta a ponta depois de alterar o manifesto.

**Aceite:** relatório de restauração sem erro crítico; contagens e checksums conferidos; pendências justificadas.

**Bloqueio:** se não houver ambiente isolado ou credenciais apropriadas, marcar `BLOQUEADA`. Não declarar backup/restauração confiável apenas por testes unitários.

---

## SEQ-19 — Gerar diagnóstico de dados para dotações, pessoas, itens e status

**Objetivo:** descobrir divergências reais antes de qualquer mudança estrutural.

**Áreas:** `secretarias`, `secretaria_contatos`, `contratos`, `contrato_itens`, `contrato_item_dotacoes`, `contrato_atores`, `fornecedores_prepostos`, `m2a_*`, `status_envio_m2a`, IRP/importação.

**Instruções:**
1. Criar SQL/relatórios read-only que possam rodar em cópia ou homologação.
2. Agrupar secretarias por sigla/número e comparar IDs/códigos M2A; identificar duplicidade e subunidades.
3. Contar contratos por secretaria e identificar contratos com secretaria nula, divergente ou múltiplas referências.
4. Conferir quantidade total dos itens versus alocações por dotação, respeitando itens em que a soma não é aplicável.
5. Identificar fiscais/gestores/prepostos guardados apenas como texto, duplicidade de pessoa e snapshots históricos.
6. Listar todos os valores distintos de `status_envio_m2a`, contagem, data mais recente e relação com IDs M2A/documentos.
7. Identificar itens com unidade/descrição duplicada e possíveis equivalências, sem consolidar.
8. Gerar lista de linhas sem mapeamento e amostra anonimizada.

**Não fazer:** update, delete, merge, backfill ou normalização nesta tarefa.

**Aceite:** relatórios reexecutáveis e contagens reconciliáveis; responsável entende quais dados precisam de decisão.

---

## SEQ-19A — Aprovar o modelo de domínio de unidades, dotações, pessoas e itens

**Objetivo:** converter o diagnóstico read-only em um modelo explícito, antes de qualquer migration.

**Arquivos/áreas:** `docs/architecture/`, `secretarias`, `secretaria_contatos`, `fornecedores_prepostos`, `contrato_atores`, `contrato_itens`, `contrato_item_dotacoes`, importação e payload M2A.

**Instruções:**
1. Desenhar separadamente: órgão/secretaria, unidade administrativa/orçamentária, dotação, pessoa/servidor, vínculo da pessoa com unidade/função, fornecedor, preposto e snapshot do ator no contrato.
2. Definir cardinalidade: uma secretaria pode ter várias unidades; uma unidade pode ter várias dotações; um contrato/item pode ter alocação em mais de uma dotação quando aplicável.
3. Definir qual tabela é a fonte atual para cada campo e quais são apenas espelhos/snapshots M2A.
4. Para fiscais/gestores/prepostos, definir cadastro principal, vínculos, vigência e snapshot histórico por contrato.
5. Para itens, definir catálogo de referência versionado, unidade padronizada, descrição técnica, especificação, fonte e correspondência manual. Item contratado mantém snapshot da descrição/unidade/quantidade/valor da contratação.
6. Definir tratamento de dados sem CNPJ, CPF ou identificador M2A, sem bloquear registros legados legítimos.
7. Desenhar relacionamento novo e plano old→new com relatório de não mapeados.
8. Submeter diagrama, dicionário de dados e exemplos reais anonimizados para aprovação.

**Não fazer:** escolher nomes/tabelas finais sem desenho; agrupar dotações por texto; presumir equivalência de item por descrição semelhante; alterar contratos históricos.

**Entrega:** `docs/architecture/domain-model.md` e mapa de migração aprovado.

**Aceite:** responsável aprova cardinalidades, fontes de verdade, histórico e exceções.

---

## SEQ-19B — Separar unidade administrativa e dotação com migração progressiva

**Dependência:** SEQ-19A aprovada.

**Objetivo:** deixar de usar um único cadastro de secretaria para representar relações distintas, sem remover colunas legadas prematuramente.

**Instruções:**
1. Implementar apenas a primeira fatia do modelo aprovado: tabelas/relacionamentos de unidade e dotação necessários para o fluxo atual.
2. Criar migration aditiva; preservar `secretarias` e campos antigos durante a transição.
3. Criar backfill idempotente com identificador de origem e relatório de registros que não puderam ser mapeados.
4. Validar quantitativamente contratos, processos, itens e preferências M2A antes/depois.
5. Adaptar leitura de uma única tela piloto e comparar os resultados com o modelo antigo.
6. Depois de validação, adaptar escrita/consulta e manter dual-read/compatibilidade conforme decisão.
7. Não remover coluna antiga nem trocar FKs históricas nesta etapa.
8. Atualizar tipos gerados em homologação e índices conforme consultas reais.

**Testes/validação:** secretaria com uma unidade; secretaria com várias UOs; unidade com várias dotações; contrato com alocação múltipla; registro legado sem correspondência; reexecução do backfill.

**Aceite:** contagens e relações reconciliadas; telas piloto mostram dados equivalentes; zero perda silenciosa.

**Bloqueio:** qualquer registro sem mapeamento exige decisão, não preenchimento inventado.

---

## SEQ-19C — Normalizar pessoas, servidores, fiscais, gestores e prepostos

**Dependência:** SEQ-19A e SEQ-19B aprovadas.

**Objetivo:** reduzir texto duplicado e inconsistência sem modificar a identidade histórica dos responsáveis já gravados.

**Instruções:**
1. Definir cadastro central de pessoa e relações com unidade/secretaria, cargo/função e vigência, conforme modelo aprovado.
2. Separar fornecedor/preposto de servidor/fiscal/gestor; não misturar pessoa física com entidade fornecedora.
3. Proteger CPF e dados pessoais por coluna/RPC/papel; não retornar CPF completo em listagens comuns.
4. Migrar registros com identificador confiável; nomes semelhantes não são critério suficiente para merge.
5. Manter snapshots de nome/cargo/portaria do contrato na data de assinatura/gestão, mesmo quando o cadastro central mudar depois.
6. Adaptar autocomplete e formulários para selecionar registros existentes e permitir texto histórico somente quando houver justificativa.
7. Garantir que alteração em cadastro principal não reescreva silenciosamente contratos anteriores.

**Testes/validação:** duplicados inequívocos, homônimos, pessoa sem CPF, troca de lotação, pessoa inativa e contrato histórico.

**Aceite:** fonte de verdade definida e snapshots contratuais preservados; dados sem match continuam identificados para revisão.

---

## SEQ-19D — Criar catálogo de referência de itens sem equivalência automática

**Dependência:** SEQ-19A e modelo de unidade/dotação aprovado.

**Objetivo:** padronizar identificação de itens de contratação e reduzir duplicidade de descrições sem alterar a especificação técnica de uma contratação.

**Instruções:**
1. Definir campos do catálogo: código, descrição resumida, especificação de referência, unidade, categoria, fonte, vigência e estado.
2. Preservar descrição/especificação/unidade originais em cada processo/contrato/importação como snapshot.
3. Permitir relacionar item de processo/contrato a item de catálogo, sem exigir vínculo quando não houver correspondência inequívoca.
4. Implementar sugestões de correspondência exata por código/unidade e sugestão textual como apoio humano, nunca merge automático por similaridade.
5. Registrar autor, data e fundamento da associação ou correção.
6. Criar validação de unidades, mas permitir exceções aprovadas e documentadas.
7. Não converter unidade, quantitativo ou especificação sem regra e aprovação explícitas.

**Testes/validação:** mesmo código/unidade; descrição parecida com especificação diferente; mesma descrição com unidades diferentes; item sem catálogo; edição de catálogo sem alterar snapshot histórico.

**Aceite:** catálogo melhora pesquisa e consistência sem substituir nem adulterar a especificação do processo/contrato.

---

## SEQ-20 — Definir o contrato de status e transições M2A

**Objetivo:** separar estado do cadastro, estado da integração, estado remoto e estado da operação.

**Arquivos/áreas:** `src/features/contratos/useLoteContratos.ts`, hooks de envio/sincronização, `src/lib/m2a/`, worker `vps-worker/src/m2a/` e migrations atuais.

**Instruções:**
1. Usar o inventário de valores de SEQ-19 para definir o significado de `pendente`, `processando`, `sucesso`, `enviado`, `erro` e valores legados.
2. Diferenciar pelo menos: status administrativo do contrato; estado local dos dados; último resultado de integração; situação remota conhecida; operação ativa.
3. Descrever transições válidas, transições proibidas, reclassificação manual e estados que exigem reconciliação.
4. Não permitir que seleção manual de “Sucesso” represente envio real confirmado. Se reclassificação administrativa for necessária, registrar ator, motivo e timestamp em campo/evento separado.
5. Preservar o histórico; nenhum valor antigo pode ser sobrescrito sem mapeamento documentado.
6. Criar testes de transição e preparar estratégia de migração aditiva.

**Decisão humana obrigatória:** aprovar semântica e mapeamento de cada estado antigo.

**Aceite:** documento de estados aprovado, matriz old→new, testes e plano de migração sem perda.

---

## SEQ-21 — Tornar gravações relacionadas e lotes consistentes

**Objetivo:** impedir atualização parcial de contrato, itens, dotações e atores.

**Arquivos-alvo:** `src/features/contratos/useLoteContratos.ts`, hooks de contrato, mutations de itens/dotações/atores e migrations/RPCs novas, quando necessárias.

**Instruções:**
1. Mapear operações que gravam duas ou mais tabelas como uma unidade lógica. Exemplos: editar fiscal/preposto/gestor em lote; autorizar geração de contratos; sincronizar itens/documentos; associar contratos a uma demanda.
2. Para cada operação, definir atomicidade desejada, regras de validação, idempotência e compensação.
3. Transferir múltiplas escritas relacionadas para RPC transacional ou job com checkpoints e estados parciais explícitos. Preferir `SECURITY INVOKER` quando RLS deve continuar valendo; se `SECURITY DEFINER`, restringir e justificar.
4. Validar os registros antes de gravar; não confiar apenas na lista de IDs enviada pela UI.
5. Implementar resultado individual para operações em lote: concluído, falhou, ignorado, precisa reconciliar.
6. Invalidar queries relacionadas uma única vez depois do resultado consistente.
7. Garantir auditoria por conjunto e por entidade conforme necessidade.

**Não fazer:** usar `Promise.all` de updates independentes como substituto de transação; esconder erro parcial; assumir rollback de ação já enviada ao M2A.

**Testes/validação:** falha em cada etapa, duplo clique, repetição, concorrência e lote parcialmente inválido.

**Aceite:** nenhuma mutação relacionada deixa registros em estados contraditórios sem estado parcial explícito.

---

## SEQ-22 — Implementar jobs persistentes para operações longas M2A

**Objetivo:** permitir acompanhamento e recuperação de envios, sincronizações, downloads e importações demoradas.

**Primeira entrega obrigatória:** `docs/architecture/integration-jobs.md` com estados, lease, lock, tentativas, backoff, idempotência, cancelamento, heartbeat, reconciliação e autorização.

**Implementação em subetapas dentro da mesma tarefa, com commits separados:**
1. Criar migration aditiva para jobs e eventos, incluindo `requested_by`, tipo, entidade, estado, progresso, heartbeat, tentativas, `idempotency_key`, `correlation_id` e resultado sanitizado.
2. Definir RPC/claim atômico com lease e prevenção de execução concorrente.
3. Adaptar worker para reivindicar, processar, registrar evento e finalizar sem depender da conexão SSE.
4. Ao reiniciar, detectar lease vencido e reconciliar antes de reenviar operação não idempotente.
5. Adaptar Edge Function para autenticar e autorizar criação/consulta/cancelamento.
6. Criar interface de operação ativa: progresso, etapa atual, resultado, falhas por registro, reabrir job e repetir somente item elegível.
7. Fechar aba não deve cancelar operação por acidente. Cancelamento deve ser ação explícita e refletir o último checkpoint real.

**Estados mínimos:** `queued`, `claimed`, `running`, `cancel_requested`, `succeeded`, `partial`, `failed`, `cancelled`, `needs_reconciliation`.

**Não fazer:** afirmar sucesso sem confirmação; repetir POST sem idempotência; manter job apenas em memória; armazenar payload sensível integral.

**Testes/validação:** fechar aba, reiniciar worker, timeout de portal, duplicidade, cancelamento, resultado parcial, lease concorrente e consulta de job por usuário não autorizado.

**Aceite:** o job permanece consultável e reconciliável mesmo após queda do navegador/worker; não duplica efeitos externos.

---

## SEQ-22A — Remover o `QueryClientProvider` duplicado

**Objetivo:** manter uma única responsabilidade de provider React Query sem trocar o singleton em uso.

**Arquivos-alvo:** `src/main.tsx`, `src/routes/__root.tsx`, `src/lib/query-client.ts`, `AuthProvider` e contexto do TanStack Router.

**Instruções:**
1. Confirmar que `main.tsx` e `__root.tsx` envolvem a árvore com providers usando o mesmo `queryClient` singleton.
2. Definir um único proprietário do `QueryClientProvider`; escolher a raiz mais coerente com o contexto e bootstrap atuais.
3. Remover somente o wrapper redundante, sem criar novo `QueryClient`.
4. Confirmar que `AuthProvider`, Router context, error handlers, query invalidation e mutations continuam usando a mesma instância.

**Não fazer:** criar um segundo cliente, alterar `staleTime`, `gcTime`, retry ou cache policies nesta tarefa.

**Testes/validação:** inicialização, login/logout, troca de usuário, query, mutation, invalidação e tratamento global de erro.

**Aceite:** um único provider no runtime e nenhum comportamento de cache/sessão alterado.

---

## SEQ-23 — Modularizar `/contratos` sem alterar comportamento

**Objetivo:** reduzir o arquivo de rota grande antes de redesenhar a tela.

**Arquivo principal:** `src/routes/_authenticated.contratos.tsx`. Aproveitar `src/features/contratos/`, `src/features/contrato-detalhe/`, `src/components/contratos/` e `src/lib/` existentes.

**Ordem exata:**
1. Extrair constantes, schemas e funções puras.
2. Extrair query da lista e query keys tipadas.
3. Extrair filtros e toolbar.
4. Extrair tabela, colunas e seleção.
5. Extrair cadastro manual.
6. Extrair edição/exclusão em lote.
7. Extrair exportações e downloads.
8. Extrair sincronização/envio e estado de operação.
9. Reduzir a rota a composição de componentes e navegação.

**Regras:**
- Não mudar regras de numeração.
- Não mudar query key/invalidation sem mapear todos os consumidores.
- Não trocar nomes ou semântica de campos.
- Não alterar o fluxo de envio/sincronização M2A.
- Não fazer redesign nesta tarefa.
- Componentes de UI não consultam Supabase diretamente.
- Hooks não retornam JSX nem duplicam regra de domínio.

**Testes/validação:** lista, filtros, paginação, seleção, seleção ao mudar página, cadastro, edição em lote, exclusão/restore, CSV, PDF/XLSX, downloads, envio e sync.

**Aceite:** rota menor e separada por responsabilidade; comportamento e resultados permanecem iguais, comprovados por testes.

---

## SEQ-24 — Modularizar `/processos` e detalhes

**Arquivos-alvo:** `src/routes/_authenticated.processos.tsx`, `src/routes/_authenticated.processos.$id.tsx`, `src/features/processo-detalhe/`, `src/lib/m2a/`.

**Ordem:**
1. Extrair schema/helper de formulário.
2. Extrair query/paginação/filtros.
3. Extrair tabela e ações de lista.
4. Separar criação/vínculo de processo de entrada por IRP.
5. Isolar operações de sincronização.
6. Organizar componentes da ficha por abas e responsabilidades.
7. Centralizar validação de payload M2A sem copiar regras para UI.

**Não fazer:** mudar modalidade, tipo de contratação, numeração, regra do SRP/comum ou comportamento do M2A nesta tarefa.

**Testes/validação:** lista, paginação, edição, detalhe, import/IRP, sync, itens, contratos vinculados, soft delete e acesso por papel.

**Aceite:** páginas modulares com fluxos atuais preservados.

---

## SEQ-25 — Organizar IRP, importação de contratos e acompanhamento por fluxo

**Objetivo:** reduzir erro operacional sem misturar três processos diferentes.

### IRP (`/irp` e `/irp-colunas`)
1. Organizar o percurso: arquivo → validação → mapeamento de colunas → análise → revisão por secretaria/unidade → planilhas → processo SRP/comum → acompanhamento de envio.
2. Manter regras específicas de colunas/secretarias em configuração explícita e testada.
3. Mostrar alertas antes do envio: unidade sem correspondência, item/unidade de fornecimento ausente, quantidade/valor inválido, coluna vazia e dados que dependem de confirmação.
4. Reabrir job sem perder arquivo, resultado e etapa atual.

### Importação de contratos (`/importar-contratos`)
1. Organizar: selecionar planilha → validar arquivo/colunas → revisar itens → revisar dotações → validar fornecedor/ata/saldo → prévia de contratos → autorizar.
2. Preservar `source_row` e indicar origem dos dados.
3. Mostrar duplicidade, unidade incompatível e divergência por linha.
4. Impedir autorização repetida e mostrar resultado por contrato.

### Acompanhamento (`/tarefas`)
1. Preservar Kanban, arraste, teclado, filtros, lista, histórico e conflito por `updated_at`.
2. Separar configurações de etapa/campo do quadro operacional.
3. Expandir histórico das tabelas filhas apenas depois de definir evento único e evitar duplicidade de trigger/UI.
4. Anexos e documentos devem exibir origem, tipo, tamanho e estado de upload.

**Não fazer:** impor uma sequência legal fixa nem remover exceções históricas. O sistema orienta o usuário; não inventa obrigação jurídica.

**Testes/validação:** cada fluxo com arquivo válido, arquivo inválido, falha de rede, reabertura de job, cancelamento e permissão.

**Aceite:** cada tela deixa evidente a etapa atual, o que está validado, o que falta, o que impede avançar e como retomar.

---

## SEQ-26 — Criar tokens visuais sem substituir a interface inteira

**Objetivo:** estabelecer consistência visual antes do redesign de telas.

**Arquivos/áreas:** `src/index.css`, Tailwind/theme, `src/components/ui/`, `src/features/tarefas/tarefas.css`.

**Instruções:**
1. Inventariar tokens e cores atuais, incluindo classes cruas de status e tokens `--tk-*`.
2. Criar tokens semânticos para primária, superfícies, texto, borda, foco, sucesso, atenção, erro e informação.
3. Mapear modo claro e escuro. Não usar valor de cor específico em componente quando existe token semântico.
4. Definir escalas para tipografia, espaçamento, raio, elevação, densidade e foco.
5. Preservar a identidade atual do Planeja; não fazer troca arbitrária de paleta ou copiar outro template.
6. Manter o quadro especializado visualmente até migrar seus componentes sem regressão.
7. Criar página interna de demonstração dos tokens e componentes para validar antes/depois.

**Não fazer:** alterar todas as páginas com uma busca/substituição global de classe; reduzir contraste para ficar “minimalista”; adicionar gradientes/sombras decorativas sem função.

**Testes/validação:** contraste, foco, tema claro/escuro, zoom 200%, largura pequena e captura de tela.

**Aceite:** tokens documentados e aplicados ao componente piloto; sem regressão em tarefas.

---

## SEQ-27 — Padronizar componentes e redesenhar a experiência página por página

**Objetivo:** fazer a interface ajudar o servidor a executar tarefas, não apenas parecer mais moderna.

**Sequência obrigatória:** primeiro biblioteca compartilhada; depois uma rota por rodada.

### 27.1 Componentes compartilhados

Implementar e documentar, sem duplicar famílias existentes:
- `Button` e `IconButton` com variantes e tamanhos consistentes.
- `Field`/`FormField` com label, ajuda, erro, obrigatório e estado disabled.
- `SearchInput` com limpar, loading e acessibilidade.
- `StatusBadge` baseado em mapa semântico.
- `FilterBar` com filtros aplicados visíveis e remoção individual.
- `DataTable` com estados loading/empty/error, seleção, paginação e ordenação.
- `EmptyState`, `ErrorState`, `LoadingState` e `Skeleton`.
- `ConfirmDialog` para exclusão/reclassificação/ação irreversível.
- `OperationProgress` e componente de resultado parcial.

Os `TkButton`, `TkIconButton` e primitivos de tarefa devem migrar gradualmente para primitivas comuns; não manter dois designs concorrentes indefinidamente, mas também não remover os `Tk*` antes de equivalência visual, teclado e teste.

### 27.2 Padrão visual/funcional para cada página

Cada tela deve seguir a mesma hierarquia:
1. Título claro e descrição curta do propósito.
2. Ação principal única e evidente.
3. Busca e filtros próximos da lista, com filtros ativos explícitos.
4. Dados com hierarquia visual, sem excesso de cartões.
5. Ações frequentes visíveis; ações raras em menu contextual.
6. Estado de carregamento, vazio, erro e sem permissão distintos.
7. Mensagem de sucesso/falha clara e próxima ação.
8. Layout responsivo, navegação por teclado e foco visível.
9. Conteúdo não técnico: não mostrar `SSE`, `HMAC`, `RPC`, `worker`, `payload` ou `job` ao usuário comum.
10. Não esconder validações importantes atrás de toast temporário.

### 27.3 Ordem de redesenho das rotas

**A. `/dashboard`**
- Primeira dobra: pendências que exigem ação, operações em andamento e falhas recentes.
- KPIs secundários e gráficos abaixo.
- Cada pendência abre o registro/etapa exatos.
- Não chamar algo de atrasado/travado sem regra e prazo configurados.

**B. `/processos` e `/processos/$id`**
- Cabeçalho com número, modalidade, objeto, secretaria/unidade e status administrativo.
- Exibir checklist do que falta para a próxima ação.
- Histórico e dados do M2A não devem se confundir com os dados locais.
- Abas de itens, documentos, dotações, vínculos e integração quando aplicável.

**C. `/contratos`**
- Barra de busca/filtros, contagem, total com escopo explícito, tabela legível.
- Separar status administrativo de status M2A.
- Seleção em lote deve informar quantos itens foram selecionados e se é só a página ou todos filtrados.
- Ações Exportar, Baixar documentos, Sincronizar e Editar em lote devem explicar o escopo antes de executar.
- Mostrar resultado individual do lote; não só toast agregado.

**D. `/contratos/$id`**
- Cabeçalho com número, fornecedor, objeto, unidade/dotação e status.
- Abas claras: dados, itens/dotações, responsáveis, documentos, execução/publicação, integração e histórico.
- Pré-validação antes de enviar ao M2A, indicando exatamente o que falta.
- Diferenças entre estado local e remoto precisam ser visíveis antes de sincronizar.

**E. `/irp` e `/importar-contratos`**
- Usar fluxo por etapas com resumo e validação antes de gerar/enviar.
- Mostrar prévia de quantidades/valores e exceções por linha/unidade.
- Permitir voltar uma etapa sem perder o que já foi preenchido.
- Botão final deve dizer o efeito real: gerar processo, autorizar contratos, enviar ao portal, exportar arquivo.

**F. `/tarefas`**
- Preservar o Kanban como visão operacional, com cartões de leitura rápida e sem excesso de informação.
- A ficha lateral é o lugar para documentos, identificadores, responsáveis, fases e histórico.
- Arrastar deve ter alternativa explícita por botão/menu e funcionar por teclado.
- Não usar cores como único indicador de status.

**G. Cadastros (`/secretarias`, `/fornecedores`, `/fiscais`, `/gestores`)**
- Diferenciar secretaria, unidade administrativa e dotação.
- Autocompletar pessoas e fornecedor quando o cadastro existir.
- Mostrar onde o cadastro está sendo utilizado antes de inativar/excluir.
- CPF e demais dados restritos não devem aparecer em listagem ampla.

**H. Perfil, configurações, auditoria e login**
- Separar preferências pessoais das configurações globais.
- Explicar dispositivos confiáveis e permitir revogação segura.
- Auditoria com filtros, usuário, entidade, data, ação e detalhe estruturado.
- Login/recuperação com mensagens simples e sem revelar existência de conta.

### 27.4 Teste visual por rota

Para cada rota, validar pelo menos desktop 1440px, notebook 1366px e viewport móvel 390px, tema claro e escuro, teclado e leitor de tela básico. Capturar antes/depois para estados normal, loading, vazio, erro e ação crítica. Não concluir redesign baseado apenas em screenshot da tela cheia com dados fictícios.

**Aceite:** a rota segue a hierarquia definida; usuário consegue identificar o objetivo, o estado e próxima ação; testes e screenshots anexados à entrega.

---

## SEQ-28 — Padronizar busca global, filtros e tabelas

**Arquivos-alvo:** `src/components/layout/CommandPalette.tsx`, `src/lib/supabase-page.ts`, telas de listas, componentes de tabela/filtros e RPCs de pesquisa quando justificadas.

**Instruções:**
1. Corrigir navegação da busca: resultado de secretaria deve abrir a ficha/edição do registro exato, não apenas a lista.
2. Definir entidades pesquisáveis: processos, contratos, fornecedores, secretarias/unidades/dotações, demandas, servidores e itens conforme permissão.
3. Criar serviço de busca central com schemas e limites; aplicar filtros de papel no backend.
4. Escapar caracteres especiais da sintaxe PostgREST ou usar RPC preparada. Não interpolar texto arbitrário em `.or()` sem sanitização compatível.
5. Abort/cancelamento e controle de resposta antiga; estado `loading`, `empty`, `error` e resultados agrupados.
6. Definir limites e debounce; não disparar três queries a cada tecla se o termo não mudou.
7. Unificar filtros por tela e serialização de URL. Definir prioridade entre URL e preferências locais.
8. Paginação server-side com ordenação determinística e desempate por ID.
9. Diferenciar seleção da página, seleção de todos os filtrados e seleção explícita.
10. Exportação deve declarar o escopo: página, seleção ou todos os filtrados.
11. Corrigir CSV para escapar campos, aspas, quebras de linha e mitigar fórmula de planilha.
12. Não carregar milhares de registros no browser para filtrar localmente.

**Testes/validação:** pontuação, vírgula, parênteses, acento, CNPJ/CPF conforme política, número curto, query vazia, concorrência de paginação, resultado sem permissão e navegação exata.

**Aceite:** busca confiável, sem spinner infinito, sem filtro quebrado e sem divergência entre o escopo mostrado e exportado.

---

## SEQ-29 — Padronizar notificações, feedback e operações em andamento

**Objetivo:** separar aviso passageiro de evento que exige acompanhamento.

**Arquivos/áreas:** `src/lib/notify.ts`, `src/contexts/ProgressContext.tsx`, `src/components/layout/GlobalProgressTracker.tsx`, `AppShell.tsx`, hooks M2A e tela de tarefas.

**Instruções:**
1. Definir convenção de toast: sucesso breve, erro acionável, warning não bloqueante e confirmação apenas quando necessária.
2. Criar central/painel de operações em andamento baseado em jobs persistentes (SEQ-22), não em estado React isolado.
3. Para lote, mostrar progresso por grupo e resultado final por registro; evitar toast por cada item.
4. Exibir mensagens simples: o que aconteceu, o que foi salvo, o que falhou, o que pode ser tentado novamente.
5. Erros técnicos devem ser convertidos em mensagem amigável com identificador de suporte/correlation id. Não expor SQL, HTML remoto, stack trace, token ou payload.
6. Para falha de rede, preservar formulário/rascunho quando seguro e oferecer tentar novamente.
7. Para ação irreversível, mostrar confirmação com objeto afetado, quantidade e consequência.
8. Evitar sucesso antes da resposta real do servidor.
9. Padronizar aviso de sessão expirada sem perder o job persistido.

**Testes/validação:** falha de rede, sessão expirada, ação cancelada, erro parcial, sucesso e operação longa com navegação entre telas.

**Aceite:** feedback não duplica, não mente, não desaparece quando o usuário precisa dele e informa a próxima ação.

---

## SEQ-30 — Medir e melhorar performance sem otimização especulativa

**Objetivo:** remover gargalos medidos, não adicionar complexidade preventiva.

**Áreas:** bundle Vite, React, TanStack Query, PostgREST, tabelas, worker, geração de Excel/PDF/ZIP.

**Instruções:**
1. Criar baseline de tamanho de bundle, tempo inicial, navegação, consultas, tempo de export e memória durante arquivo grande.
2. Medir com perfis de dados sintéticos próximos do volume real, sem copiar PII.
3. Dividir imports pesados (ExcelJS, jsPDF, JSZip e gráficos) por rota/ação com lazy import onde necessário.
4. Revisar `defaultPreload: "intent"`, cache React Query e invalidações. Não desligar cache global sem analisar consultas.
5. Corrigir queries N+1, select excessivo, paginação offset em tabelas de alto volume e índices faltantes comprovados por `EXPLAIN` em homologação.
6. Não adicionar índice sem examinar plano e seletividade.
7. Medir memória e concorrência do worker, downloads e ZIPs.
8. Definir limites de upload/download e timeouts com base em uso observado.
9. Testar com conexão limitada e computador comum.

**Aceite:** números antes/depois, melhoria demonstrada e nenhuma regressão de dados/UX.

---

## SEQ-31 — Sincronizar documentação e checklist de liberação

**Objetivo:** garantir que a arquitetura real e as instruções operacionais reflitam o que foi implementado e testado.

**Arquivos-alvo:** `docs/architecture/`, `docs/security/`, `docs/operations/`, `.cursor/rules/`, `.cursor/skills/planeja-mapa/SKILL.md`.

**Instruções:**
1. Atualizar overview, modules, dependencies, critical flows, deploy e index-status.
2. Corrigir contagem de migrations, rotas, tabelas e functions a partir de inventário automatizado.
3. Documentar topologia real de produção, homologação e local.
4. Documentar rotação de chave HMAC, deploy coordenado Edge/worker, rollback e procedimento de revogação.
5. Documentar backup, restore, RPO/RTO e execução de restore de teste.
6. Atualizar `.cursor/rules` com arquitetura confirmada e regras contra mudança ampla.
7. Não registrar secrets ou dados reais.
8. Criar checklist pré-release e pós-release, mas não executar deploy.

**Aceite:** documentação corresponde aos arquivos e configurações verificadas; todas as tarefas possuem evidência e estado real.

---

## 15.4 Modelo obrigatório de relatório ao final de cada tarefa

Claude deve terminar cada rodada com este formato e preencher todos os campos. Não usar “corrigido” sem prova.

```text
TAREFA: SEQ-XX — [nome]
ESTADO: CONCLUÍDA | CONCLUÍDA COM RESSALVA | BLOQUEADA | PENDENTE

1. O que foi inspecionado
- [arquivos e funções lidos]

2. O que foi alterado
- [caminho do arquivo] — [alteração concreta]

3. O que foi preservado
- [fluxos/regras/dados/contratos que não foram alterados]

4. Testes executados
- [comando] — PASSOU/FALHOU/NÃO EXECUTADO
- [teste de segurança/regressão específico]

5. Evidência
- [resultado observável, assert, screenshot, contagem ou diff]

6. Pendências e riscos
- [tudo o que não foi resolvido ou que depende de ambiente real]

7. Migrações/configuração
- [nenhuma / migration criada mas não aplicada / ajuste local]
- Confirmar expressamente que produção não foi alterada.

8. Próxima tarefa liberada
- [SEQ seguinte] ou “nenhuma, há bloqueio”.
```

**Proibido:** dizer “tudo certo”, “seguro”, “100% corrigido” ou “testado em produção” sem evidência correspondente.

---

## 15.5 Prompt-base para iniciar cada tarefa

Copiar o texto abaixo e substituir somente o código/nome da tarefa e o bloco de instruções específico.

```text
Vamos executar exclusivamente a tarefa SEQ-XX deste anexo do relatório de auditoria do Planeja.

Leia a tarefa SEQ-XX inteira e confira suas dependências. Não execute nenhuma outra tarefa do plano.
Antes de editar, confirme branch, commit e git status. Leia os arquivos-alvo completos e localize seus consumidores, importadores, chamadas, policies ou endpoints relacionados.

Trabalhe com a menor alteração que resolva o escopo. Preserve os fluxos existentes. Não altere dados, schema remoto, secrets, configuração de produção, não faça deploy, push, commit ou migração remota.

Crie/ajuste os testes exigidos pela tarefa. Execute os testes e os checks pertinentes. Não marque como concluído um teste que não rodou. Não substitua uma correção real por mock, botão escondido, validação apenas no front ou mensagem de sucesso fictícia.

Se surgir uma dependência não prevista, uma regra de negócio ambígua, um conflito com dado legado ou uma falha em teste, pare nesse ponto e reporte. Não amplie o escopo por conta própria.

Ao terminar, preencha integralmente o modelo da seção 15.4, informe o diff e declare se a próxima tarefa está liberada. Aguarde nova instrução.
```

---

## 15.6 Portões de segurança que não podem ser pulados

| Portão | Só liberar a próxima etapa quando... |
|---|---|
| Segurança do worker | Rotas privadas negam acesso sem HMAC; protocolo assina método/caminho/corpo; replay é bloqueado; proxy tem allowlist; SSRF tem testes negativos. |
| Segurança do banco | Inventário completo; matriz de permissões aprovada; migrations novas; testes por role e Storage passando. |
| Recuperação | Backup declara escopo; não omite objetos silenciosamente; import não usa chave pública; restore em ambiente isolado foi concluído. |
| Integridade de dados | Relatório read-only aprovado; regras de dotação/pessoa/status decididas; migrações aditivas e reconciliação demonstradas. |
| Integração M2A | Estados definidos; escrita idempotente; jobs persistentes; reinício e reconciliação testados. |
| Refatoração | Testes de regressão disponíveis; uma página extraída por rodada sem alterar comportamento. |
| Design | Tokens e componentes aprovados; cada rota validada em estados normal/loading/empty/error e em resoluções previstas. |
| Liberação | CI verde; revisão humana; backup recente; rollback documentado; deploy explicitamente autorizado. |

---

## 15.7 Decisões que precisam do responsável, não do Claude

Estas decisões não devem ser inventadas pelo agente:

1. Qual referência Supabase é realmente produção e qual é homologação.
2. Onde o worker roda hoje e qual é o caminho de rede autorizado (Windows/Cloudflare Tunnel, VPS ou outra opção).
3. Quais papéis podem consultar todos os processos/contratos ou apenas os registros de suas secretarias/unidades.
4. Quais buckets e tabelas devem fazer parte do backup integral e quais têm retenção/exclusão deliberada.
5. Qual o significado histórico de `sucesso`, `enviado`, `pendente` e `erro` no fluxo M2A.
6. Se alteração de fiscal/gestor/preposto deve atualizar somente snapshot do contrato, cadastro da pessoa, vínculo com secretaria ou mais de um deles.
7. Como representar unidades administrativas e dotações múltiplas sem alterar vínculos históricos.
8. Quais operações M2A podem ser repetidas automaticamente e quais exigem reconciliação/manual.
9. Quais dados podem aparecer em dashboard, busca global, logs e exportações por papel.
10. Qual identidade visual final será aprovada. A recomendação técnica é consolidar a identidade existente antes de qualquer troca estética.

---

## 15.8 Critério final de conclusão

O conjunto só estará concluído quando todas as tarefas `SEQ-00` a `SEQ-31`, incluindo as subtarefas `SEQ-14A`, `SEQ-19A` a `SEQ-19D` e `SEQ-22A` estiverem com evidências anexadas, as ressalvas críticas resolvidas, os testes de segurança e regressão aprovados, a restauração comprovada em ambiente isolado e a revisão humana final registrada.

A conclusão não exige implementar funcionalidades não previstas nem redesenhar por gosto pessoal. Exige que o Planeja tenha segurança comprovável, integridade de dados, fluxos operacionais previsíveis, interface coerente e capacidade de recuperação.

**Estado deste anexo na geração:** todas as tarefas `PENDENTE`. Este documento é um plano de trabalho, não um certificado de correção.
