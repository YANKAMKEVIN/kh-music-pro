/** Temps musical : signatures, tempo et changements de tempo, grilles et aimantation. */
import type { Clip, Project } from '../types';

/** Longueur d'une mesure en pas. Suit la signature rythmique du projet ouvert (4/4 = 16 pas, 3/4 = 12…). */
export let BAR = 16;
/** Longueur d'un temps en pas : la noire (4) ; en 6/8, 9/8 et 12/8 la noire pointée (6), en 5/8 et 7/8 la croche (2). */
export let BEAT = 4;
export const setBar = (steps: number, beat = 4) => { BAR = steps; BEAT = beat; };
/** Mesure en pas pour une signature : x/4 = 4x pas, x/8 = 2x pas. */
export const barSteps = (sig: number, den: number = 4) => Math.round(sig * 16 / (den === 8 ? 8 : 4));
/** Temps en pas : signatures composées (6/8, 9/8, 12/8) par noires pointées, autres x/8 par croches, x/4 par noires. */
export const beatSteps = (sig: number, den: number = 4) => (den === 8 ? (sig % 3 === 0 && sig > 3 ? 6 : 2) : 4);
/** Signatures proposées : valeur du menu (« 3 » pour 3/4, comme avant ; « 6/8 » pour les croches). */
/** Mode Live : calage du lancement en pas ; « au temps » (4) suit le temps de la signature (noire pointée en 6/8). */
export const liveQuant = (q: number) => (q === 4 ? BEAT : q || BAR);
export const SIGS: [number, 4 | 8][] = [[2, 4], [3, 4], [4, 4], [5, 4], [6, 4], [7, 4], [5, 8], [6, 8], [7, 8], [9, 8], [12, 8]];

// ——— Signatures en cours de morceau (V31) ———
/** Une signature du morceau : à partir de la mesure `bar` (au pas `s`), mesures de `len` pas et temps de `beat` pas. */
export interface Meter { bar: number; s: number; sig: number; den: 4 | 8; len: number; beat: number }
type SigHost = { sig: number; den?: 4 | 8; sigs?: { bar: number; sig: number; den: 4 | 8 }[] };
/** La signature de départ, puis chaque changement (toujours au début d'une mesure). */
export function meters(p: SigHost): Meter[] {
  const den0 = p.den === 8 ? 8 : 4, sig0 = p.sig || 4;
  const out: Meter[] = [{ bar: 0, s: 0, sig: sig0, den: den0, len: barSteps(sig0, den0), beat: beatSteps(sig0, den0) }];
  for (const m of [...(p.sigs ?? [])].sort((a, b) => a.bar - b.bar)) {
    const b = Math.round(m.bar), last = out[out.length - 1]; if (b <= 0) continue;
    const den = m.den === 8 ? 8 : 4, x: Meter = { bar: b, s: last.s + (b - last.bar) * last.len, sig: m.sig, den, len: barSteps(m.sig, den), beat: beatSteps(m.sig, den) };
    if (b === last.bar) out[out.length - 1] = x; else out.push(x);
  }
  return out;
}
/** Signature en vigueur au pas `s`. */
export function meterAt(p: SigHost, s: number): Meter {
  const ms = meters(p); let m = ms[0];
  for (const x of ms) { if (x.s <= s + 1e-9) m = x; else break; }
  return m;
}
/** Pas où commence la mesure `b` (0 = la première). */
export function barStep(p: SigHost, b: number): number {
  if (!p.sigs?.length) return b * barSteps(p.sig || 4, p.den);
  const ms = meters(p); let m = ms[0];
  for (const x of ms) { if (x.bar <= b) m = x; else break; }
  return m.s + (b - m.bar) * m.len;
}
/** Mesure (0 = la première) qui contient le pas `s`. */
export function barIndex(p: SigHost, s: number): number {
  const m = meterAt(p, s);
  return m.bar + Math.floor((s - m.s) / m.len + 1e-9);
}
/** Début de la mesure qui contient `s`, et début de mesure le plus proche. */
export const barFloor = (p: SigHost, s: number) => barStep(p, barIndex(p, s));
export function barRound(p: SigHost, s: number): number {
  const a = barFloor(p, s), b = barStep(p, barIndex(p, s) + 1);
  return s - a <= b - s ? a : b;
}
/** Position lisible : mesure, temps et double-croche (comptés à partir de 1). */
export function barPos(p: SigHost, s: number): { bar: number; beat: number; sub: number } {
  const m = meterAt(p, s), rel = s - m.s, inBar = ((rel % m.len) + m.len) % m.len;
  return { bar: m.bar + Math.floor(rel / m.len + 1e-9) + 1, beat: Math.floor(inBar / m.beat + 1e-9) + 1, sub: Math.floor(inBar % m.beat) + 1 };
}
/** Pour le métronome : le pas entier `s` tombe-t-il sur un temps, sur un début de mesure ? */
export function beatAt(p: SigHost, s: number): { beat: boolean; bar: boolean } {
  const m = meterAt(p, s), inBar = (((s - m.s) % m.len) + m.len) % m.len;
  return { beat: Math.abs(inBar % m.beat) < 1e-6, bar: inBar < 1e-6 };
}

