/**
 * Effets de studio V22 : nœuds Web Audio de la saturation et des amplis, de la réverbération à convolution, des échos à bande et
 * ping-pong, du chorus d'ensemble et du flanger. Même code à l'écoute et à l'export (aucun hasard : réponses impulsionnelles
 * calculées à graine fixe, oscillateurs démarrés à la création).
 */
import { buffers } from '../store';
import { Insert, Project, stepDur } from '../types';
import { SHAPE_RANGE, ampComp, ampCurve, ampModel, irName, makeIr } from './studio-dsp';

type Set = (prm: AudioParam, v: number) => void;
export interface StudioNode { in: GainNode; out: GainNode; set(i: Insert, p: Project, set: Set, auto?: globalThis.Set<string>): void }

const db = (v: number) => Math.pow(10, v / 20);
/** Réponses impulsionnelles déjà calculées, par contexte audio (une même réverbération sur dix pistes ne se calcule qu'une fois). */
const irCache = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();
function builtinIr(c: BaseAudioContext, ir: number, decay: number): AudioBuffer {
  let m = irCache.get(c); if (!m) irCache.set(c, m = new Map());
  const key = ir + ':' + decay.toFixed(2);
  let b = m.get(key);
  if (!b) { const d = makeIr(irName(ir), decay, c.sampleRate); b = c.createBuffer(2, d[0].length, c.sampleRate); d.forEach((x, ch) => b!.getChannelData(ch).set(x)); m.set(key, b); }
  return b;
}
/** Réponse chargée depuis un fichier : ramenée à la fréquence du contexte et à une énergie de 1 par canal, étirée par `decay`. */
function userIr(c: BaseAudioContext, id: string, decay: number): AudioBuffer | null {
  const src = buffers.get(id); if (!src) return null;
  let m = irCache.get(c); if (!m) irCache.set(c, m = new Map());
  const key = 'u:' + id + ':' + decay.toFixed(2);
  const hit = m.get(key); if (hit) return hit;
  const ratio = src.sampleRate / c.sampleRate / decay, len = Math.max(1, Math.min(c.sampleRate * 10, Math.floor(src.length / ratio)));
  const b = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const s = src.getChannelData(Math.min(ch, src.numberOfChannels - 1)), d = b.getChannelData(ch); let e = 0;
    for (let i = 0; i < len; i++) { const x = i * ratio, j = Math.floor(x), f = x - j; d[i] = (s[j] ?? 0) * (1 - f) + (s[j + 1] ?? 0) * f; e += d[i] * d[i]; }
    const g = e > 0 ? 1 / Math.sqrt(e) : 0; for (let i = 0; i < len; i++) d[i] *= g;
  }
  m.set(key, b); return b;
}
/** Oscillateur sinusoïdal décalé de `phase` (radians), pour répartir les voix d'un chorus. */
function lfo(c: BaseAudioContext, hz: number, phase = 0, type: OscillatorType = 'sine') {
  const o = c.createOscillator();
  if (phase && type === 'sine') o.setPeriodicWave(c.createPeriodicWave(new Float32Array([0, Math.sin(phase)]), new Float32Array([0, Math.cos(phase)]), { disableNormalization: true }));
  else o.type = type;
  o.frequency.value = hz; o.start(); return o;
}

/** Construit un effet de studio V22, ou null si le type n'en est pas un. */
export function buildStudioFx(c: BaseAudioContext, type: string, input: GainNode, out: GainNode): StudioNode | null {
  switch (type) {
    case 'amp': return amp(c, input, out);
    case 'convo': return convo(c, input, out);
    case 'tape': return tape(c, input, out);
    case 'pingpong': return pingpong(c, input, out);
    case 'ensemble': return ensemble(c, input, out);
    case 'flanger': return flanger(c, input, out);
  }
  return null;
}

