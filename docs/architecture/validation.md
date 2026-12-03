# Validação local

SEQ-02. Os comandos não leem `.env` real e não chamam Supabase, worker ou portal.

```bash
bun run lint
bun run typecheck
bun run test
bun run test:worker
bun run build
```

`bun run test` cobre a fixture sintética, a policy de `audit_logs`, a ordem do inventário e o manifesto embutido no navegador. `bun run test:bundle`, depois do build, procura no `dist/` planilha, backup e segredo. `bun run test:worker` cobre HMAC, rota sem assinatura e URL de download. O teste do worker grava credenciais sintéticas no processo antes de carregar o código.

`CONTRATO GENEROS - BOM JESUS 2.xlsx` está rastreado na raiz, com 26140 bytes. O nome indica planilha operacional, não fixture de teste. O conteúdo não foi aberto. Ela permanece no Git até decisão do responsável e não entra no manifesto.

O workflow `.github/workflows/validate.yml` executa essa sequência em `main`, `dev` e pull request, sem secrets. A publicação em Pages só começa depois que esse workflow passa em um push de `main`.

Não há suíte de banco local. RLS ao vivo, Storage e restauração em projeto isolado ficam para execução humana quando existir homologação.
