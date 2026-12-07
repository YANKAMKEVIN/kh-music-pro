// @vitest-environment node
// V30 — Mise à jour de la version bureau : mode selon le système, rien sans accord, messages relayés à la page.
import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'events';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { setup, modeFor, newer, RELEASES } = require('../../electron/updater.cjs');

function harness(opts: Record<string, unknown> = {}) {
  const handlers: Record<string, (...a: unknown[]) => unknown> = {};
  const sent: unknown[] = [], opened: string[] = [];
  const ipcMain = { handle: (ch: string, fn: (...a: unknown[]) => unknown) => { handlers[ch] = fn; } };
  const win = { isDestroyed: () => false, webContents: { send: (_c: string, m: unknown) => sent.push(m) } };
  const up: EventEmitter & { autoDownload: boolean; checks: number; downloads: number; installs: number; checkForUpdates: () => Promise<void>; downloadUpdate: () => Promise<void>; quitAndInstall: () => void } = Object.assign(new EventEmitter(), {
    autoDownload: true, checks: 0, downloads: 0, installs: 0,
    checkForUpdates: () => { up.checks++; up.emit('checking-for-update'); return Promise.resolve(); },
    downloadUpdate: () => { up.downloads++; return Promise.resolve(); },
    quitAndInstall: () => { up.installs++; },
  });
  const electron = { app: { isPackaged: true, getVersion: () => '0.30.0' }, shell: { openExternal: (u: string) => { opened.push(u); return Promise.resolve(); } } };
  const r = setup(ipcMain, () => win, { electron, autoUpdater: up, platform: 'win32', packaged: true, ...opts });
  return { handlers, sent, opened, up, r };
}

describe('V30 — mise à jour', () => {
  it('mode selon le système et la signature', () => {
    expect(modeFor('win32', false, true, false)).toBe('auto');
    expect(modeFor('darwin', false, true, false)).toBe('link');
    expect(modeFor('darwin', true, true, false)).toBe('auto');
    expect(modeFor('linux', false, true, true)).toBe('auto');
    expect(modeFor('linux', false, true, false)).toBe('link');
    expect(modeFor('win32', false, false, false)).toBe('off');
  });
  it('compare les numéros de version', () => {
    expect(newer('0.30.0', '0.29.9')).toBeGreaterThan(0);
    expect(newer('v1.0.0', '0.99.99')).toBeGreaterThan(0);
    expect(newer('0.30.0', '0.30.0')).toBe(0);
    expect(newer('0.9.0', '0.10.0')).toBeLessThan(0);
  });
  it('ne télécharge jamais sans accord ; relaie disponible, avancement et prête', async () => {
    const { handlers, sent, up } = harness();
    await handlers['kh:update-check']();
    expect(up.autoDownload).toBe(false);
    expect(up.downloads).toBe(0);
    up.emit('update-available', { version: '0.31.0' });
    up.emit('download-progress', { percent: 142.7 });
    expect(sent).toContainEqual({ t: 'available', version: '0.31.0', mode: 'auto' });
    expect(sent).toContainEqual({ t: 'progress', pct: 100 });
    expect(await handlers['kh:update-install']()).toBe(false);          // pas encore téléchargée
    await handlers['kh:update-download']();
    expect(up.downloads).toBe(1);
    up.emit('update-downloaded', { version: '0.31.0' });
    expect(await handlers['kh:update-install']()).toBe(true);
    expect(up.installs).toBe(1);
    expect((await handlers['kh:update-info']() as { last: unknown }).last).toEqual({ t: 'ready', version: '0.31.0' });
  });
  it('erreur relayée sans planter', async () => {
    const { handlers, sent, up } = harness();
    up.checkForUpdates = () => Promise.reject(new Error('net::ERR_INTERNET_DISCONNECTED'));
    await handlers['kh:update-check']();
    expect(sent.at(-1)).toMatchObject({ t: 'error' });
  });
  it('Mac non signé : version lue sur GitHub, téléchargement = page de la release', async () => {
    const fetch = async () => ({ ok: true, json: async () => ({ tag_name: 'v0.31.0' }) });
    const { handlers, sent, opened, up } = harness({ platform: 'darwin', signedMac: false, fetch });
    await handlers['kh:update-check']();
    expect(up.checks).toBe(0);
    expect(sent.at(-1)).toEqual({ t: 'available', version: '0.31.0', mode: 'link' });
    await handlers['kh:update-download']();
    expect(opened).toEqual([RELEASES]);
    expect(await handlers['kh:update-install']()).toBe(false);
  });
  it('Mac non signé, déjà à jour', async () => {
    const fetch = async () => ({ ok: true, json: async () => ({ tag_name: 'v0.30.0' }) });
    const { handlers, sent } = harness({ platform: 'darwin', signedMac: false, fetch });
    await handlers['kh:update-check']();
    expect(sent.at(-1)).toEqual({ t: 'none', version: '0.30.0' });
  });
  it('en développement : rien', async () => {
    const { handlers, sent, up } = harness({ packaged: false });
    expect(await handlers['kh:update-check']()).toEqual({ mode: 'off' });
    expect(up.checks).toBe(0); expect(sent).toEqual([]);
  });
});
