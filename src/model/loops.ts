/**
 * Bibliothèque de boucles (V25) : motifs de batterie et phrases d'instrument prêts à poser dans le morceau, avec leurs tags.
 * Une boucle est un clip modifiable (comme les boucles MIDI de Logic) : elle suit le tempo du morceau et peut être transposée
 * dans sa tonalité. Les données sont écrites en clair : une ligne de pad = 16 caractères par mesure (x = coup, o = coup doux).
 */
import type { Clip, Note, Track } from '../types';
import { newPatternClip, newTrack } from './project';
import { NPADS } from './music';

export type LoopKind = 'drums' | 'bass' | 'keys' | 'pad' | 'lead' | 'perc';
export const LOOP_KINDS: LoopKind[] = ['drums', 'perc', 'bass', 'keys', 'pad', 'lead'];
export const LOOP_GENRES = ['house', 'hiphop', 'trap', 'lofi', 'techno', 'pop', 'funk', 'afro', 'ambient', 'dnb'] as const;
export const LOOP_MOODS = ['energetic', 'chill', 'dark', 'happy', 'dreamy'] as const;
export interface LoopDef {
  id: string; kind: LoopKind; bars: number; bpm: number; genres: string[]; moods: string[];
  kit?: string; preset?: string;
  /** Batterie : rang du pad → motif (16 caractères par mesure, répété si plus court que la boucle). */
  drums?: Record<number, string>;
  /** Instrument : tonalité d'origine (0 = do), mineur ou majeur, notes [pas, durée, demi-tons au-dessus de la tonique, force]. */
  key?: number; minor?: boolean; notes?: [number, number, number, number?][];
}

/** Accord (demi-tons au-dessus de la tonique) posé au pas `s` pendant `l` pas. */
const ch = (s: number, l: number, iv: number[], v = 0.75): [number, number, number, number][] => iv.map(n => [s, l, n, v]);
const seq = (start: number, step: number, len: number, ivs: number[], v = 0.8): [number, number, number, number][] => ivs.map((n, i) => [start + i * step, len, n, v]);

