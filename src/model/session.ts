/**
 * Vue Session (V23) : une grille de clips indépendante de l'arrangement. Chaque piste a ses cases (`Track.slots`, une par scène) ;
 * chaque scène (`Project.scenes`) peut porter un tempo et une signature. Un clip de la grille a ses réglages de lancement
 * (`Clip.launch`) : mode (déclencher, tenir, bascule, répéter), legato, enchaînement automatique (follow action).
 * Les projets d'avant la V23 n'ont pas de grille : elle est créée à partir de l'arrangement (copie, ce que montrait le Live).
 */
import type { Clip, ClipLaunch, FollowAct, Project, Scene, Track } from '../types';
import { compSlice } from './comp';
import { uid } from './ids';
import { srcStep } from './timing';

export const LAUNCH_MODES = ['trigger', 'gate', 'toggle', 'repeat'] as const;
export const FOLLOW_ACTS = ['none', 'stop', 'again', 'next', 'prev', 'first', 'last', 'any', 'other'] as const;
/** Scènes vides ajoutées sous les clips quand la grille est créée : de la place pour y déposer des clips. */
export const SPARE_SCENES = 2;

export const newScene = (): Scene => ({ id: uid(), name: '' });
/** Copie d'un clip avec de nouveaux identifiants (la grille et l'arrangement ne partagent jamais un même clip). */
export function cloneClip(c: Clip, start = 0): Clip {
  const x: Clip = structuredClone(c); x.id = uid(); x.start = start;
  return x;
}
/** Crée la grille si le projet n'en a pas : une scène par rang de clip de l'arrangement, plus deux vides. Renvoie les scènes. */
export function ensureSession(p: Project): Scene[] {
  if (p.scenes) {
    for (const t of p.tracks) { t.slots ??= []; while (t.slots.length < p.scenes.length) t.slots.push(null); }
    return p.scenes;
  }
  const rows = Math.max(0, ...p.tracks.map(t => t.clips.length)) + SPARE_SCENES;
  p.scenes = Array.from({ length: rows }, newScene);
  for (const t of p.tracks) {
    const sorted = [...t.clips].sort((a, b) => a.start - b.start);
    t.slots = Array.from({ length: rows }, (_, i) => (sorted[i] ? cloneClip(sorted[i]) : null));
  }
  return p.scenes;
}
/** Clip d'une piste par son identifiant : dans la grille d'abord, puis dans l'arrangement. */
export const clipOn = (t: Track, id: string): Clip | undefined => t.slots?.find(c => c?.id === id) ?? t.clips.find(c => c.id === id);
/** Case (numéro de scène) d'un clip de la grille, ou -1. */
export const slotOf = (t: Track, id: string) => t.slots?.findIndex(c => c?.id === id) ?? -1;
export const launchOf = (c: Clip | undefined): Required<Pick<ClipLaunch, 'mode' | 'legato'>> & ClipLaunch => ({ mode: 'trigger', legato: false, ...c?.launch });

/**
 * Enchaînement automatique : la case suivante à jouer après `from` sur la piste, selon l'action ; `null` = arrêter ; `from` = rejouer.
 * `rnd` (0..1) choisit pour « au hasard » et « une autre ».
 */
export function followTarget(t: Track, from: number, act: FollowAct, rnd: number): number | null | 'keep' {
  const filled = (t.slots ?? []).map((c, i) => (c ? i : -1)).filter(i => i >= 0);
  if (!filled.length) return null;
  switch (act) {
    case 'none': return 'keep';
    case 'stop': return null;
    case 'again': return from;
    case 'next': return filled.find(i => i > from) ?? filled[0];
    case 'prev': return [...filled].reverse().find(i => i < from) ?? filled[filled.length - 1];
    case 'first': return filled[0];
    case 'last': return filled[filled.length - 1];
    case 'any': return filled[Math.min(filled.length - 1, Math.floor(rnd * filled.length))];
    case 'other': { const o = filled.filter(i => i !== from); return o.length ? o[Math.min(o.length - 1, Math.floor(rnd * o.length))] : from; }
  }
}
/** Action choisie : la première avec la probabilité `chance`, sinon la seconde. */
export const followPick = (l: ClipLaunch, rnd: number): FollowAct => (rnd < (l.chance ?? 1) ? l.follow ?? 'none' : l.follow2 ?? 'none');

/** Partie [a, a + len[ d'un clip (en pas depuis son début), en nouveau clip : motif décalé, son audio avancé, comping découpé. */
export function sliceClip(p: Project, t: Track, c: Clip, a: number, len: number): Clip {
  const x = cloneClip(c, c.start + a); x.len = len; delete x.launch; delete x.xfade;
  if (a <= 0) return x;
  if (t.type === 'audio') {
    const sec = a * srcStep(p, c); x.offset = (c.offset ?? 0) + sec; if (x.takes) x.takes = c.takes!.map(v => v + sec);
    x.fadeIn = 0; compSlice(x, a, a + len);
  } else x.offset = ((c.offset ?? 0) + a) % (c.patLen || c.len);
  if (a + len < c.len - 1e-9 && x.fadeOut) x.fadeOut = 0;
  return x;
}

