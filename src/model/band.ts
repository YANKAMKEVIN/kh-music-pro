/**
 * Musiciens virtuels (V26) : un batteur, un bassiste et un pianiste qui jouent sur la piste d'accords. Chacun écrit un clip
 * ordinaire (motif de batterie ou notes), modifiable ensuite dans le séquenceur ou le piano roll. Le style, l'intensité et la
 * complexité règlent leur jeu ; la graine (`seed`) donne une variation reproductible, et « Régénérer » en tire une autre.
 */
import type { Clip, Note, Project, Track } from '../types';
import { chordPcs, chordsEnd, type ChordEv } from './chords';
import { NPADS } from './music';
import { newPatternClip, newTrack } from './project';
import { BAR, BEAT } from './timing';

export type BandRole = 'drums' | 'bass' | 'keys';
/** Réglages d'un musicien, gardés sur sa piste : on peut le relancer plus tard avec la même grille ou une nouvelle. */
/** `clips` = clips écrits par le musicien (un par phrase), remplacés quand il rejoue ; les autres clips de la piste restent. */
export interface BandPart { role: BandRole; style: string; intensity: number; complexity: number; seed: number; clips?: string[] }

export const BAND_STYLES: Record<BandRole, string[]> = {
  drums: ['pop', 'rock', 'funk', 'hiphop', 'house', 'ballad'],
  bass: ['root', 'pulse', 'octave', 'groove', 'walking'],
  keys: ['blocks', 'pop', 'comp', 'arp', 'ballad'],
};
/** Son proposé à la création de la piste (modifiable ensuite comme pour toute piste). */
export const BAND_SOUND: Record<BandRole, string> = { drums: 'acoustic', bass: 'r_ebass', keys: 'r_piano' };
const KIT_OF: Record<string, string> = { house: 'electro', hiphop: 'deep' };

/** Hasard reproductible (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Morceaux de la grille : chaque accord avec son début et sa fin (en pas), de la première mesure de la grille à sa fin. */
export function chordSpans(p: Project): { s: number; e: number; c: ChordEv }[] {
  const l = p.chords ?? [], end = chordsEnd(p);
  return l.map((c, i) => ({ s: c.s, e: i + 1 < l.length ? l[i + 1].s : end, c })).filter(x => x.e > x.s);
}
/** Zone jouée : de la mesure du premier accord à la fin de la grille. */
export function bandRange(p: Project): { start: number; len: number } | null {
  const l = p.chords ?? []; if (!l.length) return null;
  const start = Math.floor(l[0].s / BAR) * BAR;
  return { start, len: chordsEnd(p) - start };
}

