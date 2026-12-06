'use strict';
// NKPS co-op: a local Bloons TD 5 lobby + game relay.
//
// The Archive lets the game SWFs read two cookies, HYDAR_IP and BTD5_PORT, to
// pick the co-op server (Settings -> "MP/Save Server"). We plant those cookies
// here, scoped to the btd5 SWF path only, and answer the same text protocol the
// original servers spoke, so two patched Archives can play co-op with no
// third-party host involved.
//
// Wire format: newline-terminated, comma separated.
//   lobby  ':843' policy, ':5577' lobby   game servers ':8150+'
// See README.md ("Co-op") for the operator-facing side.

const net = require('net');
const fs = require('fs');
const path = require('path');
const os = require('os');

const POLICY = '<cross-domain-policy><allow-access-from domain="*" to-ports="*"/></cross-domain-policy>\0';

const DEFAULTS = {
  mode: 'local',      // 'local' = host here, 'remote' = play on another host, 'public' = flash.hydar.xyz
  host: '127.0.0.1',  // address planted in the HYDAR_IP cookie
  advertise: '',      // address the server announces to clients (public IP/domain). Empty = auto
  lobbyPort: 5577,
  policyPort: 843,
  gamePortBase: 8150,
  maxGames: 32,       // 8150 + 32 stays inside the 64-port block the client scans
  maxPerIp: 4,
  clientVersion: '13042601'
};

const SWF_HOSTS = ['assets.ninjakiwi.com', 'ninjakiwifiles.com'];
const SWF_PATH = '/Games/gameswfs/btd5-dat.swf';
const SWF_SESSIONS = ['defaultSession', 'persist:safe-session'];

// Quick match has no track picker in the UI, and Quick Match on the original
// service assigned the map server-side. Only ExpressShipping is verified to
// load from start to finish with this relay, so that is what we hand out.
const QUICK_TRACKS = ['ExpressShipping'];
const FIELD = 13042641; // constant the client echoes as the co-op level id

let state = {
  active: false,
  mode: DEFAULTS.mode,
  sockets: 0,
  games: 0,
  quickQueue: 0,
  errors: []
};

// ---------------------------------------------------------------- logging

let logFile = null;
function log() {
  const parts = [new Date().toISOString().slice(11, 23)].concat(Array.prototype.slice.call(arguments));
  const line = parts.join(' ');
  if (process.env.NKPS_VERBOSE) console.log('[coop]', line);
  try {
    if (!logFile) return;
    fs.appendFileSync(logFile, line + '\n');
    const st = fs.statSync(logFile);
    if (st.size > 2 * 1024 * 1024) fs.renameSync(logFile, logFile + '.old');
  } catch (e) {}
}

// ---------------------------------------------------------------- config

function configPath(dataDir) { return path.join(dataDir, 'coop.json'); }

function readConfig(dataDir) {
  const cfg = Object.assign({}, DEFAULTS);
  try {
    const j = JSON.parse(fs.readFileSync(configPath(dataDir), 'utf8'));
    for (const k of Object.keys(DEFAULTS)) if (j[k] !== undefined) cfg[k] = j[k];
  } catch (e) {
    try { fs.writeFileSync(configPath(dataDir), JSON.stringify(DEFAULTS, null, 2)); } catch (e2) {}
  }
  return cfg;
}

function lanAddress() {
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const a of ifaces[name] || []) {
      if (a.family === 'IPv4' && !a.internal) return a.address;
    }
  }
  return '127.0.0.1';
}

// ---------------------------------------------------------------- cookies

// The cookie is path-scoped to btd5-dat.swf so Battles / SAS / Monkey City keep
// pointing at the public host. A document at .../btd5-dat.swf?v=... matches it.
function gameSessions() {
  let electron;
  try { electron = require('electron'); } catch (e) { return []; }
  if (!electron.session) return [];
  if (electron.app && typeof electron.app.isReady === 'function' && !electron.app.isReady()) return [];
  const out = [];
  for (const key of SWF_SESSIONS) {
    try {
      const ses = key === 'defaultSession' ? electron.session.defaultSession : electron.session.fromPartition(key);
      if (ses && ses.cookies) out.push([key, ses]);
    } catch (e) {}
  }
  return out;
}

