/**
 * Notes d'une voix (V27, type Flex Pitch) : la hauteur de chaque instant est mesurée, découpée en notes (hauteur stable), puis
 * chaque note peut être déplacée (demi-tons et centièmes), son vibrato et ses dérives atténués ou accentués, sa durée changée.
 * Le son retouché est recalculé à partir du son d'origine, qui est gardé : rien n'est perdu.
 */
import type { FlexNote } from '../types';
import { detectPitch } from './pitch';
import { stretchBuffer } from './stretch';
import { regrain } from './tune';

/** Pas d'analyse : 10 ms. */
export const FLEX_HOP = 0.01;
const toMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440);
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };

/** Hauteur (MIDI avec centièmes) de chaque trame de 10 ms ; NaN = pas de note (silence, souffle, consonne). */
/** `half` = demi-fenêtre d'analyse : 1024 échantillons pour trouver les notes (stable), 640 pour suivre le vibrato de près. */
const curves = new WeakMap<AudioBuffer, Map<number, Float32Array>>();
export function pitchCurve(buf: AudioBuffer, half = 1024): Float32Array {
  // Calcul coûteux (plusieurs secondes pour une longue prise) : gardé pour chaque son.
  let m = curves.get(buf); if (!m) curves.set(buf, m = new Map());
  const hit = m.get(half); if (hit) return hit;
  const out = measure(buf, half); m.set(half, out); return out;
}
function measure(buf: AudioBuffer, half: number): Float32Array {
  const sr = buf.sampleRate, hs = Math.round(sr * FLEX_HOP), ref = buf.getChannelData(0), n = buf.length;
  const frames = Math.ceil(n / hs), out = new Float32Array(frames).fill(NaN), fr = new Float32Array(half * 2);
  for (let k = 0; k < frames; k++) {
    const c = k * hs;
    for (let i = 0; i < half * 2; i++) { const j = c - half + i; fr[i] = j >= 0 && j < n ? ref[j] : 0; }
    const hz = detectPitch(fr, sr);
    if (hz) out[k] = toMidi(hz);
  }
  // Une trame isolée à l'octave près d'erreur (saut de plus de 9 demi-tons entre deux voisines d'accord) est écartée.
  for (let k = 1; k + 1 < frames; k++) if (Math.abs(out[k] - out[k - 1]) > 9 && Math.abs(out[k] - out[k + 1]) > 9 && Math.abs(out[k - 1] - out[k + 1]) < 1) out[k] = NaN;
  return out;
}

/**
 * Notes de la voix : suites de trames chantées, coupées là où la hauteur se pose ailleurs (écart de plus de 0,7 demi-ton tenu
 * pendant 50 ms) ; les notes de moins de 60 ms sont rattachées à leur voisine. La hauteur d'une note est la médiane de ses trames.
 */
export function findNotes(curve: Float32Array): FlexNote[] {
  const notes: { a: number; b: number }[] = [], HOLD = 5, MIN = 6;
  let a = -1;
  for (let k = 0; k <= curve.length; k++) {
    const v = k < curve.length ? curve[k] : NaN;
    if (Number.isNaN(v)) { if (a >= 0 && k - a >= 2) notes.push({ a, b: k }); a = -1; continue; }
    if (a < 0) { a = k; continue; }
    // Hauteur qui change durablement : la note se termine où la nouvelle commence.
    if (k - a >= MIN && k + HOLD <= curve.length) {
      const cur = median(Array.from(curve.subarray(Math.max(a, k - 10), k)).filter(x => !Number.isNaN(x)));
      const ahead = Array.from(curve.subarray(k, k + HOLD));
      if (ahead.every(x => !Number.isNaN(x) && Math.abs(x - cur) > 0.7) && Math.abs(median(ahead) - cur) > 0.7) { notes.push({ a, b: k }); a = k; }
    }
  }
  // Notes trop courtes : rattachées à la voisine qui les touche (sinon oubliées).
  const out: { a: number; b: number }[] = [];
  for (const nt of notes) {
    const last = out[out.length - 1];
    if (nt.b - nt.a < MIN) { if (last && last.b === nt.a) last.b = nt.b; continue; }
    if (last && last.b === nt.a && last.b - last.a < MIN) { last.b = nt.b; continue; }
    out.push(nt);
  }
  return out.map(({ a, b }) => ({ t0: a * FLEX_HOP, t1: b * FLEX_HOP, p: Math.round(median(Array.from(curve.subarray(a, b)).filter(x => !Number.isNaN(x))) * 100) / 100, shift: 0, vib: 1, len: 1 }));
}
export const analyzeVoice = (buf: AudioBuffer) => findNotes(pitchCurve(buf));