// ---------- Batteur ----------
// Rangs des pads (ordre GM du kit) : grosse caisse, caisse claire, clap, charleston fermée, ouverte, tom grave, cercle,
// cloche, grosse caisse 2, caisse claire 2, tom médium, tom aigu, maracas, crash, ride, conga.
const K = 0, SN = 1, CL = 2, HH = 3, OH = 4, TL = 5, RIM = 6, TM = 10, TH = 11, CR = 13, RD = 14;
/** Motif d'une mesure de 16 pas par style : rang → cases (x = coup, o = coup doux). */
const GROOVES: Record<string, Record<number, string>> = {
  pop: { [K]: 'x.......x.x.....', [SN]: '....x.......x...', [HH]: 'x.x.x.x.x.x.x.x.' },
  rock: { [K]: 'x.....x.x.......', [SN]: '....x.......x...', [HH]: 'x.x.x.x.x.x.x.x.' },
  funk: { [K]: 'x..x..x...x..x..', [SN]: '....x..o.o..x..o', [HH]: 'xxxxxxxxxxxxxxxx' },
  hiphop: { [K]: 'x.....x...x.....', [SN]: '....x.......x...', [HH]: 'x.x.x.x.x.x.x.x.' },
  house: { [K]: 'x...x...x...x...', [CL]: '....x.......x...', [HH]: '..x...x...x...x.' },
  ballad: { [K]: 'x.........x.....', [RIM]: '....x.......x...', [HH]: 'x...x...x...x...' },
};
/** Variante pour la complexité : coups ajoutés (doux) sur ces rangs. */
const EXTRA: Record<string, Record<number, string>> = {
  pop: { [K]: '......x.......x.', [SN]: '.......o.....o..' },
  rock: { [K]: '...x.......x..x.', [SN]: '..............o.' },
  funk: { [K]: '.x.......x......', [SN]: '..o....o..o.....' },
  hiphop: { [K]: '.......x.x....x.', [SN]: '.o.........o....' },
  house: { [OH]: '..x...x...x...x.', [K]: '...............o' },
  ballad: { [K]: '.......x........', [HH]: '..o...o...o...o.' },
};
const FILLS: number[][][] = [
  // [rang, pas, force] sur les 4 derniers pas de la mesure (12 à 15)
  [[SN, 12, 0.8], [SN, 13, 0.6], [SN, 14, 0.8], [SN, 15, 0.9]],
  [[TH, 12, 0.85], [TM, 13, 0.8], [TL, 14, 0.85], [TL, 15, 0.9]],
  [[SN, 12, 0.85], [TH, 13, 0.75], [TM, 14, 0.8], [TL, 15, 0.9]],
  [[SN, 8, 0.6], [SN, 10, 0.7], [TM, 12, 0.8], [TM, 13, 0.7], [TL, 14, 0.85], [TL, 15, 0.9]],
];

/** Motif de batterie sur la grille : groove du style, coups ajoutés selon la complexité, roulement toutes les 4 mesures, crash aux départs de phrase. */
export function genDrums(p: Project, part: BandPart): Clip | null {
  const r = bandRange(p); if (!r) return null;
  const rnd = rng(part.seed), style = GROOVES[part.style] ? part.style : 'pop';
  const g = GROOVES[style], ex = EXTRA[style], inten = clamp(part.intensity, 0, 1), cx = clamp(part.complexity, 0, 1);
  const c = newPatternClip('drums', r.start, '');
  c.len = c.patLen = r.len; c.drums = Array.from({ length: NPADS }, () => new Array(r.len).fill(0));
  const put = (row: number, s: number, v: number) => { if (s >= 0 && s < r.len) c.drums![row][s] = Math.max(c.drums![row][s], clamp(v, 0.05, 1)); };
  const bars = Math.ceil(r.len / BAR), base = 0.55 + 0.45 * inten, sub = BAR / 16;
  for (let b = 0; b < bars; b++) {
    const o = b * BAR, fill = cx > 0.25 && (b % 4 === 3 || b === bars - 1) && rnd() < 0.5 + cx * 0.5;
    // Fort : la ride remplace la charleston fermée au refrain (intensité haute), la charleston s'ouvre à la fin des phrases.
    const hat = inten > 0.8 && style !== 'house' && style !== 'ballad' ? RD : HH;
    for (const [row, pat] of Object.entries(g)) {
      const rw = +row === HH ? hat : +row;
      for (let i = 0; i < 16; i++) {
        const ch = pat[i % pat.length]; if (ch === '.') continue;
        const s = o + Math.round(i * sub);
        if (fill && i >= 12 && (rw === SN || rw === HH || rw === RD)) continue;
        // Accent sur les temps pour la charleston, plus doux entre.
        const acc = rw === HH || rw === RD ? (i % 4 === 0 ? 1 : 0.7) : 1;
        put(rw, s, (ch === 'o' ? 0.45 : 1) * base * acc * (0.92 + rnd() * 0.08));
      }
    }
    for (const [row, pat] of Object.entries(ex)) for (let i = 0; i < 16; i++) {
      if (pat[i] === '.' || (fill && i >= 12)) continue;
      if (rnd() < cx * 0.9) put(+row, o + Math.round(i * sub), (pat[i] === 'o' ? 0.4 : 0.8) * base);
    }
    if (inten > 0.65 && b % 4 === 3 && style !== 'house') put(OH, o + Math.round(14 * sub), 0.7 * base);
    if (fill) for (const [row, i, v] of FILLS[Math.floor(rnd() * FILLS.length)]) put(row, o + Math.round(i * sub), v * base);
    if (b % 8 === 0 && (b > 0 || inten > 0.5)) put(CR, o, 0.85 * base);
  }
  return c;
}