function plantCookies(host, lobbyPort) {
  const sessions = gameSessions();
  if (!sessions.length) return 'no-electron';
  let ok = 0, bad = 0;
  // No expirationDate: these are session cookies, so they vanish when the
  // Archive closes and nothing has to be cleaned up on uninstall.
  for (const [, ses] of sessions) {
    for (const hostName of SWF_HOSTS) {
      for (const pair of [['HYDAR_IP', String(host)], ['BTD5_PORT', String(lobbyPort)]]) {
        ses.cookies.set({
          url: 'https://' + hostName + SWF_PATH,
          name: pair[0],
          value: pair[1],
          path: SWF_PATH,
          secure: true
        }).then(() => { ok++; },
               (e) => { bad++; log('cookies', hostName, pair[0], 'failed', String(e && e.message)); });
      }
    }
  }
  // The counts land later; this string only reports what was attempted.
  return 'planting on ' + sessions.length + ' session(s)';
}

// The backend starts before Electron is ready, and cookies cannot be touched
// until then. Plant them as soon as the sessions exist.
function plantWhenReady(host, port) {
  let electron;
  try { electron = require('electron'); } catch (e) { return; }
  const apply = () => {
    try { log('cookies', plantCookies(host, port), host + ':' + port); }
    catch (e) { log('cookies', 'failed', String(e && e.message)); }
  };
  if (electron.app && typeof electron.app.isReady === 'function' && !electron.app.isReady()) {
    electron.app.whenReady().then(apply).catch(() => {});
  } else {
    apply();
  }
}

// Used by /nkapi/coop so the install can be checked without opening the game.
// cookieStore.get() can stay pending on a partition that never had a page, so
// every lookup is time-boxed and reports "timeout" instead of hanging the API.
async function cookieReport() {
  const out = {};
  const withTimeout = (p, ms) => Promise.race([
    p.then(v => v, e => 'error: ' + String(e && e.message)),
    new Promise(r => setTimeout(() => r('timeout'), ms))
  ]);
  for (const [key, ses] of gameSessions()) {
    try {
      const list = await withTimeout(ses.cookies.get({ path: SWF_PATH }), 2500);
      if (typeof list === 'string') { out[key] = [list]; continue; }
      out[key] = list
        .filter(c => c.name === 'HYDAR_IP' || c.name === 'BTD5_PORT')
        .map(c => c.name + '=' + c.value + ' @' + (c.domain || '') + (c.path || '/'));
    } catch (e) {
      out[key] = ['error: ' + String(e && e.message)];
    }
  }
  return out;
}

// ---------------------------------------------------------------- socket plumbing

function attach(sock, onLine, tag) {
  let buf = '';
  try { sock.setNoDelay(true); } catch (e) {}
  sock.on('data', (chunk) => {
    buf += chunk.toString('latin1');
    let idx;
    while ((idx = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, idx).replace(/\r/g, '');
      buf = buf.slice(idx + 1);
      if (!line) continue;
      log(tag, '<<', line);
      try { onLine(line); } catch (e) { log(tag, 'handler error', String(e && e.message)); }
    }
    if (buf.length > 65536) buf = ''; // never let a broken peer eat memory
  });
  sock.on('error', (e) => log(tag, 'error', e.code || String(e && e.message)));
  return {
    send(line) {
      if (!sock.writable) return;
      log(tag, '>>', line);
      try { sock.write(line + '\n'); } catch (e) {}
    },
    close() { try { sock.destroy(); } catch (e) {} }
  };
}

function splitLine(line) {
  const p = line.split(',');
  return { op: parseInt(p[0], 10), p };
}

// ---------------------------------------------------------------- game servers

let nextPort = DEFAULTS.gamePortBase;
const games = new Map(); // name -> game

function freePort(base, taken) {
  for (let i = 0; i < 64; i++) {
    const port = base + ((nextPort - base + i) % 64);
    if (!taken.has(port)) { nextPort = port + 1; return port; }
  }
  return base;
}

