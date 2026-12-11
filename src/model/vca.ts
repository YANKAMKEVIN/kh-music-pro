/**
 * Faders VCA (V39) : un fader qui règle le niveau de plusieurs pistes à la fois, sans que leur son passe par un bus.
 * Chaque piste garde son propre fader (leurs écarts restent les mêmes) ; le VCA multiplie leur niveau et peut les couper
 * toutes d'un coup. Une piste suit au plus un VCA ; les bus et les groupes peuvent aussi en suivre un.
 */
import type { Project, Track } from '../types';

export interface Vca { id: string; name: string; color: string; vol: number; mute?: boolean }
/** Niveau d'un fader VCA : de 0 à 1,25 (1 = 0 dB), comme les faders des pistes. */
export const VCA_MAX = 1.25;
const COLORS = ['#f59e0b', '#a78bfa', '#34d399', '#f472b6', '#60a5fa', '#facc15'];

export const vcaOf = (p: Project, tr: Track): Vca | undefined => (tr.vca ? p.vcas?.find(v => v.id === tr.vca) : undefined);
/** Gain que le VCA de la piste ajoute à son fader (1 sans VCA, 0 si le VCA est coupé). */
export function vcaGain(p: Project, tr: Track): number {
  const v = vcaOf(p, tr);
  return v ? (v.mute ? 0 : Math.max(0, Math.min(VCA_MAX, v.vol))) : 1;
}
/** Pistes, bus et groupes qui suivent un VCA. */
export const vcaMembers = (p: Project, id: string): Track[] => [...p.tracks, ...p.buses].filter(t => t.vca === id);

/** Nouveau VCA (nommé « VCA 1 », « VCA 2 »…) ; les pistes données le suivent aussitôt. */
export function addVca(p: Project, members: Track[] = []): Vca {
  const list = (p.vcas ??= []);
  let n = list.length + 1; while (list.some(v => v.name === `VCA ${n}`)) n++;
  let k = n; while (list.some(v => v.id === 'vca' + k)) k++;
  const v: Vca = { id: 'vca' + k, name: `VCA ${n}`, color: COLORS[(n - 1) % COLORS.length], vol: 1 };
  list.push(v);
  for (const t of members) t.vca = v.id;
  return v;
}
/** Fait suivre un VCA à une piste ('' : plus aucun). */
export function assignVca(p: Project, tr: Track, id: string) {
  if (id && p.vcas?.some(v => v.id === id)) tr.vca = id; else delete tr.vca;
}
/** Supprime un VCA : ses pistes gardent leur fader tel quel (le niveau entendu revient à celui de leur fader). */
export function deleteVca(p: Project, id: string) {
  for (const t of vcaMembers(p, id)) delete t.vca;
  p.vcas = (p.vcas ?? []).filter(v => v.id !== id);
  if (!p.vcas.length) delete p.vcas;
}
/**
 * Reporte le VCA dans les faders de ses pistes, puis le remet à 0 dB : on entend exactement la même chose, mais chaque piste
 * porte désormais son niveau (utile avant de retirer une piste du VCA). Un fader ne dépasse jamais son maximum (1,5).
 */
export function commitVca(p: Project, id: string) {
  const v = p.vcas?.find(x => x.id === id); if (!v) return;
  for (const t of vcaMembers(p, id)) t.vol = Math.min(1.5, Math.round(t.vol * v.vol * 1000) / 1000);
  v.vol = 1;
}
/** Relecture d'un projet enregistré : VCA lisibles, appartenances qui visent un VCA existant. */
export function cleanVcas(p: Project) {
  const raw = (p as { vcas?: unknown }).vcas;
  const ok = (v: unknown): v is Vca => !!v && typeof v === 'object' && typeof (v as Vca).id === 'string' && typeof (v as Vca).name === 'string' && Number.isFinite((v as Vca).vol);
  const list = Array.isArray(raw) ? raw.filter(ok) : [];
  for (const v of list) { v.vol = Math.max(0, Math.min(VCA_MAX, v.vol)); if (typeof v.color !== 'string') v.color = COLORS[0]; if (v.mute !== true) delete v.mute; }
  if (list.length) p.vcas = list; else delete p.vcas;
  // Un projet ancien n'a pas encore de bus (`migrate` les ajoute ensuite) : on ne lit que ce qui existe.
  for (const t of [...p.tracks, ...(p.buses ?? [])]) if (t.vca !== undefined && !list.some(v => v.id === t.vca)) delete t.vca;
}
