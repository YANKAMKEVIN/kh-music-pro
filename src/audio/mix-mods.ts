/**
 * Modulateurs (V24), côté son : à chaque pas programmé, les réglages modulés reçoivent une rampe en huit points (un LFO jusqu'à
 * une dizaine de hertz reste lisse au tempo habituel). Les calculs (formes, enveloppes, plages) sont dans model/mods.ts.
 * Un réglage modulé est piloté ici même s'il a aussi une courbe d'automation : la courbe sert alors de valeur de base.
 */
import { Clip, Project, Track, applyMod, autoAt, baseNorm, clipOn, durAt, envAt, fxFromNorm, lfoAt, modValue, modsByTarget, noteAt, parseInsKey, stepDur, timeOf } from '../types';
import { autoKeysOf } from './mix-chains';
import { djFreqs, TrackNodes } from './mix-nodes';

/** Points par pas : la rampe d'un modulateur suit ces points. */
export const MOD_POINTS = 8;
type Live = Map<string, { clipId: string; since: number }>;

/** Clip qui joue sur la piste au pas `s` et position dans ce clip (arrangement, ou vue Session en Live). */
function playing(tr: Track, s: number, live?: Live): { c: Clip; local: number } | null {
  if (live) {
    const a = live.get(tr.id), c = a && clipOn(tr, a.clipId);
    return c && c.len > 0 ? { c, local: (((s - a!.since) % c.len) + c.len) % c.len } : null;
  }
  const c = tr.clips.find(x => s >= x.start && s < x.start + x.len);
  return c ? { c, local: s - c.start } : null;
}
/** Réglages modulés d'une piste (pour que l'automation et la synchronisation les laissent aux modulateurs). */
export const moddedKeys = (tr: Track): Set<string> => new Set(tr.mods?.length ? modsByTarget(tr).keys() : []);

export function applyMods(tracks: Map<string, TrackNodes>, p: Project, s: number, t: number, live?: Live) {
  const d = live ? stepDur(p.bpm) : durAt(p, s), sec0 = live ? s * d : timeOf(p, s), K = MOD_POINTS;
  for (const tr of p.tracks) {
    if (!tr.mods?.length || tr.frozen) continue;
    const n = tracks.get(tr.id), by = modsByTarget(tr);
    if (!n || !by.size) continue;
    // Enveloppes : la note (ou le coup) la plus récente du clip qui joue ; elles se taisent hors des clips.
    const pl = [...by.values()].some(l => l.some(m => m.kind === 'env')) ? playing(tr, s, live) : null;
    const nt = pl ? noteAt(pl.c, pl.local) : null, ns = nt ? s - pl!.local + nt.s : 0;
    const valueAt = (key: string, j: number) => {
      const x = s + j / K, sx = sec0 + j * d / K;
      const outs = by.get(key)!.map(m => ({ m, x: m.kind === 'lfo' ? lfoAt(m, x, sx) : nt ? envAt(m, (x - ns) * d, nt.l * d) : 0 }));
      return modValue(tr, key, applyMod(key, baseNorm(tr, key, x), outs));
    };
    const at = (j: number) => j === 0 ? t : t + j * d / K;
    const write = (prm: AudioParam, v: number, j: number) => { if (j === 0) prm.setValueAtTime(v, t); else prm.linearRampToValueAtTime(v, at(j)); };
    for (let j = 0; j <= K; j++) {
      if (by.has('vol')) write(n.auto.gain, valueAt('vol', j), j);
      if (by.has('pan')) write(n.pan.pan, valueAt('pan', j), j);
      if (by.has('filter')) { const [lp, hp] = djFreqs(valueAt('filter', j)); write(n.lp.frequency, lp, j); write(n.hp.frequency, hp, j); }
      if (n.ctl && by.has('syn:cut')) write(n.ctl.cut.offset, valueAt('syn:cut', j), j);
      if (n.ctl && by.has('syn:pitch')) write(n.ctl.vib.offset, valueAt('syn:pitch', j), j);
    }
    // Effets : un appel par point, avec les réglages modulés et ceux qui suivent leur courbe d'automation.
    const perIns = new Map<string, string[]>();
    for (const key of by.keys()) { const k = parseInsKey(key); if (k) perIns.set(k.id, [...perIns.get(k.id) ?? [], k.k]); }
    for (const [id, keys] of perIns) {
      const ins = tr.inserts.find(i => i.id === id), node = n.ins.get(id);
      if (!ins || !node || !ins.on) continue;
      const curves = [...autoKeysOf(tr, id)].filter(k => !keys.includes(k)), all = new Set([...keys, ...curves]);
      for (let j = 0; j <= K; j++) {
        const pj: Record<string, number> = { ...ins.p };
        for (const k of keys) pj[k] = valueAt(`ins:${id}:${k}`, j);
        for (const k of curves) pj[k] = fxFromNorm(ins.type, k, autoAt(tr.auto![`ins:${id}:${k}`]!, s + j / K));
        node.set({ ...ins, p: pj }, p, (prm, v) => write(prm, v, j), all);
      }
    }
  }
}