function createGame(opts) {
  const port = freePort(opts.gamePortBase, new Set([...games.values()].map(g => g.port)));
  const game = {
    name: opts.name,
    port,
    levelId: opts.levelId,
    track: opts.track,
    mode: opts.mode,
    reverse: opts.reverse,
    host: opts.host,
    hostId: opts.hostId,
    hostName: opts.hostName,
    clients: [],
    pairedAt: 0,
    timer: null,
    onListening: opts.onListening || null,
    onFailed: opts.onFailed || null
  };

  game.server = net.createServer((sock) => {
    const slot = { sock, id: null, name: null, premiums: 'none', specA: 0, specB: 0, ready: false, gone: false };
    game.clients.push(slot);
    log('game' + port, 'connect', sock.remoteAddress, '(' + game.clients.length + '/2)');

    slot.io = attach(sock, (line) => onGameLine(game, slot, line), 'game' + port);

    sock.on('close', () => {
      slot.gone = true;
      log('game' + port, 'client left', slot.id);
      for (const other of game.clients) {
        if (other !== slot && !other.gone) other.io.send('107');
      }
      if (game.clients.filter(c => !c.gone).length === 0) closeGame(game);
    });

    if (game.clients.filter(c => !c.gone).length > 2) {
      log('game' + port, 'full, rejecting');
      slot.io.close();
    }
  });

  game.server.on('error', (e) => {
    log('game' + port, 'listen error', e.code || String(e && e.message));
    state.errors.push('game:' + (e.code || e.message));
    if (typeof game.onFailed === 'function') { try { game.onFailed(game); } catch (e2) {} }
    closeGame(game);
  });

  game.server.listen(port, '0.0.0.0', () => {
    log('game' + port, 'listening', game.name, game.track);
    // The lobby only announces the port once the socket really accepts
    // connections. Telling a client about a port inside the same tick as
    // listen() wins no race on Windows: the first connect gets a RST and the
    // game shows "couldn't connect to the other player".
    if (typeof game.onListening === 'function') game.onListening(game);
  });
  games.set(game.name, game);
  state.games = games.size;

  // If the two players never make it onto the game server, surface the
  // "couldn't connect to the other player" state instead of hanging forever.
  game.timer = setTimeout(() => {
    const here = game.clients.filter(c => !c.gone && c.id);
    if (here.length < 2) for (const c of here) c.io.send('105');
  }, 30000);

  return game;
}

function closeGame(game) {
  if (!game) return;
  if (game.timer) clearTimeout(game.timer);
  for (const c of game.clients) if (!c.gone) c.io.close();
  try { game.server.close(); } catch (e) {}
  games.delete(game.name);
  state.games = games.size;
  log('game' + game.port, 'closed', game.name);
}

let pingTimer = null;
function startPings() {
  if (pingTimer) return;
  pingTimer = setInterval(() => {
    for (const game of games.values()) {
      for (const c of game.clients) {
        if (!c.gone && c.id && c.ready) c.io.send('106,219');
      }
    }
  }, 1000);
  if (pingTimer.unref) pingTimer.unref();
}

function onGameLine(game, slot, line) {
  const { op, p } = splitLine(line);

  if (op === 101) {                       // client info: level, id, name, premiums, specA, specB
    slot.level = p[1];
    slot.id = p[2];
    slot.name = p[3];
    slot.premiums = p[4] || 'none';
    slot.specA = p[5] || 0;
    slot.specB = p[6] || 0;
    const ready = game.clients.filter(c => c.id && !c.gone);
    if (ready.length === 2) {
      for (const me of ready) {
        const peer = ready.find(x => x !== me);
        me.io.send('102,' + peer.id + ',' + peer.name + ',' + peer.premiums + ',' + peer.specA + ',' + peer.specB);
      }
      log('game' + game.port, 'pair announced', ready.map(c => c.name).join(' + '));
    }
    return;
  }

  if (op === 103) {                       // level loaded
    slot.ready = true;
    const ready = game.clients.filter(c => c.ready && !c.gone);
    if (ready.length === 2) {
      for (const c of ready) c.io.send('104');
      log('game' + game.port, 'match started');
      startPings();
    }
    return;
  }

  if (op === 106) {                       // gameplay event, relayed verbatim
    if (p[1] === '219' || p[1] === '220') return; // server<->client keepalive pair
    for (const other of game.clients) {
      if (other !== slot && !other.gone) other.io.send(line);
    }
    return;
  }

  if (op === 109) {                       // clean bye
    log('game' + game.port, 'bye', slot.id);
    slot.gone = true;
    for (const other of game.clients) if (other !== slot && !other.gone) other.io.send('107');
    slot.io.close();
    return;
  }
}

