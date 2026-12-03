# HMAC v1 do worker

Contrato entre `supabase/functions/m2a-proxy/hmac-v1.ts` e `vps-worker/src/hmac.js`. O navegador não recebe a chave.

## Material assinado

Uma linha por campo, separadas por `\n`, sem espaço no fim:

```text
v1
<keyId>
<timestamp>
<nonce>
<METHOD>
<caminho e consulta canônicos>
<content-type>
<sha256 hex do corpo bruto>
```

- `keyId` é `current` ou `previous`. Ausente no pedido vale `current`.
- `timestamp` é milissegundos em texto.
- `nonce` tem 32 caracteres hexadecimais.
- `METHOD` vai em maiúsculas.
- Corpo vazio tem content-type vazio e o hash de string vazia.
- Corpo presente usa content-type `application/json` e o texto exato enviado, não um objeto regravado.

## Caminho e consulta

- A barra final do caminho sai, exceto em `/`.
- A consulta é decodificada, ordenada por nome e valor, e codificada de novo com `encodeURIComponent`.
- `a=1&b=2` e `b=2&a=1` assinam o mesmo material.
- Um parâmetro repetido permanece repetido, na ordem do valor.

## Chave e janela

- `current` usa `SHARED_SECRET` no worker e `M2A_WORKER_SHARED_SECRET` na função.
- `previous` usa `SHARED_SECRET_PREVIOUS`, só no worker, durante a troca.
- Qualquer outro `X-Key-Id` responde `unknown_key`.
- A janela padrão é 120000 ms. `HMAC_MAX_SKEW_MS` altera só o worker.
- A comparação do digest exige 64 hexadecimais e usa comparação em tempo constante.
- O formato antigo `timestamp.corpo` continua aceito sem `X-Signature-Version`, para a função que ainda não envia v1.

## Ordem de publicação e retorno

1. Publicar o worker primeiro. Ele aceita v1 e o formato antigo.
2. Publicar a função `m2a-proxy`, que passa a enviar v1 com `X-Key-Id: current`.
3. Para voltar a função, o worker continua aceitando o formato antigo.
4. Para voltar o worker enquanto a função já envia v1, a função também precisa voltar. Senão as rotas privadas respondem 401.
5. Na troca de chave, gravar a chave antiga em `SHARED_SECRET_PREVIOUS`, a nova em `SHARED_SECRET` e na função, e só então remover a anterior.

O nonce v1 e a repetição do formato antigo ficam no diretório descrito em `docs/security/worker-replay.md`. A janela de tempo não substitui esse registro.
