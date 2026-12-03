# Anti-replay e idempotência do worker

O worker de produção é um processo na máquina Windows, com escuta em `127.0.0.1`. O registro fica no disco dessa máquina, em `vps-worker/data/replay` ou no caminho de `REPLAY_STORE_DIR`. A criação do arquivo usa `link` exclusivo. Outro processo no mesmo diretório enxerga o mesmo registro. Outra máquina não entra na topologia atual e não compartilha esse diretório.

Se o diretório não puder ser criado ou escrito, a rota privada responde `503` com `replay_store_unavailable`. `/health` continua público.

## Nonce

- O nonce v1 tem 32 hexadecimais e é gravado com validade igual à janela `HMAC_MAX_SKEW_MS` (padrão 120000 ms).
- A mesma apresentação, inclusive simultânea, é recusada com `replayed_nonce`.
- Um processo novo, apontando para o mesmo diretório, também recusa o nonce já gravado.
- O formato antigo não tem nonce. A assinatura válida é gravada pelo hash e a mesma assinatura não passa de novo dentro da janela.
- A limpeza apaga arquivo vencido. Ela roda no máximo a cada 60 segundos e não escreve o nonce em log.

## Idempotency-Key

O cabeçalho `Idempotency-Key` não entra no HMAC. O nonce continua único por pedido HTTP. A chave identifica a operação lógica e pode se repetir num retry.

A função `m2a-proxy` envia essa chave nas operações abaixo. Se o cliente mandar `idempotency_key` no JSON do proxy, esse valor é usado. Ele precisa casar com `[A-Za-z0-9._:-]{16,200}`. Se o cliente não mandar, a função calcula o hash do método, do caminho canônico e do corpo bruto. Um corpo diferente produz outra chave.

| Operação | Efeito | Repetição com a mesma chave |
|---|---|---|
| `POST /processos/srp/criar` | Cria processo SRP no portal | Devolve o SSE terminal já gravado |
| `POST /processos/comum/criar` | Cria processo comum no portal | Devolve o SSE terminal já gravado |
| `POST /contratos/processar` | Envia o contrato ao portal | Devolve o SSE terminal já gravado |
| `POST /atas/:ataId/participantes/garantir` | Inclui participantes que ainda faltam | Devolve o JSON gravado |

`POST /contratos/processar/json` continua no worker, para chamada local. O proxy não encaminha essa rota.

Fora dessa lista, a ausência da chave mantém o comportamento anterior. Download de documento (`/documentos/baixar` e `/documentos/baixar/stream`) busca arquivo já existente e não grava resultado idempotente. Sincronização e diagnóstico continuam leitura.

A mesma chave com outro corpo responde `409 idempotency_conflict` e não chama o portal. A mesma chave ainda em execução responde `409 operation_in_progress`. Chave diferente executa outra operação.

O resultado fica retido por `IDEMPOTENCY_TTL_MS` (padrão 86400000 ms). A trava de execução dura `IDEMPOTENCY_LOCK_MS` (padrão 7200000 ms). Erro ou cancelamento sem `processoId`, `dfdId` ou `m2a_contrato_id` apaga a trava, para o mesmo pedido poder tentar de novo. Com um desses identificadores, o retry devolve o resultado gravado e não inicia outra ação remota.

Se o processo cair depois de criar o registro remoto e antes de gravar o resultado, a trava permanece até o prazo. Depois desse prazo, a limpeza remove a trava e um retry pode executar de novo. Esse intervalo é o limite conhecido desta versão.