// ---------------------------------------------------------------- lobby

const queue = [];   // quick match waiters (lobby sockets marked busy when paired)
const waiting = new Map(); // game name -> host lobby socket
let lobbyServer = null;

function lobbyAddr(cfg, sock) {
  // On a public host the announced address is configured, because a VPS behind
  // NAT would otherwise hand clients its private IP.
  if (cfg && cfg.advertise) return String(cfg.advertise);
  // Otherwise, the address this peer dialled is the address its game server
  // must answer on.
  return (sock.localAddress && sock.localAddress !== '::' && sock.localAddress !== '::ffff:127.0.0.1')
    ? sock.localAddress.replace(/^::ffff:/, '')
    : '127.0.0.1';
}

function pairQuick(cfg) {
  if (queue.length < 2) return;
  if (games.size >= (cfg.maxGames || 8)) { log('lobby', 'quick match: server full', games.size); return; }
  const a = queue.shift();
  const b = queue.shift();
  if (!a || !b || a.dead || b.dead) { if (a && !a.dead) queue.unshift(a); if (b && !b.dead) queue.unshift(b); return; }

  a.busy = b.busy = true;
  const track = QUICK_TRACKS[(Date.now() / 1000 | 0) % QUICK_TRACKS.length];
  const name = 'QUICK-' + Math.random().toString(36).slice(2, 8).toUpperCase();
  const game = createGame({
    name, gamePortBase: cfg.gamePortBase, levelId: FIELD, track,
    mode: 1, reverse: 0,
    host: a, hostId: a.id, hostName: a.name,
    onListening: (g) => {
      a.io.send('13,' + lobbyAddr(cfg, a.sock) + ',' + g.port + ',' + cfg.policyPort + ',' + FIELD + ',' + b.id + ',' + b.name + ',' + track + ',1,0,1');
      b.io.send('13,' + lobbyAddr(cfg, b.sock) + ',' + g.port + ',' + cfg.policyPort + ',' + FIELD + ',' + a.id + ',' + a.name + ',' + track + ',1,0,0');
      log('lobby', 'quick match', a.name, '+', b.name, '->', track, 'port', g.port);
      state.quickQueue = queue.length;
    },
    onFailed: (g) => {
      a.busy = b.busy = false;
      a.io.send('105');
      b.io.send('105');
      log('lobby', 'quick match failed to bind', g.port);
    }
  });
}

const lobbyClients = new Set();

function startLobby(cfg) {
  lobbyServer = net.createServer((sock) => {
    const ip = String(sock.remoteAddress || '').replace(/^::ffff:/, '');
    let mine = 0;
    for (const c of lobbyClients) {
      if (String(c.sock.remoteAddress || '').replace(/^::ffff:/, '') === ip) mine++;
    }
    if (mine >= (cfg.maxPerIp || 4)) {
      log('lobby', 'too many connections from', ip, '(' + mine + ')');
      try { sock.destroy(); } catch (e) {}
      return;
    }
    const ctl = { sock, io: null, id: null, name: null, rank: 0, clan: -1, game: null, dead: false, busy: false };
    state.sockets = lobbyClients.size + 1;
    lobbyClients.add(ctl);
    log('lobby', 'connect', sock.remoteAddress);
    ctl.io = attach(sock, (line) => onLobbyLine(cfg, ctl, line), 'lobby');

    sock.on('close', () => {
      ctl.dead = true;
      lobbyClients.delete(ctl);
      state.sockets = lobbyClients.size;
      const qi = queue.indexOf(ctl);
      if (qi !== -1) queue.splice(qi, 1);
      state.quickQueue = queue.length;
      // The lobby socket goes away when a match starts, so only reap a game
      // that nobody ever joined. Once two players are on the game server, the
      // game server owns its lifetime.
      if (ctl.game && ctl.game.host === ctl) {
        const live = ctl.game.clients.filter(c => !c.gone && c.id).length;
        if (!live) closeGame(ctl.game);
        else ctl.game.hostLobbyGone = true;
      }
      log('lobby', 'closed', ctl.name || sock.remoteAddress);
    });
  });

  lobbyServer.on('error', (e) => {
    log('lobby', 'listen error', e.code || String(e && e.message));
    state.errors.push('lobby:' + (e.code || e.message));
    state.active = false;
    settle();
  });
  lobbyServer.listen(cfg.lobbyPort, '0.0.0.0', () => {
    log('lobby', 'listening', cfg.lobbyPort);
    state.active = true;
    settle();
  });
}

