/** V20 — Séparation des pistes : voix, batterie, basse, guitare, piano, autres avec Demucs ; quatre pistes en mode rapide
 *  (`ctx.result.stems`, au taux du son source).
 *  Calcul par traitement du signal (voir `separate.ts`), dans un Worker, morceau par morceau, annulable.
 *  La vue permet d'écouter chaque piste seule et de l'ajouter au morceau comme piste audio. */
import { engine } from '../../audio/engine';
import { addTexts, t } from '../../i18n';
import { S, addBuffer, buffers, commit } from '../../store';
import { Clip, Track, newTrack, stepDur, uid } from '../../types';
import { h, toast } from '../../ui/dom';
import { registerAnalyzer } from '../registry';
import type { Analyzer, Ctx } from '../types';
import { STEMS6, StemName, SepOut, memoryNeeded, separate } from './separate';
import { DM } from './demucs';
import { forgetModel, modelCached } from './model';

addTexts({
  'st.title': ['Séparer les pistes', 'Separate the stems', 'Separar las pistas'],
  'st.help': ['Sépare le son en pistes : voix, batterie, basse, guitare, piano et autres instruments (quatre pistes en mode rapide, sans guitare ni piano). Écoute chacune seule, ajoute celles qui te servent au morceau. Les autres analyses s\'en servent pour être plus justes.', 'Splits the sound into stems: vocals, drums, bass, guitar, piano and other instruments (four stems in fast mode, without guitar or piano). Listen to each one alone and add the ones you need to the song. The other analyses use them to be more accurate.', 'Separa el sonido en pistas: voz, batería, bajo, guitarra, piano y otros instrumentos (cuatro pistas en modo rápido, sin guitarra ni piano). Escucha cada una sola y añade las que te sirvan a la canción. Los demás análisis las usan para ser más precisos.'],
  'st.vocals': ['Voix', 'Vocals', 'Voz'],
  'st.drums': ['Batterie', 'Drums', 'Batería'],
  'st.bass': ['Basse', 'Bass', 'Bajo'],
  'st.guitar': ['Guitare', 'Guitar', 'Guitarra'],
  'st.piano': ['Piano', 'Piano', 'Piano'],
  'st.other': ['Autres instruments', 'Other instruments', 'Otros instrumentos'],
  'st.listen': ['Écouter', 'Listen', 'Escuchar'],
  'st.stop': ['Arrêter', 'Stop', 'Detener'],
  'st.listenA': ['Écouter la piste « {0} » seule', 'Listen to the “{0}” stem alone', 'Escuchar la pista «{0}» sola'],
  'st.add': ['Ajouter au morceau', 'Add to song', 'Añadir a la canción'],
  'st.addA': ['Ajouter la piste « {0} » au morceau', 'Add the “{0}” stem to the song', 'Añadir la pista «{0}» a la canción'],
  'st.addAll': ['Ajouter toutes les pistes', 'Add all stems', 'Añadir todas las pistas'],
  'st.adding': ['Ajout en cours…', 'Adding…', 'Añadiendo…'],
  'st.inSong': ['✓ Dans le morceau', '✓ In the song', '✓ En la canción'],
  'st.addedAll': ['{0} pistes ajoutées au morceau.', '{0} stems added to the song.', '{0} pistas añadidas a la canción.'],
  'st.fromBeat': ['Calées sur le premier temps (les {0} s d\'avant sont coupées), comme les parties rejouées.', 'Aligned to the first beat (the {0} s before are trimmed), like the replayed parts.', 'Alineadas al primer tiempo (los {0} s anteriores se recortan), como las partes tocadas.'],
  'st.level': ['{0} dB', '{0} dB', '{0} dB'],
  'st.silent': ['presque vide', 'almost empty', 'casi vacía'],
  'st.lowMem': ['Cet appareil n\'a pas assez de mémoire pour séparer les pistes.', 'This device doesn\'t have enough memory to separate stems.', 'Este dispositivo no tiene memoria suficiente para separar las pistas.'],
  'st.tooLong': ['Son trop long pour la mémoire de cet appareil ({0} au plus) : coupe-le en plusieurs parties.', 'Sound too long for this device\'s memory ({0} at most): cut it into several parts.', 'Sonido demasiado largo para la memoria de este dispositivo ({0} como máximo): córtalo en varias partes.'],
  'st.method': ['Méthode', 'Method', 'Método'],
  'st.best': ['Qualité maximale (Demucs)', 'Best quality (Demucs)', 'Calidad máxima (Demucs)'],
  'st.bestTip': ['modèle d\'intelligence artificielle de Meta, le plus juste ; plus lent sans carte graphique.', 'Meta\'s AI model, the most accurate; slower without a graphics card.', 'modelo de inteligencia artificial de Meta, el más preciso; más lento sin tarjeta gráfica.'],
  'st.fast': ['Rapide', 'Fast', 'Rápido'],
  'st.fastTip': ['traitement du signal, quelques secondes, moins net.', 'signal processing, a few seconds, less clean.', 'tratamiento de señal, unos segundos, menos limpio.'],
  'st.modelInfo': ['Le modèle (177 Mo) se télécharge une seule fois, à la première séparation, puis reste dans l\'appareil, même hors ligne.', 'The model (177 MB) downloads once, at the first separation, then stays on the device, even offline.', 'El modelo (177 MB) se descarga una sola vez, en la primera separación, y luego queda en el dispositivo, incluso sin conexión.'],
  'st.modelHere': ['Modèle Demucs gardé dans l\'appareil : il marche hors ligne.', 'Demucs model stored on this device: it works offline.', 'Modelo Demucs guardado en el dispositivo: funciona sin conexión.'],
  'st.dl': ['Téléchargement du modèle : {0} Mo sur {1} Mo…', 'Downloading the model: {0} MB of {1} MB…', 'Descargando el modelo: {0} MB de {1} MB…'],
  'st.fromCache': ['Modèle pris dans l\'appareil.', 'Model taken from the device.', 'Modelo tomado del dispositivo.'],
  'st.loading': ['Préparation du modèle…', 'Preparing the model…', 'Preparando el modelo…'],
  'st.running': ['Séparation par Demucs ({0})…', 'Separating with Demucs ({0})…', 'Separando con Demucs ({0})…'],
  'st.fastRun': ['Séparation rapide…', 'Fast separation…', 'Separación rápida…'],
  'st.gpu': ['carte graphique', 'graphics card', 'tarjeta gráfica'],
  'st.cpu': ['processeur', 'processor', 'procesador'],
  'st.native': ['moteur natif', 'native engine', 'motor nativo'],
  'st.byDemucs': ['Séparé par Demucs ({0}), en {1} s.', 'Separated by Demucs ({0}), in {1} s.', 'Separado por Demucs ({0}), en {1} s.'],
  'st.byFast': ['Séparé en mode rapide.', 'Separated in fast mode.', 'Separado en modo rápido.'],
  'st.fbFast': ['Séparation rapide utilisée à la place.', 'Fast separation used instead.', 'Se usó la separación rápida en su lugar.'],
  'st.fb.offline': ['Modèle Demucs impossible à télécharger (pas de réseau ?).', 'Demucs model could not be downloaded (no network?).', 'No se pudo descargar el modelo Demucs (¿sin red?).'],
  'st.fb.corrupt': ['Modèle Demucs abîmé au téléchargement : il sera retéléchargé la prochaine fois.', 'Demucs model damaged while downloading: it will be downloaded again next time.', 'Modelo Demucs dañado en la descarga: se volverá a descargar la próxima vez.'],
  'st.fb.slow': ['Demucs serait trop lent sur cet appareil (environ {0} min).', 'Demucs would be too slow on this device (about {0} min).', 'Demucs sería demasiado lento en este dispositivo (unos {0} min).'],
  'st.fb.mem': ['Pas assez de mémoire pour Demucs sur cet appareil.', 'Not enough memory for Demucs on this device.', 'No hay memoria suficiente para Demucs en este dispositivo.'],
  'st.fb.worker': ['Demucs ne peut pas démarrer ici.', 'Demucs cannot start here.', 'Demucs no puede iniciarse aquí.'],
  'st.fb.model': ['Le modèle Demucs a échoué ({0}).', 'The Demucs model failed ({0}).', 'El modelo Demucs falló ({0}).'],
  'st.note': ['Séparation par traitement du signal : la voix est ce qui sonne au centre de l\'image stéréo ; sur un son mono, elle garde aussi les autres instruments.', 'Signal-processing separation: vocals are what sounds in the centre of the stereo image; on a mono sound they also keep the other instruments.', 'Separación por tratamiento de señal: la voz es lo que suena en el centro de la imagen estéreo; en un sonido mono también conserva los demás instrumentos.'],
});

