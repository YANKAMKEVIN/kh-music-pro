/**
 * Groove (V28) : une façon de placer et d'appuyer les doubles-croches d'un motif (retard ou avance, force). Un clip de notes
 * ou de batterie peut suivre un groove à l'écoute, sans que ses notes bougent (`Clip.groove`) ; « Appliquer pour de bon »
 * les déplace. Les grooves d'usine sont ici ; ceux tirés d'un clip vivent dans le projet (`Project.grooves`).
 */
import type { Clip, Groove, Note, Project } from '../types';

/** Swing de doubles-croches façon boîte à rythmes : à 50 % droit, à 66 % ternaire. La seconde double-croche est retardée. */
const swing16 = (pct: number, accent = 0.85): Groove['pts'] =>
  Array.from({ length: 16 }, (_, i) => (i % 2 ? { d: 2 * pct / 100 - 1, v: accent } : { d: 0, v: 1 }));
/** Swing de croches : la seconde croche (pas 2 de chaque temps) est retardée. */
const swing8 = (pct: number): Groove['pts'] =>
  Array.from({ length: 16 }, (_, i) => (i % 4 === 2 ? { d: (2 * pct / 100 - 1) * 2, v: 0.9 } : { d: 0, v: i % 4 ? 0.8 : 1 }));
/** Grooves d'usine (noms traduits : clé `groove.<id>`). */
export const GROOVES: Groove[] = [
  { id: 'sw54', name: '', pts: swing16(54) },
  { id: 'sw58', name: '', pts: swing16(58) },
  { id: 'sw62', name: '', pts: swing16(62) },
  { id: 'sw66', name: '', pts: swing16(66) },
  { id: 'sw8', name: '', pts: swing8(62) },
  { id: 'shuffle', name: '', pts: swing8(66) },
  // En arrière du temps : les temps 2 et 4 un peu en retard, les contretemps plus encore (soul, néo-soul).
  { id: 'laid', name: '', pts: Array.from({ length: 16 }, (_, i) => ({ d: i % 8 === 4 ? 0.12 : i % 2 ? 0.18 : 0, v: i % 4 ? 0.82 : 1 })) },
  // En avant : les contretemps anticipés (rock poussé, punk).
  { id: 'push', name: '', pts: Array.from({ length: 16 }, (_, i) => ({ d: i % 4 === 2 ? -0.1 : i % 2 ? -0.06 : 0, v: i % 4 === 0 ? 1 : 0.88 })) },
  // Hip-hop boom bap : swing de 60 %, accents sur les temps, fantômes très doux.
  { id: 'boombap', name: '', pts: Array.from({ length: 16 }, (_, i) => ({ d: i % 2 ? 0.2 : 0, v: i % 4 === 0 ? 1 : i % 2 ? 0.6 : 0.85 })) },
];
export const grooveById = (p: Project, id: string) => GROOVES.find(g => g.id === id) ?? p.grooves?.find(g => g.id === id);

/** Effet du groove sur une note commençant à `x` pas du début du motif : décalage (pas) et facteur de force. */
export function grooveAt(g: Groove, x: number, amt: number): { dt: number; vm: number } {
  const L = g.pts.length, k = Math.round(x);
  if (!L || Math.abs(x - k) > 0.26) return { dt: 0, vm: 1 };   // entre deux doubles-croches (triolet, placement libre) : rien
  const pt = g.pts[((k % L) + L) % L];
  return { dt: amt * pt.d, vm: Math.max(0.05, 1 + amt * (pt.v - 1)) };
}
/** Groove d'un clip pour la lecture (null si aucun ou introuvable). */
export function clipGroove(p: Project, c: Clip): { g: Groove; amt: number } | null {
  const gr = c.groove, g = gr && grooveById(p, gr.id);
  return g && gr.amt > 0 ? { g, amt: gr.amt } : null;
}

/** « Appliquer pour de bon » : les notes prennent la place et la force que le groove leur donne (le clip ne suit plus de groove). */
export function commitGroove(notes: Note[], g: Groove, amt: number, patLen: number) {
  for (const n of notes) {
    const { dt, vm } = grooveAt(g, n.s, amt);
    n.s = Math.round(Math.max(0, Math.min(patLen - 1 / 24, n.s + dt)) * 1e4) / 1e4;
    n.l = Math.max(1 / 24, Math.min(n.l, patLen - n.s));
    n.v = Math.round(Math.max(0.01, Math.min(1, n.v * vm)) * 100) / 100;
  }
}
/** Même chose pour la batterie : seule la force change (les cases restent sur la grille). */
export function commitGrooveDrums(c: Clip, g: Groove, amt: number) {
  const res = c.res ?? 1;
  for (const row of c.drums ?? []) row.forEach((v, i) => { if (v) row[i] = Math.round(Math.max(0.01, Math.min(1, v * grooveAt(g, i / res, amt).vm)) * 100) / 100; });
}

/**
 * Groove tiré d'événements (début en pas, force) : pour chaque double-croche d'un motif de 16 pas, l'écart moyen des coups
 * proches et leur force par rapport à la moyenne. Une double-croche jamais jouée garde sa place et sa force.
 */
export function grooveFromHits(hits: { s: number; v: number }[], name: string, id: string): Groove | null {
  if (hits.length < 2) return null;
  const acc = Array.from({ length: 16 }, () => ({ d: 0, v: 0, n: 0 })), mean = hits.reduce((a, h) => a + h.v, 0) / hits.length || 1;
  for (const h of hits) { const k = Math.round(h.s), a = acc[((k % 16) + 16) % 16]; a.d += h.s - k; a.v += h.v; a.n++; }
  const r = (x: number, q = 1000) => Math.round(x * q) / q;
  return { id, name, pts: acc.map(a => (a.n ? { d: r(Math.max(-0.5, Math.min(0.5, a.d / a.n))), v: r(Math.max(0.2, Math.min(1.6, a.v / a.n / mean)), 100) } : { d: 0, v: 1 })) };
}
export const hitsOfNotes = (notes: Note[]) => notes.map(n => ({ s: n.s, v: n.v }));
/** Coups d'un clip de batterie : une case = un coup (la force est celle de la case la plus forte à cet instant). */
export function hitsOfDrums(c: Clip): { s: number; v: number }[] {
  const res = c.res ?? 1, n = c.drums?.[0]?.length ?? 0, out: { s: number; v: number }[] = [];
  for (let i = 0; i < n; i++) { const v = Math.max(...(c.drums ?? []).map(r => r[i] || 0)); if (v) out.push({ s: i / res, v }); }
  return out;
}