function onLobbyLine(cfg, ctl, line) {
  const { op, p } = splitLine(line);

  switch (op) {
    case 17: { // identify: version, userId, name, rank, clanId
      if (cfg.clientVersion && p[1] && p[1] !== String(cfg.clientVersion)) {
        log('lobby', 'version mismatch', p[1], '!=', cfg.clientVersion, 'from', ctl.sock.remoteAddress);
        ctl.io.send('16');
        setTimeout(() => ctl.io.close(), 200);
        return;
      }
      ctl.id = p[2];
      ctl.name = p[3];
      ctl.rank = parseInt(p[4], 10) || 0;
      ctl.clan = p[5];
      log('lobby', 'client', ctl.id, ctl.name, 'version', p[1]);
      ctl.io.send('18');
      return;
    }

    case 3: { // create private: name, levelId, mode, reverse
      const name = String(p[1] || '').toUpperCase().slice(0, 15);
      if (!name) { ctl.io.send('5'); return; }
      if (games.has(name)) { log('lobby', 'name taken', name); ctl.io.send('5'); return; }
      if (games.size >= (cfg.maxGames || 8)) { log('lobby', 'too many games', games.size); ctl.io.send('5'); return; }
      const game = createGame({
        name,
        gamePortBase: cfg.gamePortBase,
        levelId: p[2] || FIELD,
        track: p[2] || QUICK_TRACKS[0],
        mode: p[3] || 1,
        reverse: p[4] || 0,
        host: ctl,
        hostId: ctl.id,
        hostName: ctl.name,
        onListening: (g) => {
          if (ctl.game !== g) return;          // cancelled while binding
          waiting.set(name, ctl);
          log('lobby', 'hosting', name, 'level', p[2], 'port', g.port);
          ctl.io.send('4,' + lobbyAddr(cfg, ctl.sock) + ',' + g.port + ',' + cfg.policyPort);
        },
        onFailed: (g) => {
          ctl.io.send('5');
          log('lobby', 'could not host', name, 'port', g.port);
        }
      });
      ctl.game = game;
      return;
    }

    case 2: { // join private: name
      const name = String(p[1] || '').toUpperCase().slice(0, 15);
      const game = games.get(name);
      // The host connects to its own game server as soon as the room is
      // created, so "already full" means a second player, not the host.
      const occupants = game
        ? game.clients.filter(c => !c.gone && c.id && c.id !== game.hostId)
        : [];
      if (!game || game.host.dead || occupants.length > 0) {
        log('lobby', 'no such game', name, occupants.length ? '(occupied)' : '');
        ctl.io.send('8');
        return;
      }
      ctl.game = game;
      game.joiner = ctl;
      waiting.delete(name);
      ctl.io.send('1,' + lobbyAddr(cfg, ctl.sock) + ',' + game.port + ',' + cfg.policyPort +
        ',' + game.levelId + ',' + game.hostId + ',' + game.hostName + ',' + game.track + ',' + game.mode + ',' + game.reverse);
      game.host.io.send('9,' + game.levelId + ',' + ctl.id + ',' + ctl.name);
      log('lobby', 'paired', game.hostName, '+', ctl.name, 'on', name);
      return;
    }

    case 12: { // quick match: filters
      if (queue.indexOf(ctl) === -1) queue.push(ctl);
      state.quickQueue = queue.length;
      log('lobby', 'quick queued', ctl.name, '(' + queue.length + ')');
      pairQuick(cfg);
      return;
    }

    case 7:   // cancel create
    case 11:  // cancel join
    case 14: { // cancel quick match
      const qi = queue.indexOf(ctl);
      if (qi !== -1) queue.splice(qi, 1);
      state.quickQueue = queue.length;
      if (ctl.game && ctl.game.host === ctl) { waiting.delete(ctl.game.name); closeGame(ctl.game); ctl.game = null; }
      log('lobby', 'cancel', op, ctl.name);
      return;
    }

    case 15: { // bye
      log('lobby', 'bye', ctl.name);
      ctl.io.close();
      return;
    }
  }
}

