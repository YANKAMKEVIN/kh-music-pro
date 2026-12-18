// Partie 1/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
/* Campagne de QA de KH Music Pro : un cas d'usage = un test de bout en bout dans un vrai navigateur.
 * Usage : lancer `npm run dev`, puis `npm run qa`. Le rapport est écrit dans qa/REPORT.md. */
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BASE = process.env.KH_URL || 'http://localhost:5173/';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'kh-qa-'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(check, message, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await check()) return; await sleep(100); }
  throw new Error(message);
}

function wavFile(name, freq = 440, sec = 1) {
  const sr = 44100, n = Math.floor(sr * sec), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * freq * i / sr) * 16000), 44 + i * 2);
  const f = path.join(TMP, name); fs.writeFileSync(f, b); return f;
}
const TONE = wavFile('qa-tone.wav');
// Son reçu par le micro simulé : un la à 440 Hz, fort pendant une seconde puis faible pendant une seconde (pour vérifier le calage des prises).
const MIC = (() => { const sr = 44100, n = sr * 2, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / sr) * (i < sr ? 16000 : 5000)), 44 + i * 2);
  const f = path.join(TMP, 'qa-mic.wav'); fs.writeFileSync(f, b); return f; })();

// Outils injectés dans la page (analyse audio par rendu hors-ligne).
const PAGE_HELPERS = () => {
  try { sessionStorage.setItem('kh-splash', '1'); } catch { }   // écran d'ouverture déjà vu : la campagne n'attend pas 2 s à chaque page (les cas OV le rejouent)
  window.__PURE = "tr.synth = { ...tr.synth, engine: 'sub', wave: 'sine', mix2: 0, cutoff: 12000, envAmt: 0, reso: 0, a: 0.005, d: 0.1, s: 1, r: 0.05, pitchEnv: 0, octave: 0, touch: 0 };";
  window.qa = {
    async stats(proj) {
      const b = await window.kh.renderOffline(proj), d = b.getChannelData(0), n = d.length, sr = b.sampleRate;
      let pk = 0, sq = 0, hf = 0, tail = 0, bad = 0;
      for (let i = 0; i < n; i++) {
        const v = d[i]; if (!Number.isFinite(v)) bad++;
        pk = Math.max(pk, Math.abs(v)); sq += v * v;
        if (i) hf += (v - d[i - 1]) ** 2;
        if (i >= n - 2 * sr) tail += v * v;
      }
      return { peak: pk, rms: Math.sqrt(sq / n), hf: Math.sqrt(hf / n), tail: Math.sqrt(tail / (2 * sr)), bad, dur: n / sr };
    },
    /** Projet de démo réduit à une seule piste (par index). */
    only(i, mutate) {
      const p = window.kh.demoProject(); p.tracks = [p.tracks[i]]; p.tracks[0].clips.length = 1;
      if (mutate) mutate(p, p.tracks[0]); return p;
    },
    /** Exécute `fn` avec un hasard à graine (bruit des caisses claires, réverbération) : deux rendus donnent le même son. */
    async seeded(fn) {
      let a = 0x2545f491; const keep = Math.random;
      Math.random = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
      try { return await fn(); } finally { Math.random = keep; }
    },
    async level(ms = 350) {
      let m = 0; const end = performance.now() + ms;
      while (performance.now() < end) { m = Math.max(m, window.kh.engine.level('master')); await new Promise(r => setTimeout(r, 20)); }
      return m;
    },
    /** Niveau (RMS gauche/droite) et contenu aigu du rendu, par fenêtre de temps [début, fin] en secondes. */
    async wins(proj, wins) {
      const b = await window.kh.renderOffline(proj, false), L = b.getChannelData(0), R = b.getChannelData(1), sr = b.sampleRate;
      return wins.map(([t0, t1]) => { let l = 0, r = 0, hf = 0; const i0 = Math.floor(t0 * sr), i1 = Math.min(L.length, Math.floor(t1 * sr)); for (let i = i0; i < i1; i++) { l += L[i] * L[i]; r += R[i] * R[i]; if (i > i0) hf += (L[i] - L[i - 1]) ** 2; } const n = Math.max(1, i1 - i0); return { l: Math.sqrt(l / n), r: Math.sqrt(r / n), hf: Math.sqrt(hf / n) }; });
    },
    /** Instants (en secondes) où un son démarre après au moins `gap` secondes de silence. */
    async onsets(proj, thr = 0.02, gap = 0.03) {
      const b = await window.kh.renderOffline(proj, false), d = b.getChannelData(0), sr = b.sampleRate, out = []; let quiet = gap * sr;
      for (let i = 0; i < d.length; i++) { if (Math.abs(d[i]) > thr) { if (quiet >= gap * sr) out.push(i / sr); quiet = 0; } else quiet++; }
      return out;
    },
    /**
     * Module natif simulé (version bureau macOS) : mêmes fonctions que le pont d'electron/native-preload.cjs, sans son réel.
     * `opts.failStart` : la carte son refuse de démarrer ; `opts.failOpen` : le plugin refuse de se créer.
     */
    fakeNative(opts = {}) {
      const calls = [], sabs = new Set();
      const f = {
        calls, sabs, running: false, n: 0, ...opts,
        forget: k => { sabs.delete(k); calls.push(['forget']); },
        list: () => [{ type: 'aufx', subtype: 'lpas', manufacturer: 'appl', name: 'Apple: AULowpass' }, { type: 'aumu', subtype: 'dls ', manufacturer: 'appl', name: 'Apple: DLSMusicDevice' }, { type: 'aufx', subtype: 'dely', manufacturer: 'appl', name: 'Apple: AUDelay' }],
        subs: {}, lat: {},
        open: (key, type, sub, man) => { if (f.failOpen) throw new Error('plugin introuvable'); if (!sabs.has(key)) throw new Error('mémoire partagée inconnue'); calls.push(['open', `${type}:${sub}:${man}`]); f.subs[++f.n] = sub; return f.n; },
        setParam: (id, a, v) => { f.vals[a] = v; calls.push(['set', id, a, v]); },
        vals: { 0: 6900, 1: 0, 2: 0, 3: 0 },
        params: () => [{ address: 0, name: 'Cutoff Frequency', min: 10, max: 22050, def: 6900, unit: 8 }, { address: 1, name: 'Resonance', min: -20, max: 40, def: 0, unit: 13 },
          { address: 2, name: 'Filter Type', min: 0, max: 2, def: 0, unit: 1, values: ['Low Pass', 'Band Pass', 'High Pass'] }, { address: 3, name: 'Bypass', min: 0, max: 1, def: 0, unit: 2 }].map(p => ({ ...p, value: f.vals[p.address] })),
        presets: () => (f.noPresets ? [] : [{ number: 0, name: 'Small Room' }, { number: 1, name: 'Large Hall' }]),
        setPreset: (id, n) => { if (n === 1) { f.vals = { 0: 1200, 1: 6, 2: 1, 3: 0 }; calls.push(['preset', id, n]); return true; } return false; },
        info: id => ({ name: 'Apple: AULowpass', latency: f.lat[f.subs[id]] ?? 0, tail: 0 }),
        close: id => calls.push(['close', id]),
        ioStart: (key, o) => { if (f.failStart) throw new Error('carte son refusée'); if (!sabs.has(key)) throw new Error('mémoire partagée inconnue'); f.running = true; calls.push(['ioStart']); return { output: 'Sortie de test', input: null, inChannels: 0, outDeclared: 0.01, inDeclared: 0, outRate: o.sampleRate, buffer: 128 }; },
        ioStop: () => { f.running = false; calls.push(['ioStop']); },
        ioInput: n => ({ input: n, inChannels: 0, inDeclared: 0 }),
        ioStats: () => (f.running ? { devEvents: 0, outCalls: 1 } : null),
        ioArm() { }, ioResetStats() { }, ioGain() { }, ioDevices: () => [],
        // Fenêtre du plugin (V17) : ouverte/fermée, nombre de distributions d'évènements ; noUi = module natif plus ancien.
        ui: {}, pumps: 0,
        uiOpen: id => { calls.push(['uiOpen', id]); f.ui[id] = true; return { generic: false, width: 400, height: 300 }; },
        uiClose: id => { f.ui[id] = false; }, uiIsOpen: id => !!f.ui[id], uiPump: () => { f.pumps++; },
        // État complet d'un instrument (V19) : le dernier état reçu, sinon un état d'usine.
        states: {}, getState: id => f.states[id] ?? 'RVRBVC1VU0lORQ==', setState: (id, b) => { calls.push(['setState', id, b]); f.states[id] = b; return true; },
      };
      window.__fakeListen ??= e => { const w = window.khNative; if (w?.sabs && e.data?.khSab instanceof SharedArrayBuffer) { w.sabs.add(e.data.key); window.postMessage({ khSabOk: e.data.key }, '*'); } };
      removeEventListener('message', window.__fakeListen); addEventListener('message', window.__fakeListen);
      if (opts.noUi) for (const k of ['uiOpen', 'uiClose', 'uiIsOpen', 'uiPump']) delete f[k];
      window.khNative = f;
      return f;
    },
    /** Pont des fichiers de la version bureau simulé (electron/preload.cjs) : disque en mémoire, réponses des fenêtres réglables. */
    fakeFiles() {
      const f = {
        disk: {}, recents: [], calls: [], next: { open: null, saveAs: null }, failSave: false, editedLog: [],
        info: p => ({ path: p, name: p.split('/').pop().replace(/\.khm$/, '') }),
        remember(p) { f.recents = [p, ...f.recents.filter(x => x !== p)].slice(0, 10); },
        async open() { f.calls.push('open'); const p = f.next.open; if (!p) return null; f.remember(p); return { ...f.info(p), text: f.disk[p] }; },
        async openRecent(p) { f.calls.push('openRecent'); if (!(p in f.disk)) { f.recents = f.recents.filter(x => x !== p); throw new Error('missing'); } f.remember(p); return { ...f.info(p), text: f.disk[p] }; },
        async save(p, text) { f.calls.push('save'); if (f.failSave) throw new Error('disk full'); f.disk[p] = text; f.remember(p); return f.info(p); },
        async saveAs(name, text) { f.calls.push('saveAs'); const p = f.next.saveAs; if (!p) return null; if (f.failSave) throw new Error('disk full'); f.disk[p] = text; f.remember(p); return f.info(p); },
        async recent() { return f.recents.filter(p => p in f.disk).map(f.info); },
        async clearRecent() { f.recents = []; return true; },
        onOpen(fn) { f.sys = fn; }, edited(on) { f.editedLog.push(on); },
      };
      window.khFiles = f; window.kh.setLang('fr');
      return f;
    },
    sine(id) {
      const b = new AudioBuffer({ length: 44100, numberOfChannels: 1, sampleRate: 44100 }), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.sin(2 * Math.PI * 261.63 * i / 44100) * 0.5 * Math.exp(-i / 20000);
      window.kh.buffers.set(id, b);
    },
  };
};