const label = (s: StemName) => t('st.' + s);

// ---------- Mémoire disponible ----------
/** Mémoire de l'appareil en octets (Chrome : `deviceMemory`, plafonnée à 8 Go) ; QA : `qa.mem` la remplace. */
const deviceBytes = () => qa.mem ?? (((navigator as { deviceMemory?: number }).deviceMemory ?? 8) * 2 ** 30);
/** Part de la mémoire qu'on s'autorise pour la séparation. */
const budget = () => qa.budget ?? deviceBytes() * 0.3;

// ---------- Calcul (Worker, sinon fil principal) ----------
const NO_WORKER = new Error('no-worker');
function inWorker(ch: Float32Array[], sr: number, progress: (f: number) => void, signal: AbortSignal): Promise<SepOut> {
  return new Promise((ok, ko) => {
    let w: Worker, heard = false;
    try { w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); }
    catch { return ko(NO_WORKER); }
    const end = () => { w.terminate(); signal.removeEventListener('abort', stop); };
    const stop = () => { end(); ko(new DOMException('annulé', 'AbortError')); };
    signal.addEventListener('abort', stop);
    w.onmessage = (e: MessageEvent<{ progress?: number; out?: SepOut; error?: string }>) => {
      heard = true;
      if (e.data.progress !== undefined) progress(e.data.progress);
      else if (e.data.out) { end(); ok(e.data.out); }
      else { end(); ko(new Error(e.data.error || '?')); }
    };
    // Worker refusé au démarrage (version bureau en file://, réglages du navigateur) : on calculera sur le fil principal.
    w.onerror = e => { end(); ko(heard ? new Error(e.message || 'worker') : NO_WORKER); };
    w.postMessage({ ch, sr, chunkSec: qa.chunkSec }, ch.map(a => a.buffer as ArrayBuffer));
  });
}

