# Worker M2A em um PC Windows

Um computador Windows fica ligado o tempo todo e roda o `vps-worker`. Um túnel da Cloudflare entrega um endereço HTTPS fixo. As outras pessoas não instalam nada: abrem o site de qualquer lugar. O navegador fala com o Supabase. Quando a ação é do portal M2A, a edge `m2a-proxy` chama esse endereço, e o pedido chega neste PC.

Login, Acompanhamento, processos e contratos não passam por este PC. Só sync, envio, documentos e IRP.

Não é preciso IP fixo nem abrir porta no roteador. O túnel sai de dentro da rede. O código do worker não muda.

O que derruba o M2A para todo mundo: o PC dormir, reiniciar sem os programas subirem, a internet cair, ou o segredo do worker ficar diferente do segredo do Supabase. O restante do sistema continua no ar.

Não desligue a VPS antiga até um envio real funcionar por este caminho.

## O que separar antes de começar

- O arquivo `vps-worker/.env` já iniciado no Mac. Leve numa pendrive. Não envie por e-mail e não faça commit. Ele tem usuário, senha do portal e o `SHARED_SECRET`.
- Uma conta Cloudflare e um domínio nessa conta. Sem domínio o endereço muda cada vez que o túnel reinicia, e o Supabase deixa de achar o worker.
- O repositório `https://github.com/sistemasathos/planeja-ia.git`. Se for privado, entre no GitHub neste Windows antes de clonar.

No `.env`, estes valores precisam ficar assim:

- `M2A_BASE_URL`: o endereço do portal de vocês.
- `M2A_USERNAME` e `M2A_PASSWORD`: a conta de serviço do portal.
- `SHARED_SECRET`: o valor que já está no arquivo. Não gere outro, senão o Supabase e o PC ficam diferentes.
- `HOST=127.0.0.1` e `PORT=8080`. O worker não fica exposto na rede. Só o túnel fala com ele.

## 1. Impedir o sono

Ligue o PC na tomada. Em Configurações, Sistema, Energia, com o cabo conectado, coloque tela e suspensão em Nunca.

No PowerShell como administrador:

```powershell
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
powercfg /change monitor-timeout-ac 10
```

A tela pode apagar. A máquina não pode suspender nem hibernar. Desative também a suspensão ao fechar a tampa, se for notebook: Opções de energia, "Ao fechar a tampa", Conectado, "Não fazer nada".

## 2. Instalar os programas

No PowerShell:

```powershell
winget install --id Git.Git -e --accept-package-agreements --accept-source-agreements
winget install --id OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements
winget install --id Cloudflare.cloudflared -e --accept-package-agreements --accept-source-agreements
```

Feche o PowerShell e abra outro, para o `PATH` atualizar. Confira:

```powershell
git --version
node --version
cloudflared --version
```

O Node precisa ser 20 ou mais novo.

## 3. Baixar o projeto e provar o worker

```powershell
cd C:\
git clone https://github.com/sistemasathos/planeja-ia.git planeja
cd C:\planeja\vps-worker
npm install --omit=dev
```

Copie o `.env` da pendrive para `C:\planeja\vps-worker\.env`, por cima do que não existe. Não copie o `.env` para outra pasta e não o suba no Git.

Suba o worker na janela e deixe essa janela aberta:

```powershell
cd C:\planeja\vps-worker
node src/server.js
```

Noutra janela:

```powershell
curl http://127.0.0.1:8080/health
```

A resposta traz `"ok":true`. Se o Node recusar por variável ausente, o `.env` está incompleto. Se o health responder e o log mostrar falha de login no M2A, usuário ou senha do portal estão errados. Pare o teste com Ctrl+C só depois do health ok. No passo 6 ele volta a subir sozinho.

## 4. Criar o túnel

No navegador, entre em https://dash.cloudflare.com e confirme que o domínio está nessa conta, com os nameservers da Cloudflare.

No PowerShell:

```powershell
cloudflared tunnel login
```

