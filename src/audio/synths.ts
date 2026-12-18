/**
 * Moteurs de synthèse de la V25 : wavetable, granulaire, modélisation physique, orgue à tirettes et piano électrique à lames.
 * Chaque moteur branche sa source sur `filt` (le filtre et l'enveloppe de volume communs restent dans playNote) et rend les
 * sources à démarrer, leur niveau, et si besoin un arrêt (granulaire : la pluie de grains est programmée ici même).
 */
import type { Mix } from './graph';
import { effDensity, effUnison } from './quality';
import type { SynthParams } from '../types';
import { GR_ROOT, GR_SOURCES, grSourceData, organWave, phModes, PhMat, PH_MATS, WT_FRAMES, wtWave, WtTable, WT_TABLES } from './wavetables';

export interface EngineOut { srcs: AudioScheduledSourceNode[]; level: number; stop?: (at: number) => void }
type Buffers = Map<string, AudioBuffer>;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ---------- Wavetable ----------
/**
 * Une note : pour chaque voix d'unisson, un oscillateur par image traversée ; le gain de chaque image suit la position, qui part
 * de `wtPos + wtEnv` et rejoint `wtPos` pendant la chute (comme l'enveloppe du filtre).
 */
export function playWavetable(mix: Mix, filt: AudioNode, p: SynthParams, freq: number, t: number): EngineOut {
  const c = mix.ctx, table = (WT_TABLES as readonly string[]).includes(p.wtTable ?? '') ? p.wtTable as WtTable : 'basic';
  const pos = clamp(p.wtPos ?? 0, 0, 1), p0 = clamp(pos + (p.wtEnv ?? 0), 0, 1), uni = effUnison(Math.round(clamp(p.uni ?? 1, 1, 7)), mix.live), spread = clamp(p.spread ?? 0, 0, 100);
  const F = WT_FRAMES - 1, lo = Math.floor(Math.min(pos, p0) * F), hi = Math.min(F, Math.ceil(Math.max(pos, p0) * F));
  const srcs: AudioScheduledSourceNode[] = [], sum = c.createGain(); sum.gain.value = 1 / Math.sqrt(uni); sum.connect(filt);
  const fall = Math.max(0.02, p.d / 3), K = 8;
  // Position dans le temps (approchée par 8 points pendant trois constantes de temps de la chute).
  const posAt = (j: number) => pos + (p0 - pos) * Math.exp(-j * 3 / K);
  for (let f = lo; f <= hi; f++) {
    const g = c.createGain(), w = (x: number) => Math.max(0, 1 - Math.abs(x * F - f));
    g.gain.setValueAtTime(w(p0), t);
    if (p0 !== pos) for (let j = 1; j <= K; j++) g.gain.linearRampToValueAtTime(w(posAt(j)), t + p.a + j * fall * 3 / K);
    g.connect(sum);
    const wave = wtWave(c, table, f);
    for (let u = 0; u < uni; u++) {
      const o = mix.reg(c.createOscillator()); o.setPeriodicWave(wave); o.frequency.value = freq;
      o.detune.value = uni > 1 ? (u / (uni - 1) - 0.5) * 2 * spread : 0;
      if (uni > 1) { const pn = c.createStereoPanner(); pn.pan.value = (u / (uni - 1) - 0.5) * 1.6 * Math.min(1, spread / 30); o.connect(pn).connect(g); } else o.connect(g);
      if (p.pitchEnv) { o.frequency.setValueAtTime(freq * Math.pow(2, p.pitchEnv / 12), t); o.frequency.exponentialRampToValueAtTime(freq, t + 0.07); }
      srcs.push(o);
    }
  }
  return { srcs, level: 0.3 };
}

// ---------- Granulaire ----------
const grBufs = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();
function grBuffer(c: BaseAudioContext, p: SynthParams, buffers?: Buffers): { buf: AudioBuffer; root: number } | null {
  if (p.grSrc === 'sample') {
    const b = p.bufferId ? buffers?.get(p.bufferId) : undefined;
    return b ? { buf: b, root: 440 * Math.pow(2, (p.root - 69) / 12) } : null;
  }
  const name = (GR_SOURCES as readonly string[]).includes(p.grSrc ?? '') ? p.grSrc as typeof GR_SOURCES[number] : 'cloud';
  let m = grBufs.get(c); if (!m) grBufs.set(c, (m = new Map()));
  let b = m.get(name);
  if (!b) { const d = grSourceData(name, c.sampleRate); b = c.createBuffer(1, d.length, c.sampleRate); b.getChannelData(0).set(d); m.set(name, b); }
  return { buf: b, root: GR_ROOT };
}
/** Hasard reproductible par note (même nuage de grains à l'écoute et à l'export). */
function rng(seed: number) { let s = (seed * 2654435761) >>> 0 || 1; return () => ((s = (s ^ (s << 13)) >>> 0, s = (s ^ (s >>> 17)) >>> 0, s = (s ^ (s << 5)) >>> 0) / 4294967296); }

