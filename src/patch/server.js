'use strict';
// NKPS - local private backend for the Ninja Kiwi Archive.
// Runs inside the Electron main process: no Node install required.

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const PORT = 8099;
const HOST = '127.0.0.1';

let appData = null;
function dataDir() {
  if (appData) return appData;
  let base = null;
  try {
    base = require('electron').app.getPath('userData');
  } catch (e) {
    base = path.join(process.env.APPDATA || '.', 'Ninja Kiwi Archive');
  }
  appData = path.join(base, 'nkps');
  try { fs.mkdirSync(path.join(appData, 'logs'), { recursive: true }); } catch (e) {}
  return appData;
}

// ---------------------------------------------------------------- store

function storePath() { return path.join(dataDir(), 'data.json'); }

function defaultData() {
  return {
    boards: {},
    wallet: { coins: 5000 },
    owned: [],
    stats: { requests: 0 }
  };
}

let data = null;
function loadData() {
  if (data) return data;
  try {
    data = JSON.parse(fs.readFileSync(storePath(), 'utf8'));
    if (!data.boards) data.boards = {};
    if (!data.wallet) data.wallet = { coins: 5000 };
    if (!data.owned) data.owned = [];
  } catch (e) {
    data = defaultData();
  }
  return data;
}

let saveTimer = null;
function saveData() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try { fs.writeFileSync(storePath(), JSON.stringify(data, null, 2)); } catch (e) {}
  }, 250);
}

// Default catalogue; override with <userData>/nkps/store.json
function catalogue() {
  const custom = path.join(dataDir(), 'store.json');
  try {
    const j = JSON.parse(fs.readFileSync(custom, 'utf8'));
    if (j && Array.isArray(j.items)) return j.items;
  } catch (e) {}
  return [
    { id: 'nkps_pack', name: 'NKPS unlock pack', price: 100 }
  ];
}

// ---------------------------------------------------------------- logging

function logRequest(method, host, p, extra) {
  const line = [
    new Date().toISOString(),
    method,
    host + p,
    extra || ''
  ].join('  ') + '\n';
  try {
    const f = path.join(dataDir(), 'logs', 'requests.log');
    fs.appendFileSync(f, line);
    const st = fs.statSync(f);
    if (st.size > 4 * 1024 * 1024) {
      fs.renameSync(f, f + '.old');
    }
  } catch (e) {}
}

// ---------------------------------------------------------------- helpers

function send(res, status, body, mime) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
  res.writeHead(status, {
    'Content-Type': mime || 'application/octet-stream',
    'Content-Length': buf.length,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS'
  });
  res.end(buf);
}

function json(res, obj, status) {
  send(res, status || 200, JSON.stringify(obj), 'application/json');
}

function readBody(req, cb) {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => cb(Buffer.concat(chunks)));
}

function readJson(req, cb) {
  readBody(req, buf => {
    let obj = {};
    try { obj = JSON.parse(buf.toString('utf8') || '{}'); } catch (e) { obj = {}; }
    cb(obj, buf);
  });
}