Abre uma página. Escolha o domínio e autorize. Isso grava um certificado em `C:\Users\SEU_USUARIO\.cloudflared\`.

```powershell
cloudflared tunnel create planeja-m2a
```

O comando imprime um UUID e grava `C:\Users\SEU_USUARIO\.cloudflared\<UUID>.json`. Anote o UUID.

Crie `C:\Users\SEU_USUARIO\.cloudflared\config.yml` com o UUID e o nome que você escolheu. Exemplo, se o nome for `m2a.seudominio.com.br`:

```yaml
tunnel: COLE-O-UUID
credentials-file: C:\Users\SEU_USUARIO\.cloudflared\COLE-O-UUID.json

ingress:
  - hostname: m2a.seudominio.com.br
    service: http://127.0.0.1:8080
  - service: http_status:404
```

A última linha é obrigatória. O arquivo usa espaços, não tab.

Publique o nome:

```powershell
cloudflared tunnel route dns planeja-m2a m2a.seudominio.com.br
```

Isso cria o registro DNS na Cloudflare. Não crie outro registro A para o mesmo nome.

Prove, com o `node src/server.js` ainda rodando:

```powershell
cloudflared tunnel --config C:\Users\SEU_USUARIO\.cloudflared\config.yml run planeja-m2a
```

De outro computador, ou do celular fora do Wi-Fi:

```text
https://m2a.seudominio.com.br/health
```

Tem de responder `ok`. Pare esse `cloudflared` de teste com Ctrl+C. O serviço do passo 5 assume o lugar.

## 5. Túnel sempre ligado

Abra o PowerShell como administrador:

```powershell
cloudflared service install --config C:\Users\SEU_USUARIO\.cloudflared\config.yml
```

O serviço se chama `Cloudflared` e sobe com o Windows, antes mesmo de alguém entrar na conta. Confira:

```powershell
Get-Service Cloudflared
```

O estado fica `Running`. Se ficar parado, o serviço roda como Sistema e não enxergou o arquivo. Copie a pasta `.cloudflared` inteira para `C:\Windows\System32\config\systemprofile\.cloudflared\` e rode de novo o `service install` com o `config.yml` dessa pasta.

## 6. Worker sempre ligado

O `node src/server.js` da janela morre quando a janela fecha. Crie `C:\planeja\vps-worker\start-worker.cmd`:

```bat
@echo off
cd /d C:\planeja\vps-worker
"C:\Program Files\nodejs\node.exe" src\server.js >> C:\planeja\vps-worker\worker.log 2>&1
```

Se o `where.exe node` mostrar outro caminho, use esse caminho no `.cmd`.

No PowerShell como administrador, a tarefa sobe na inicialização e reinicia se cair:

```powershell
schtasks /Create /TN "PlanejaM2AWorker" /SC ONSTART /RL HIGHEST /F /TR "C:\planeja\vps-worker\start-worker.cmd"
schtasks /Run /TN "PlanejaM2AWorker"
```

Espere uns segundos e repita o health local e o health do endereço público. Os dois respondem `ok` sem nenhuma janela aberta.

Reinicie o Windows uma vez. Espere dois minutos, sem entrar na sessão se quiser provar o boot, e chame de novo `https://m2a.seudominio.com.br/health`. Se não responder, entre na máquina e leia `C:\planeja\vps-worker\worker.log`.

## 7. Apontar o Supabase

No Mac, onde a CLI já está autenticada, use o mesmo `SHARED_SECRET` do `.env` do Windows:

```bash
supabase secrets set \
  M2A_WORKER_URL=https://m2a.seudominio.com.br \
  M2A_WORKER_SHARED_SECRET=o-valor-do-env
```

Não cole o segredo no chat nem no Git. Se os dois lados divergirem, o envio volta `401 bad_signature`.

Abra o site, faça um sync de processo ou um envio pequeno e confira o `worker.log`. Só então desligue a VPS antiga.

## Quando algo falhar

- Health local falha e o público também: o Node não está no ar. Leia `worker.log`. Variável ausente ou senha do portal são as causas comuns.
- Health local ok e o público falha: o túnel. `Get-Service Cloudflared` e o registro DNS do passo 4.
- `401 bad_signature`: o segredo do `.env` e o `M2A_WORKER_SHARED_SECRET` do Supabase estão diferentes.
- Login do portal falha no log: usuário, senha ou `M2A_BASE_URL`.
- Funciona até o PC dormir: volte ao passo 1. A tomada sozinha não impede a suspensão.