/**
 * Pluie de grains : `grDens` grains par seconde, de `grSize` ms, pris autour de `grPos` (± `grSpray`), transposés à la note
 * (± `grJit` demi-tons au hasard). Note de durée connue : tout est programmé d'un coup ; note tenue (jeu en direct) : les
 * grains sont programmés par paquets de 150 ms jusqu'au relâchement.
 */
export function playGranular(mix: Mix, filt: AudioNode, p: SynthParams, freq: number, t: number, dur: number | null, buffers?: Buffers): EngineOut | null {
  const c = mix.ctx, src = grBuffer(c, p, buffers);
  if (!src) return null;
  const size = clamp(p.grSize ?? 120, 10, 500) / 1000, dens = effDensity(clamp(p.grDens ?? 25, 2, 120), mix.live), spray = clamp(p.grSpray ?? 0.1, 0, 1);
  const pos = clamp(p.grPos ?? 0.3, 0, 1), jit = clamp(p.grJit ?? 0, 0, 12), rate0 = freq / src.root, D = src.buf.duration;
  const out = c.createGain(); out.connect(filt);
  const r = rng(Math.round(freq * 1000 + t * 7919)), every = 1 / dens;
  const win = new Float32Array(32).map((_, i) => Math.sin(Math.PI * i / 31) ** 2);
  const grain = (at: number) => {
    const rate = rate0 * Math.pow(2, (r() * 2 - 1) * jit / 12), span = size * rate;
    const st = clamp((pos + (r() * 2 - 1) * spray * 0.5) * D, 0, Math.max(0, D - span));
    const s = mix.reg(c.createBufferSource()), g = c.createGain();
    s.buffer = src.buf; s.playbackRate.value = rate; g.gain.value = 0;
    g.gain.setValueCurveAtTime(win, at, size);
    s.connect(g).connect(out); s.start(at, st, span + 0.01); s.stop(at + size + 0.02);
  };
  // Les grains se recouvrent : niveau ramené selon le nombre de grains en même temps.
  out.gain.value = 1 / Math.sqrt(Math.max(1, dens * size));
  const tail = p.r * 2 + 0.1;
  if (dur !== null) {
    for (let at = t; at < t + dur + tail; at += every * (0.75 + r() * 0.5)) grain(at);
    return { srcs: [], level: 0.6 };
  }
  // Note tenue : programmation au fil de l'eau, arrêtée au relâchement (ou au bout d'une minute).
  let next = t, end = t + 60, timer = 0;
  const pump = () => { const horizon = c.currentTime + 0.15; while (next < Math.min(horizon, end)) { grain(next); next += every * (0.75 + r() * 0.5); } if (next < end) timer = window.setTimeout(pump, 50); };
  pump();
  return { srcs: [], level: 0.6, stop: at => { end = at + tail; if (!timer) pump(); } };
}

// ---------- Modélisation physique (modes de vibration) ----------
/**
 * Objet frappé : chaque mode est un sinus qui s'éteint à son rythme (`phDecay` × durée du mode) ; la dureté du maillet règle
 * la part des modes aigus ; un bref bruit filtré donne le choc.
 */
export function playPhysical(mix: Mix, filt: AudioNode, p: SynthParams, freq: number, t: number, vel: number): EngineOut {
  const c = mix.ctx, mat: PhMat = (PH_MATS as readonly string[]).includes(p.phMat ?? '') ? p.phMat as PhMat : 'wood';
  const decay = clamp(p.phDecay ?? 1.5, 0.05, 12), hard = clamp((p.phHard ?? 0.5) * (0.6 + 0.4 * vel), 0, 1), srcs: AudioScheduledSourceNode[] = [];
  const modes = phModes(mat, hard).filter(([r]) => freq * r < c.sampleRate / 2.2);
  const norm = 1 / Math.sqrt(modes.reduce((s, [, g]) => s + g * g, 0));
  for (const [ratio, gain, dk] of modes) {
    const o = mix.reg(c.createOscillator()), g = c.createGain(); o.frequency.value = freq * ratio;
    // Les modes aigus s'éteignent plus vite, comme dans un vrai objet (amortissement croissant avec la fréquence).
    const tau = Math.max(0.01, decay * dk / Math.sqrt(Math.max(1, ratio * freq / 440)));
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain * norm, t + 0.0015); g.gain.setTargetAtTime(0, t + 0.0015, tau / 3);
    o.connect(g).connect(filt); srcs.push(o);
  }
  const noise = clamp(p.phNoise ?? 0.3, 0, 1);
  if (noise > 0) {
    const len = Math.floor(c.sampleRate * (0.004 + 0.02 * (1 - hard))), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    let s = 7; for (let i = 0; i < len; i++) { s = (s * 16807) % 2147483647; d[i] = ((s / 2147483647) * 2 - 1) * (1 - i / len); }
    const ns = mix.reg(c.createBufferSource()), bp = c.createBiquadFilter(), g = c.createGain();
    ns.buffer = b; bp.type = 'bandpass'; bp.frequency.value = Math.min(16000, freq * (mat === 'skin' ? 2 : 4)); bp.Q.value = 1.2; g.gain.value = noise * 0.8;
    ns.connect(bp).connect(g).connect(filt); ns.start(t);
  }
  return { srcs, level: 0.35 };
}

