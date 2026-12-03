# Download por URL no worker

O navegador baixa um arquivo local direto do Storage. Quando o ZIP mistura arquivo local e documento do portal, `DocumentosEditor` pede uma URL assinada do bucket `contrato-documentos` e envia essa URL ao worker. O worker não tem chave do Storage, então a URL assinada continua necessária.

`vps-worker/src/safe-url.js` só aceita essa URL quando:

- o protocolo é `https` e a porta é 443;
- não há usuário nem senha na URL;
- o host é exatamente `bgvbfobqtqvwudxkpcuh.supabase.co`, ou o valor de `SUPABASE_STORAGE_HOST`;
- o caminho começa em `/storage/v1/object/sign/contrato-documentos/` e não contém `..` nem codificação ambígua;
- o DNS devolve só endereços públicos. Loopback, rede privada, link-local, multicast, reservado e IPv6 local são recusados, inclusive o endereço de metadata e IPv4 mapeado em IPv6;
- a conexão usa o endereço já conferido, com o nome original só no TLS. Não há uma segunda consulta DNS;
- resposta 3xx é recusada e o destino do redirecionamento não é buscado;
- o arquivo cabe em 20 MB e o tipo é PDF, ZIP, documento de escritório, imagem, texto ou `application/octet-stream`.

`file:`, `ftp:`, `gopher:` e `data:` não passam. A URL e o token não são gravados em log. Destino fora da política responde `400` com `url não permitida`, antes de conectar.
