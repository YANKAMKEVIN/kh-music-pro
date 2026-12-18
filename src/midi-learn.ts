import { STRIP_MAP, StripField, stripSet } from './chain';
import { engine } from './audio/engine';
import { S, emit, findTrack } from './store';
import { stripById } from './model/racks';

// ---------- Assignation des boutons d'un contrôleur (messages CC) ----------
/** cible = « index de piste:paramètre » ou « m:paramètre » pour le général. */
export const RANGES: Record<string, [number, number]> = { vol: [0, 1.25], pan: [-1, 1], filter: [-1, 1], drive: [0, 1], rev: [0, 1], dly: [0, 1], duck: [0, 1], chorus: [0, 1], trem: [0, 1], crush: [0, 1], master: [0, 1.25] };
export const learn = { on: false, target: '', map: {} as Record<string, string>, onChange: () => { } };
try { learn.map = JSON.parse(localStorage.getItem('kh-midimap') || '{}'); } catch { /* stockage désactivé */ }
export const saveMap = () => { try { localStorage.setItem('kh-midimap', JSON.stringify(learn.map)); } catch { /* stockage désactivé */ } };
export function clearMidiMap() { learn.map = {}; learn.target = ''; saveMap(); learn.onChange(); }
export const ccOf = (target: string) => Object.keys(learn.map).find(cc => learn.map[cc] === target);

let ccTimer = 0;
/**
 * Cible d'un réglage quelconque (V28) : `fx:<tranche>:<effet>:<réglage>:<min>:<max>:<pas>` (effet d'une tranche, général compris)
 * ou `syn:<piste>:<réglage>:<min>:<max>:<pas>` (instrument). La plage voyage avec la cible : le bouton marche même fenêtre fermée.
 */
export const fxTarget = (stripId: string, insId: string, k: string, min: number, max: number, step: number) => `fx:${stripId}:${insId}:${k}:${min}:${max}:${step}`;
export const synTarget = (trackId: string, k: string, min: number, max: number, step: number) => `syn:${trackId}:${k}:${min}:${max}:${step}`;
function applyAny(target: string, v: number): boolean {
  const f = target.split(':');
  if (f[0] !== 'fx' && f[0] !== 'syn') return false;
  const [min, max, step] = f.slice(-3).map(Number), raw = min + (max - min) * v, val = step > 0 ? Math.round(raw / step) * step : raw;
  const num = Math.round(Math.max(min, Math.min(max, val)) * 1e6) / 1e6;
  if (f[0] === 'fx') { const ins = stripById(S.project, f[1])?.inserts.find(i => i.id === f[2]); if (!ins) return true; ins.p[f[3]] = num; }
  else { const tr = findTrack(f[1]); if (!tr?.synth) return true; (tr.synth as unknown as Record<string, number>)[f[2]] = num; }
  engine.sync();
  // Les fenêtres (effets) ne sont pas redessinées : le curseur relié suit ici, valeur affichée comprise.
  if (typeof document !== 'undefined') document.querySelectorAll<HTMLInputElement>(`input[data-map="${target.replace(/["\\]/g, '')}"]`).forEach(el => { el.value = String(num); el.dispatchEvent(new Event('input')); });
  clearTimeout(ccTimer); ccTimer = window.setTimeout(emit, 120);
  return true;
}
export function applyCC(target: string, v: number) {
  if (applyAny(target, v)) return;
  const [who, prm] = target.split(':'), [lo, hi] = RANGES[prm] ?? [0, 1], val = Math.round((lo + (hi - lo) * v) * 100) / 100, p = S.project;
  if (who === 'm') { if (prm === 'master') p.master = val; else p.filter = Math.abs(val) < 0.04 ? 0 : val; }
  else {
    const tr = p.tracks[+who]; if (!tr) return;
    const v = (prm === 'pan' || prm === 'filter') && Math.abs(val) < 0.04 ? 0 : val;
    // Tranche en chaîne d'effets : un réglage de tranche pilote l'effet correspondant de la chaîne (rien s'il n'y en a pas).
    if (prm in STRIP_MAP) stripSet(tr, prm as StripField, v); else (tr as unknown as Record<string, number>)[prm] = v;
  }
  engine.sync();
  clearTimeout(ccTimer); ccTimer = window.setTimeout(emit, 120); // l'affichage suit, sans ralentir le geste
}

