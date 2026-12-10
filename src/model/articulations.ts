/**
 * Articulations au choix sur une même piste (V39) : une piste d'orchestre (cordes, contrebasse, cuivres, bois) peut jouer
 * chaque note dans une autre façon de jouer (tenu, staccato, pizzicato, trémolo, sourdine) sans changer de piste.
 * L'articulation 0 est toujours le son de la piste ; les autres sont les banques enregistrées de la même famille (VSCO 2 CE).
 * Au clavier, les touches les plus graves (do 0 et suivantes) servent d'interrupteurs, comme dans les grandes bibliothèques.
 */
import type { Note, SynthParams, Track } from '../types';
import { PRESETS } from './presets';

export type ArtKind = 'sus' | 'stac' | 'pizz' | 'trem' | 'mute';
/** Familles : le préréglage de la piste, puis ses autres façons de jouer. */
export const ART_FAMILIES: Record<string, string[]> = {
  r_ostrings: ['r_ostrings', 'r_ospic', 'r_opizz', 'r_otrem'],
  r_obass: ['r_obass', 'r_obasspizz'],
  r_otrumpet: ['r_otrumpet', 'r_obrassstac', 'r_otrumpetmute'],
  r_otrombone: ['r_otrombone', 'r_obrassstac'],
  r_ohorn: ['r_ohorn', 'r_obrassstac'],
  r_otuba: ['r_otuba', 'r_obrassstac'],
  r_oflute: ['r_oflute', 'r_owindstac'],
  r_oclarinet: ['r_oclarinet', 'r_owindstac'],
  r_ooboe: ['r_ooboe', 'r_owindstac'],
  r_obassoon: ['r_obassoon', 'r_owindstac'],
  r_opiccolo: ['r_opiccolo', 'r_owindstac'],
};
const KIND: Record<string, ArtKind> = {
  r_ospic: 'stac', r_obrassstac: 'stac', r_owindstac: 'stac', r_opizz: 'pizz', r_obasspizz: 'pizz', r_otrem: 'trem', r_otrumpetmute: 'mute',
};
/** Première touche des interrupteurs (do 0) ; une touche par articulation, au-dessous de toutes les notes jouables. */
export const KS_LOW = 12;

/** Articulations de l'instrument d'une piste ([] si l'instrument n'en a qu'une). */
export const artsOf = (sp?: Pick<SynthParams, 'preset'>): string[] => (sp && ART_FAMILIES[sp.preset]) || [];
/** Façon de jouer d'une articulation (pour son nom à l'écran). */
export const artKind = (id: string): ArtKind => KIND[id] ?? 'sus';
/** Indice valable (0 si l'instrument n'a pas cette articulation). */
export const artIndex = (sp: SynthParams | undefined, art?: number): number => (art && art > 0 && art < artsOf(sp).length ? art : 0);

/**
 * Réglages qui jouent une note dans l'articulation demandée : la banque et l'enveloppe de l'articulation, tout le reste
 * (volume, filtre, nuances, octave) reste celui de la piste. Sans articulation, les réglages de la piste tels quels.
 */
export function artSynth(sp: SynthParams, art?: number): SynthParams {
  const i = artIndex(sp, art);
  if (!i) return sp;
  const a = PRESETS[artsOf(sp)[i]]?.p;
  return a ? { ...sp, bank: a.bank, a: a.a, d: a.d, s: a.s, r: a.r, hold: a.hold } : sp;
}

/** Touche d'interrupteur : l'articulation qu'elle choisit, ou -1 si cette touche joue une note. */
export function keyswitch(sp: SynthParams | undefined, midi: number): number {
  const n = artsOf(sp).length;
  return n && midi >= KS_LOW && midi < KS_LOW + n ? midi - KS_LOW : -1;
}

/** Banques à charger pour une piste qui utilise des articulations (celle de la piste est déjà comptée). */
export function artBanks(tr: Track): string[] {
  const fam = artsOf(tr.synth);
  if (!fam.length) return [];
  const used = new Set<number>([artIndex(tr.synth, tr.art)]);
  for (const c of [...(tr.clips ?? []), ...(tr.slots ?? [])]) if (c) for (const n of c.notes ?? []) used.add(artIndex(tr.synth, n.art));
  return [...used].filter(i => i > 0).map(i => PRESETS[fam[i]]?.p.bank).filter((b): b is string => !!b);
}

/** Change l'articulation de notes (0 = le son de la piste, qu'on n'écrit pas). */
export function setArt(notes: Note[], art: number) {
  for (const n of notes) { if (art > 0) n.art = art; else delete n.art; }
}
