/**
 * Piste d'accords (V26) : la grille d'accords du morceau, posée sur la règle, que suivent les musiciens virtuels.
 * Un accord = position (pas), tonique (0 = do), qualité et, pour un renversement noté « C/E », la basse.
 */
import type { Note, Project, Track } from '../types';
import { BAR } from './timing';

export interface ChordEv { s: number; root: number; q: string; bass?: number }

/** Qualités reconnues et leurs intervalles (demi-tons au-dessus de la tonique). Même liste que l'analyse (V20), plus sus2, 6, m6, add9. */
export const QUALS: Record<string, number[]> = {
  '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], dim: [0, 3, 6],
  sus4: [0, 5, 7], sus2: [0, 2, 7], '6': [0, 4, 7, 9], m6: [0, 3, 7, 9], add9: [0, 4, 7, 14],
};
export const QUAL_LIST = Object.keys(QUALS);
const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SOLFEGE: [string, number][] = [['do', 0], ['re', 2], ['ré', 2], ['mi', 4], ['fa', 5], ['sol', 7], ['la', 9], ['si', 11]];
const SHARP = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const QALIAS: Record<string, string> = { '': '', maj: '', M: '', m: 'm', min: 'm', '-': 'm', '7': '7', maj7: 'maj7', M7: 'maj7', 'Δ': 'maj7', m7: 'm7', min7: 'm7', '-7': 'm7', dim: 'dim', '°': 'dim', o: 'dim', sus4: 'sus4', sus: 'sus4', sus2: 'sus2', '6': '6', m6: 'm6', add9: 'add9' };

/** Nom d'une note sans octave, en notation anglaise (C, Eb, F#…). */
export const pcName = (pc: number) => SHARP[((pc % 12) + 12) % 12];
/** Nom d'un accord : « Am7 », « C/E ». */
export const chordLabel = (c: { root: number; q: string; bass?: number }) => pcName(c.root) + c.q + (c.bass !== undefined && c.bass !== c.root ? '/' + pcName(c.bass) : '');

/** Tonique en tête du texte : solfège d'abord (« Do » est do, pas ré diminué), puis lettre anglaise ; renvoie [classe, reste]. */
function parseRoot(s: string): [number, string] | null {
  const acc = (rest: string): [number, string] => rest[0] === '#' || rest[0] === '♯' ? [1, rest.slice(1)] : rest[0] === 'b' || rest[0] === '♭' ? [-1, rest.slice(1)] : [0, rest];
  const low = s.toLowerCase();
  for (const [n, pc] of SOLFEGE) if (low.startsWith(n)) { const [a, rest] = acc(s.slice(n.length)); return [(pc + a + 12) % 12, rest]; }
  const m = /^[A-Ga-g]/.exec(s);
  if (!m) return null;
  const [a, rest] = acc(s.slice(1));
  return [(LETTERS[m[0].toUpperCase()] + a + 12) % 12, rest];
}
/** Lit un accord écrit à la main : « Am », « C7 », « Bbmaj7 », « F/A », « La m », « Ré7 ». Renvoie null si illisible. */
export function parseChord(text: string): { root: number; q: string; bass?: number } | null {
  const s = text.trim().replace(/\s+/g, '');
  if (!s) return null;
  const [main, slash] = s.split('/');
  const r = parseRoot(main); if (!r) return null;
  const q = QALIAS[r[1]] ?? QALIAS[r[1].toLowerCase()];
  if (q === undefined) return null;
  const out: { root: number; q: string; bass?: number } = { root: r[0], q };
  if (slash) { const b = parseRoot(slash); if (!b || b[1]) return null; out.bass = b[0]; }
  return out;
}
/** Lit une grille entière : un accord par mesure, séparés par des espaces ou des barres ; « - » ou « % » reprend l'accord précédent. */
export function parseProgression(text: string, start = 0, bar = BAR): ChordEv[] | null {
  // « La m Fa Do Sol » : une qualité écrite à part (« m », « 7 », « maj7 »…) se rattache à l'accord qui la précède.
  const toks: string[] = [], out: ChordEv[] = [];
  for (const w of text.split(/[\s|,;]+/).filter(Boolean)) {
    const prev = toks[toks.length - 1];
    if (prev && w !== '-' && w !== '%' && prev !== '-' && prev !== '%' && !parseRoot(w) && (QALIAS[w] ?? QALIAS[w.toLowerCase()]) !== undefined && parseChord(prev + w)) toks[toks.length - 1] = prev + w;
    else toks.push(w);
  }
  let prev: ChordEv | null = null;
  for (let i = 0; i < toks.length; i++) {
    if (toks[i] === '-' || toks[i] === '%') { if (!prev) return null; continue; }
    const c = parseChord(toks[i]); if (!c) return null;
    prev = { s: start + i * bar, ...c }; out.push(prev);
  }
  return out;
}