function onMainThread(ch: Float32Array[], sr: number, progress: (f: number) => void, signal: AbortSignal) {
  return separate(ch, sr, { chunkSec: qa.chunkSec }, progress, () => signal.aborted, () => new Promise(r => setTimeout(r, 0)));
}

// ---------- Méthode : HTDemucs (qualité maximale) ou traitement du signal (rapide) ----------
export type Mode = 'best' | 'fast';
const MODE_KEY = 'kh-stems-mode';
export function getMode(): Mode { try { return localStorage.getItem(MODE_KEY) === 'fast' ? 'fast' : 'best'; } catch { return 'best'; } }
export function setMode(m: Mode) { try { localStorage.setItem(MODE_KEY, m); } catch { /* stockage indisponible */ } }
/** Comment la dernière séparation a été faite (affiché sous les pistes). */
type Method = { kind: 'demucs'; ep: string; sec: number } | { kind: 'dsp'; why: string | null };
let method: Method | null = null;
const MODEL_BASE = () => new URL('models/htdemucs6/', document.baseURI).href;
const mb = (n: number) => Math.round(n / 1e6);

function phase(text: string) { const el = document.getElementById('stPhase'); if (el) el.textContent = text; }

/** Rééchantillonne des canaux (rendu hors ligne du navigateur). */
async function resample(ch: Float32Array[], from: number, to: number, len?: number): Promise<Float32Array[]> {
  if (from === to) return ch;
  const n = len ?? Math.max(1, Math.round(ch[0].length * to / from));
  const b = new AudioBuffer({ numberOfChannels: ch.length, length: ch[0].length, sampleRate: from });
  ch.forEach((x, c) => b.copyToChannel(x as Float32Array<ArrayBuffer>, c));
  const off = new OfflineAudioContext(ch.length, n, to), s = off.createBufferSource();
  s.buffer = b; s.connect(off.destination); s.start();
  const r = await off.startRendering();
  return ch.map((_, c) => r.getChannelData(c).slice());
}

let dmw: Worker | null = null;
class Fallback extends Error { constructor(public code: string, public detail = '') { super(code); } }

