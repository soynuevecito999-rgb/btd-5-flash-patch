# NKPS — Ninja Kiwi Private Server

**English** · [Español](README.es.md) · [Português](README.pt.md)

**Author: Danull.** Open source under MIT — if you reuse, fork or redistribute
it, keep this credit.

A local server that brings back the dead **Mochi Media** services of
**Ninja Kiwi Archive** (Steam): leaderboards, score submission, Mochi Coins —
plus a fully local **Bloons TD5 co-op** lobby. Everything runs inside the game
process on `127.0.0.1:8099`. No Node.js, no Python, no background service, no
extra accounts.

> Unofficial project. Not affiliated with, endorsed by or supported by Ninja
> Kiwi. **This repository contains no game files and no Ninja Kiwi assets** —
> you need your own copy of the game on Steam.

---

## What it does

| Feature | Status |
|---|---|
| Network patch inside `app.asar` (reversible, 1:1 backup) | Works |
| Local server: leaderboards, score submit, coins, store | Works — data in `%APPDATA%\Ninja Kiwi Archive\nkps\data.json` |
| Drop-in `MochiLC.swf` / `services.swf` (AS3, built with Haxe) | Works in game: handshake, board panel, score submit |
| Per-request log of every game | Works — `%APPDATA%\Ninja Kiwi Archive\nkps\logs\requests.log` |
| BTD5 co-op (lobby `:5577`, policy `:843`, matches `:8150+`) | Emulated locally, verified in a real match |
| SAS3 (`:8044`), SAS4 (`:8124`), Battles (`:4480`) TCP servers | **Not emulated yet** (binary protocols, per-game RE) |

---

## Requirements

- Windows 10 / 11, 64-bit.
- **Ninja Kiwi Archive** installed through Steam (any drive).
- Launch the game once before installing, so it downloads its private Flash
  plugin (32 MB).
- About 2 MB of free space. Administrator rights only if your game folder is
  inside `Program Files` (the script asks for them by itself).

## Install

1. **Close the game and Steam.**
2. Double-click **`install.bat`** and accept the UAC prompt if it appears.
3. Open the game from Steam.

The script finds the game automatically in the usual Steam library paths. If it
doesn't, paste the folder path when asked, or set `NKA_PATH` beforehand:

```bat
set "NKA_PATH=D:\Games\Ninja Kiwi Archive"
install.bat
```

What it does, in order: copies `src\patch\*.js` and the two SWFs to
`<game>\resources\nkps`, then patches `resources\app.asar` keeping a byte-exact
backup as `app.asar.nkps-backup`.

### Check that it worked

With the game open, load this in a browser:

```
http://127.0.0.1:8099/health
```

You should get `{"ok":true,"service":"NKPS",...}`. In the game, open a
leaderboard panel or the coin store; the request log fills up in
`%APPDATA%\Ninja Kiwi Archive\nkps\logs\requests.log`.

## Uninstall

Double-click **`uninstall.bat`**. It restores `app.asar` from
`app.asar.nkps-backup` and deletes `resources\nkps`.

Your data, coins and logs stay in `%APPDATA%\Ninja Kiwi Archive\nkps` — delete
that folder too if you want a clean slate. No registry keys, no hosts file
changes, no DNS, no TLS interception.

## Remove Adobe Flash from the system (optional)

`remove-adobe-flash.bat` uninstalls Adobe Flash Player PPAPI **without breaking
the Archive**, because the game does not use the system plugin: it uses its own
copy at `%APPDATA%\Ninja Kiwi Archive\flash\system\pepflashplayer.dll`
(verified: byte-for-byte the same as the system `pepflashplayer64_*.dll`).