// ---------- Bassiste ----------
/** Note de basse de la classe `pc`, dans le registre de la basse (mi 1 à ré# 2), la plus proche de `near` si donnée. */
function bassNote(pc: number, near?: number): number {
  let n = 28 + ((pc - 4 + 12) % 12);   // de 28 (mi 1) à 39
  if (near !== undefined) { const cand = [n, n + 12].filter(x => x <= 52); n = cand.reduce((a, b) => Math.abs(b - near) < Math.abs(a - near) ? b : a); }
  return n;
}
/** Ligne de basse qui suit les accords (la basse d'un « C/E » est jouée) ; approche chromatique de l'accord suivant selon la complexité. */
export function genBass(p: Project, part: BandPart): Clip | null {
  const r = bandRange(p); if (!r) return null;
  const rnd = rng(part.seed), inten = clamp(part.intensity, 0, 1), cx = clamp(part.complexity, 0, 1);
  const c = newPatternClip('synth', r.start, ''); c.len = c.patLen = r.len;
  const notes: Note[] = [], vel = 0.6 + 0.35 * inten, spans = chordSpans(p);
  let last: number | undefined;
  const add = (s: number, l: number, n: number, v = vel) => { l = Math.min(l, r.len - (s - r.start)); if (s - r.start >= 0 && l > 0) notes.push({ p: n, s: s - r.start, l, v: clamp(v * (0.94 + rnd() * 0.06), 0.1, 1) }); };
  spans.forEach((sp, i) => {
    const pcs = chordPcs(sp.c), root = sp.c.bass ?? sp.c.root, rn = bassNote(root, last), len = sp.e - sp.s;
    const next = spans[i + 1], nextRoot = next ? bassNote(next.c.bass ?? next.c.root, rn) : undefined;
    const fifth = rn + 7 <= 52 ? rn + 7 : rn - 5, third = rn + ((pcs[1] - root + 12) % 12);
    const approach = nextRoot !== undefined && cx > 0.3 && rnd() < cx ? nextRoot + (nextRoot > rn ? -1 : 1) : undefined;
    switch (part.style) {
      case 'root':
        for (let s = 0; s < len; s += BAR / 2) add(sp.s + s, Math.min(BAR / 2, len - s) - 0.5, rn);
        break;
      case 'pulse':
        for (let s = 0; s < len; s += 2) add(sp.s + s, 1.6, rn, vel * (s % BEAT === 0 ? 1 : 0.8));
        break;
      case 'octave':
        { const hi = rn + 12 <= 52 ? rn + 12 : rn - 12 >= 28 ? rn - 12 : rn; for (let s = 0; s < len; s += 2) add(sp.s + s, 1.4, (s / 2) % 2 ? hi : rn, vel * ((s / 2) % 2 ? 0.8 : 1)); }
        break;
      case 'walking': {
        const tones = [rn, third, fifth, rn + 12 <= 52 ? rn + 12 : fifth];
        for (let s = 0, k = 0; s < len; s += BEAT, k++) {
          const lastBeat = s + BEAT >= len;
          add(sp.s + s, BEAT - 0.4, lastBeat && approach !== undefined ? approach : k === 0 ? rn : tones[Math.floor(rnd() * tones.length)]);
        }
        break;
      }
      default: { // groove : syncopes, quinte et octave, notes mortes selon la complexité
        const pat = [[0, 3, rn, 1], [3, 1, rn, 0.7], [6, 2, rn + 12 <= 52 ? rn + 12 : rn, 0.8], [10, 2, fifth, 0.85], [14, 2, rn, 0.75]] as const;
        for (let b = 0; b < len; b += BAR) for (const [o, l, n, v] of pat) {
          if (b + o >= len) continue;
          if (o === 3 && rnd() > 0.3 + cx * 0.7) continue;
          add(sp.s + b + o, l, n, vel * v);
        }
      }
    }
    if (approach !== undefined && part.style !== 'walking' && len >= BEAT) {
      // Approche chromatique sur la dernière croche avant l'accord suivant.
      const at = sp.e - 2; for (let k = notes.length - 1; k >= 0 && notes[k].s + r.start >= at; k--) notes.splice(k, 1);
      for (const n of notes) if (n.s + r.start < at && n.s + r.start + n.l > at) n.l = at - n.s - r.start;
      add(at, 1.6, approach, vel * 0.85);
    }
    last = rn;
  });
  c.notes = notes;
  return c;
}