/** HTDemucs dans son Worker (gardé ouvert : la session du modèle sert pour les séparations suivantes). */
function viaDemucs(l: Float32Array, r: Float32Array, dur: number, progress: (f: number) => void, signal: AbortSignal, ep: string): Promise<{ out: SepOut; ep: string; sec: number }> {
  return new Promise((ok, ko) => {
    if (!dmw) {
      try { dmw = new Worker(new URL('./dm-worker.ts', import.meta.url), { type: 'module' }); }
      catch { return ko(new Fallback('worker')); }
    }
    const w = dmw;
    const end = () => { signal.removeEventListener('abort', stop); w.onmessage = null; w.onerror = null; };
    const kill = () => { w.terminate(); if (dmw === w) dmw = null; };
    const stop = () => { end(); kill(); ko(new DOMException('annulé', 'AbortError')); };
    signal.addEventListener('abort', stop);
    let dl = false;
    w.onmessage = (e: MessageEvent<{ phase?: string; got?: number; total?: number; cached?: boolean; f?: number; ep?: string; out?: SepOut; sec?: number; error?: string; code?: string; est?: number}>) => {
      const d = e.data;
      if (d.phase === 'download') {
        if (!d.cached) { dl = true; progress(0.3 * d.got! / d.total!); phase(t('st.dl', mb(d.got!), mb(d.total!))); }
        else phase(t('st.fromCache'));
      } else if (d.phase === 'load') phase(t('st.loading'));
      else if (d.phase === 'run') { progress((dl ? 0.3 : 0) + (dl ? 0.7 : 1) * d.f!); phase(t('st.running', t(epKey(d.ep)))); }
      else if (d.out) { end(); ok({ out: d.out, ep: d.ep!, sec: d.sec! }); }
      else { end(); if (d.code === 'slow') kill(); ko(new Fallback(d.code || 'model', d.code === 'slow' ? String(Math.ceil(d.est! / 60)) : d.error || '')); }
    };
    w.onerror = e => { end(); kill(); ko(new Fallback('worker', e.message || '')); };
    w.postMessage({ l, r, base: MODEL_BASE(), ep, maxSec: qa.maxSec ?? Math.max(300, 10 * dur) }, [l.buffer, r.buffer]);
  });
}

/** Moteur natif de la version bureau (V34) : ONNX Runtime dans un processus à part, sur tous les cœurs (electron/demucs.cjs). */
type NativeApi = {
  open(): Promise<{ ok: boolean; ep?: string; error?: string }>;
  separate(l: Float32Array, r: Float32Array, progress: (f: number) => void): Promise<{ sec: number; names: string[] }>;
  take(name: string): Promise<Float32Array[]>;
  cancel(): void;
};
const nativeApi = () => (window as unknown as { khDemucs?: NativeApi }).khDemucs;
/** Le moteur natif a échoué pendant cette séance : on n'y revient pas, la page garde son propre moteur. */
let nativeBroken = false;
const epKey = (ep?: string) => ep === 'native' ? 'st.native' : ep === 'webgpu' ? 'st.gpu' : 'st.cpu';

async function viaNative(api: NativeApi, l: Float32Array, r: Float32Array, progress: (f: number) => void, signal: AbortSignal): Promise<{ out: SepOut; ep: string; sec: number }> {
  const stop = () => api.cancel();
  signal.addEventListener('abort', stop);
  try {
    phase(t('st.running', t('st.native'))); progress(0);
    const res = await api.separate(l, r, f => { progress(f); phase(t('st.running', t('st.native'))); });
    if (signal.aborted) throw new DOMException('annulé', 'AbortError');
    const out = {} as SepOut;
    for (const s of STEMS6) if (res.names.includes(s)) out[s] = await api.take(s);
    return { out, ep: 'native', sec: res.sec };
  } catch (e) {
    if (signal.aborted || /AbortError/.test(String((e as Error)?.message || e))) throw new DOMException('annulé', 'AbortError');
    throw e;
  } finally { signal.removeEventListener('abort', stop); }
}

/** Moteur natif s'il est là et ouvert, sinon celui de la page (carte graphique ou processeur). */
async function viaBest(l: Float32Array, r: Float32Array, dur: number, progress: (f: number) => void, signal: AbortSignal) {
  const api = nativeApi();
  if (api && qa.ep === 'auto' && !nativeBroken) {
    phase(t('st.loading'));
    const o = await api.open().catch(e => ({ ok: false, error: String((e as Error)?.message || e) }));
    if (signal.aborted) throw new DOMException('annulé', 'AbortError');
    if (o.ok) {
      try { return await viaNative(api, l, r, progress, signal); }
      catch (e) { if (e instanceof DOMException && e.name === 'AbortError') throw e; qa.nativeError = String((e as Error)?.message || e); }
    } else qa.nativeError = o.error || 'open';
    nativeBroken = true;
  }
  return viaDemucs(l, r, dur, progress, signal, qa.ep);
}