It copies that plugin to `backup\` first, tries a silent uninstall, falls back
to Adobe's own uninstaller if the files are still there, then verifies the
private copy and restores it from the backup if anything went missing.

## Bloons TD5 co-op (local)

The game asks for the co-op server through two cookies (`HYDAR_IP` and
`BTD5_PORT`, the same ones *Settings → MP/Save Server* edits). NKPS writes them
for the BTD5 SWF only, so co-op stops depending on `flash.hydar.xyz`:

- lobby on `127.0.0.1:5577` (same text protocol as the original),
- policy server on `:843` (what Flash requires before opening the socket),
- one match server per game on `:8150`, `:8151`, … relaying events between the
  two players.

**To play:** open the game → **Co-op → Quick Match** with the other player in
queue, or **Create / Join Private Match** with the same room name. In private
matches the host picks the map; Quick Match always assigns `ExpressShipping`
(the only map verified end-to-end with this relay).

Settings live in `%APPDATA%\Ninja Kiwi Archive\nkps\coop.json` (created on first
launch):

```json
{
  "mode": "local",
  "host": "127.0.0.1",
  "lobbyPort": 5577,
  "policyPort": 843,
  "gamePortBase": 8150
}
```

- `host`: address written into the cookie. `127.0.0.1` for the same PC, `auto`
  for this machine's LAN address (so a second PC can connect), or a fixed IP.
- `mode: "public"` disables the local lobby and leaves the original server.

**Two different people:**

- **other PC on your LAN** — on the hosting machine set `"host": "auto"`, and
  allow ports `5577`, `843` and `8150-8213` through the Windows firewall/router;
- **two Archive windows on the same PC** — possible, but they share the Steam/NK
  account (same player id). Not tested; what *is* tested is one real game window
  paired against a second client.

Status without opening the game:

```
http://127.0.0.1:8099/nkapi/coop
http://127.0.0.1:8099/nkapi/coop?cookies=1    (planted cookies)
```

Log: `%APPDATA%\Ninja Kiwi Archive\nkps\logs\coop.log`.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `No encontre Ninja Kiwi Archive` | Set `NKA_PATH` or paste the folder that contains `Ninja Kiwi Archive.exe`. |
| `ERROR: no existe ...\resources\app.asar` | Point to the game root, not to `resources`. |
| Install fails writing inside `Program Files` | Run `install.bat` as administrator (it usually re-launches itself). |
| SmartScreen / antivirus blocks the `.bat` | It's plain batch — open it with Notepad and read it before running, then "Run anyway". |
| `http://127.0.0.1:8099/health` doesn't answer | The server starts *with the game*: launch it from Steam, not a shortcut to the exe in a weird cwd. Check the port isn't taken. |
| Leaderboard empty | Submit a score; boards are local to your machine. The panel shows whatever the game asked for. |
| Co-op stays on "Finding a match…" | The other player must be queued on the **same** server. Check `/nkapi/coop` and `coop.log`. |
| Co-op worked, then Steam updated the game | Verify integrity/update undoes the patch: run `install.bat` again. |
| Want to go back to vanilla | `uninstall.bat`. |

## Where data lives

```
%APPDATA%\Ninja Kiwi Archive\nkps\
  data.json        scores, coins, purchases
  store.json       coin store catalog (editable)
  coop.json        co-op settings
  logs\requests.log
  logs\coop.log
```

---

## How it works (technical)

The Archive's `main.js` already intercepts **https** and rewrites URLs before
fetching. The patch adds two things without touching the existing logic:

1. a bootstrap that loads `router.js` and starts `server.js` inside the main
   process;
2. a hook that gives the router the first shot at every https request.

It also registers the **http** scheme (the Archive never intercepted it), since
almost every Mochi endpoint is `http://`.

Redirected hosts: `*.mochiads.com`, `*.mochigames.com`, `*.mochibot.com`,
`btd5-web-challenges.ninjakiwi.com`, `countersnipeserver.ninjakiwi.com`,
`sas3server.ninjakiwi.com`, `sas4server.ninjakiwi.com`. Everything else goes
through untouched (`mynk.ninjakiwi.com` and friends still work online).

**Mochi shim.** Games load `MochiLC.swf` + `services.swf` from `mochiads.com`.
The replacement implements the same contract (`connect` / `send` / `close`,
`handshake`, `onReceive`, `onEvent`) and talks to `127.0.0.1:8099`:
`scores_submit` → `POST /nkapi/score`, `scores_showLeaderboard` →
`GET /nkapi/scores?board=…`, coins → `GET /nkapi/store` / `POST /nkapi/buy`,
falling back to a local `SharedObject` if HTTP fails.

### Files

```
install.bat / uninstall.bat      reversible install
remove-adobe-flash.bat           removes system Adobe Flash, keeps the game working
src\patch\router.js              which hosts get redirected to the local server
src\patch\server.js              HTTP server + APIs (leaderboards, coins, logs)
src\patch\coop.js                BTD5 co-op lobby and relay (:5577, :843, :8150+)
src\patch\package.json           forces CommonJS
assets\MochiLC.swf               replacement Mochi bridge (AS3)
assets\services.swf              inert stub the Mochi client insists on loading
swf\src\*.hx                     Haxe sources (rebuild: swf\build.bat)
tools\patch-asar.ps1             text-level asar patch, keeps a backup
```

## Honest limits

- **SAS3, SAS4 and Battles** are still not emulated: proprietary binary
  protocols over TCP, they need per-game reverse engineering. BTD5 co-op is
  emulated because its protocol is text.
- Co-op matchmaking is **local**: only clients pointing at the same server see
  each other. It is not global internet matchmaking.
- The original Mochi Coins catalog died with the service; the store items are
  configurable, not the official ones.
- Leaderboards are yours alone, not the old global boards.
- Each game decides *when* to ask for a leaderboard; the panel appears when the
  game calls `MochiScores.showLeaderboard`.

## Credits

Made by **Danull**. Using it is free; the only thing asked in return is that
this credit (and the `LICENSE` file) stays visible in any copy, fork, mod or
redistribution.

## License

MIT for the code in this repository (see `LICENSE`). Ninja Kiwi Archive and all
of its assets remain property of Ninja Kiwi; none of them are distributed here.
