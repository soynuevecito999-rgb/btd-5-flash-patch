'use strict';
// NKPS router - decides which requests get redirected to the local server.
// Loaded inside the Electron main process (see main.js patch).

const DEAD_HOSTS = [
  'mochiads.com',
  'www.mochiads.com',
  'x.mochiads.com',
  'link.mochiads.com',
  'mochigames.com',
  'www.mochigames.com',
  'mochibot.com',
  'core.mochibot.com',
  'x.mochibot.com',
  'btd5-web-challenges.ninjakiwi.com',
  'countersnipeserver.ninjakiwi.com',
  'sas3server.ninjakiwi.com',
  'sas4server.ninjakiwi.com'
];

const MIME = {
  swf: 'application/x-shockwave-flash',
  xml: 'text/xml',
  json: 'application/json',
  txt: 'text/plain',
  png: 'image/png',
  gif: 'image/gif',
  jpg: 'image/jpeg',
  php: 'text/html',
  html: 'text/html'
};

function mimeFor(p) {
  const m = /\.([a-z0-9]+)$/i.exec(p.split('?')[0] || '');
  return (m && MIME[m[1].toLowerCase()]) || 'application/octet-stream';
}

function shouldRoute(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    // Diagnostics: the harness SWF is served in place of a game SWF so the
    // Mochi bridge can be exercised without playing anything.
    if (/\/nkps_harness\.swf$/i.test(u.pathname)) return true;
    if (DEAD_HOSTS.indexOf(host) === -1) return false;
    return true;
  } catch (e) {
    return false;
  }
}

// Returns [replacement, mime] or null.
function route(url) {
  if (!shouldRoute(url)) return null;
  const u = new URL(url);
  if (/\/nkps_harness\.swf$/i.test(u.pathname)) {
    return ['http://127.0.0.1:8099/nk/harness/nkps_harness.swf', 'application/x-shockwave-flash'];
  }
  const host = u.hostname.toLowerCase();
  const pathAndQuery = u.pathname + (u.search || '');
  const local = 'http://127.0.0.1:8099/nk/' + encodeURIComponent(host) + pathAndQuery;
  return [local, mimeFor(u.pathname)];
}

module.exports = route;
module.exports.shouldRoute = shouldRoute;
module.exports.DEAD_HOSTS = DEAD_HOSTS;