// ---------- Opérations sur la grille (pures, testées) ----------
/** Insère une scène vide à la ligne `at` (à la fin par défaut) ; renvoie son numéro. */
export function addScene(p: Project, at = Infinity, from?: Scene): number {
  const sc = ensureSession(p), i = Math.max(0, Math.min(sc.length, at));
  sc.splice(i, 0, from ? { ...structuredClone(from), id: uid() } : newScene());
  for (const t of p.tracks) t.slots!.splice(i, 0, null);
  return i;
}
/** Copie une scène et ses clips juste en dessous ; renvoie le numéro de la copie. */
export function duplicateScene(p: Project, i: number): number {
  const sc = ensureSession(p); if (!sc[i]) return -1;
  const j = addScene(p, i + 1, sc[i]);
  for (const t of p.tracks) { const c = t.slots![i]; t.slots![j] = c ? cloneClip(c) : null; }
  return j;
}
/** Retire une scène et ses clips (il en reste toujours une). */
export function removeScene(p: Project, i: number): boolean {
  const sc = ensureSession(p); if (sc.length <= 1 || !sc[i]) return false;
  sc.splice(i, 1); for (const t of p.tracks) t.slots!.splice(i, 1);
  return true;
}
/** Déplace (ou copie) un clip d'une case à une autre, entre pistes du même genre. Le clip déplacé sur une case pleine la remplace. */
export function moveSlot(p: Project, from: Track, i: number, to: Track, j: number, copy = false): boolean {
  ensureSession(p);
  const c = from.slots![i];
  if (!c || from.type !== to.type || j < 0 || j >= to.slots!.length || (from === to && i === j)) return false;
  to.slots![j] = copy ? cloneClip(c) : c;
  if (!copy) from.slots![i] = null;
  return true;
}
/** Copie un clip dans une case (première case vide de la piste si `j` est absent, une scène ajoutée s'il n'y en a plus). */
export function putInSlot(p: Project, t: Track, c: Clip, j?: number): number {
  ensureSession(p);
  let k = j ?? t.slots!.findIndex(x => !x);
  if (k < 0) k = addScene(p);
  t.slots![k] = cloneClip(c);
  return k;
}
/** Copie un clip de la grille dans l'arrangement, au pas `at` (sur sa piste) ; renvoie la copie. */
export function slotToArrangement(t: Track, i: number, at: number): Clip | null {
  const c = t.slots?.[i];
  if (!c) return null;
  const x = cloneClip(c, Math.max(0, at)); delete x.launch;
  t.clips.push(x);
  return x;
}

/**
 * Enregistrement d'une performance dans l'arrangement : chaque segment joué (piste, clip, de `from` à `to`, départ de sa boucle
 * `since`) devient des clips de l'arrangement, un par tour de boucle, placés à partir du pas `base`. Le premier morceau commence
 * là où en était la boucle (legato). Les clips existants dans la plage sont coupés ou retirés sur les pistes jouées.
 */
export interface PlayedSeg { trackId: string; clipId: string; from: number; to: number; since: number }
export function writePerformance(p: Project, segs: PlayedSeg[], base: number, start: number, end: number) {
  const touched = new Set(segs.map(s => s.trackId)), lo = base, hi = base + (end - start);
  for (const t of p.tracks) {
    if (!touched.has(t.id)) continue;
    // Écrasement de la plage : un clip à cheval est raccourci (avant) ; ce qui est entièrement dedans part ; ce qui dépasse après est gardé.
    const kept: Clip[] = [];
    for (const c of t.clips) {
      const cs = c.start, ce = c.start + c.len;
      if (ce <= lo || cs >= hi) { kept.push(c); continue; }
      if (cs < lo) { const a = structuredClone(c); a.len = lo - cs; compSlice(a, 0, a.len); kept.push(a); }
      if (ce > hi) kept.push(sliceClip(p, t, c, hi - cs, ce - hi));
    }
    t.clips = kept;
  }
  for (const s of segs) {
    const t = p.tracks.find(x => x.id === s.trackId), c = t && clipOn(t, s.clipId);
    if (!t || !c || s.to <= s.from || c.len <= 0) continue;
    let at = s.from;
    while (at < s.to) {
      const pos = (((at - s.since) % c.len) + c.len) % c.len, len = Math.min(c.len - pos, s.to - at);
      const piece = sliceClip(p, t, c, pos, len); piece.start = base + (at - start);
      t.clips.push(piece); at += len;
    }
    t.clips.sort((a, b) => a.start - b.start);
  }
}

// ---------- Décisions du lancement (pures, testées) ----------
/** Appui sur un clip de la grille : le lancer ou l'arrêter, selon son mode et s'il joue (ou va jouer) déjà. */
export const pressAction = (l: ClipLaunch | undefined, on: boolean): 'launch' | 'stop' => ((l?.mode ?? 'trigger') === 'toggle' && on ? 'stop' : 'launch');
/** Relâchement : les modes « tenir » et « répéter » arrêtent le clip ; les autres ne font rien. */
export const releaseStops = (l: ClipLaunch | undefined) => l?.mode === 'gate' || l?.mode === 'repeat';
/** Temps de jeu (en pas) avant l'enchaînement automatique : `bars` mesures, ou la longueur du clip. */
export const followPeriod = (c: Clip, bar: number) => Math.max(1, c.launch?.bars ? Math.round(c.launch.bars * bar) : c.len);
/** Vrai si l'enchaînement automatique du clip tombe sur le pas `s` (parti au pas `since`). */
export const followDue = (c: Clip, since: number, s: number, bar: number) => {
  const l = c.launch; if (!l || ((l.follow ?? 'none') === 'none' && (l.follow2 ?? 'none') === 'none')) return false;
  const n = followPeriod(c, bar); return s > since && (s - since) % n === 0;
};
