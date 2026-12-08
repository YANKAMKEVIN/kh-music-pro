// Demucs en natif (V34) : la version bureau sépare les pistes avec ONNX Runtime pour Node (code machine, tous les cœurs du
// processeur), au lieu du moteur WebAssembly ou WebGPU du navigateur, bien plus lent sur ce modèle.
//
// Tout se passe dans un processus Node à part (ce fichier, relancé avec ELECTRON_RUN_AS_NODE) : ONNX Runtime ne doit pas
// tourner dans le processus principal (un arrêt brutal le fermerait avec l'application). Ce processus reçoit le son entier,
// le découpe, fait tourner le réseau et la transformée inverse (même code que la page : `dist/demucs-core.cjs`, construit
// depuis src/analysis/stems/demucs.ts), puis rend les six pistes une à une. Il reste ouvert entre deux séparations.
//
// Le modèle est celui que le site embarque (`dist/models/htdemucs6/`, vérifié par son empreinte SHA-256) : rien n'est
// téléchargé. Si ONNX Runtime manque pour ce système (Mac Intel, par exemple) ou refuse le modèle, `open` répond
// { ok: false } et la page garde son moteur habituel.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const DIST = path.join(__dirname, '..', 'dist');
const SEG = 343980;

// ---------------- Dans le processus à part ----------------
let ort = null, session = null, lastError = '';

function loadOrt() {
  if (ort) return ort;
  try { ort = require('onnxruntime-node'); } catch (e) { lastError = 'runtime: ' + (e && e.message || e); ort = null; }
  return ort;
}

/** Ouvre la session une fois (les séparations suivantes la réutilisent). */
async function open(dir) {
  if (session) return { ok: true, ep: 'native' };
  try {
    const rt = loadOrt();
    if (!rt) return { ok: false, error: lastError };
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    const bytes = Buffer.concat(m.parts.map(p => fs.readFileSync(path.join(dir, path.basename(p)))));
    const sum = crypto.createHash('sha256').update(bytes).digest('hex');
    if (bytes.length !== m.size || sum !== m.sha256) return { ok: false, error: 'corrupt' };
    session = await rt.InferenceSession.create(bytes, {
      executionProviders: ['cpu'], graphOptimizationLevel: 'all',
      intraOpNumThreads: Math.max(1, os.availableParallelism ? os.availableParallelism() : os.cpus().length),
      // Sans la réserve de mémoire d'ONNX Runtime : avec elle, le deuxième segment arrête net le processus sous Electron
      // (vu sous Linux avec Electron 45) ; ce réglage est même un peu plus rapide.
      enableCpuMemArena: false, enableMemPattern: false,
    });
    return { ok: true, ep: 'native' };
  } catch (e) { session = null; return { ok: false, error: String(e && e.message || e) }; }
}

/** Un segment : mix (Float32Array de 2 × SEG) → sorties brutes du réseau. */
async function infer(mix) {
  const r = await session.run({ mix: new ort.Tensor('float32', mix, [1, 2, SEG]) });
  return { freq: r.freq.data, time: r.time.data };
}

let stems = null, cancelled = false;
async function separate({ l, r }, progress) {
  if (!session) throw new Error('session fermée');
  const { demucsSeparate } = require(path.join(DIST, 'demucs-core.cjs'));
  cancelled = false; stems = null;
  const t0 = Date.now();
  stems = await demucsSeparate(l, r, infer, progress, () => cancelled);
  return { sec: (Date.now() - t0) / 1000, names: Object.keys(stems) };
}
/** Rend une piste séparée puis l'oublie (les six pistes d'un long morceau pèsent plusieurs centaines de Mo). */
function take(name) {
  const s = stems && stems[name];
  if (!s) throw new Error('piste absente : ' + name);
  delete stems[name];
  return s;
}

if (process.argv.includes('--kh-demucs-child') && process.send) {
  process.on('message', async m => {
    if (m.op === 'cancel') { cancelled = true; return; }
    try {
      const value = m.op === 'open' ? await open(m.arg)
        : m.op === 'separate' ? await separate(m.arg, f => process.send({ id: m.id, progress: f }))
        : take(m.arg);
      process.send({ id: m.id, value });
    } catch (e) { process.send({ id: m.id, error: e && e.name === 'AbortError' ? 'AbortError' : String(e && e.message || e) }); }
  });
}

// ---------------- Dans le processus principal ----------------
let child = null, nextId = 1;
const pending = new Map();

function spawn() {
  if (child) return child;
  const { fork } = require('child_process');
  const c = fork(__filename, ['--kh-demucs-child'], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'pipe', 'ipc'], env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
  let err = '';
  c.stderr.on('data', d => { err = (err + d).slice(-2000); });
  c.on('message', m => {
    const p = pending.get(m.id); if (!p) return;
    if ('progress' in m) { if (p.progress) p.progress(m.progress); return; }
    pending.delete(m.id);
    if (m.error) p.ko(new Error(m.error)); else p.ok(m.value);
  });
  c.on('exit', (code, sig) => {
    if (child === c) child = null;
    for (const p of pending.values()) p.ko(new Error(`moteur natif arrêté (${sig || code}) ${err.trim().split('\n').pop() || ''}`.trim()));
    pending.clear();
  });
  child = c;
  return c;
}
const ask = (op, arg, progress) => new Promise((ok, ko) => {
  const c = spawn(), id = nextId++;
  pending.set(id, { ok, ko, progress });
  try { c.send({ id, op, arg }); } catch (e) { pending.delete(id); ko(e); }
});

const isF32 = v => Object.prototype.toString.call(v) === '[object Float32Array]';

function setup(ipcMain) {
  ipcMain.handle('kh:dm-open', () => ask('open', path.join(DIST, 'models', 'htdemucs6')).catch(e => ({ ok: false, error: String(e && e.message || e) })));
  ipcMain.handle('kh:dm-separate', (e, l, r) => {
    if (!isF32(l) || !isF32(r) || l.length !== r.length) throw new Error('son invalide');
    return ask('separate', { l, r }, f => { if (!e.sender.isDestroyed()) e.sender.send('kh:dm-progress', f); });
  });
  ipcMain.handle('kh:dm-take', (_e, name) => ask('take', String(name)));
  ipcMain.on('kh:dm-cancel', () => { if (child) child.send({ op: 'cancel' }); });
}
function stop() { if (child) { child.kill(); child = null; } }

module.exports = { setup, stop, SEG };
