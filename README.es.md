# NKPS — Ninja Kiwi Private Server

[English](README.md) · **Español** · [Português](README.pt.md)

**Autor: [soynuevecito999-rgb](https://github.com/soynuevecito999-rgb).** Código abierto bajo MIT — si lo usás, lo forkeás o lo
redistribuís, mantené este crédito.

Servidor local que devuelve la vida a los servicios muertos de **Mochi Media**
en **Ninja Kiwi Archive** (Steam): leaderboards, envío de puntajes, Mochi Coins
y un lobby de **cooperativo de Bloons TD5** completamente local. Todo corre
dentro del proceso del juego, en `127.0.0.1:8099`. Sin Node.js, sin Python, sin
servicios en segundo plano y sin cuentas extra.

> Proyecto no oficial. No está afiliado, respaldado ni soportado por Ninja Kiwi.
> **Este repositorio no incluye archivos del juego ni assets de Ninja Kiwi**:
> necesitás tu propia copia en Steam.

---

## Qué hace

| Pieza | Estado |
|---|---|
| Parche de red dentro de `app.asar` (reversible, backup 1:1) | Funciona |
| Servidor local: leaderboards, submit, monedas, tienda | Funciona — datos en `%APPDATA%\Ninja Kiwi Archive\nkps\data.json` |
| `MochiLC.swf` / `services.swf` de reemplazo (AS3, compilado con Haxe) | Funciona en el juego: handshake, panel del board, submit |
| Log de cada request de cada juego | Funciona — `%APPDATA%\Ninja Kiwi Archive\nkps\logs\requests.log` |
| Co-op de BTD5 (lobby `:5577`, policy `:843`, partidas `:8150+`) | Emulado; anda en una PC, en una LAN o en un servidor hospedado — verificado con una partida real |
| Servidores TCP de SAS3 (`:8044`), SAS4 (`:8124`) y Battles (`:4480`) | **Todavía no** emulados (protocolos binarios) |

---

## Requisitos

- Windows 10 / 11 de 64 bits.
- **Ninja Kiwi Archive** instalado desde Steam (en cualquier disco).
- Abrir el juego una vez antes de instalar, para que baje su plugin privado de
  Flash (32 MB).
- Unos 2 MB libres. Permisos de administrador solo si el juego está dentro de
  `Program Files` (el script los pide solo).

## Descargar

```bat
git clone https://github.com/soynuevecito999-rgb/btd-5-flash-patch.git
```

¿Sin git? Usa **Code → Download ZIP** en
<https://github.com/soynuevecito999-rgb/btd-5-flash-patch>.

## Instalar

1. **Cerrá el juego y Steam.**
2. Doble click en **`install.bat`** y aceptá el UAC si aparece.
3. Abrí el juego desde Steam.

El script encuentra el juego solo en las rutas típicas de Steam. Si no lo
encuentra, pegá la ruta cuando la pida, o definí `NKA_PATH` antes:

```bat
set "NKA_PATH=D:\Games\Ninja Kiwi Archive"
install.bat
```

Qué hace, en orden: copia `src\patch\*.js` y los dos SWF a
`<juego>\resources\nkps`, y después parchea `resources\app.asar` guardando un
backup byte a byte como `app.asar.nkps-backup`.

### Comprobar que quedó

Con el juego abierto, abrí en el navegador:

```
http://127.0.0.1:8099/health
```

Tiene que responder `{"ok":true,"service":"NKPS",...}`. En el juego, abrí un
panel de leaderboard o la tienda de monedas; el log de requests se va llenando
en `%APPDATA%\Ninja Kiwi Archive\nkps\logs\requests.log`.

## Darte monedas Mochi

El monedero es un simple número en `%APPDATA%\Ninja Kiwi Archive\nkps\data.json`
(`wallet.coins`), así que no hace falta un editor de memoria ni Cheat Engine:

```bat
give-coins.bat            :: 999999
give-coins.bat 999        :: exactamente 999
give-coins.bat max        :: 999999999
give-coins.bat reset      :: vuelve a las 5000 por defecto
```

Cierra el juego si está abierto (el servidor tiene el monedero en memoria y
reescribiría el fichero en el siguiente guardado), deja una copia de seguridad
con fecha junto a `data.json` y escribe el JSON en UTF-8 **sin BOM** — con BOM,
`JSON.parse` falla, el servidor arranca con los valores por defecto y pierdes
tus leaderboards.

## Desinstalar

Doble click en **`uninstall.bat`**. Restaura `app.asar` desde
`app.asar.nkps-backup` y borra `resources\nkps`.

Tus datos, monedas y logs quedan en `%APPDATA%\Ninja Kiwi Archive\nkps` — borrá
esa carpeta también si querés empezar de cero. No toca el registro, ni el
`hosts`, ni DNS, ni intercepta TLS.

## Quitar Adobe Flash del sistema (opcional)

`remove-adobe-flash.bat` desinstala Adobe Flash Player PPAPI **sin romper el
Archive**, porque el juego no usa el plugin del sistema: usa su propia copia en
`%APPDATA%\Ninja Kiwi Archive\flash\system\pepflashplayer.dll` (verificado: es
byte a byte igual al `pepflashplayer64_*.dll` del sistema).

Primero copia ese plugin a `backup\`, intenta una desinstalación silenciosa, cae
al desinstalador de Adobe si los archivos siguen ahí, y al final comprueba la
copia privada y la restaura del backup si faltara.

## Cooperativo de Bloons TD5 (local)

El juego pide el servidor de co-op por dos cookies (`HYDAR_IP` y `BTD5_PORT`,
las mismas que edita *Settings → MP/Save Server*). NKPS las siembra solo para el
SWF de BTD5, así que el co-op deja de depender de `flash.hydar.xyz`:

- lobby en `127.0.0.1:5577` (el mismo protocolo de texto que el original),
- policy server en `:843` (lo que Flash exige antes de abrir el socket),
- un servidor de partida por sala en `:8150`, `:8151`, … que reenvía los eventos
  entre los dos jugadores.

**Para jugar:** abrí el juego → **Co-op → Quick Match** con el otro jugador en
cola, o **Create / Join Private Match** con el mismo nombre de sala. En privada
el mapa lo elige el host; en Quick Match el servidor siempre asigna
`ExpressShipping` (el único mapa verificado de punta a punta con este relay).

La configuración vive en `%APPDATA%\Ninja Kiwi Archive\nkps\coop.json` (se crea
sola la primera vez que arranca el juego):

```json
{
  "mode": "local",
  "host": "127.0.0.1",
  "lobbyPort": 5577,
  "policyPort": 843,
  "gamePortBase": 8150
}
```

- `host`: dirección que se escribe en la cookie. `127.0.0.1` para la misma PC,
  `auto` para la IP de LAN de esta máquina (para que entre otra PC), o una IP
  fija.
- `mode: "public"` desactiva el lobby local y deja el servidor original.

**Dos personas distintas:**

- **otra PC de tu LAN** — en la máquina que hospeda poné `"host": "auto"` y
  permití los puertos `5577`, `843` y `8150-8213` en el firewall/router;
- **dos ventanas del Archive en la misma PC** — posible, pero comparten la
  cuenta de Steam/NK (mismo id de jugador). No está probado; lo que sí está
  probado es una ventana real del juego contra un segundo cliente.

Estado sin abrir el juego:

```
http://127.0.0.1:8099/nkapi/coop
http://127.0.0.1:8099/nkapi/coop?cookies=1    (cookies sembradas)
```

Log: `%APPDATA%\Ninja Kiwi Archive\nkps\logs\coop.log`.

## Quick Match global — un servidor, todos

El lobby es un protocolo de texto sobre TCP, así que no necesita correr dentro
del juego: `coop-server.js` lo hospeda en cualquier máquina con Node (un VPS, una
PC de sobra, una Raspberry Pi) y cualquier Archive parcheado se encola ahí desde
donde sea.

**En la máquina que hospeda** (Linux/macOS/Windows, Node 16+):

```bash
node coop-server.js            # el directorio de datos es ./data
```

Crea `data/coop.json`, abre los puertos de abajo y publica un tablero en vivo en
`http://<servidor>:8098/`.

```json
{
  "mode": "local",
  "host": "127.0.0.1",
  "advertise": "coop.midominio.com",
  "lobbyPort": 5577,
  "policyPort": 843,
  "gamePortBase": 8150,
  "maxGames": 32,
  "maxPerIp": 4
}
```

`advertise` es la dirección que tienen que usar los **clientes**: el lobby se la
pasa a los dos jugadores para que sepan dónde abrir el socket de la partida. Un
servidor detrás de NAT que anunciara su IP privada dejaría a todos sin poder
conectarse. Usá una IP pública, un dominio, o un túnel que pase TCP crudo.

Abrí (y redirigí en el router) `TCP 843, 5577, 8150-8213`. El `843` es el policy
server de Flash y no es opcional: sin él, Flash rechaza el socket. En Linux pide
root — `sudo node coop-server.js`, o una vez
`sudo setcap 'cap_net_bind_service=+ep' "$(command -v node)"`.

**En la PC de cada jugador:** doble click en **`join-server.bat`** y pegá esa
dirección (o editá `coop.json` a mano):

```json
{ "mode": "remote", "host": "coop.midominio.com", "lobbyPort": 5577 }
```

`mode: "remote"` no abre puertos locales ni hospeda nada: el juego habla
directamente con el servidor compartido. Después, **Co-op → Quick Match**
empareja a dos personas cualesquiera de esa cola, de cualquier país, y las salas
privadas funcionan igual.

`join-server.bat local` devuelve al jugador a su propio lobby. El
`flash.hydar.xyz` original sigue disponible con `"mode": "public"`.

---

## Problemas comunes

| Síntoma | Solución |
|---|---|
| `No encontre Ninja Kiwi Archive` | Definí `NKA_PATH` o pegá la carpeta que contiene `Ninja Kiwi Archive.exe`. |
| `ERROR: no existe ...\resources\app.asar` | Apuntaste a la raíz del juego, no a `resources`. |
| Falla al escribir dentro de `Program Files` | Corré `install.bat` como administrador (normalmente se relanza solo). |
| SmartScreen o el antivirus bloquean el `.bat` | Es batch plano: abrilo con el Bloc de notas y leelo, después "Ejecutar de todas formas". |
| `http://127.0.0.1:8099/health` no responde | El servidor arranca *con el juego*: abrilo desde Steam. Fijate que el puerto no esté ocupado. |
| Leaderboard vacío | Enviá un puntaje; los tableros son locales. El panel muestra lo que pidió el juego. |
| El co-op queda en "Finding a match…" | El otro jugador tiene que estar en cola en el **mismo** servidor. Mirá `/nkapi/coop` y `coop.log`. |
| El co-op no llega a un servidor compartido | Corré `join-server.bat` otra vez con la dirección correcta. En el host, `TCP 843, 5577, 8150-8213` tiene que estar abierto **y** redirigido; `advertise` tiene que ser la dirección a la que realmente llegan los jugadores. |
| Andaba y después Steam actualizó el juego | Verificar archivos/actualizar deshace el parche: corré `install.bat` otra vez. |
| Volver al juego original | `uninstall.bat`. |

## Dónde quedan los datos

```
%APPDATA%\Ninja Kiwi Archive\nkps\
  data.json        puntajes, monedas, compras
  store.json       catálogo de la tienda de monedas (editable)
  coop.json        configuración del co-op
  logs\requests.log
  logs\coop.log
```

---

## Cómo funciona (técnico)

El `main.js` del Archive ya intercepta **https** y reescribe URLs antes de
bajarlas. El parche agrega dos cosas sin tocar la lógica existente:

1. un bootstrap que carga `router.js` y arranca `server.js` dentro del proceso
   principal;
2. un hook que le da al router la primera oportunidad sobre cada request https.

Además registra el esquema **http** (que el Archive no interceptaba), porque casi
todos los endpoints de Mochi son `http://`.

Dominios redirigidos: `*.mochiads.com`, `*.mochigames.com`, `*.mochibot.com`,
`btd5-web-challenges.ninjakiwi.com`, `countersnipeserver.ninjakiwi.com`,
`sas3server.ninjakiwi.com`, `sas4server.ninjakiwi.com`. Todo lo demás sigue su
curso normal (`mynk.ninjakiwi.com` y compañía siguen online).

**Shim de Mochi.** Los juegos cargan `MochiLC.swf` + `services.swf` desde
`mochiads.com`. El reemplazo implementa el mismo contrato (`connect` / `send` /
`close`, `handshake`, `onReceive`, `onEvent`) y habla con `127.0.0.1:8099`:
`scores_submit` → `POST /nkapi/score`, `scores_showLeaderboard` →
`GET /nkapi/scores?board=…`, monedas → `GET /nkapi/store` / `POST /nkapi/buy`,
con caída a `SharedObject` local si el HTTP falla.

### Archivos

```
install.bat / uninstall.bat      instalación reversible
join-server.bat                  apunta el juego a un servidor de co-op compartido (Quick Match global)
remove-adobe-flash.bat           quita Adobe Flash del sistema sin romper el juego
src\patch\router.js              decide qué dominios van al servidor local
src\patch\server.js              servidor HTTP + APIs (leaderboards, monedas, logs)
src\patch\coop.js                lobby y relay del co-op de BTD5 (:5577, :843, :8150+)
src\patch\package.json           fuerza CommonJS
coop-server.js                   host de co-op independiente para un VPS (Quick Match global)
assets\MochiLC.swf               puente Mochi de reemplazo (AS3)
assets\services.swf              stub inerte que el cliente Mochi exige cargar
swf\src\*.hx                     fuente Haxe (rebuild: swf\build.bat)
tools\patch-asar.ps1             parcheo del asar a nivel texto, con backup
```

## Límites honestos

- **SAS3, SAS4 y Battles** siguen sin emular: son protocolos binarios
  propietarios sobre TCP y necesitan ingeniería inversa por juego. El co-op de
  BTD5 sí está emulado porque su protocolo es texto.
- El matchmaking del co-op es tan global como el servidor al que apuntes:
  `127.0.0.1` es solo vos, un `coop-server.js` hospedado es todo el que se
  conecte. No hay lobby central de NKPS, ni cuentas, ni moderación más allá de
  `maxGames`/`maxPerIp`.
- El catálogo original de Mochi Coins se perdió con el servicio; los ítems de la
  tienda son configurables, no los oficiales.
- Los leaderboards son tuyos, no los tableros globales de antes.
- Cada juego decide *cuándo* pide el leaderboard; el panel aparece cuando el
  juego llama a `MochiScores.showLeaderboard`.

## Créditos

Hecho por **soynuevecito999-rgb**. Usarlo es gratis; lo único que pido a cambio es que este
crédito (y el archivo `LICENSE`) quede visible en cualquier copia, fork, mod o
redistribución.

## Licencia

MIT para el código de este repositorio (ver `LICENSE`). Ninja Kiwi Archive y
todos sus assets siguen siendo propiedad de Ninja Kiwi; acá no se distribuye
ninguno.