// ---------- Orgue à tirettes ----------
/** Tirettes, percussion (2e ou 3e harmonique qui s'éteint vite), clic de touche et cabine tournante (lente ou rapide). */
export function playOrgan(mix: Mix, filt: AudioNode, p: SynthParams, freq: number, t: number): EngineOut {
  const c = mix.ctx, bars = (p.dbar?.length === 9 ? p.dbar : [8, 8, 8, 0, 0, 0, 0, 0, 0]).map(b => clamp(b, 0, 8));
  const o = mix.reg(c.createOscillator()); o.setPeriodicWave(organWave(c, bars)); o.frequency.value = freq / 2;
  const srcs: AudioScheduledSourceNode[] = [o];
  let node: AudioNode = o;
  const les = p.orgLes ?? 0;
  if (les > 0) {
    // Cabine tournante : vibrato et tremolo à la vitesse du rotor (0,8 Hz lent, 6,7 Hz rapide).
    const lfo = mix.reg(c.createOscillator()), dv = c.createGain(), trem = c.createGain(), tg = c.createGain();
    lfo.frequency.value = les === 2 ? 6.7 : 0.8; dv.gain.value = 9; tg.gain.value = 0.18; trem.gain.value = 0.82;
    lfo.connect(dv).connect(o.detune); lfo.connect(tg).connect(trem.gain); o.connect(trem); node = trem; srcs.push(lfo);
  }
  node.connect(filt);
  if (p.orgPerc) {
    const po = mix.reg(c.createOscillator()), pg = c.createGain(); po.type = 'sine'; po.frequency.value = freq * (p.orgPerc === 3 ? 3 : 2);
    pg.gain.setValueAtTime(0.9, t); pg.gain.setTargetAtTime(0, t, 0.1); po.connect(pg).connect(filt); po.start(t); po.stop(t + 0.8);
  }
  const click = clamp(p.orgClick ?? 0.3, 0, 1);
  if (click > 0) {
    const len = Math.floor(c.sampleRate * 0.006), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.sin(i * 1.7) * Math.sin(i * 0.37) * (1 - i / len);
    const cs = mix.reg(c.createBufferSource()), cg = c.createGain(); cs.buffer = b; cg.gain.value = click * 0.5; cs.connect(cg).connect(filt); cs.start(t);
  }
  return { srcs, level: 0.2 };
}

// ---------- Piano électrique à lames ----------
/**
 * Lame frappée : fondamental modulé en fréquence (le « grognement » monte avec la force de frappe), une harmonique de cloche
 * brève à l'attaque, et le tremolo de l'ampli.
 */
export function playTine(mix: Mix, filt: AudioNode, p: SynthParams, freq: number, t: number, vel: number): EngineOut {
  const c = mix.ctx, bark = clamp(p.epBark ?? 0.4, 0, 1), bell = clamp(p.epBell ?? 0.4, 0, 1), trem = clamp(p.epTrem ?? 0, 0, 1);
  const car = mix.reg(c.createOscillator()), mod = mix.reg(c.createOscillator()), mg = c.createGain();
  car.frequency.value = freq; mod.frequency.value = freq;
  const idx = freq * (0.15 + bark * 2.2 * vel * vel);
  mg.gain.setValueAtTime(idx, t); mg.gain.setTargetAtTime(freq * 0.08, t, 0.18 + 0.3 * (1 - bark));
  mod.connect(mg).connect(car.frequency);
  const out = c.createGain(); out.gain.value = 1; car.connect(out);
  const srcs: AudioScheduledSourceNode[] = [car, mod];
  if (bell > 0) {
    const b = mix.reg(c.createOscillator()), bg = c.createGain(); b.frequency.value = Math.min(c.sampleRate / 2.5, freq * 7.11);
    bg.gain.setValueAtTime(bell * 0.35 * vel, t); bg.gain.setTargetAtTime(0, t, 0.06); b.connect(bg).connect(out); b.start(t); b.stop(t + 0.5);
  }
  if (trem > 0) {
    const lfo = mix.reg(c.createOscillator()), lg = c.createGain(), tr = c.createGain();
    lfo.frequency.value = 4.6; lg.gain.value = trem * 0.45; tr.gain.value = 1 - trem * 0.45;
    lfo.connect(lg).connect(tr.gain); out.connect(tr).connect(filt); srcs.push(lfo);
  } else out.connect(filt);
  return { srcs, level: 0.3 };
}