async function run(ctx: Ctx, progress: (f: number) => void, signal: AbortSignal) {
  const src = ctx.source!.buffer, nc = Math.min(2, src.numberOfChannels), sr = src.sampleRate;
  if (memoryNeeded(src.length, nc, sr) > budget()) {
    const sec = Math.max(0, (budget() - memoryNeeded(0, nc, sr)) / (nc * 4 * 5 * sr));
    throw new Error(t('st.tooLong', `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`));
  }
  stopListening(); method = null;
  const copy = () => Array.from({ length: nc }, (_, c) => src.getChannelData(c).slice());   // copies : transférées au Worker
  let out: SepOut | null = null, why: string | null = null;
  if (getMode() === 'best') {
    if (deviceBytes() < 4 * 2 ** 30) why = 'mem';
    else if (typeof Worker === 'undefined' || qa.mainThread) why = 'worker';
    if (why) toast(t('st.fb.' + why, '') + ' ' + t('st.fbFast'), 'error');
    else try {
      const ch = copy(), st = await resample(nc === 2 ? ch : [ch[0], ch[0].slice()], sr, DM.SR);
      const r = await viaBest(st[0], st[1], src.duration, progress, signal);
      if (signal.aborted) throw new DOMException('annulé', 'AbortError');
      const back: SepOut = {} as SepOut;
      for (const s of STEMS6) {
        const x = await resample(r.out[s]!, DM.SR, sr, src.length);
        back[s] = nc === 2 ? x : [x[0].map((v, i) => (v + x[1][i]) / 2)];
      }
      out = back; method = { kind: 'demucs', ep: r.ep, sec: r.sec };
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') throw e;
      const f = e instanceof Fallback ? e : new Fallback('model', String((e as Error)?.message || e));
      why = f.code; qa.lastError = f.code + (f.detail ? ' : ' + f.detail : '');
      toast(t('st.fb.' + f.code, f.detail) + ' ' + t('st.fbFast'), 'error');
    }
  }
  if (!out) {
    phase(t('st.fastRun')); progress(0);
    if (typeof Worker !== 'undefined' && !qa.mainThread) {
      try { out = await inWorker(copy(), sr, progress, signal); }
      catch (e) { if (e !== NO_WORKER) throw e; qa.fallbacks++; }
    }
    out ??= await onMainThread(copy(), sr, progress, signal);
    method = { kind: 'dsp', why };
  }
  if (signal.aborted) throw new DOMException('annulé', 'AbortError');
  const stems: NonNullable<typeof ctx.result.stems> = {};
  for (const s of STEMS6) {
    if (!out[s]) continue;
    const b = engine.ctx.createBuffer(nc, src.length, sr);
    out[s]!.forEach((a, c) => b.copyToChannel(a as Float32Array<ArrayBuffer>, c));
    stems[s] = b;
  }
  ctx.result.stems = stems;
  qa.runs++; qa.method = method;
}

/** Choix de la méthode, avant de lancer. */
function options(): HTMLElement {
  const m = getMode();
  const radio = (v: Mode, txt: string, tip: string) => h('label', { class: 'st-mode' },
    h('input', { type: 'radio', name: 'stMode', value: v, checked: m === v, onchange: () => { setMode(v); } }), h('span', {}, h('b', {}, txt), ' — ', tip));
  // Version bureau : le modèle est livré avec l'appli (0.35.1 : le message parlait à tort d'un téléchargement).
  const info = h('p', { class: 'tip', id: 'stModel' }, t(nativeApi() ? 'st.modelHere' : 'st.modelInfo'));
  modelCached(MODEL_BASE()).then(c => { if (c) info.textContent = t('st.modelHere'); }).catch(() => { /* sans cache */ });
  return h('div', { class: 'st-opts' },
    h('fieldset', { style: 'border:0;padding:0;margin:4px 0;display:grid;gap:6px' },
      h('legend', { style: 'font-weight:600;margin-bottom:4px' }, t('st.method')),
      radio('best', t('st.best'), t('st.bestTip')), radio('fast', t('st.fast'), t('st.fastTip'))),
    info,
    h('p', { class: 'tip', id: 'stPhase', role: 'status', 'aria-live': 'polite' }));
}

