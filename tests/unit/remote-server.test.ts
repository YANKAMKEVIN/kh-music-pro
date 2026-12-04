// @vitest-environment node
// V29 — Serveur de la télécommande (version bureau) : page servie, rien d'autre du disque, code exigé, ordres et état relayés.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { createRemote, parse, frame } = require('../../electron/remote.cjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'khr-'));
fs.mkdirSync(path.join(root, 'assets'));
fs.writeFileSync(path.join(root, 'remote.html'), '<h1>remote</h1>');
fs.writeFileSync(path.join(root, 'assets', 'remote-1.js'), 'ok()');
fs.writeFileSync(path.join(root, 'index.html'), 'secret');
const cmds: unknown[] = [];
const srv = createRemote(root, (c: unknown) => cmds.push(c));
let base = '', pin = '';
beforeAll(async () => { const r = await srv.start(0); base = `http://127.0.0.1:${r.port}`; pin = r.pin; });
afterAll(() => srv.stop());

const open = (p: string) => new Promise<{ ws: WebSocket; msgs: string[]; closed: Promise<number> }>((res, rej) => {
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws?pin=' + p), msgs: string[] = [];
  const closed = new Promise<number>(r => { ws.onclose = e => r(e.code); });
  ws.onmessage = e => msgs.push(String(e.data));
  ws.onopen = () => res({ ws, msgs, closed }); ws.onerror = () => rej(new Error('ws'));
  setTimeout(() => res({ ws, msgs, closed }), 500);
});
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

describe('serveur de la télécommande', () => {
  it('code à 4 chiffres', () => { expect(pin).toMatch(/^\d{4}$/); });
  it('sert la page et ses fichiers, redirige la racine, refuse le reste du disque', async () => {
    expect(await (await fetch(base + '/remote.html')).text()).toContain('remote');
    expect((await fetch(base + '/assets/remote-1.js')).status).toBe(200);
    const r = await fetch(base + '/', { redirect: 'manual' }); expect(r.status).toBe(302); expect(r.headers.get('location')).toBe('/remote.html');
    expect((await fetch(base + '/index.html')).status).toBe(404);
    expect((await fetch(base + '/assets/../index.html')).status).toBe(404);
    expect((await fetch(base + '/%2e%2e/%2e%2e/etc/passwd')).status).toBe(404);
  });
  it('mauvais code : liaison fermée avec le code 4001', async () => {
    const { closed } = await open(pin === '0000' ? '1111' : '0000');
    expect(await closed).toBe(4001);
  });
  it('bon code : l’état arrive, les ordres repartent vers l’application', async () => {
    srv.state('{"playing":false}');
    const { ws, msgs } = await open(pin);
    await wait(100); expect(msgs).toEqual(['{"playing":false}']);
    ws.send(JSON.stringify({ t: 'play' })); ws.send('pas du json'); ws.send(JSON.stringify({ t: 'vol', i: 0, v: 0.5 }));
    await wait(150); expect(cmds).toEqual([{ t: 'play' }, { t: 'vol', i: 0, v: 0.5 }]);
    srv.state('{"playing":true}'); await wait(100); expect(msgs.at(-1)).toBe('{"playing":true}');
    ws.close();
  });
  it('trames : messages masqués lus, trop gros refusés', () => {
    const mask = [1, 2, 3, 4], data = Buffer.from('hey'), m = Buffer.from(data.map((b, i) => b ^ mask[i & 3]));
    const r = parse(Buffer.concat([Buffer.from([0x81, 0x80 | 3, ...mask]), m]));
    expect(r.msgs).toEqual([{ op: 1, text: 'hey' }]);
    expect(parse(Buffer.from([0x81, 0x80 | 127, 0, 0, 0, 0, 0, 1, 0, 0])).bad).toBe(true);
    expect(parse(Buffer.from([0x81, 3, 1, 2, 3])).bad).toBe(true);   // non masqué
    expect(frame('ok')).toEqual(Buffer.from([0x81, 2, 0x6f, 0x6b]));
  });
});