// ---------- Pianiste ----------
/** Renversement de l'accord le plus proche du précédent (conduite des voix), autour du do 4 ; extensions selon la complexité. */
export function voicing(pcs: number[], prev: number[] | null, ext: boolean, root: number): number[] {
  const tones = [...new Set(pcs)];
  if (ext && tones.length === 3) tones.push((root + 14) % 12);   // neuvième ajoutée
  const cands: number[][] = [];
  for (let inv = 0; inv < tones.length; inv++) for (const base of [52, 55, 58, 61]) {
    const order = [...tones.slice(inv), ...tones.slice(0, inv)], v: number[] = [];
    let cur = base - 1;
    for (const pc of order) { let n = cur + 1; while (((n % 12) + 12) % 12 !== pc) n++; v.push(n); cur = n; }
    if (v[v.length - 1] <= 79 && v[0] >= 50) cands.push(v);
  }
  const center = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const cost = (v: number[]) => prev ? v.reduce((a, n) => a + Math.min(...prev.map(q => Math.abs(q - n))), 0) + Math.abs(center(v) - center(prev)) * 0.5 : Math.abs(center(v) - 64);
  return cands.reduce((a, b) => cost(b) < cost(a) ? b : a);
}
/** Accompagnement de piano sur les accords : accords tenus, pulsation pop, comping syncopé, arpège ou ballade (basse et accord). */
export function genKeys(p: Project, part: BandPart): Clip | null {
  const r = bandRange(p); if (!r) return null;
  const rnd = rng(part.seed), inten = clamp(part.intensity, 0, 1), cx = clamp(part.complexity, 0, 1);
  const c = newPatternClip('synth', r.start, ''); c.len = c.patLen = r.len;
  const notes: Note[] = [], vel = 0.45 + 0.4 * inten;
  let prev: number[] | null = null;
  const chord = (s: number, l: number, v: number[], k = 1) => { l = Math.min(l, r.len - (s - r.start)); for (const n of v) if (s - r.start >= 0 && l > 0) notes.push({ p: n, s: s - r.start, l, v: clamp(vel * k * (0.92 + rnd() * 0.08), 0.1, 1) }); };
  for (const sp of chordSpans(p)) {
    const v = voicing(chordPcs({ root: sp.c.root, q: sp.c.q }), prev, cx > 0.5 && rnd() < cx, sp.c.root), len = sp.e - sp.s;
    prev = v;
    switch (part.style) {
      case 'blocks': chord(sp.s, len - 0.3, v); break;
      case 'pop': for (let s = 0; s < len; s += 2) chord(sp.s + s, 1.7, v, s % BEAT === 0 ? 1 : 0.75); break;
      case 'comp': {
        // Coups sur le « et » des temps (2e et 4e croche), plus nombreux avec la complexité.
        const hits = [[0, 3], [6, 2], [10, 2], [14, 2]].filter((_, i) => i === 0 || rnd() < 0.5 + cx * 0.5);
        for (let b = 0; b < len; b += BAR) for (const [o, l] of hits) if (b + o < len) chord(sp.s + b + o, Math.min(l, len - b - o) - 0.2, v, o ? 0.8 : 1);
        break;
      }
      case 'arp': {
        const up = [...v, v[1] + 12, v[2] !== undefined ? v[2] + 12 : v[0] + 12], step = cx > 0.5 ? 1 : 2;
        for (let s = 0, i = 0; s < len; s += step, i++) { const k = i % (2 * up.length - 2), n = up[k < up.length ? k : 2 * up.length - 2 - k]; chord(sp.s + s, step * 1.8, [n], i % 4 === 0 ? 1 : 0.8); }
        break;
      }
      default: { // ballade : basse à la main gauche, accord à la droite, notes de passage selon la complexité
        const lh = 36 + ((sp.c.root - 0 + 12) % 12) + (sp.c.root < 5 ? 12 : 0);
        for (let b = 0; b < len; b += BAR) {
          chord(sp.s + b, Math.min(BAR, len - b) - 0.3, [lh], 0.9);
          chord(sp.s + b, Math.min(BAR / 2, len - b) - 0.3, v);
          if (b + BAR / 2 < len) chord(sp.s + b + BAR / 2, Math.min(BAR / 2, len - b - BAR / 2) - 0.3, v, 0.8);
          if (cx > 0.4 && b + 6 < len) chord(sp.s + b + 6, 2, [lh + 7], 0.7);
        }
      }
    }
  }
  c.notes = notes;
  return c;
}