// ---------- Écoute d'une piste seule ----------
let playing: { stem: StemName; src: AudioBufferSourceNode; gain: GainNode } | null = null;

function paintListen() {
  document.querySelectorAll<HTMLButtonElement>('#analyze [data-stem] [data-role="listen"]').forEach(b => {
    const on = playing?.stem === b.closest<HTMLElement>('[data-stem]')!.dataset.stem;
    b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on);
    b.textContent = (on ? '■ ' : '▶ ') + t(on ? 'st.stop' : 'st.listen');
  });
}

export function stopListening() {
  if (!playing) return;
  const p = playing; playing = null;
  const now = engine.ctx.currentTime;
  p.gain.gain.cancelScheduledValues(now); p.gain.gain.setValueAtTime(p.gain.gain.value, now); p.gain.gain.linearRampToValueAtTime(0, now + 0.03);
  try { p.src.stop(now + 0.04); } catch { /* déjà arrêtée */ }
  setTimeout(() => p.gain.disconnect(), 80);
  paintListen();
}

function listen(ctx: Ctx, stem: StemName) {
  const was = playing?.stem;
  stopListening();
  const buf = ctx.result.stems?.[stem];
  if (was === stem || !buf) return;
  if (engine.playing) engine.stop();
  engine.ctx.resume(); engine.sync();
  const gain = engine.ctx.createGain(); gain.gain.value = 0.9; gain.connect(engine.mix.master);
  const src = engine.ctx.createBufferSource(); src.buffer = buf; src.connect(gain); src.start();
  src.onended = () => { if (playing?.src === src) stopListening(); };
  playing = { stem, src, gain };
  document.getElementById('analyze')?.addEventListener('close', stopListening, { once: true });
  paintListen();
}

// ---------- Ajout au morceau ----------
/** Piste audio d'une piste séparée, calée sur le premier temps quand le tempo est connu (non ajoutée au morceau). */
export function stemTrack(ctx: Ctx, s: StemName, index: number): Track | null {
  const buf = ctx.result.stems?.[s];
  if (!buf) return null;
  const name = (ctx.source?.name || '').replace(/\.[^.]+$/, '');
  const id = uid(); addBuffer(id, buf);
  const tr = newTrack('audio', index);
  tr.name = label(s);
  // tempo trouvé : le son commence à son premier temps, comme les parties rejouées et la batterie (sinon tout serait décalé)
  const off = Math.min(Math.max(0, ctx.result.bpm ? ctx.result.beatOffset || 0 : 0), buf.duration * 0.5);
  tr.clips.push({ id: uid(), name: name ? `${name} · ${label(s)}` : label(s), start: 0, offset: off, bufferId: id, gain: 1, len: Math.max(1, Math.ceil((buf.duration - off) / stepDur(S.project.bpm))) } as Clip);
  return tr;
}
/** La piste séparée `s` est-elle déjà dans le morceau (même son) ? */
export const stemInProject = (ctx: Ctx, s: StemName) => {
  const buf = ctx.result.stems?.[s];
  return !!buf && S.project.tracks.some(tr => tr.type === 'audio' && tr.clips.some(c => c.bufferId && buffers.get(c.bufferId) === buf));
};

/** Ajoute des pistes séparées au morceau : une piste audio par piste séparée, au début du morceau. Un seul pas d'annulation. */
export function addStems(ctx: Ctx, which: StemName[]) {
  let last = null as null | { tr: string; clip: string };
  for (const s of which) {
    const tr = stemTrack(ctx, s, S.project.tracks.filter(x => x.type === 'audio').length + 1);
    if (!tr) continue;
    S.project.tracks.push(tr);
    last = { tr: tr.id, clip: tr.clips[0].id };
  }
  if (!last) return 0;
  S.selTrack = last.tr; S.selClip = last.clip;
  commit();
  const off = ctx.result.bpm ? ctx.result.beatOffset || 0 : 0;
  toast((which.length === 1 ? t('an.added', label(which[0])) : t('st.addedAll', which.length)) + (off >= 0.01 ? ' ' + t('st.fromBeat', off.toLocaleString(document.documentElement.lang || 'fr', { maximumFractionDigits: 1 })) : ''));
  return which.length;
}