export const LOOPS: LoopDef[] = [
  // ---------- Batterie ----------
  { id: 'dr_house', kind: 'drums', bars: 1, bpm: 124, genres: ['house'], moods: ['energetic', 'happy'], kit: 'electro',
    drums: { 0: 'x...x...x...x...', 2: '....x.......x...', 3: '..x...x...x...x.', 4: '..............o.' } },
  { id: 'dr_techno', kind: 'drums', bars: 1, bpm: 130, genres: ['techno'], moods: ['energetic', 'dark'], kit: 'tight',
    drums: { 0: 'x...x...x...x...', 3: 'oxoxoxoxoxoxoxox', 6: '......x.......x.', 13: '..x.....' } },
  { id: 'dr_hiphop', kind: 'drums', bars: 2, bpm: 90, genres: ['hiphop'], moods: ['chill'], kit: 'deep',
    drums: { 0: 'x.....x...x.....x.......x.x.....', 1: '....x.......x.......x.......x...', 3: 'x.x.x.x.x.x.x.x.' } },
  { id: 'dr_trap', kind: 'drums', bars: 2, bpm: 140, genres: ['trap'], moods: ['dark', 'energetic'], kit: 'tight',
    drums: { 8: 'x......x..x.....x.....x...x.....', 2: '........x...............x.......', 3: 'x.x.x.x.xxxxx.x.x.x.x.x.x.xoxoxx', 4: '..............x.' } },
  { id: 'dr_lofi', kind: 'drums', bars: 2, bpm: 80, genres: ['lofi', 'hiphop'], moods: ['chill', 'dreamy'], kit: 'deep',
    drums: { 0: 'x......x..x.....x.........x.....', 6: '....x.......x.......x.......x...', 3: 'o.o.o.o.o.o.o.o.' } },
  { id: 'dr_funk', kind: 'drums', bars: 1, bpm: 100, genres: ['funk'], moods: ['happy', 'energetic'], kit: 'electro',
    drums: { 0: 'x..x..x...x..x..', 1: '....x..o.o..x..o', 3: 'xxxxxxxxxxxxxxxx', 4: '...............x' } },
  { id: 'dr_pop', kind: 'drums', bars: 1, bpm: 110, genres: ['pop'], moods: ['happy'], kit: 'electro',
    drums: { 0: 'x.......x.x.....', 1: '....x.......x...', 3: 'x.x.x.x.x.x.x.x.' } },
  { id: 'dr_dnb', kind: 'drums', bars: 2, bpm: 172, genres: ['dnb'], moods: ['energetic'], kit: 'tight',
    drums: { 0: 'x.........x.......x.......x.....', 1: '....x.......x.......x..o....x...', 3: 'x.x.x.x.x.x.x.x.' } },
  // ---------- Percussions ----------
  { id: 'pc_afro', kind: 'perc', bars: 2, bpm: 105, genres: ['afro'], moods: ['happy', 'energetic'], kit: 'electro',
    drums: { 7: 'x..x..x...x..x..x..x..x...x.x...', 6: '..x...x...x...x.', 5: '......x.......o.....x.......x.o.', 11: 'x.......x..x....' } },
  { id: 'pc_shaker', kind: 'perc', bars: 1, bpm: 110, genres: ['pop', 'house'], moods: ['chill', 'happy'], kit: 'tight',
    drums: { 3: 'oxoxoxoxoxoxoxox', 6: '...x.......x....' } },
  // ---------- Basses ----------
  { id: 'bs_house', kind: 'bass', bars: 2, bpm: 124, genres: ['house'], moods: ['energetic'], preset: 'bass', key: 9, minor: true,
    notes: [...seq(2, 4, 2, [0, 0, 0, 0], 0.85), ...seq(18, 4, 2, [5, 5, 3, 3], 0.85)].map(([s, l, n, v]) => [s, l, n - 12, v]) },
  { id: 'bs_808', kind: 'bass', bars: 2, bpm: 140, genres: ['trap'], moods: ['dark'], preset: 'sub808', key: 9, minor: true,
    notes: [[0, 6, -12, 0.9], [7, 3, -12, 0.8], [10, 6, -9, 0.85], [16, 6, -14, 0.9], [24, 8, -12, 0.85]] },
  { id: 'bs_funk', kind: 'bass', bars: 1, bpm: 100, genres: ['funk'], moods: ['happy'], preset: 'fmbass', key: 4, minor: true,
    notes: [[0, 2, -12, 0.95], [3, 1, 0, 0.7], [4, 2, -12, 0.85], [7, 1, -2, 0.7], [8, 2, -9, 0.9], [10, 1, -7, 0.7], [12, 2, -12, 0.9], [14, 2, -5, 0.8]] },
  { id: 'bs_reese', kind: 'bass', bars: 4, bpm: 172, genres: ['dnb'], moods: ['dark'], preset: 'reese', key: 2, minor: true,
    notes: [[0, 24, -12, 0.85], [24, 8, -9, 0.8], [32, 24, -16, 0.85], [56, 8, -14, 0.8]] },
  { id: 'bs_acid', kind: 'bass', bars: 1, bpm: 130, genres: ['techno'], moods: ['energetic', 'dark'], preset: 'acid', key: 9, minor: true,
    notes: [0, 0, 12, 0, 3, 0, 15, 0, 0, 10, 0, 12, 0, 7, 0, 3].map((n, i) => [i, 1, n - 12, i % 4 === 0 ? 1 : 0.65]) },
  { id: 'bs_lofi', kind: 'bass', bars: 2, bpm: 80, genres: ['lofi'], moods: ['chill'], preset: 'r_abass', key: 2, minor: true,
    notes: [[0, 6, -12, 0.8], [8, 4, -5, 0.7], [16, 6, -7, 0.8], [24, 4, -9, 0.7]] },
  // ---------- Claviers ----------
  { id: 'ky_house', kind: 'keys', bars: 2, bpm: 124, genres: ['house'], moods: ['happy', 'energetic'], preset: 'org_rock', key: 9, minor: true,
    notes: [...ch(2, 1, [0, 3, 7, 10]), ...ch(6, 1, [0, 3, 7, 10]), ...ch(18, 1, [-2, 2, 5, 9]), ...ch(22, 1, [-2, 2, 5, 9])] },
  { id: 'ky_lofi', kind: 'keys', bars: 2, bpm: 80, genres: ['lofi', 'hiphop'], moods: ['chill', 'dreamy'], preset: 'ep_trem', key: 2, minor: true,
    notes: [...ch(0, 14, [0, 3, 7, 10, 14], 0.6), ...ch(16, 14, [-5, -1, 2, 5, 9], 0.55)] },
  { id: 'ky_gospel', kind: 'keys', bars: 2, bpm: 90, genres: ['pop', 'funk'], moods: ['happy'], preset: 'org_jazz', key: 0, minor: false,
    notes: [...ch(0, 8, [0, 4, 7, 11]), ...ch(8, 8, [5, 9, 12, 16]), ...ch(16, 8, [2, 5, 9, 12]), ...ch(24, 8, [7, 11, 14, 17])] },
  { id: 'ky_pop', kind: 'keys', bars: 4, bpm: 110, genres: ['pop'], moods: ['happy'], preset: 'keys', key: 0, minor: false,
    notes: [...[0, 1, 2, 3].flatMap(b => [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]][b].flatMap(n => [[b * 16, 3, n, 0.7], [b * 16 + 6, 2, n, 0.6], [b * 16 + 10, 4, n, 0.65]] as [number, number, number, number][]))] },
  // ---------- Nappes ----------
  { id: 'pd_ambient', kind: 'pad', bars: 4, bpm: 90, genres: ['ambient'], moods: ['dreamy', 'chill'], preset: 'gr_cloud', key: 4, minor: true,
    notes: [...ch(0, 32, [0, 7, 15], 0.6), ...ch(32, 32, [-4, 3, 12], 0.6)] },
  { id: 'pd_warm', kind: 'pad', bars: 4, bpm: 100, genres: ['pop', 'ambient'], moods: ['chill', 'happy'], preset: 'warm', key: 0, minor: false,
    notes: [...ch(0, 16, [0, 4, 7]), ...ch(16, 16, [-3, 0, 4]), ...ch(32, 16, [-7, -3, 0]), ...ch(48, 16, [-5, -1, 2])] },
  { id: 'pd_dark', kind: 'pad', bars: 4, bpm: 130, genres: ['techno', 'dnb'], moods: ['dark'], preset: 'wt_pwm', key: 9, minor: true,
    notes: [...ch(0, 32, [0, 3, 7]), ...ch(32, 32, [1, 5, 8])] },
  // ---------- Mélodies et arpèges ----------
  { id: 'ld_arp', kind: 'lead', bars: 2, bpm: 124, genres: ['house', 'techno'], moods: ['energetic'], preset: 'pluck', key: 9, minor: true,
    notes: [...seq(0, 1, 1, [0, 3, 7, 12, 7, 3, 0, 3, 7, 12, 15, 12, 7, 3, 7, 12]), ...seq(16, 1, 1, [-2, 2, 5, 10, 5, 2, -2, 2, 5, 10, 14, 10, 5, 2, 5, 10])] },
  { id: 'ld_bell', kind: 'lead', bars: 2, bpm: 90, genres: ['ambient', 'lofi'], moods: ['dreamy'], preset: 'ph_bell', key: 4, minor: true,
    notes: [[0, 4, 12, 0.7], [6, 2, 15, 0.6], [8, 6, 19, 0.65], [16, 4, 17, 0.6], [22, 2, 15, 0.55], [24, 8, 12, 0.6]] },
  { id: 'ld_vocal', kind: 'lead', bars: 2, bpm: 110, genres: ['pop'], moods: ['happy', 'dreamy'], preset: 'wt_vocal', key: 0, minor: false,
    notes: [[0, 3, 12, 0.75], [4, 2, 14, 0.7], [6, 4, 16, 0.75], [12, 4, 19, 0.7], [16, 6, 17, 0.75], [24, 4, 16, 0.7], [28, 4, 14, 0.65]] },
  { id: 'ld_marimba', kind: 'lead', bars: 1, bpm: 105, genres: ['afro', 'pop'], moods: ['happy'], preset: 'ph_marimba', key: 7, minor: false,
    notes: [[0, 2, 0, 0.8], [3, 1, 4, 0.7], [6, 2, 7, 0.75], [8, 2, 12, 0.8], [11, 1, 7, 0.65], [12, 2, 9, 0.7], [14, 2, 7, 0.7]] },
];
export const loopById = (id: string) => LOOPS.find(l => l.id === id);