/** Saturation et amplis : gain d'entrée → courbe du modèle (suréchantillonnée ×4) → égaliseur d'ampli → baffle → niveau. */
function amp(c: BaseAudioContext, input: GainNode, out: GainNode): StudioNode {
  const pre = c.createGain(), sh = c.createWaveShaper(), bass = c.createBiquadFilter(), mid = c.createBiquadFilter(), treble = c.createBiquadFilter();
  const cab = [c.createBiquadFilter(), c.createBiquadFilter(), c.createBiquadFilter(), c.createBiquadFilter()], post = c.createGain(), wet = c.createGain(), dry = c.createGain();
  sh.oversample = '4x';
  bass.type = 'lowshelf'; bass.frequency.value = 120; mid.type = 'peaking'; mid.frequency.value = 750; mid.Q.value = 0.7; treble.type = 'highshelf'; treble.frequency.value = 3200;
  // Baffle 4×12 simplifié : coupe sous 80 Hz, bosse de présence vers 2 kHz, chute raide au-dessus de 5 kHz.
  const cabSpec: [BiquadFilterType, number, number, number][] = [['highpass', 80, 0.7, 0], ['peaking', 2000, 1.2, 3], ['lowpass', 5000, 0.7, 0], ['lowpass', 5000, 0.7, 0]];
  cab.forEach((f, k) => { const [ty, fr, q, g] = cabSpec[k]; f.type = ty; f.frequency.value = fr; f.Q.value = q; f.gain.value = g; });
  input.connect(dry).connect(out);
  input.connect(pre).connect(sh).connect(bass).connect(mid).connect(treble);
  post.connect(wet).connect(out);
  let model = -1, cabOn: boolean | undefined;
  return { in: input, out, set: (i, _p, set) => {
    const m = Math.round(i.p.model);
    if (m !== model) { sh.curve = ampCurve(ampModel(m)); model = m; }
    const on = i.p.cab >= 0.5;
    if (on !== cabOn) { treble.disconnect(); if (on) cab.reduce<AudioNode>((a, f) => a.connect(f), treble).connect(post); else treble.connect(post); cabOn = on; }
    set(pre.gain, db(i.p.drive) / SHAPE_RANGE);
    set(bass.gain, i.p.bass); set(mid.gain, i.p.mid); set(treble.gain, i.p.treble);
    set(post.gain, ampComp(ampModel(m), i.p.drive) * db(i.p.out));
    set(wet.gain, i.p.mix); set(dry.gain, 1 - i.p.mix);
  } };
}

/** Réverbération à convolution : pré-délai → coupe-bas et coupe-haut → réponse impulsionnelle (intégrée ou chargée). */
function convo(c: BaseAudioContext, input: GainNode, out: GainNode): StudioNode {
  const pre = c.createDelay(0.25), lo = c.createBiquadFilter(), hi = c.createBiquadFilter(), conv = c.createConvolver(), wet = c.createGain(), dry = c.createGain();
  conv.normalize = false; lo.type = 'highpass'; hi.type = 'lowpass';
  input.connect(dry).connect(out); input.connect(pre).connect(lo).connect(hi).connect(conv).connect(wet).connect(out);
  let key = '';
  return { in: input, out, set: (i, _p, set) => {
    const k = (i.buf ?? '') + '|' + Math.round(i.p.ir) + '|' + i.p.decay.toFixed(2) + '|' + (i.buf && buffers.has(i.buf) ? 1 : 0);
    if (k !== key) { conv.buffer = (i.buf && userIr(c, i.buf, i.p.decay)) || builtinIr(c, i.p.ir, i.p.decay); key = k; }
    set(pre.delayTime, i.p.pre / 1000); set(lo.frequency, i.p.lowcut); set(hi.frequency, i.p.highcut);
    set(wet.gain, i.p.mix); set(dry.gain, 1 - i.p.mix);
  } };
}

/**
 * Boucles d'écho. Dans Chrome (donc aussi la version bureau), chaque passage dans une boucle Web Audio ajoute 128 échantillons
 * (un bloc de calcul) au retard réglé : une répétition sur deux dérivait de 3 ms de plus à chaque tour. On sépare donc la première
 * répétition (retard exact, hors boucle) de la boucle, dont le retard est raccourci d'un bloc.
 */
export const loopTrim = (c: BaseAudioContext) => 128 / c.sampleRate;

/** Écho à bande : chaque répétition repasse par la tête (saturation douce, aigus perdus selon l'usure) ; pleurage et scintillement. */
function tape(c: BaseAudioContext, input: GainNode, out: GainNode): StudioNode {
  const first = c.createDelay(2), loop = c.createDelay(2), sum = c.createGain(), sat = c.createWaveShaper(), lp = c.createBiquadFilter(), hp = c.createBiquadFilter(), fb = c.createGain(), wet = c.createGain(), dry = c.createGain();
  const wow = lfo(c, 0.55), flutter = lfo(c, 6.5), wowG = c.createGain(), flG = c.createGain();
  lp.type = 'lowpass'; hp.type = 'highpass'; hp.frequency.value = 70;
  const curve = new Float32Array(1025); for (let k = 0; k < curve.length; k++) { const x = (k / 1024) * 2 - 1; curve[k] = Math.tanh(1.5 * x) / 1.5; }   // gain 1 pour un son faible : la réinjection reste celle réglée
  sat.curve = curve;
  input.connect(dry).connect(out);
  input.connect(first).connect(sum).connect(sat).connect(lp).connect(hp); hp.connect(wet).connect(out); hp.connect(fb).connect(loop).connect(sum);
  for (const d of [first, loop]) { wow.connect(wowG).connect(d.delayTime); flutter.connect(flG).connect(d.delayTime); }
  return { in: input, out, set: (i, p, set) => {
    const T = Math.min(1.9, i.p.time * stepDur(p.bpm));
    set(first.delayTime, T); set(loop.delayTime, Math.max(0, T - loopTrim(c)));
    set(fb.gain, i.p.fb); set(wet.gain, i.p.mix); set(dry.gain, 1 - i.p.mix * 0.5);
    set(lp.frequency, 14000 - 11000 * i.p.age);
    set(wowG.gain, 0.0035 * i.p.wow); set(flG.gain, 0.00035 * i.p.wow);
  } };
}