// ---------------------------------------------------------------- policy

let policyServer = null;
function startPolicy(port) {
  policyServer = net.createServer((sock) => {
    let sent = false;
    const send = () => { if (!sent) { sent = true; try { sock.write(POLICY); } catch (e) {} } };
    sock.on('data', send);          // Flash sends <policy-file-request/> first
    sock.on('error', () => {});
    send();
    setTimeout(() => { try { sock.destroy(); } catch (e) {} }, 10000);
  });
  policyServer.on('error', (e) => {
    log('policy', 'listen error', e.code || String(e && e.message));
    state.errors.push('policy:' + (e.code || e.message));
  });
  policyServer.listen(port, '0.0.0.0', () => log('policy', 'listening', port));
}

// ---------------------------------------------------------------- lifecycle

let started = false;
let readyPromise = null;
let readyResolve = null;

// listen() is asynchronous, so `state.active` is still false right after
// start() returns. Standalone hosts need to know when the ports are really
// open (and when they failed) before printing their banner.
function settle() {
  if (!readyResolve) return;
  const r = readyResolve;
  readyResolve = null;
  r(state.active);
}

function whenReady() {
  return readyPromise || Promise.resolve(state.active);
}

function start(dataDir) {
  if (started) return state;
  started = true;
  readyPromise = new Promise((res) => { readyResolve = res; });
  setTimeout(settle, 5000); // never leave the caller hanging

  if (dataDir) {
    try { fs.mkdirSync(path.join(dataDir, 'logs'), { recursive: true }); } catch (e) {}
    logFile = path.join(dataDir, 'logs', 'coop.log');
  }

  const cfg = readConfig(dataDir || '.');
  state.mode = cfg.mode;
  state.lan = lanAddress();
  state.host = cfg.host === 'auto' ? state.lan : cfg.host;
  state.advertise = cfg.advertise;

  if (cfg.mode === 'public') {
    log('start', 'mode=public, co-op server not started (flash.hydar.xyz)');
    state.active = false;
    settle();
    return state;
  }

  if (cfg.mode === 'remote') {
    // This install hosts nothing; it only points the game at somebody else's
    // lobby, so no local ports are taken and no local match server is spawned.
    log('start', 'mode=remote host=' + state.host + ' lobby=' + cfg.lobbyPort);
    plantWhenReady(state.host, cfg.lobbyPort);
    state.active = false;
    settle();
    return state;
  }

  log('start', 'mode=local host=' + state.host + ' lobby=' + cfg.lobbyPort + ' policy=' + cfg.policyPort,
      'advertise=' + (cfg.advertise || '(auto)'), 'lan=' + state.lan);
  plantWhenReady(state.host, cfg.lobbyPort);

  startPolicy(cfg.policyPort);
  startLobby(cfg);
  return state;
}

function stop() {
  if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
  for (const g of [...games.values()]) closeGame(g);
  for (const c of [...lobbyClients]) c.io.close();
  lobbyClients.clear();
  queue.length = 0;
  try { if (lobbyServer) lobbyServer.close(); } catch (e) {}
  try { if (policyServer) policyServer.close(); } catch (e) {}
  lobbyServer = null; policyServer = null;
  state.active = false;
  started = false;
}

function status() {
  return {
    active: state.active,
    mode: state.mode,
    host: state.host,
    advertise: state.advertise || '',
    lan: state.lan,
    sockets: state.sockets,
    quickQueue: state.quickQueue,
    games: [...games.values()].map(g => ({
      name: g.name,
      port: g.port,
      track: g.track,
      host: g.hostName,
      players: g.clients.filter(c => !c.gone).map(c => c.name)
    })),
    errors: state.errors.slice(-5)
  };
}

module.exports = { start, stop, status, cookieReport, whenReady, DEFAULTS };
