/**
 * Modulateurs (V24) : un LFO ou une enveloppe, branché sur un réglage de la piste (volume, panoramique, filtre) ou de l'un de
 * ses effets (macros de rack comprises). Le modulateur fait bouger le réglage autour de sa valeur (la valeur fixe, ou celle de
 * sa courbe d'automation) : la profondeur `amt` (-1 à 1) va jusqu'à toute la plage du réglage.
 *
 * Tout est calculé à partir de la position (en pas) et du temps (en secondes) : l'écoute et l'export donnent la même chose.
 * Le LFO calé sur le tempo repart avec la mesure ; libre, il tourne en hertz. L'enveloppe repart à chaque note (ou coup) de la
 * piste, tient tant que la note est tenue, puis retombe.
 */
import type { Mod, ModShape, Track } from '../types';
import { autoAt, FX, fxAutomatable, fxFromNorm, fxToNorm, parseInsKey } from './automation';
import { uid } from './ids';

export const MOD_SHAPES = ['sine', 'tri', 'square', 'saw', 'rand'] as const;
/** Divisions de l'LFO calé sur le tempo, en pas par cycle : 4 mesures, 2, 1, la blanche, la noire, la croche, la double. */
export const MOD_DIVS = [64, 32, 16, 8, 4, 2, 1] as const;
/** Réglages de la piste qu'un modulateur peut piloter (en plus de ceux de ses effets). */
export const MOD_TRACK = ['vol', 'pan', 'filter'] as const;
export const MAX_MODS = 8;
/** Réglages de l'instrument modulables (V25) : coupure du filtre (± 4 octaves) et hauteur (± 1 octave). */
export const MOD_SYNTH = ['syn:cut', 'syn:pitch'] as const;

export function newMod(kind: 'lfo' | 'env', target: string): Mod {
  return kind === 'lfo'
    ? { id: uid(), kind, target, amt: 0.5, shape: 'sine', sync: true, div: 16, rate: 2, on: true }
    : { id: uid(), kind, target, amt: 0.5, a: 0.01, d: 0.3, s: 0, r: 0.2, on: true };
}

/** Bruit pseudo-aléatoire déterministe (même suite à l'écoute et à l'export), de -1 à 1. */
const hash = (n: number) => { let x = Math.imul(n | 0, 0x9e3779b1) ^ 0x85ebca6b; x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35); x ^= x >>> 16; return ((x >>> 0) / 4294967295) * 2 - 1; };
/** Forme d'onde à la phase `ph` (en cycles) : de -1 à 1. */
export function lfoShape(shape: ModShape, ph: number): number {
  const f = ph - Math.floor(ph);
  switch (shape) {
    case 'sine': return Math.sin(2 * Math.PI * f);
    case 'tri': return f < 0.25 ? 4 * f : f < 0.75 ? 2 - 4 * f : 4 * f - 4;
    case 'square': return f < 0.5 ? 1 : -1;
    case 'saw': return 1 - 2 * f;
    case 'rand': return hash(Math.floor(ph));
  }
}
/** Valeur d'un LFO (-1 à 1) au pas `s` (calé sur le tempo) ou à `sec` secondes (libre). */
export const lfoAt = (m: Mod, s: number, sec: number) => lfoShape(m.shape ?? 'sine', m.sync ? s / Math.max(0.25, m.div ?? 16) : sec * Math.max(0.01, m.rate ?? 1));
/** Enveloppe ADSR (0 à 1), `t` secondes après le début de la note, tenue `held` secondes (Infinity : encore tenue). */
export function envAt(m: Mod, t: number, held: number): number {
  if (t < 0) return 0;
  const a = Math.max(0.001, m.a ?? 0.01), d = Math.max(0.001, m.d ?? 0.3), s = Math.max(0, Math.min(1, m.s ?? 0)), r = Math.max(0.001, m.r ?? 0.2);
  const before = (x: number) => (x < a ? x / a : x < a + d ? 1 - (1 - s) * (x - a) / d : s);
  if (t <= held) return before(t);
  const lv = before(held), x = t - held;
  return x >= r ? 0 : lv * (1 - x / r);
}

