import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { installFakeAudio } from './fake-audio';

// Sauvegarde dans l'appareil (IndexedDB simulé) : aller-retour, versions, projet abîmé, bibliothèque.
installFakeAudio();
const st = await import('../../src/store');
const { blankProject, demoProject } = await import('../../src/types');
const { S } = st;

beforeEach(() => {
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();   // base vide pour chaque test
  document.body.innerHTML = '';
  S.project = blankProject(); S.pid = ''; st.resetHistory(); st.crash.found = false;
  st.versioning.last = 0; st.versioning.every = 0;
  st.library.length = 0;
});

describe('sauvegarde automatique', () => {
  it('saveNow puis loadAutosave redonnent le même projet', async () => {
    S.project = demoProject(); S.project.name = 'Mon morceau';
    await st.saveNow();
    const pid = S.pid, tracks = S.project.tracks.length;
    S.project = blankProject();
    expect(await st.loadAutosave()).toBe(true);
    expect(S.pid).toBe(pid);
    expect(S.project.name).toBe('Mon morceau');
    expect(S.project.tracks).toHaveLength(tracks);
    expect(st.library.find(e => e.id === pid)?.name).toBe('Mon morceau');
    expect(st.saved.at).toBeGreaterThan(0);
  });
  it('rien de sauvegardé : loadAutosave rend faux', async () => {
    expect(await st.loadAutosave()).toBe(false);
    expect(S.pid).not.toBe('');
  });
  it('les sons du projet sont gardés et relus', async () => {
    const b = new AudioBuffer({ numberOfChannels: 1, length: 64, sampleRate: 8000 });
    b.getChannelData(0).fill(0.25);
    S.project = demoProject();
    const t = S.project.tracks[4]; t.clips = [{ id: 'c1', name: 'Son', start: 0, len: 4, offset: 0, bufferId: 'buf-test', gain: 1 }];
    st.addBuffer('buf-test', b);
    await new Promise(r => setTimeout(r, 50));
    await st.saveNow();
    st.buffers.clear();
    expect(await st.loadAutosave()).toBe(true);
    expect(st.buffers.get('buf-test')?.getChannelData(0)[10]).toBeCloseTo(0.25);
  });
});

describe('versions du projet', () => {
  it('snapshot garde une version, et rien si le projet n’a pas changé', async () => {
    expect(await st.snapshot('manual')).toBe(true);
    expect(await st.snapshot('manual')).toBe(false);
    S.project.bpm = 99;
    expect(await st.snapshot('auto')).toBe(true);
    const list = await st.listVersions();
    expect(list.map(v => v.why)).toEqual(['manual', 'auto']);
  });
  it('n’en garde que les plus récentes', async () => {
    st.versioning.keep = 3; st.versioning.days = 0;
    for (let i = 0; i < 6; i++) { S.project.bpm = 100 + i; await st.snapshot('auto'); }
    expect(await st.listVersions()).toHaveLength(3);
    st.versioning.keep = 20; st.versioning.days = 10;
  });
  it('restoreVersion revient à un état précédent après avoir gardé l’état actuel', async () => {
    S.project.bpm = 90; await st.snapshot('manual');
    const [v] = await st.listVersions();
    S.project.bpm = 150; st.commit();
    await st.restoreVersion(v.t);
    expect(S.project.bpm).toBe(90);
    const why = (await st.listVersions()).map(x => x.why);
    expect(why).toContain('restore');
    st.undo();
    expect(S.project.bpm).toBe(150);
  });
  it('restoreVersion refuse une version absente', async () => {
    await expect(st.restoreVersion(123)).rejects.toThrow('missing');
  });
  it('markRecovered marque la version d’ouverture comme récupérée', async () => {
    await st.snapshot('open');
    await st.markRecovered();
    expect((await st.listVersions()).at(-1)?.why).toBe('crash');
  });
});

describe('projet illisible', () => {
  it('repart de la dernière version qui se relit et le signale', async () => {
    S.project = demoProject(); S.project.name = 'Bonne version';
    await st.saveNow();               // crée aussi une version
    const pid = S.pid;
    // abîme le projet courant dans la base
    const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('khmusicpro', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    await new Promise<void>((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put('{pas du json', 'proj:' + pid); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
    S.project = blankProject();
    expect(await st.loadAutosave()).toBe(true);
    expect(S.project.name).toBe('Bonne version');
    expect(st.crash.found).toBe(true);
  });
});

describe('bibliothèque', () => {
  it('ouvrir, dupliquer et supprimer des projets', async () => {
    S.project = demoProject(); S.project.name = 'A'; await st.saveNow();
    const a = S.pid;
    st.startProject(blankProject());
    S.project.name = 'B'; await st.saveNow();
    const b = S.pid;
    expect(b).not.toBe(a);
    expect(st.library.map(e => e.name).sort()).toEqual(['A', 'B']);
    await st.duplicateProject(a);
    expect(st.library.some(e => e.name === 'A 2')).toBe(true);
    await st.openProject(a);
    expect(S.pid).toBe(a);
    expect(S.project.name).toBe('A');
    await st.deleteProject(b);
    expect(st.library.some(e => e.id === b)).toBe(false);
    await st.deleteProject(a);   // le projet ouvert ne se supprime pas
    expect(st.library.some(e => e.id === a)).toBe(true);
  });
  it('openProject refuse un projet inconnu', async () => {
    await expect(st.openProject('inconnu')).rejects.toThrow('missing');
  });
});

describe('espace plein', () => {
  it('saveHealth prévient quand l’écriture échoue, puis quand elle repart', async () => {
    const calls: [boolean, boolean][] = [];
    st.saveHealth.onChange = (f, full) => calls.push([f, full]);
    const real = indexedDB;
    (globalThis as { indexedDB: unknown }).indexedDB = { open: () => { const r: { onerror?: () => void; error?: unknown } = {}; setTimeout(() => { r.error = Object.assign(new Error('plein'), { name: 'QuotaExceededError' }); r.onerror?.(); }); return r; } };
    await expect(st.saveNow()).rejects.toBeTruthy();
    expect(st.saveHealth.failing).toBe(true);
    expect(st.saveHealth.full).toBe(true);
    (globalThis as { indexedDB: unknown }).indexedDB = real;
    await st.saveNow();
    expect(st.saveHealth.failing).toBe(false);
    expect(calls).toEqual([[true, true], [false, false]]);
  });
});