/**
 * Écho ping-pong : première répétition à gauche (T), puis à droite (2T), et ainsi de suite, chacune atténuée de « réinjection ».
 * Chaque côté a sa propre boucle d'un seul retard (2T), pour que le temps reste exact.
 */
function pingpong(c: BaseAudioContext, input: GainNode, out: GainNode): StudioNode {
  const mono = c.createGain(), wet = c.createGain(), dry = c.createGain();
  mono.channelCount = 1; mono.channelCountMode = 'explicit'; mono.channelInterpretation = 'speakers';
  input.connect(dry).connect(out); input.connect(mono); wet.connect(out);
  const side = () => {
    const first = c.createDelay(4), lead = c.createGain(), sum = c.createGain(), lp = c.createBiquadFilter(), fb = c.createGain(), loop = c.createDelay(4), pan = c.createStereoPanner();
    lp.type = 'lowpass';
    mono.connect(first).connect(lead).connect(sum).connect(lp); lp.connect(pan).connect(wet); lp.connect(fb).connect(loop).connect(sum);
    return { first, lead, lp, fb, loop, pan };
  };
  const L = side(), R = side();
  return { in: input, out, set: (i, p, set) => {
    const T = Math.min(1.9, i.p.time * stepDur(p.bpm)), f = i.p.fb;
    set(L.first.delayTime, T); set(R.first.delayTime, 2 * T); set(L.lead.gain, 1); set(R.lead.gain, f);
    for (const s of [L, R]) { set(s.loop.delayTime, Math.max(0, 2 * T - loopTrim(c))); set(s.fb.gain, f * f); set(s.lp.frequency, i.p.tone); }
    set(L.pan.pan, -i.p.width); set(R.pan.pan, i.p.width);
    set(wet.gain, i.p.mix); set(dry.gain, 1 - i.p.mix * 0.5);
  } };
}

/** Chorus d'ensemble : trois voix retardées, modulées à 120° d'écart, réparties à gauche, au centre et à droite. */
function ensemble(c: BaseAudioContext, input: GainNode, out: GainNode): StudioNode {
  const wet = c.createGain(), dry = c.createGain();
  input.connect(dry).connect(out); wet.connect(out);
  const voices = [0, 1, 2].map(k => {
    const d = c.createDelay(0.05), o = lfo(c, 0.6, (k * 2 * Math.PI) / 3), g = c.createGain(), pan = c.createStereoPanner();
    d.delayTime.value = [0.007, 0.011, 0.015][k];
    o.connect(g).connect(d.delayTime); input.connect(d).connect(pan).connect(wet);
    return { d, o, g, pan, base: [0.007, 0.011, 0.015][k], side: k - 1 };
  });
  return { in: input, out, set: (i, _p, set) => {
    for (const v of voices) { set(v.o.frequency, i.p.rate * (1 + v.side * 0.07)); set(v.g.gain, 0.004 * i.p.depth); set(v.pan.pan, v.side * i.p.spread); set(v.d.delayTime, v.base); }
    set(wet.gain, i.p.mix * 0.6); set(dry.gain, 1 - i.p.mix * 0.4);
  } };
}

/**
 * Flanger : retard très court balayé par un oscillateur triangle, réinjection positive (sifflant) ou négative (creux). Dans Web Audio,
 * une boucle de réinjection ne peut pas boucler en moins de 128 échantillons (3 ms) : la réinjection est donc déroulée en six
 * répétitions en série (sans boucle), chacune atténuée de « réinjection » de plus, ce qui garde des retards de 0,5 ms exacts.
 */
const FLANGE_TAPS = 6;
function flanger(c: BaseAudioContext, input: GainNode, out: GainNode): StudioNode {
  const wet = c.createGain(), dry = c.createGain(), o = lfo(c, 0.25, 0, 'triangle'), g = c.createGain();
  input.connect(dry).connect(out); wet.connect(out); o.connect(g);
  let at: AudioNode = input;
  const taps = Array.from({ length: FLANGE_TAPS }, () => { const d = c.createDelay(0.05), tg = c.createGain(); at.connect(d); g.connect(d.delayTime); d.connect(tg).connect(wet); at = d; return { d, tg }; });
  return { in: input, out, set: (i, _p, set) => {
    const base = i.p.delay / 1000;
    taps.forEach((tp, k) => { set(tp.d.delayTime, base); set(tp.tg.gain, Math.pow(i.p.fb, k)); });
    set(g.gain, base * 0.9 * i.p.depth); set(o.frequency, i.p.rate);
    set(wet.gain, i.p.mix); set(dry.gain, 1 - i.p.mix * 0.5);
  } };
}
