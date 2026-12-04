# Catálogo do m2a-proxy

A função continua recebendo `path` e `method` do navegador. O catálogo em `supabase/functions/m2a-proxy/catalog.ts` é a lista que pode seguir para o worker. Caminho fora dela responde `403`. O navegador não recebe a URL do worker nem a assinatura.

Papel exigido em todas as operações abaixo: `admin`, `gestor` ou `operador`. `consulta` responde `403`. A divisão fina entre esses papéis fica para a matriz de permissões; esta tarefa não cria regra nova de secretaria ou de papel.

O limite de uso fica na memória da instância da função, por usuário e operação, em janela de 60 segundos. Outra instância não compartilha esse contador.

## Operações

| Nome | Verbo e rota | Resposta | Corpo | Limite |
|---|---|---|---|---|
| `processos.sync` | `POST /processos/sync` | JSON | só `m2a_processo_url` | 8 KB, 120/min |
| `processos.srp.criar` | `POST /processos/srp/criar` | SSE | payload de criação SRP | 4 MB, 30/min |
| `processos.comum.criar` | `POST /processos/comum/criar` | SSE | o mesmo payload, sem `data_consolidacao` | 4 MB, 30/min |
| `contratos.processar` | `POST /contratos/processar` | SSE | payload de envio do contrato | 4 MB, 30/min |
| `contratos.diagnosticar` | `POST /contratos/diagnosticar` | JSON | o mesmo payload de envio | 4 MB, 30/min |
| `contratos.sincronizar` | `POST /contratos/sincronizar` | JSON | só `m2a_contrato_id` numérico | 4 KB, 120/min |
| `worker.status` | `GET /auth/status` | JSON | sem corpo e sem consulta | 30/min |
| `numeracao.consultar` | `GET /numeracao` | JSON | sem corpo; consulta `ano` e `secretarias` | 120/min |
| `documentos.baixar` | `POST /documentos/baixar` | binário | `documentos`, `archive`, `filename` | 1 MB, 30/min |
| `documentos.baixar.stream` | `POST /documentos/baixar/stream` | SSE | `documentos`, `filename` | 1 MB, 30/min |
| `documentos.baixar.jobs` | `POST /documentos/baixar/jobs` | JSON | `documentos`, `filename` | 1 MB, 30/min |
| `documentos.baixar.jobs.status` | `GET /documentos/baixar/jobs/:jobId` | JSON | sem corpo | 120/min |
| `documentos.baixar.arquivo` | `GET /documentos/baixar/arquivo/:jobId` | binário | sem corpo | 30/min |
| `atas.saldos` | `GET /atas/:ataId/saldos-por-secretaria` | JSON | sem corpo; consulta `refresh` e `m2a_processo_id` | 120/min |
| `atas.participantes.garantir` | `POST /atas/:ataId/participantes/garantir` | JSON | `data`, `alvos`, `ugsDisponiveis` | 256 KB, 30/min |

A lista de `documentos` aceita até 400 itens. Campo fora dessa forma responde `400`. Consulta que a rota não lista responde `400`. Método que não seja `GET` ou `POST` responde `400`. A rota inteira do pedido, antes do `?`, não pode ter `%`, `..`, `//`, `\` ou URL absoluta.

SSE e binário continuam repassados em stream. A resposta só devolve `Content-Type`, `Content-Disposition` quando existe, e os cabeçalhos de stream. Não copia `Set-Cookie`.

## Fora do proxy

O worker ainda tem estas rotas, protegidas pelo HMAC, mas a função não as encaminha:

- `POST /auth/refresh`
- `POST /contratos/processar/json`
- `POST /documentos/diagnostico`
- `GET /atas/:ataId/participantes`, `participantes-itens` e `consumo`
- `GET /processos/:id` e as leituras aninhadas de atas

O pedido inteiro da função também só aceita `path`, `method`, `body` e `idempotency_key`.