const GEN: Record<BandRole, (p: Project, part: BandPart) => Clip | null> = { drums: genDrums, bass: genBass, keys: genKeys };
/** Clip joué par un musicien sur la grille actuelle, ou null sans accords. */
export const genPart = (p: Project, part: BandPart) => GEN[part.role](p, part);

/** Longueur d'un clip de musicien : 4 mesures de batterie ou 8 de notes, comme les longueurs proposées par l'éditeur. */
export const PHRASE: Record<BandRole, number> = { drums: 4, bass: 8, keys: 8 };
/** Découpe une partie en clips d'une phrase chacun (les notes à cheval sur deux phrases sont arrêtées à la limite). */
export function splitPart(c: Clip, bars: number): Clip[] {
  const n = bars * BAR, out: Clip[] = [];
  for (let o = 0; o < c.len; o += n) {
    const len = Math.min(n, c.len - o), k = newPatternClip(c.drums ? 'drums' : 'synth', c.start + o, c.name);
    k.len = k.patLen = len;
    if (c.drums) k.drums = c.drums.map(r => r.slice(o, o + len));
    else k.notes = (c.notes ?? []).filter(x => x.s >= o && x.s < o + len).map(x => ({ ...x, s: x.s - o, l: Math.min(x.l, o + len - x.s) }));
    out.push(k);
  }
  return out;
}

/** Piste d'un musicien : la crée si besoin (avec son son et son kit), puis remplace ses clips par une nouvelle partie. */
export function playBand(p: Project, part: BandPart, name: string, index: number, existing?: Track): Track | null {
  const whole = genPart(p, part); if (!whole) return null;
  whole.name = name;
  const clips = splitPart(whole, PHRASE[part.role]);
  let tr = existing;
  if (!tr) {
    tr = newTrack(part.role === 'drums' ? 'drums' : 'synth', index, part.role === 'drums' ? 'lead' : BAND_SOUND[part.role]);
    if (part.role === 'drums') tr.kit = KIT_OF[part.style] ?? BAND_SOUND.drums;
    tr.name = name;
    p.tracks.push(tr);
  } else if (part.role === 'drums' && tr.band && tr.kit === (KIT_OF[tr.band.style] ?? BAND_SOUND.drums)) {
    tr.kit = KIT_OF[part.style] ?? BAND_SOUND.drums;   // kit choisi par le batteur (pas par l'utilisateur) : il suit le style
  }
  const old = new Set(tr.band?.clips ?? []);
  tr.clips = [...tr.clips.filter(x => !old.has(x.id)), ...clips].sort((a, b) => a.start - b.start);
  tr.band = { ...part, clips: clips.map(x => x.id) };
  return tr;
}
/** Musicien d'une piste (son rôle et ses réglages), ou undefined pour une piste ordinaire. */
export const bandOf = (tr: Track) => tr.band;