/** Hauteur retouchée d'une trame : la note est déplacée, et l'écart à sa hauteur moyenne (vibrato, dérives) est mis à l'échelle. */
export const flexPitch = (nt: FlexNote, f: number) => nt.p + nt.shift + (f - nt.p) * nt.vib;
/** Une note a-t-elle été retouchée ? */
export const edited = (nt: FlexNote) => Math.abs(nt.shift) > 1e-3 || Math.abs(nt.vib - 1) > 1e-3 || Math.abs(nt.len - 1) > 1e-3;

/** Son retouché à partir du son d'origine : hauteurs d'abord (durée inchangée), puis durées (le son qui suit est décalé d'autant). */
export function renderFlex(src: AudioBuffer, notes: FlexNote[], curve = pitchCurve(src, 640)): AudioBuffer {
  const sr = src.sampleRate, hs = Math.round(sr * FLEX_HOP), frames = Math.ceil(src.length / hs) + 1;
  // 1. Rapport de lecture de chaque trame : 1 hors des notes ; montée et descente de 20 ms aux bords d'une note déplacée.
  const ratio = new Float32Array(frames).fill(1);
  for (const nt of notes) {
    if (Math.abs(nt.shift) < 1e-3 && Math.abs(nt.vib - 1) < 1e-3) continue;
    const a = Math.round(nt.t0 / FLEX_HOP), b = Math.min(frames, Math.round(nt.t1 / FLEX_HOP)), edge = 2;
    for (let k = a; k < b; k++) {
      // Le grain k couvre [k, k + 2[ trames : sa hauteur est celle de son centre, la trame k + 1.
      const cv = curve[Math.min(curve.length - 1, k + 1)], f = Number.isNaN(cv) ? nt.p : cv, r = Math.pow(2, (flexPitch(nt, f) - f) / 12);
      const w = Math.min(1, (k - a + 1) / (edge + 1), (b - k) / (edge + 1));
      ratio[k] = Math.pow(r, w);
    }
  }
  let out = ratio.some(r => r !== 1) ? regrain(src, ratio, hs) : src;
  // 2. Durées : chaque note allongée ou raccourcie est étirée seule (algorithme tonal), le reste est recollé autour.
  const timed = notes.filter(nt => Math.abs(nt.len - 1) > 1e-3).sort((x, y) => x.t0 - y.t0);
  if (timed.length) {
    const pieces: Float32Array[][] = [], X = Math.round(sr * 0.004), ch = out.numberOfChannels;
    const cut = (s0: number, s1: number) => Array.from({ length: ch }, (_, c) => out.getChannelData(c).slice(Math.max(0, s0), Math.min(out.length, s1)));
    let at = 0;
    for (const nt of timed) {
      const s0 = Math.round(nt.t0 * sr), s1 = Math.round(nt.t1 * sr);
      if (s0 > at) pieces.push(cut(at, s0));
      const seg = new AudioBuffer({ length: Math.max(1, s1 - s0), numberOfChannels: ch, sampleRate: sr });
      cut(s0, s1).forEach((d, c) => seg.getChannelData(c).set(d));
      const st = stretchBuffer(seg, Math.max(0.25, Math.min(4, nt.len)), 0, 'tonal');
      pieces.push(Array.from({ length: ch }, (_, c) => st.getChannelData(c)));
      at = s1;
    }
    if (at < out.length) pieces.push(cut(at, out.length));
    // Raccords en fondu enchaîné de 4 ms : chaque morceau recouvre la fin du précédent.
    const total = pieces.reduce((s, p) => s + p[0].length, 0) - X * (pieces.length - 1), res = new AudioBuffer({ length: Math.max(1, total), numberOfChannels: ch, sampleRate: sr });
    let o = 0;
    pieces.forEach((p, k) => {
      const len = p[0].length, first = k === 0, last = k === pieces.length - 1;
      for (let c = 0; c < ch; c++) {
        const d = res.getChannelData(c), s = p[c];
        for (let i = 0; i < len && o + i < total; i++) d[o + i] += s[i] * Math.min(1, first ? 1 : i / X, last ? 1 : (len - i) / X);
      }
      o += len - X;
    });
    out = res;
  }
  return out;
}