// ---------- Source de bruit (V38) ----------
/** Bruits de 4 s en boucle, un par couleur et par contexte, tirés d'un hasard fixe : deux rendus du même projet sont identiques. */
const noiseCache = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();
export const NZ_COLORS = ['white', 'pink', 'brown'] as const;
/** Échantillons d'un bruit de couleur donnée (valeur crête ramenée à 0,9). Rose : filtre de Paul Kellet ; brun : bruit blanc intégré, avec fuite. */
export function noiseData(color: string, n: number, seed = 7): Float32Array {
  const r = rng(seed), d = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, br = 0;
  for (let i = 0; i < n; i++) {
    const w = r() * 2 - 1;
    if (color === 'pink') {
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; d[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926;
    } else if (color === 'brown') { br = (br + 0.02 * w) * 0.998; d[i] = br; }
    else d[i] = w;
  }
  let pk = 0; for (const v of d) pk = Math.max(pk, Math.abs(v));
  if (pk > 0) for (let i = 0; i < n; i++) d[i] *= 0.9 / pk;
  return d;
}
function noiseBuffer(c: BaseAudioContext, color: string): AudioBuffer {
  let m = noiseCache.get(c); if (!m) noiseCache.set(c, m = new Map());
  let b = m.get(color);
  if (!b) { const n = Math.floor(c.sampleRate * 4); b = c.createBuffer(1, n, c.sampleRate); b.copyToChannel(noiseData(color, n) as Float32Array<ArrayBuffer>, 0); m.set(color, b); }
  return b;
}
/**
 * Bruit (vent, souffle, pluie, élan d'arme, pas, feu) : bruit de la couleur choisie, en partie passé dans une bande centrée sur la note
 * jouée (la note donne la « hauteur » du souffle) ; à l'attaque la bande part de `nzSweep` demi-tons et glisse vers la note (élan, sifflement).
 * Le filtre, l'enveloppe de volume et les effets restent ceux de la piste. Départ dans la boucle tiré au hasard de la note : deux notes
 * voisines ne sonnent pas pareil.
 */
export function playNoise(mix: Mix, filt: AudioNode, p: SynthParams, freq: number, t: number): EngineOut {
  const c = mix.ctx, src = mix.reg(c.createBufferSource()); src.buffer = noiseBuffer(c, p.nzColor ?? 'white'); src.loop = true;
  const track = clamp(p.nzTrack ?? 0.6, 0, 1), width = clamp(p.nzWidth ?? 0.4, 0, 1), sweep = clamp(p.nzSweep ?? 0, -48, 48), sweepT = clamp(p.nzSweepT ?? 0.25, 0.01, 4);
  const dry = c.createGain(); dry.gain.value = 1 - track; src.connect(dry).connect(filt);
  if (track > 0) {
    const bp = c.createBiquadFilter(), bg = c.createGain(), nyq = c.sampleRate / 2.2, f0 = Math.min(nyq, freq);
    bp.type = 'bandpass'; bp.Q.value = 0.6 + (1 - width) * 14;
    const from = Math.max(20, Math.min(nyq, f0 * Math.pow(2, sweep / 12)));
    bp.frequency.setValueAtTime(from, t); if (sweep) bp.frequency.exponentialRampToValueAtTime(Math.max(20, f0), t + sweepT);
    // Une bande étroite garde peu d'énergie : on la remonte pour que le volume reste comparable.
    bg.gain.value = track * (1 + (1 - width) * 3); src.connect(bp).connect(bg).connect(filt);
  }
  return { srcs: [src], level: 0.45 * Math.pow(10, clamp(p.nzGain ?? 0, -12, 24) / 20) };
}
/** Départ dans la boucle de bruit selon la note (secondes, 0 à 3,5) : deux notes voisines ne sonnent pas pareil, un rendu reste identique. */
export const noiseOffset = (freq: number) => ((freq * 7.919) % 3.5 + 3.5) % 3.5;
