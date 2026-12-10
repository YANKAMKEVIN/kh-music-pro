/**
 * Navigateur de sons (V25) : caractère de chaque son (brillance, attaque, tenue, longueur, registre, mouvement, nature), tags qui
 * en découlent, et ressemblance entre deux sons (distance entre leurs caractères). Calculé à partir des réglages : instantané,
 * identique à chaque ouverture, et valable aussi pour les instruments enregistrés pas encore chargés.
 */
import { PRESETS } from './presets';
import type { SynthParams } from '../types';

export const SOUND_TAGS = ['bright', 'dark', 'soft', 'percussive', 'sustained', 'short', 'low', 'high', 'moving', 'acoustic', 'synthetic'] as const;
export type SoundTag = typeof SOUND_TAGS[number];
export interface Traits { bright: number; attack: number; sustain: number; length: number; register: number; motion: number; acoustic: number; perc: number }

const lin = (v: number, a: number, b: number) => Math.max(0, Math.min(1, (v - a) / (b - a)));
const logn = (v: number, a: number, b: number) => lin(Math.log(Math.max(a, v)), Math.log(a), Math.log(b));
/** Brillance « naturelle » des instruments enregistrés, par famille (leur filtre est grand ouvert). */
const CAT_BRIGHT: Record<string, number> = { realKeys: 0.55, realGuitar: 0.6, realBass: 0.25, realStrings: 0.5, realBrass: 0.7, realWind: 0.55, realMallet: 0.75, realAfrica: 0.65, realPad: 0.4 };
const CAT_REG: Record<string, number> = { realBass: 0.1, bass: 0.1, realStrings: 0.5, lead: 0.7, bell: 0.85, realMallet: 0.75, realWind: 0.7, pad: 0.5, realPad: 0.5, keys: 0.5, realKeys: 0.5, modelKeys: 0.5, plucked: 0.6 };
/** Moteurs qui s'éteignent d'eux-mêmes (frappés ou pincés). */
const STRUCK = new Set(['pluck', 'phys']);

export function traits(sp: SynthParams, cat: string): Traits {
  const rec = sp.engine === 'multi', e = sp.engine;
  const bright = rec ? CAT_BRIGHT[cat] ?? 0.5
    : Math.min(1, logn(sp.cutoff, 200, 12000) * 0.75 + sp.envAmt * 0.2 + (e === 'fm' ? Math.min(0.25, sp.fmAmt * 0.06) : 0) + (e === 'phys' ? (sp.phHard ?? 0.5) * 0.25 : 0)
      + (e === 'wt' && (sp.wtTable === 'sync' || sp.wtTable === 'digital') ? 0.15 : 0) + (e === 'sub' && sp.wave === 'sine' ? -0.2 : 0));
  const attack = logn(sp.a, 0.002, 1);
  const decays = STRUCK.has(e) || sp.s < 0.3;
  const sustain = STRUCK.has(e) ? 0.1 : sp.s;
  const length = STRUCK.has(e) ? logn(e === 'phys' ? sp.phDecay ?? 1.5 : sp.d, 0.1, 6) : logn(sp.r + (decays ? sp.d : 0.5), 0.05, 3);
  const register = Math.max(0, Math.min(1, (CAT_REG[cat] ?? 0.5) + sp.octave * 0.2));
  const motion = Math.min(1, (sp.mix2 > 0 && e === 'sub' ? lin(sp.detune, 3, 30) * sp.mix2 : 0) + (e === 'wt' ? lin(sp.uni ?? 1, 1, 6) * 0.5 + Math.abs(sp.wtEnv ?? 0) * 0.4 : 0)
    + (e === 'gran' ? 0.4 + (sp.grSpray ?? 0) * 0.3 + lin(sp.grJit ?? 0, 0, 12) * 0.3 : 0) + (e === 'organ' && sp.orgLes ? 0.35 * sp.orgLes : 0) + (e === 'tine' ? (sp.epTrem ?? 0) * 0.7 : 0));
  const acoustic = rec ? 1 : e === 'phys' ? 0.7 : e === 'pluck' || e === 'tine' || e === 'organ' ? 0.5 : 0;
  const perc = (sp.a < 0.01 && decays) || STRUCK.has(e) || cat === 'bell' || cat === 'realMallet' ? 1 : 0;
  return { bright, attack, sustain, length, register, motion, acoustic, perc };
}
export function tagsOf(tr: Traits): SoundTag[] {
  const out: SoundTag[] = [];
  if (tr.bright > 0.62) out.push('bright'); else if (tr.bright < 0.35) out.push('dark');
  if (tr.attack > 0.45) out.push('soft');
  if (tr.perc) out.push('percussive');
  if (tr.sustain >= 0.6 && !tr.perc) out.push('sustained');
  if (tr.length < 0.3) out.push('short');
  if (tr.register < 0.3) out.push('low'); else if (tr.register > 0.68) out.push('high');
  if (tr.motion > 0.35) out.push('moving');
  out.push(tr.acoustic >= 0.5 ? 'acoustic' : 'synthetic');
  return out;
}
const W: Record<keyof Traits, number> = { bright: 1.2, attack: 1, sustain: 0.8, length: 0.7, register: 1.1, motion: 0.6, acoustic: 0.7, perc: 0.9 };
export function distance(a: Traits, b: Traits): number {
  let d = 0; for (const k of Object.keys(W) as (keyof Traits)[]) d += W[k] * (a[k] - b[k]) ** 2;
  return Math.sqrt(d);
}
const cache = new Map<string, Traits>();
export function presetTraits(id: string): Traits {
  let tr = cache.get(id);
  if (!tr) { const d = PRESETS[id]; tr = traits({ preset: id, ...d.p }, d.cat); cache.set(id, tr); }
  return tr;
}
export const presetTags = (id: string) => tagsOf(presetTraits(id));
/** Sons les plus proches de `id` (lui exclu), avec une ressemblance de 0 à 100 %. Le sampler (sans son) n'est jamais proposé. */
export function similarSounds(id: string, n = 8): { id: string; score: number }[] {
  const me = presetTraits(id), max = Math.sqrt(Object.values(W).reduce((s, w) => s + w, 0));
  return Object.keys(PRESETS).filter(x => x !== id && x !== 'sampler').map(x => ({ id: x, score: Math.round(100 * (1 - distance(me, presetTraits(x)) / max)) }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, n);
}
