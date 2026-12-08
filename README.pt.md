# NKPS — Ninja Kiwi Private Server

[English](README.md) · [Español](README.es.md) · **Português**

**Autor: [soynuevecito999-rgb](https://github.com/soynuevecito999-rgb).** Código aberto sob MIT — se você usar, fizer fork ou
redistribuir, mantenha este crédito.

Servidor local que traz de volta os serviços mortos da **Mochi Media** no
**Ninja Kiwi Archive** (Steam): leaderboards, envio de pontuação, Mochi Coins —
e um lobby de **co-op do Bloons TD5** totalmente local. Tudo roda dentro do
processo do jogo, em `127.0.0.1:8099`. Sem Node.js, sem Python, sem serviço em
segundo plano e sem contas extras.

> Projeto não oficial. Sem vínculo, aval ou suporte da Ninja Kiwi.
> **Este repositório não inclui arquivos do jogo nem assets da Ninja Kiwi** —
> você precisa da sua própria cópia na Steam.

---

## O que faz

| Peça | Estado |
|---|---|
| Patch de rede dentro do `app.asar` (reversível, backup 1:1) | Funciona |
| Servidor local: leaderboards, envio, moedas, loja | Funciona — dados em `%APPDATA%\Ninja Kiwi Archive\nkps\data.json` |
| `MochiLC.swf` / `services.swf` substitutos (AS3, compilado com Haxe) | Funciona no jogo: handshake, painel do board, envio de score |
| Log de cada request de cada jogo | Funciona — `%APPDATA%\Ninja Kiwi Archive\nkps\logs\requests.log` |
| Co-op do BTD5 (lobby `:5577`, policy `:843`, partidas `:8150+`) | Emulado; funciona num PC, numa LAN ou num servidor hospedado — verificado com uma partida real |
| Servidores TCP do SAS3 (`:8044`), SAS4 (`:8124`) e Battles (`:4480`) | **Ainda não** emulados (protocolos binários) |

---

## Requisitos

- Windows 10 / 11, 64 bits.
- **Ninja Kiwi Archive** instalado pela Steam (em qualquer disco).
- Abrir o jogo uma vez antes de instalar, para ele baixar o plugin privado de
  Flash (32 MB).
- Cerca de 2 MB livres. Direitos de administrador apenas se o jogo estiver em
  `Program Files` (o script pede sozinho).

## Instalar

1. **Feche o jogo e a Steam.**
2. Dê um duplo clique em **`install.bat`** e aceite o UAC se aparecer.
3. Abra o jogo pela Steam.

O script acha o jogo sozinho nos caminhos usuais da Steam. Se não achar, cole o
caminho quando ele pedir, ou defina `NKA_PATH` antes:

```bat
set "NKA_PATH=D:\Games\Ninja Kiwi Archive"
install.bat
```

O que ele faz, na ordem: copia `src\patch\*.js` e os dois SWF para
`<jogo>\resources\nkps` e depois aplica o patch em `resources\app.asar`,
guardando um backup byte a byte como `app.asar.nkps-backup`.

### Confirmar que funcionou

Com o jogo aberto, abra no navegador:

```
http://127.0.0.1:8099/health
```

Deve responder `{"ok":true,"service":"NKPS",...}`. No jogo, abra um painel de
leaderboard ou a loja de moedas; o log de requests vai sendo preenchido em
`%APPDATA%\Ninja Kiwi Archive\nkps\logs\requests.log`.

## Dar a si mesmo moedas Mochi

A carteira é só um número em `%APPDATA%\Ninja Kiwi Archive\nkps\data.json`
(`wallet.coins`), então não precisa de editor de memória nem de Cheat Engine:

```bat
give-coins.bat            :: 999999
give-coins.bat 999        :: exatamente 999
give-coins.bat max        :: 999999999
give-coins.bat reset      :: volta ao padrão de 5000
```

Ele fecha o jogo se estiver aberto (o servidor mantém a carteira em memória e
reescreveria o arquivo no próximo save), deixa um backup com data ao lado do
`data.json` e grava o JSON em UTF-8 **sem BOM** — com BOM o `JSON.parse` falha,
o servidor volta aos valores padrão e você perde seus leaderboards.

## Desinstalar

Duplo clique em **`uninstall.bat`**. Ele restaura o `app.asar` a partir de
`app.asar.nkps-backup` e apaga `resources\nkps`.

Seus dados, moedas e logs ficam em `%APPDATA%\Ninja Kiwi Archive\nkps` — apague
essa pasta também se quiser começar do zero. Não mexe no registro, nem no
`hosts`, nem em DNS, nem intercepta TLS.

## Remover o Adobe Flash do sistema (opcional)

`remove-adobe-flash.bat` desinstala o Adobe Flash Player PPAPI **sem quebrar o
Archive**, porque o jogo não usa o plugin do sistema: usa a própria cópia em
`%APPDATA%\Ninja Kiwi Archive\flash\system\pepflashplayer.dll` (verificado: é
byte a byte igual ao `pepflashplayer64_*.dll` do sistema).

Primeiro copia esse plugin para `backup\`, tenta uma desinstalação silenciosa,
recorre ao desinstalador da Adobe se os arquivos continuarem lá e, no fim,
confere a cópia privada e a restaura do backup se faltar.

## Co-op do Bloons TD5 (local)

O jogo pede o servidor de co-op por duas cookies (`HYDAR_IP` e `BTD5_PORT`, as
mesmas que *Settings → MP/Save Server* edita). O NKPS as grava apenas para o SWF
do BTD5, então o co-op deixa de depender de `flash.hydar.xyz`:

- lobby em `127.0.0.1:5577` (o mesmo protocolo de texto do original),
- policy server em `:843` (o que o Flash exige antes de abrir o socket),
- um servidor de partida por sala em `:8150`, `:8151`, … que retransmite os
  eventos entre os dois jogadores.

**Para jogar:** abra o jogo → **Co-op → Quick Match** com o outro jogador na
fila, ou **Create / Join Private Match** com o mesmo nome de sala. Em sala
privada o mapa é escolhido pelo host; no Quick Match o servidor sempre entrega
`ExpressShipping` (o único mapa verificado de ponta a ponta com este relay).

As configurações ficam em `%APPDATA%\Ninja Kiwi Archive\nkps\coop.json` (criado
no primeiro início do jogo):

```json
{
  "mode": "local",
  "host": "127.0.0.1",
  "lobbyPort": 5577,
  "policyPort": 843,
  "gamePortBase": 8150
}
```

- `host`: endereço gravado na cookie. `127.0.0.1` para o mesmo PC, `auto` para o
  IP de LAN desta máquina (para outra máquina entrar), ou um IP fixo.
- `mode: "public"` desliga o lobby local e mantém o servidor original.

**Duas pessoas diferentes:**

- **outro PC na sua LAN** — na máquina que hospeda use `"host": "auto"` e libere
  as portas `5577`, `843` e `8150-8213` no firewall/roteador;
- **duas janelas do Archive no mesmo PC** — possível, mas dividem a conta
  Steam/NK (mesmo id de jogador). Não testado; o que está testado é uma janela
  real do jogo contra um segundo cliente.

Estado sem abrir o jogo:

```
http://127.0.0.1:8099/nkapi/coop
http://127.0.0.1:8099/nkapi/coop?cookies=1    (cookies gravadas)
```

Log: `%APPDATA%\Ninja Kiwi Archive\nkps\logs\coop.log`.

## Quick Match global — um servidor, todo mundo

O lobby é um protocolo de texto sobre TCP, então não precisa rodar dentro do
jogo: o `coop-server.js` o hospeda em qualquer máquina com Node (um VPS, um PC
sobrando, um Raspberry Pi) e qualquer Archive com patch entra na fila de
qualquer lugar.

**Na máquina que hospeda** (Linux/macOS/Windows, Node 16+):

```bash
node coop-server.js            # o diretório de dados é ./data
```

Ele cria `data/coop.json`, abre as portas abaixo e publica um painel ao vivo em
`http://<servidor>:8098/`.

```json
{
  "mode": "local",
  "host": "127.0.0.1",
  "advertise": "coop.meudominio.com",
  "lobbyPort": 5577,
  "policyPort": 843,
  "gamePortBase": 8150,
  "maxGames": 32,
  "maxPerIp": 4
}
```

`advertise` é o endereço que os **clientes** usam: o lobby o entrega aos dois
jogadores para que saibam onde abrir o socket da partida. Um servidor atrás de
NAT que anunciasse o IP privado deixaria todo mundo sem conseguir conectar. Use
um IP público, um domínio, ou um túnel que passe TCP puro.

Abra (e redirecione no roteador) `TCP 843, 5577, 8150-8213`. A `843` é o policy
server do Flash e não é opcional: sem ela o Flash recusa o socket. No Linux exige
root — `sudo node coop-server.js`, ou uma vez
`sudo setcap 'cap_net_bind_service=+ep' "$(command -v node)"`.

**No PC de cada jogador:** duplo clique em **`join-server.bat`** e cole esse
endereço (ou edite o `coop.json` na mão):

```json
{ "mode": "remote", "host": "coop.meudominio.com", "lobbyPort": 5577 }
```

`mode: "remote"` não abre portas locais nem hospeda nada: o jogo fala direto com
o servidor compartilhado. Depois, **Co-op → Quick Match** emparelha duas pessoas
quaisquer daquela fila, de qualquer país, e as salas privadas funcionam igual.

`join-server.bat local` devolve o jogador ao lobby da própria máquina. O
`flash.hydar.xyz` original continua disponível com `"mode": "public"`.

---

## Problemas comuns

| Sintoma | Solução |
|---|---|
| `No encontre Ninja Kiwi Archive` | Defina `NKA_PATH` ou cole a pasta que contém `Ninja Kiwi Archive.exe`. |
| `ERROR: no existe ...\resources\app.asar` | Você apontou para a raiz do jogo, não para `resources`. |
| Falha ao gravar dentro de `Program Files` | Execute `install.bat` como administrador (normalmente ele se relança sozinho). |
| SmartScreen ou antivírus bloqueiam o `.bat` | É batch puro: abra no Bloco de Notas, leia e depois "Executar mesmo assim". |
| `http://127.0.0.1:8099/health` não responde | O servidor sobe *junto com o jogo*: abra pela Steam. Veja se a porta não está ocupada. |
| Leaderboard vazio | Envie uma pontuação; os placares são locais. O painel mostra o que o jogo pediu. |
| O co-op fica em "Finding a match…" | O outro jogador precisa estar na fila do **mesmo** servidor. Veja `/nkapi/coop` e `coop.log`. |
| O co-op não chega a um servidor compartilhado | Rode `join-server.bat` de novo com o endereço certo. No host, `TCP 843, 5577, 8150-8213` precisa estar aberto **e** redirecionado; `advertise` precisa ser o endereço que os jogadores realmente alcançam. |
| Funcionava e depois a Steam atualizou | Verificar arquivos/atualizar desfaz o patch: rode `install.bat` de novo. |
| Voltar ao jogo original | `uninstall.bat`. |

## Onde ficam os dados

```
%APPDATA%\Ninja Kiwi Archive\nkps\
  data.json        pontuações, moedas, compras
  store.json       catálogo da loja de moedas (editável)
  coop.json        configuração do co-op
  logs\requests.log
  logs\coop.log
```

---

## Como funciona (técnico)

O `main.js` do Archive já intercepta **https** e reescreve URLs antes de baixar.
O patch adiciona duas coisas sem tocar na lógica existente:

1. um bootstrap que carrega `router.js` e sobe o `server.js` dentro do processo
   principal;
2. um hook que dá ao router a primeira chance em cada request https.

Também registra o esquema **http** (que o Archive não interceptava), porque
quase todos os endpoints da Mochi são `http://`.

Domínios redirecionados: `*.mochiads.com`, `*.mochigames.com`, `*.mochibot.com`,
`btd5-web-challenges.ninjakiwi.com`, `countersnipeserver.ninjakiwi.com`,
`sas3server.ninjakiwi.com`, `sas4server.ninjakiwi.com`. Todo o resto segue seu
curso normal (`mynk.ninjakiwi.com` e companhia continuam online).

**Shim da Mochi.** Os jogos carregam `MochiLC.swf` + `services.swf` de
`mochiads.com`. O substituto implementa o mesmo contrato (`connect` / `send` /
`close`, `handshake`, `onReceive`, `onEvent`) e fala com `127.0.0.1:8099`:
`scores_submit` → `POST /nkapi/score`, `scores_showLeaderboard` →
`GET /nkapi/scores?board=…`, moedas → `GET /nkapi/store` / `POST /nkapi/buy`,
com fallback para `SharedObject` local se o HTTP falhar.

### Arquivos

```
install.bat / uninstall.bat      instalação reversível
join-server.bat                  aponta o jogo para um servidor de co-op compartilhado (Quick Match global)
remove-adobe-flash.bat           remove o Adobe Flash do sistema sem quebrar o jogo
src\patch\router.js              decide quais domínios vão para o servidor local
src\patch\server.js              servidor HTTP + APIs (leaderboards, moedas, logs)
src\patch\coop.js                lobby e relay do co-op do BTD5 (:5577, :843, :8150+)
src\patch\package.json           força CommonJS
coop-server.js                   host de co-op independente para um VPS (Quick Match global)
assets\MochiLC.swf               ponte Mochi substituta (AS3)
assets\services.swf              stub inerte que o cliente Mochi exige carregar
swf\src\*.hx                     fontes Haxe (rebuild: swf\build.bat)
tools\patch-asar.ps1             patch do asar em nível de texto, com backup
```

## Limites honestos

- **SAS3, SAS4 e Battles** continuam sem emulação: são protocolos binários
  proprietários sobre TCP e exigem engenharia reversa por jogo. O co-op do BTD5
  está emulado porque o protocolo dele é texto.
- O matchmaking do co-op é tão global quanto o servidor para o qual você aponta:
  `127.0.0.1` é só você, um `coop-server.js` hospedado é todo mundo que entrar.
  Não existe lobby central do NKPS, nem contas, nem moderação além de
  `maxGames`/`maxPerIp`.
- O catálogo original da Mochi Coins morreu com o serviço; os itens da loja são
  configuráveis, não os oficiais.
- Os leaderboards são só seus, não os placares globais de antes.
- Cada jogo decide *quando* pedir o leaderboard; o painel aparece quando o jogo
  chama `MochiScores.showLeaderboard`.

## Créditos

Feito por **soynuevecito999-rgb**. Usar é gratuito; a única coisa pedida em troca é que este
crédito (e o arquivo `LICENSE`) fique visível em qualquer cópia, fork, mod ou
redistribuição.

## Licença

MIT para o código deste repositório (ver `LICENSE`). O Ninja Kiwi Archive e
todos os seus assets continuam propriedade da Ninja Kiwi; nada disso é
distribuído aqui.