function proxyUpstream(req, res, target, body) {
  let u;
  try { u = new URL(target); } catch (e) { return send(res, 400, ''); }
  const mod = u.protocol === 'https:' ? https : http;
  const headers = Object.assign({}, req.headers);
  headers.host = u.host;
  delete headers['accept-encoding'];
  const r = mod.request({
    protocol: u.protocol,
    hostname: u.hostname,
    port: u.port || (u.protocol === 'https:' ? 443 : 80),
    path: u.pathname + (u.search || ''),
    method: req.method,
    headers: headers,
    timeout: 12000
  }, up => {
    const chunks = [];
    up.on('data', c => chunks.push(c));
    up.on('end', () => {
      const mime = up.headers['content-type'] || 'application/octet-stream';
      const hdrs = { 'Content-Type': mime, 'Access-Control-Allow-Origin': '*' };
      res.writeHead(up.statusCode || 200, hdrs);
      res.end(Buffer.concat(chunks));
    });
  });
  r.on('timeout', () => r.destroy(new Error('timeout')));
  r.on('error', () => {
    try { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Access-Control-Allow-Origin': '*' }); res.end(); } catch (e) {}
  });
  if (body && body.length) r.write(body);
  r.end();
}

// ---------------------------------------------------------------- mochi emulation

const ASSETS = path.join(__dirname, 'swf');

function assetFile(name) {
  const candidates = [
    path.join(ASSETS, name),
    path.join(__dirname, 'assets', name),
    path.join(__dirname, '..', 'assets', name)
  ];
  for (const c of candidates) {
    try { if (fs.existsSync(c)) return fs.readFileSync(c); } catch (e) {}
  }
  return null;
}

function handleMochi(host, p, req, res, body) {
  const lower = p.toLowerCase();
  if (lower.indexOf('mochilc.swf') !== -1) {
    const b = assetFile('MochiLC.swf');
    return b ? send(res, 200, b, 'application/x-shockwave-flash') : send(res, 404, '');
  }
  if (lower.indexOf('services.swf') !== -1 || lower.indexOf('linkping.swf') !== -1) {
    const b = assetFile('services.swf');
    return b ? send(res, 200, b, 'application/x-shockwave-flash') : send(res, 404, '');
  }
  if (lower.indexOf('coinsupdate') !== -1) {
    return send(res, 200, 'true', 'text/plain');
  }
  if (lower.indexOf('srv/1') !== -1) {
    return mochiSrv(p, body, res);
  }
  if (lower.indexOf('.gif') !== -1 || lower.indexOf('link.png') !== -1) {
    return send(res, 200, Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'), 'image/gif');
  }
  return send(res, 200, 'ok', 'text/plain');
}

// Minimal emulation of the legacy Mochi score/coins endpoints. Our
// replacement services.swf does not need them, but old AS2 payloads and
// beacon calls still land here, so they must not error out.
function mochiSrv(p, body, res) {
  const txt = (body || Buffer.alloc(0)).toString('utf8');
  const board = (/boardID=([^&]+)/.exec(txt) || [])[1] || (/boardID=([^&]+)/.exec(p) || [])[1] || 'default';
  const boardId = decodeURIComponent(board);
  const d = loadData();
  if (!d.boards[boardId]) d.boards[boardId] = [];
  const rows = d.boards[boardId].slice(0, 10);
  const payload = {
    success: true,
    boardID: boardId,
    scores: rows.map(r => [r.name, r.score]),
    coins: d.wallet.coins
  };
  return send(res, 200, JSON.stringify(payload), 'application/json');
}

// ---------------------------------------------------------------- nkapi

function handleApi(req, res, pathname, query) {
  const d = loadData();

  if (pathname === '/nkapi/event') {
    logRequest('EVENT', 'nkps', '/event', 'm=' + (query.get('m') || ''));
    return send(res, 200, 'ok', 'text/plain');
  }

  if (pathname === '/nkapi/score' && req.method === 'POST') {
    return readJson(req, (obj) => {
      const board = String(obj.board || 'default');
      const name = String(obj.name || 'Player').slice(0, 24);
      const score = Number(obj.score) || 0;
      if (!d.boards[board]) d.boards[board] = [];
      d.boards[board].push({ name: name, score: score, ts: Date.now() });
      d.boards[board].sort((a, b) => b.score - a.score);
      d.boards[board] = d.boards[board].slice(0, 100);
      saveData();
      const rank = d.boards[board].findIndex(r => r.name === name && r.score === score) + 1;
      json(res, { ok: true, rank: rank, board: board });
    });
  }

  if (pathname === '/nkapi/scores') {
    const board = query.get('board') || 'default';
    const rows = (d.boards[board] || []).slice(0, 10).map(r => ({ name: r.name, score: r.score }));
    return json(res, { ok: true, board: board, rows: rows });
  }

  if (pathname === '/nkapi/store') {
    const owned = new Set(d.owned);
    const items = catalogue().map(it => ({
      id: it.id,
      name: it.name,
      price: it.price,
      owned: owned.has(it.id)
    }));
    return json(res, { ok: true, coins: d.wallet.coins, items: items });
  }

  if (pathname === '/nkapi/buy' && req.method === 'POST') {
    return readJson(req, (obj) => {
      const id = String(obj.item || '');
      const item = catalogue().find(i => i.id === id);
      if (!item) return json(res, { ok: false, reason: 'unknown item' }, 200);
      if (d.owned.indexOf(id) !== -1) return json(res, { ok: true, item: item, coins: d.wallet.coins, already: true });
      if (d.wallet.coins < item.price) return json(res, { ok: false, reason: 'not enough coins', coins: d.wallet.coins });
      d.wallet.coins -= item.price;
      d.owned.push(id);
      saveData();
      json(res, { ok: true, item: item, coins: d.wallet.coins });
    });
  }

  return json(res, { ok: false, reason: 'not found' }, 404);
}

// ---------------------------------------------------------------- /nk/<host>/<path>

function handleRouted(req, res, rest, body) {
  const slash = rest.indexOf('/');
  const host = decodeURIComponent(slash === -1 ? rest : rest.slice(0, slash));
  const p = slash === -1 ? '/' : rest.slice(slash);
  const d = loadData();
  d.stats.requests = (d.stats.requests || 0) + 1;
  if (d.stats.requests % 25 === 0) saveData();

  logRequest(req.method, host, p, 'len=' + (body ? body.length : 0));

  if (/\/nkps_harness\.swf$/i.test(p.split('?')[0])) {
    const h = assetFile('harness.swf');
    return h ? send(res, 200, h, 'application/x-shockwave-flash') : send(res, 404, '');
  }

  const lowerHost = host.toLowerCase();
  if (/mochiads\.com$|mochigames\.com$|mochibot\.com$/.test(lowerHost)) {
    return handleMochi(host, p, req, res, body);
  }

  // Everything else: try the real upstream, fall back to an empty 200 so
  // the Flash content never hangs waiting for a reply.
  const target = 'https://' + host + p;
  return proxyUpstream(req, res, target, body);
}

// ---------------------------------------------------------------- server

function start() {
  if (start.__started) return;
  start.__started = true;

  loadData();

  // Local co-op lobby (BTD5). Failure here must never take the backend down:
  // if port 5577/843 is taken we still serve scores and the Mochi bridge.
  try {
    const coop = require(path.join(__dirname, 'coop.js'));
    coop.start(dataDir());
  } catch (e) {
    logRequest('COOP-ERROR', 'nkps', '/coop', String(e && e.message));
  }

  const server = http.createServer((req, res) => {
    let u;
    try { u = new URL(req.url, 'http://' + HOST + ':' + PORT); } catch (e) { return send(res, 400, ''); }
    const pathname = u.pathname;

    if (req.method === 'OPTIONS') return send(res, 200, '');

    if (pathname === '/' || pathname === '/health') {
      return json(res, { ok: true, service: 'NKPS', version: 1, requests: loadData().stats.requests || 0 });
    }

    if (pathname === '/nkapi/coop' || pathname === '/nkapi/coop/status') {
      try {
        const mod = require(path.join(__dirname, 'coop.js'));
        if (u.searchParams.get('cookies') !== '1') return json(res, mod.status());
        return mod.cookieReport()
          .then(c => json(res, Object.assign(mod.status(), { cookies: c })))
          .catch(e => json(res, Object.assign(mod.status(), { cookies: { error: String(e && e.message) } })));
      } catch (e) {
        return json(res, { active: false, error: String(e && e.message) }, 500);
      }
    }

  if (pathname === '/crossdomain.xml') {
      return send(res, 200,
        '<?xml version="1.0"?><!DOCTYPE cross-domain-policy SYSTEM "http://www.adobe.com/xml/dtds/cross-domain-policy.dtd">' +
        '<cross-domain-policy><allow-access-from domain="*" to-ports="*" secure="false"/>' +
        '<site-control permitted-cross-domain-policies="all"/></cross-domain-policy>',
        'text/xml');
    }

    if (pathname.indexOf('/assets/') === 0) {
      const name = pathname.slice('/assets/'.length);
      const b = assetFile(name);
      return b ? send(res, 200, b, name.endsWith('.swf') ? 'application/x-shockwave-flash' : 'application/octet-stream')
               : send(res, 404, '');
    }

    if (pathname.indexOf('/nkapi/') === 0) {
      return handleApi(req, res, pathname, u.searchParams);
    }
    if (pathname.indexOf('/nk/') === 0) {
      return readBody(req, body => handleRouted(req, res, pathname.slice('/nk/'.length), body));
    }

    return send(res, 404, '');
  });

  server.on('error', (err) => {
    logRequest('SERVER-ERROR', HOST, ':' + PORT, String(err && err.message));
  });

  server.listen(PORT, HOST, () => {
    logRequest('SERVER-START', HOST, ':' + PORT, 'userData=' + dataDir());
  });

  installHttpInterceptor();
}

// Flash requests plain http:// to the dead hosts. The app only intercepts
// https, so we register the missing scheme and route/forward everything.
function installHttpInterceptor() {
  let electron;
  try { electron = require('electron'); } catch (e) { return; }
  if (!electron.app || !electron.session) return;

  electron.app.whenReady().then(() => {
    try {
      const ses = electron.session.defaultSession;
      const route = require(path.join(__dirname, 'router.js'));

      ses.protocol.interceptBufferProtocol('http', (request, callback) => {
        let target = request.url;
        try {
          const r = route(request.url);
          if (r) target = r[0];
        } catch (e) {}

        let u;
        try { u = new URL(target); } catch (e) { return callback({ error: -2 }); }

        const rq = http.request({
          hostname: u.hostname,
          port: u.port || 80,
          path: u.pathname + (u.search || ''),
          method: request.method || 'GET',
          headers: request.headers,
          timeout: 12000
        }, up => {
          const chunks = [];
          up.on('data', c => chunks.push(c));
          up.on('end', () => {
            callback({
              statusCode: up.statusCode || 200,
              mimeType: up.headers['content-type'] || 'application/octet-stream',
              headers: up.headers,
              data: Buffer.concat(chunks)
            });
          });
        });
        rq.on('timeout', () => rq.destroy(new Error('timeout')));
        rq.on('error', () => callback({ statusCode: 502, data: Buffer.alloc(0) }));
        if (request.uploadData) {
          for (const part of request.uploadData) {
            if (part.bytes) rq.write(Buffer.from(part.bytes));
          }
        }
        rq.end();
      }, err => {
        logRequest(err ? 'HTTP-INTERCEPT-ERROR' : 'HTTP-INTERCEPT-READY', HOST, ':http', err ? String(err) : '');
      });
    } catch (e) {
      logRequest('HTTP-INTERCEPT-FAIL', HOST, ':http', String(e && e.message));
    }
  });
}

module.exports = { start: start, PORT: PORT };

if (require.main === module) {
  start();
  console.log('NKPS listening on http://' + HOST + ':' + PORT);
}
