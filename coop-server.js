#!/usr/bin/env node
'use strict';
// NKPS co-op standalone server.
//
// Hosts the Bloons TD 5 lobby (:5577), the Flash policy server (:843) and one
// match server per game (:8150+), so any number of patched Archives can queue
// on it from anywhere — that is the "global" Quick Match.
//
//   node coop-server.js [dataDir]
//
// dataDir defaults to ./data and is created on the first run. Put the public
// address in data/coop.json -> "advertise", and open these TCP ports:
//   843, 5577, 8150-8213
//
// On Linux, port 843 needs root:  sudo node coop-server.js
// or:  sudo setcap 'cap_net_bind_service=+ep' "$(command -v node)"

const http = require('http');
const fs = require('fs');
const path = require('path');

if (process.env.NKPS_VERBOSE == null) process.env.NKPS_VERBOSE = '1';

const coop = require('./src/patch/coop.js');

const dataDir = path.resolve(process.argv[2] || './data');
try { fs.mkdirSync(dataDir, { recursive: true }); } catch (e) {}
const cfgFile = path.join(dataDir, 'coop.json');
const statusPort = Number(process.env.NKPS_STATUS_PORT || 8098);

function page(cfg, advertise) {
  const s = coop.status();
  const rows = s.games.length
    ? s.games.map(g => '<tr><td>' + esc(g.name) + '</td><td>' + esc(g.track) + '</td><td>:' + g.port +
        '</td><td>' + esc(g.players.join(', ') || '-') + '</td></tr>').join('')
    : '<tr><td colspan="4">sin partidas</td></tr>';
  return '<!doctype html><meta charset="utf-8"><title>NKPS co-op</title>' +
    '<style>body{font:14px system-ui;background:#111;color:#ddd;padding:24px}' +
    'table{border-collapse:collapse}td,th{padding:6px 14px;border-bottom:1px solid #333;text-align:left}' +
    'code{color:#7fd}</style>' +
    '<h2>NKPS co-op server</h2>' +
    '<p>lobby <code>:' + cfg.lobbyPort + '</code> · policy <code>:' + cfg.policyPort +
    '</code> · anunciado <code>' + esc(advertise || '(auto)') + '</code></p>' +
    '<p>conectados <code>' + s.sockets + '</code> · en cola <code>' + s.quickQueue + '</code>' +
    ' · partidas <code>' + s.games.length + '</code></p>' +
    '<table><tr><th>sala</th><th>mapa</th><th>puerto</th><th>jugadores</th></tr>' + rows + '</table>' +
    (s.errors.length ? '<p style="color:#f88">' + esc(s.errors.join(' — ')) + '</p>' : '');
}

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

function banner(cfg, advertise) {
  const localhostOnly = !advertise || /^(127\.|localhost$|0\.0\.0\.0$)/.test(advertise);
  const ports = 'TCP ' + cfg.policyPort + ', ' + cfg.lobbyPort + ', ' +
                cfg.gamePortBase + '-' + (cfg.gamePortBase + 255);
  console.log('');
  console.log('NKPS co-op server');
  console.log('  config    ' + cfgFile);
  console.log('  lobby     :' + cfg.lobbyPort);
  console.log('  policy    :' + cfg.policyPort);
  console.log('  partidas  :' + cfg.gamePortBase + ' - ' + (cfg.gamePortBase + 255));
  console.log('  anuncia   ' + (advertise || '(auto: la IP que uso el cliente)'));
  console.log('  estado    http://0.0.0.0:' + statusPort + '/status');
  console.log('');
  if (localhostOnly) {
    console.log('AVISO: "advertise" esta vacio o apunta a localhost.');
    console.log('       Solo van a poder entrar desde esta maquina o la LAN.');
    console.log('       Para jugar con gente de internet pone tu IP publica o dominio');
    console.log('       en coop.json y abri en el firewall: ' + ports);
  } else {
    console.log('Publicado como ' + advertise + ' — abri en el firewall y el router: ' + ports);
    console.log('Si usas Cloudflare/ngrok para TCP, apunta el mismo puerto.');
  }
  console.log('');
}

async function main() {
  const st = coop.start(dataDir);
  const active = await coop.whenReady();
  if (!active) {
    console.error('');
    console.error('No arranco el lobby. Revisa ' + cfgFile + ':');
    console.error('  "mode" tiene que ser "local" (este proceso es el que hospeda).');
    console.error('  Si otro NKPS ya usa estos puertos, cerra el juego o cambia');
    console.error('  lobbyPort/policyPort en coop.json.');
    const errs = (coop.status().errors || []).join(', ');
    if (errs) console.error('  error: ' + errs);
    process.exit(1);
  }

  const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
  const advertise = String(cfg.advertise || '');
  banner(cfg, advertise);

  http.createServer((req, res) => {
    if (req.url && req.url.indexOf('/status') === 0) {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(coop.status(), null, 2));
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(page(cfg, advertise));
  }).listen(statusPort, '0.0.0.0', () => {
    console.log('estado listo: http://127.0.0.1:' + statusPort + '/');
  });
}

function shutdown() {
  console.log('\ncerrando...');
  try { coop.stop(); } catch (e) {}
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

main().catch((e) => { console.error(e); process.exit(1); });
