# Estado do worker e do portal

`GET /health` continua público e responde só `ok`, `service`, `build` e `uptime_s`.

`GET /auth/status` exige a assinatura do proxy. A resposta tem só `worker`, `portal`, `session` e `checked_at`. Não devolve HTML, cookie, usuário nem senha.

- `portal: down` — o processo está vivo e o portal não respondeu em 3 segundos.
- `session: absent` — o portal respondeu e o worker ainda não tem sessão.
- `session: expired` — a sessão guardada caiu na página de login.
- `session: active` — a sessão passou dessa verificação.

O resultado fica em cache por 30 segundos. Chamadas nesse intervalo não consultam o portal de novo. O proxy também limita essa operação a 30 pedidos por minuto.

O indicador no topo da aplicação começa em "Verificando portal". Verde só aparece depois de `session: active`. Worker ou túnel fora vira "Worker indisponível". O envio fica disponível quando o portal respondeu, mesmo sem sessão, porque o worker entra no portal na hora da operação.