/** Hauteurs (classes 0..11) d'un accord, la basse d'abord. */
export function chordPcs(c: { root: number; q: string; bass?: number }): number[] {
  const iv = QUALS[c.q] ?? QUALS[''];
  const pcs = iv.map(i => (c.root + i) % 12);
  if (c.bass !== undefined && !pcs.includes(c.bass)) pcs.unshift(c.bass);
  return pcs;
}
/** Accords triés et sans doublon de position (le dernier écrit gagne). */
export function normChords(list: ChordEv[]): ChordEv[] {
  const m = new Map<number, ChordEv>();
  for (const c of list) m.set(c.s, c);
  return [...m.values()].sort((a, b) => a.s - b.s);
}
/** Accord qui sonne au pas `s` (le dernier posé avant), ou null avant le premier. */
export function chordAtStep(p: Project, s: number): ChordEv | null {
  let cur: ChordEv | null = null;
  for (const c of p.chords ?? []) { if (c.s <= s + 1e-6) cur = c; else break; }
  return cur;
}
/** Fin de la grille : la mesure qui suit le dernier accord. */
export const chordsEnd = (p: Project) => { const l = p.chords ?? []; return l.length ? Math.ceil((l[l.length - 1].s + 1) / BAR) * BAR : 0; };
/** Pose (ou remplace) un accord au pas `s` ; `null` l'enlève. */
export function setChord(p: Project, s: number, c: { root: number; q: string; bass?: number } | null) {
  const l = (p.chords ?? []).filter(x => Math.abs(x.s - s) > 1e-6);
  if (c) l.push({ s, root: c.root, q: c.q, ...(c.bass !== undefined ? { bass: c.bass } : {}) });
  p.chords = normChords(l);
}

const TEMPLATES: [string, number[]][] = Object.entries(QUALS).filter(([q]) => ['', 'm', '7', 'maj7', 'm7', 'dim', 'sus4'].includes(q));
/** Accord le plus probable pour un ensemble de notes pondérées (même règle que l'analyse des pistes séparées, V20). */
export function bestChord(w: Float64Array, lowest: number): { root: number; q: string } | null {
  const total = w.reduce((a, b) => a + b, 0);
  if (!total) return null;
  let best: { root: number; q: string } | null = null, bs = -Infinity;
  for (let r = 0; r < 12; r++) for (const [q, iv] of TEMPLATES) {
    let inn = 0, miss = 0;
    for (const i of iv) { const v = w[(r + i) % 12]; inn += v; if (v < 0.08 * total) miss++; }
    if (miss > (iv.length > 3 ? 0 : 1)) continue;
    let sc = inn - 1.2 * (total - inn) - 0.25 * total * miss - 0.03 * total * iv.length;
    if (lowest >= 0 && lowest % 12 === r) sc += 0.3 * total;
    if (sc > bs) { bs = sc; best = { root: r, q }; }
  }
  return best;
}
/** Notes jouées dans l'arrangement par une piste d'instrument, en pas absolus (motifs répétés compris). */
export function trackNotes(tr: Track): Note[] {
  const out: Note[] = [];
  for (const c of tr.clips) {
    if (!c.notes?.length) continue;
    const pl = c.patLen || c.len;
    for (let rep = 0; rep * pl < c.len + c.offset; rep++) for (const n of c.notes) {
      const s = rep * pl + n.s - c.offset;
      if (s < 0 || s >= c.len) continue;
      out.push({ ...n, s: c.start + s, l: Math.min(n.l, c.len - s) });
    }
  }
  return out;
}
/**
 * Accords reconnus dans les pistes d'instrument du morceau (V26) : un par mesure (deux si la mesure change nettement à mi-chemin),
 * les accords identiques qui se suivent fusionnés. `ids` = pistes à écouter (toutes les pistes d'instrument par défaut,
 * sauf celles des musiciens virtuels).
 */
export function detectChords(p: Project, ids?: string[]): ChordEv[] {
  const tracks = p.tracks.filter(t => t.type === 'synth' && !t.mute && (ids ? ids.includes(t.id) : !t.band));
  const notes = tracks.flatMap(trackNotes);
  if (!notes.length) return [];
  const end = Math.max(...notes.map(n => n.s + n.l)), out: ChordEv[] = [];
  const at = (a: number, b: number) => {
    const w = new Float64Array(12); let low = 999;
    for (const n of notes) { const ov = Math.min(b, n.s + n.l) - Math.max(a, n.s); if (ov <= 0.05) continue; w[n.p % 12] += ov * n.v; if (ov > 0.25 * (b - a) && n.p < low) low = n.p; }
    return bestChord(w, low < 999 ? low : -1);
  };
  for (let b = 0; b < end; b += BAR) {
    const whole = at(b, b + BAR), h1 = at(b, b + BAR / 2), h2 = at(b + BAR / 2, b + BAR);
    const split = !!h1 && !!h2 && (h1.root !== h2.root || h1.q !== h2.q);
    const add = (s: number, c: { root: number; q: string } | null) => { const last = out[out.length - 1]; if (c && !(last && last.root === c.root && last.q === c.q)) out.push({ s, ...c }); };
    if (split) { add(b, h1); add(b + BAR / 2, h2); } else add(b, whole);
  }
  return out;
}
