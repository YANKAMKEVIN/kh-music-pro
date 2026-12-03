// Version bureau : serveur de la télécommande (V29), sur le réseau local, éteint tant que l'utilisateur ne l'allume pas.
//
// Il sert seulement la page de la télécommande (dist/remote.html et ses fichiers) et une liaison WebSocket /ws.
// Chaque liaison doit donner le code à 4 chiffres affiché dans l'application ; sinon elle est refusée (code 4001).
// Les ordres reçus vont à la page de l'application (qui les vérifie) ; l'état de l'application part vers toutes les liaisons.
// Aucune dépendance : http, crypto et os de Node suffisent (liaison WebSocket en texte, messages de 64 Ko au plus).
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const MAX = 64 * 1024;

/** Adresses du poste sur le réseau local (IPv4), pour les afficher dans l'application. */
function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  return out;
}

/** Trame WebSocket texte (serveur → client, jamais masquée). */
function frame(text, op = 0x1) {
  const data = Buffer.from(text), n = data.length;
  const head = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : null;
  if (!head) return null;
  return Buffer.concat([head, data]);
}
/** Lit les trames reçues (client → serveur, toujours masquées). Renvoie les messages complets et le reste non lu. */
function parse(buf) {
  const msgs = [];
  let i = 0;
  while (buf.length - i >= 2) {
    const b0 = buf[i], b1 = buf[i + 1], op = b0 & 0x0f, masked = b1 & 0x80;
    let len = b1 & 0x7f, p = i + 2;
    if (len === 126) { if (buf.length - p < 2) break; len = buf.readUInt16BE(p); p += 2; }
    else if (len === 127) return { msgs, rest: Buffer.alloc(0), bad: true };
    if (!masked || len > MAX) return { msgs, rest: Buffer.alloc(0), bad: true };
    if (buf.length - p < 4 + len) break;
    const mask = buf.subarray(p, p + 4), data = Buffer.alloc(len); p += 4;
    for (let k = 0; k < len; k++) data[k] = buf[p + k] ^ mask[k & 3];
    msgs.push({ op, text: data.toString('utf8') });
    i = p + len;
  }
  return { msgs, rest: buf.subarray(i) };
}

/**
 * Crée le serveur. `root` = dossier dist/ ; `onCmd(objet)` reçoit chaque ordre valide (JSON) ; `onClients(n)` le nombre de liaisons.
 * Renvoie { start(port) → { port, pin, urls }, stop(), state(json) }.
 */
function createRemote(root, onCmd, onClients = () => { }) {
  let server = null, pin = '', last = '';
  const socks = new Set();
  const count = () => onClients(socks.size);

  function serveFile(req, res) {
    const url = new URL(req.url, 'http://x');
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') { res.writeHead(302, { Location: '/remote.html' }); res.end(); return; }
    rel = path.normalize(rel).replace(/^([/\\])+/, '');
    // Seulement la page de la télécommande, ses fichiers construits et l'icône : rien d'autre du disque.
    const ok = rel === 'remote.html' || rel === 'icon-192.png' || /^assets[/\\][\w.-]+$/.test(rel);
    const file = path.join(root, rel);
    if (!ok || !file.startsWith(path.resolve(root)) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(file).pipe(res);
  }

  function upgrade(req, sock) {
    const url = new URL(req.url, 'http://x'), key = req.headers['sec-websocket-key'];
    if (url.pathname !== '/ws' || !key) { sock.destroy(); return; }
    const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    // Mauvais code : fermeture avec le code 4001 (la page redemande le code).
    if (url.searchParams.get('pin') !== pin) {
      const reason = Buffer.from([4001 >> 8, 4001 & 255]);
      sock.end(Buffer.concat([Buffer.from([0x88, reason.length]), reason])); return;
    }
    socks.add(sock); count();
    if (last) sock.write(frame(last));
    let buf = Buffer.alloc(0);
    sock.on('data', d => {
      buf = Buffer.concat([buf, d]);
      if (buf.length > MAX * 2) { sock.destroy(); return; }
      const r = parse(buf); buf = r.rest;
      if (r.bad) { sock.destroy(); return; }
      for (const m of r.msgs) {
        if (m.op === 0x8) { sock.end(); return; }
        if (m.op === 0x9) { sock.write(frame(m.text, 0xa)); continue; }
        if (m.op !== 0x1) continue;
        try { const o = JSON.parse(m.text); if (o && typeof o === 'object') onCmd(o); } catch { /* message illisible : ignoré */ }
      }
    });
    const bye = () => { if (socks.delete(sock)) count(); };
    sock.on('close', bye); sock.on('error', bye);
  }

  const conns = new Set();   // toutes les liaisons (pages, liaisons refusées) : coupées à l'arrêt
  return {
    start(port = 8765) {
      const info = () => { const p = server.address().port; return { port: p, pin, urls: lanAddresses().map(a => `http://${a}:${p}/`) }; };
      if (server) return Promise.resolve(info());
      pin = String(crypto.randomInt(0, 10000)).padStart(4, '0');
      return new Promise((resolve, reject) => {
        const s = http.createServer(serveFile);
        s.on('upgrade', upgrade);
        s.on('connection', c => { conns.add(c); c.on('close', () => conns.delete(c)); });
        let done = false;
        const ok = () => { if (done) return; done = true; server = s; resolve(info()); };
        // Port déjà pris : le système en choisit un libre (l'adresse affichée le dit).
        s.once('error', e => { if (e.code === 'EADDRINUSE' && port) { s.once('error', reject); s.listen(0, '0.0.0.0', ok); } else reject(e); });
        s.listen(port, '0.0.0.0', ok);
      });
    },
    stop() {
      for (const s of socks) s.destroy();
      for (const c of conns) c.destroy();
      socks.clear(); conns.clear(); count();
      // Les connexions gardées ouvertes par un navigateur (keep-alive) retiendraient l'arrêt : elles sont coupées aussi.
      return new Promise(r => { if (!server) return r(true); server.close(() => r(true)); server.closeAllConnections?.(); server = null; });
    },
    state(json) { last = String(json); const f = frame(last); if (f) for (const s of socks) s.write(f); },
    get pin() { return pin; },
  };
}

/** Branchement dans la version bureau : appels de la page (ipc) et ordres renvoyés à la fenêtre. */
function setup(ipcMain, getWindow, root) {
  const r = createRemote(root, cmd => getWindow()?.webContents.send('kh:remote-cmd', cmd), n => getWindow()?.webContents.send('kh:remote-clients', n));
  ipcMain.handle('kh:remote-start', () => r.start());
  ipcMain.handle('kh:remote-stop', () => r.stop());
  ipcMain.on('kh:remote-state', (_e, json) => r.state(json));
  return r;
}

module.exports = { createRemote, setup, parse, frame };
