/**
 * Outils MIDI (V28) qui transforment ou créent des notes : arpéger un accord (strum), rythme euclidien, variations,
 * hasard dosé. Fonctions pures sur des notes ; le hasard est à graine (deux appels avec la même graine donnent le même
 * résultat, « Autre » change la graine).
 */
import { rng } from './band';
import { snapToScale } from './music';
import type { Note, Project } from '../types';

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
/** Groupes de notes qui commencent ensemble (accords), triés par début. */
export function chords(notes: Note[]): Note[][] {
  const out: Note[][] = [];
  for (const n of [...notes].sort((a, b) => a.s - b.s || a.p - b.p)) {
    const last = out[out.length - 1];
    if (last && Math.abs(last[0].s - n.s) < 1e-3) last.push(n); else out.push([n]);
  }
  return out;
}
/** Strum : les notes de chaque accord partent l'une après l'autre (`amt` pas entre deux), en montant ou en descendant ; la fin reste. */
export function strum(notes: Note[], amt: number, dir: 'up' | 'down' = 'up') {
  for (const ch of chords(notes)) {
    const order = dir === 'up' ? ch : [...ch].reverse(), s0 = ch[0].s;
    order.forEach((n, i) => { const end = n.s + n.l; n.s = r4(s0 + i * amt); n.l = r4(Math.max(1 / 24, end - n.s)); });
  }
}
/** Motif euclidien : `k` coups répartis au mieux sur `n` cases, tourné de `rot` cases. */
export function euclid(k: number, n: number, rot = 0): boolean[] {
  const kk = Math.max(0, Math.min(n, Math.round(k)));
  const base = Array.from({ length: n }, (_, i) => kk > 0 && (i * kk) % n < kk);
  const r = ((Math.round(rot) % n) + n) % n;
  return base.map((_, i) => base[(i - r + n) % n]);
}
/**
 * Rythme : les accords tenus (ou les notes) sont rejoués sur un motif euclidien de `k` coups sur `n` cases de `div` pas.
 * Chaque coup reprend les hauteurs de ce qui sonne à cet instant ; durée = `gate` × une case. Les vélocités suivent l'accord,
 * les coups qui tombent sur un temps un peu plus forts.
 */
export function rhythm(notes: Note[], patLen: number, o: { k: number; n: number; div: number; rot?: number; gate?: number }): Note[] {
  const pat = euclid(o.k, o.n, o.rot ?? 0), div = o.div, gate = Math.max(0.1, Math.min(1, o.gate ?? 0.8)), out: Note[] = [];
  for (let i = 0, s = 0; s < patLen - 1e-9; i++, s = i * div) {
    if (!pat[i % pat.length]) continue;
    const on = notes.filter(n => n.s <= s + 1e-6 && n.s + n.l > s + 1e-6);
    for (const n of on) out.push({ p: n.p, s: r4(s), l: r4(Math.min(div * gate, patLen - s)), v: Math.min(1, Math.round(n.v * (s % 4 === 0 ? 1 : 0.85) * 100) / 100) });
  }
  return out;
}
/**
 * Variation : environ `amount` des notes changent (graine `seed`) : un degré de la gamme plus haut ou plus bas, une octave,
 * ou une force différente. La première note de chaque mesure ne bouge pas (le morceau reste reconnaissable).
 */
export function vary(notes: Note[], amount: number, seed: number, P: Project, lo = 24, hi = 108) {
  const rnd = rng(seed), a = Math.max(0, Math.min(1, amount));
  const bars = new Set<number>();
  for (const n of [...notes].sort((x, y) => x.s - y.s)) {
    const bar = Math.floor(n.s / 16);
    if (!bars.has(bar)) { bars.add(bar); continue; }
    if (rnd() >= a) continue;
    const op = rnd();
    if (op < 0.55) n.p = stepInScale(P, n.p, rnd() < 0.5 ? -1 : 1);
    else if (op < 0.75) n.p += rnd() < 0.5 ? -12 : 12;
    else n.v = Math.round(Math.max(0.15, Math.min(1, n.v + (rnd() - 0.5) * 0.5)) * 100) / 100;
    n.p = Math.max(lo, Math.min(hi, n.p));
  }
}
/** Hasard dosé : hauteur (jusqu'à une octave, dans la gamme), force et placement (jusqu'à un quart de pas), chacun de 0 à 1. */
export function randomize(notes: Note[], o: { pitch: number; vel: number; time: number }, seed: number, P: Project, patLen: number, lo = 24, hi = 108) {
  const rnd = rng(seed), sym = () => rnd() * 2 - 1;
  for (const n of notes) {
    if (o.pitch > 0) { const d = Math.round(sym() * 12 * o.pitch); if (d) n.p = Math.max(lo, Math.min(hi, P.scale !== 'off' ? snapToScale(P, n.p + d) : n.p + d)); }
    if (o.vel > 0) n.v = Math.round(Math.max(0.05, Math.min(1, n.v + sym() * 0.6 * o.vel)) * 100) / 100;
    if (o.time > 0) { n.s = r4(Math.max(0, Math.min(patLen - 1 / 24, n.s + sym() * 0.25 * o.time))); n.l = r4(Math.max(1 / 24, Math.min(n.l, patLen - n.s))); }
  }
}
/** Hauteur un degré plus haut (+1) ou plus bas (−1) dans la gamme du projet (demi-ton sans gamme). */
export function stepInScale(P: Project, p: number, dir: 1 | -1): number {
  if (P.scale === 'off') return p + dir;
  for (let q = p + dir; Math.abs(q - p) <= 3; q += dir) if (snapToScale(P, q) === q) return q;
  return p + dir;
}