/** Bouton « Ajouter au morceau » d'une piste : affiche « ✓ Dans le morceau » une fois la piste ajoutée (un nouveau clic en ajoute une copie). */
function addBtn(ctx: Ctx, s: StemName) {
  const inSong = stemInProject(ctx, s);
  const b = h('button', { class: 'pill', data: { role: 'add' }, 'aria-label': t('st.addA', label(s)), onclick: () => { if (addStems(ctx, [s])) b.replaceWith(addBtn(ctx, s)); } }, inSong ? t('st.inSong') : t('st.add')) as HTMLButtonElement;
  return b;
}
const frame = () => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
/** « Ajouter toutes les pistes » : six longues pistes audio, c'est lourd ; le bouton dit qu'il travaille, puis la fenêtre
 * se ferme sur le morceau, où les pistes viennent d'arriver (avant, la fenêtre restait ouverte et masquait tout). */
async function addAll(ctx: Ctx, btn: HTMLButtonElement) {
  const stems = ctx.result.stems; if (!stems || btn.disabled) return;
  btn.disabled = true; btn.textContent = t('st.adding');
  await frame();
  try {
    const n = addStems(ctx, STEMS6.filter(s => stems[s]));
    if (n) (btn.closest('dialog') as HTMLDialogElement | null)?.close();
  } finally { btn.disabled = false; btn.textContent = t('st.addAll'); }
}

// ---------- Résumé ----------
const dbOf = (b: AudioBuffer) => {
  let e = 0, n = 0;
  for (let c = 0; c < b.numberOfChannels; c++) { const x = b.getChannelData(c); for (let i = 0; i < x.length; i += 4) { e += x[i] * x[i]; n++; } }
  return n ? 10 * Math.log10(e / n + 1e-12) : -120;
};

function view(ctx: Ctx): HTMLElement | null {
  const stems = ctx.result.stems;
  if (!stems) return null;
  if (playing && stems[playing.stem] !== playing.src.buffer) stopListening();
  const rows = STEMS6.filter(s => stems[s]).map(s => {
    const db = dbOf(stems[s]!), on = playing?.stem === s;
    return h('div', { class: 'fxfoot st-row', data: { stem: s } },
      h('span', { class: 'st-name', style: 'min-width:9em;font-weight:600' }, label(s)),
      h('span', { class: 'tip' }, db < -50 ? t('st.silent') : t('st.level', Math.round(db))),
      h('button', { class: 'pill' + (on ? ' on' : ''), data: { role: 'listen' }, 'aria-pressed': String(on), 'aria-label': t('st.listenA', label(s)), onclick: () => listen(ctx, s) }, (on ? '■ ' : '▶ ') + t(on ? 'st.stop' : 'st.listen')),
      addBtn(ctx, s));
  });
  return h('div', { class: 'st-view', id: 'stView' }, ...rows,
    h('div', { class: 'fxfoot' }, h('button', { class: 'pill accent', id: 'stAddAll', onclick: (e: Event) => addAll(ctx, e.currentTarget as HTMLButtonElement) }, t('st.addAll'))),
    h('p', { class: 'tip', id: 'stMethod' }, !method ? '' : method.kind === 'demucs'
      ? t('st.byDemucs', t(epKey(method.ep)), Math.max(1, Math.round(method.sec)))
      : t('st.byFast') + ' ' + t('st.note')));
}

/** Réglages pour la QA (pas d'effet en usage normal). */
const qa = { killModel: () => { dmw?.terminate(); dmw = null; }, ep: 'auto' as 'auto' | 'wasm', nativeError: '', resetNative: () => { nativeBroken = false; qa.nativeError = ''; }, maxSec: undefined as number | undefined, lastError: '', method: null as Method | null, getMode, setMode, forgetModel, mem: undefined as number | undefined, budget: undefined as number | undefined, mainThread: false, chunkSec: undefined as number | undefined, runs: 0, fallbacks: 0, separate, stopListening, addStems, playing: () => playing?.stem ?? null };

const stemsAnalyzer: Analyzer & { qa: typeof qa } = {
  id: 'stems', order: 10,
  title: () => t('st.title'),
  help: () => t('st.help'),
  run, view, options,
  unavailable: () => deviceBytes() < 2 ** 30 ? t('st.lowMem') : null,
  qa,
};
registerAnalyzer(stemsAnalyzer);