const MINOR_SCALES = new Set(['minor', 'dorian', 'pentaMin', 'blues']);
/**
 * Transposition (demi-tons, de -6 à +5) qui amène la boucle dans la tonalité du morceau. Une boucle mineure dans un morceau
 * majeur va sur le relatif mineur (la mineur pour do majeur), et inversement.
 */
export function loopShift(l: LoopDef, key: number, scale = 'major'): number {
  if (l.key === undefined) return 0;
  const minor = MINOR_SCALES.has(scale), target = key + (l.minor && !minor ? 9 : !l.minor && minor ? 3 : 0);
  const d = (((target - l.key) % 12) + 12) % 12;
  return d > 5 ? d - 12 : d;
}
/** Hauteur de base d'une boucle (la tonique au registre de son genre : basses plus bas). */
const BASE: Record<LoopKind, number> = { drums: 0, perc: 0, bass: 48, keys: 60, pad: 60, lead: 60 };

/** Clip de la boucle, posé au pas `start`, transposé de `shift` demi-tons. */
export function loopClip(l: LoopDef, start: number, shift = 0): Clip {
  // Les boucles sont écrites en 4/4 (16 pas par mesure), quelle que soit la signature du morceau.
  const len = l.bars * 16;
  const c = newPatternClip(l.drums ? 'drums' : 'synth', start, '');
  c.len = len; c.patLen = len;
  if (l.drums) {
    c.drums = Array.from({ length: NPADS }, () => new Array(len).fill(0));
    for (const [row, pat] of Object.entries(l.drums)) for (let s = 0; s < len; s++) { const ch = pat[s % pat.length]; c.drums[+row][s] = ch === 'x' ? 1 : ch === 'o' ? 0.5 : 0; }
  } else {
    c.notes = (l.notes ?? []).map(([s, n, iv, v]): Note => ({ p: Math.max(0, Math.min(127, BASE[l.kind] + (l.key ?? 0) + iv + shift)), s, l: n, v: v ?? 0.8 }));
  }
  return c;
}
/** Piste prête à ajouter : batterie avec son kit, ou instrument avec son son, et le clip de la boucle. */
export function loopTrack(l: LoopDef, index: number, start: number, shift = 0): Track {
  const tr = newTrack(l.drums ? 'drums' : 'synth', index, l.preset ?? 'lead');
  if (l.kit) tr.kit = l.kit;
  tr.clips = [loopClip(l, start, shift)];
  return tr;
}
/** Tags d'une boucle, pour la recherche : genre, ambiance, sorte. */
export const loopTags = (l: LoopDef): string[] => [l.kind, ...l.genres, ...l.moods];