/** Tempo en vigueur au pas `s` : le tempo de départ, puis les changements placés dans le morceau. */
export function bpmAt(p: Project, s: number): number {
  let b = p.bpm;
  for (const m of p.tempos ?? []) { if (m.s <= s) b = m.bpm; else break; }
  return b;
}
/** Secondes de son (dans le fichier) par pas, pour un clip audio : fixe s'il suit le tempo, sinon celle du tempo du morceau. */
export const srcStep = (p: Project, c: Clip) => (c.warp && c.srcBpm ? 15 / c.srcBpm : 15 / p.bpm);
/** Durée d'un pas (double-croche) au pas `s`, en secondes. */
export const durAt = (p: Project, s: number) => 15 / bpmAt(p, s);
/** Temps écoulé depuis le début du morceau jusqu'au pas `s`, en tenant compte des changements de tempo. */
export function timeOf(p: Project, s: number): number {
  let t = 0, pos = 0, bpm = p.bpm;
  for (const m of p.tempos ?? []) { if (m.s >= s) break; t += (m.s - pos) * 15 / bpm; pos = m.s; bpm = m.bpm; }
  return t + (s - pos) * 15 / bpm;
}
/** Inverse de `timeOf` : pas du morceau joué à `sec` secondes du début (changements de tempo compris). */
export function stepOfTime(p: Project, sec: number): number {
  let t = 0, pos = 0, bpm = p.bpm;
  for (const m of p.tempos ?? []) { const tm = t + (m.s - pos) * 15 / bpm; if (tm > sec) break; t = tm; pos = m.s; bpm = m.bpm; }
  return pos + (sec - t) * bpm / 15;
}

/** Grilles du piano roll : taille d'une division, en pas (un pas = une double-croche). */
export const GRIDS: Record<string, number> = { '16': 1, '32': 0.5, '8t': 4 / 3, '16t': 2 / 3, free: 1 / 6 };
/** Aimante une position sur la grille `g`, sans erreur d'arrondi cumulée. */
export const snapTo = (x: number, g: number) => Math.round(Math.round(x / g) * g * 1e4) / 1e4;
export const resOf = (c: Clip) => c.res ?? 1;
/** Change la résolution d'un motif de batterie en gardant chaque coup au plus près de sa place. */
export function setRes(c: Clip, res: number) {
  if (!c.drums) return;
  const old = resOf(c), n = Math.max(1, Math.round(c.patLen! * res));
  c.drums = c.drums.map(row => {
    const out = new Array(n).fill(0);
    row.forEach((v, i) => { if (v) { const j = Math.min(n - 1, Math.round(i / old * res)); out[j] = Math.max(out[j], v); } });
    return out;
  });
  if (res === 1) delete c.res; else c.res = res;
}
export const stepDur = (bpm: number) => 60 / bpm / 4;