/** Réglages modulables d'une piste : les siens, puis ceux de ses effets (clé d'automation de l'effet). */
export function modTargets(tr: Track): string[] {
  const out: string[] = tr.strip === 'chaine' ? ['vol', 'pan'] : [...MOD_TRACK];
  // Instrument (V25) : coupure du filtre et hauteur de toutes les voix (pas pour un instrument du Mac).
  if (tr.type === 'synth' && tr.synth && tr.synth.engine !== 'au' && tr.strip !== 'chaine') out.push(...MOD_SYNTH);
  for (const ins of tr.inserts ?? []) for (const [k] of FX[ins.type] ?? []) if (fxAutomatable(ins.type, k)) out.push(`ins:${ins.id}:${k}`);
  return out;
}
/** Modulateurs actifs d'une piste, par réglage visé. */
export function modsByTarget(tr: Track): Map<string, Mod[]> {
  const out = new Map<string, Mod[]>(), ok = new Set(modTargets(tr));
  for (const m of tr.mods ?? []) if (m.on !== false && m.amt && ok.has(m.target)) out.set(m.target, [...out.get(m.target) ?? [], m]);
  return out;
}

/** Valeur de base d'un réglage, de 0 à 1 (sur sa plage), au pas `s` : la courbe d'automation si elle existe, sinon la valeur fixe. */
export function baseNorm(tr: Track, key: string, s: number): number {
  const pts = tr.auto?.[key];
  if (key === 'vol') return pts?.length ? autoAt(pts, s) : 1;
  if (key === 'pan' || key === 'filter') return pts?.length ? (autoAt(pts, s) + 1) / 2 : ((key === 'pan' ? tr.pan : tr.filter) + 1) / 2;
  if (key.startsWith('syn:')) return 0.5;
  const k = parseInsKey(key), ins = k && tr.inserts.find(i => i.id === k.id);
  if (!k || !ins) return 0;
  return pts?.length ? autoAt(pts, s) : fxToNorm(ins.type, k.k, ins.p[k.k]);
}
/**
 * Réglage modulé, de 0 à 1. Le volume est un tremolo (la profondeur baisse le volume depuis sa valeur) ; les autres réglages
 * bougent de part et d'autre de leur valeur. `x` = sortie des modulateurs : LFO de -1 à 1, enveloppe de 0 à 1.
 */
export function applyMod(key: string, base: number, mods: { m: Mod; x: number }[]): number {
  let v = base;
  for (const { m, x } of mods) {
    if (key === 'vol') v *= m.kind === 'env' ? 1 - Math.abs(m.amt) * (m.amt > 0 ? 1 - x : x) : 1 - Math.abs(m.amt) * (1 - (m.amt > 0 ? x : -x)) / 2;
    else v += m.kind === 'env' ? m.amt * x : m.amt * x / 2;
  }
  return Math.max(0, Math.min(1, v));
}
/** Valeur réelle d'un réglage de la piste modulé (`n` de 0 à 1) : gain, panoramique ou filtre (-1 à 1), réglage d'un effet. */
export function modValue(tr: Track, key: string, n: number): number {
  if (key === 'vol') return n;
  if (key === 'pan' || key === 'filter') return n * 2 - 1;
  if (key === 'syn:cut') return (n * 2 - 1) * 4800;
  if (key === 'syn:pitch') return (n * 2 - 1) * 1200;
  const k = parseInsKey(key), ins = k && tr.inserts.find(i => i.id === k.id);
  return k && ins ? fxFromNorm(ins.type, k.k, n) : n;
}
/**
 * Note (ou coup de batterie) qui déclenche les enveloppes au pas `s` : début et durée en pas, d'après le clip qui joue.
 * `local` = position dans le clip (pas), `c` = le clip.
 */
export function noteAt(c: { notes?: { s: number; l: number }[]; drums?: number[][]; patLen?: number; len: number; offset: number; res?: number }, local: number): { s: number; l: number } | null {
  const pl = c.patLen || c.len, x = ((local + (c.offset ?? 0)) % pl + pl) % pl;
  let best: { s: number; l: number } | null = null;
  if (c.notes) for (const n of c.notes) if (n.s <= x + 1e-6 && (!best || n.s > best.s)) best = { s: n.s, l: n.l };
  if (c.drums) {
    const res = c.res ?? 1;
    for (const row of c.drums) for (let i = row.length - 1; i >= 0; i--) if (row[i] && i / res <= x + 1e-6) { const st = i / res; if (!best || st > best.s) best = { s: st, l: 1 / res }; break; }
  }
  return best ? { s: local - (x - best.s), l: best.l } : null;
}
/** Projets d'avant la V24 : aucun modulateur. Retire ceux qui visent un réglage disparu (effet retiré). */
export function pruneMods(tr: Track) {
  if (!tr.mods) return;
  const ok = new Set(modTargets(tr));
  tr.mods = tr.mods.filter(m => ok.has(m.target));
  if (!tr.mods.length) delete tr.mods;
}
