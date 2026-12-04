# Validação local

SEQ-02. Os comandos não leem `.env` real e não chamam Supabase, worker ou portal.

```bash
bun run lint
bun run typecheck
bun run test
bun run test:worker
bun run build
```

`bun run test` cobre a fixture sintética, o contrato da auditoria, a redação do payload, a ordem do inventário, a listagem de storage, o checksum do backup, o plano do importador, o manifesto embutido no navegador, a leitura exclusiva de `scripts/diagnostico-dominio.sql` o filtro de secretaria por nome em `scripts/dominio-orcamentario.test.mjs` e a frase de `bad_signature` em `scripts/proxy-error.test.mjs`. O comando carrega os módulos `.ts` desses testes com `scripts/register-strip-types.mjs`, porque o CI usa Node 20. Esse teste não abre banco. `bun run test:bundle`, depois do build, procura no `dist/` planilha, backup e segredo. `bun run test:worker` cobre HMAC, rota sem assinatura, URL de download, nonce persistente, idempotência e o catálogo do `m2a-proxy`. Esse catálogo é `.ts` e entra pelo mesmo carregador, porque o Node 20 do CI não tem `--experimental-strip-types`. O teste do worker grava credenciais sintéticas no processo antes de carregar o código, usa um diretório temporário para o registro e não abre conexão para os destinos recusados.

`CONTRATO GENEROS - BOM JESUS 2.xlsx` está rastreado na raiz, com 26140 bytes. O nome indica planilha operacional, não fixture de teste. O conteúdo não foi aberto. Ela permanece no Git até decisão do responsável e não entra no manifesto.

O workflow `.github/workflows/validate.yml` executa essa sequência em `main`, `dev` e pull request, sem secrets. A publicação em Pages só começa depois que esse workflow passa em um push de `main`.

Não há suíte de banco local. RLS ao vivo, Storage e restauração em projeto isolado ficam para execução humana quando existir homologação.
