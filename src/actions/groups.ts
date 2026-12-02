// Groupes de pistes (V21) : grouper, imbriquer, sortir d'un groupe, dégrouper, replier ; couleurs des pistes.
import { t } from '../i18n';
import { commit, S } from '../store';
import { ancestors, canRoute, isGroup, members, newBus, Track } from '../types';
import { toast } from '../ui/dom';

const find = (id: string) => [...S.project.tracks, ...S.project.buses].find(x => x.id === id);
/** Nom libre pour un nouveau groupe : « Groupe 1 », « Groupe 2 »… */
function groupName() {
  const p = S.project; let n = p.buses.filter(isGroup).length + 1;
  while (p.buses.some(b => b.name === t('grp.n', n))) n++;
  return t('grp.n', n);
}
/**
 * Met une piste (ou un groupe, ou un bus) dans un nouveau groupe, à sa place : le groupe sort là où elle sortait (un groupe
 * parent l'imbrique), elle sort dans le groupe. Le son ne change pas tant qu'on ne touche pas au groupe. Renvoie le groupe.
 */
export function groupTrack(id: string): Track | undefined {
  const tr = find(id), p = S.project;
  if (!tr) return;
  const g = newBus(p.buses.length + 1);
  g.grp = true; g.name = groupName(); g.color = tr.color; g.vol = 1;
  // Le groupe sort là où sortait la tranche (le général, un bus, ou le groupe qui la contenait : les groupes s'imbriquent).
  g.out = tr.out; p.buses.push(g); tr.out = g.id;
  S.selTrack = p.tracks.includes(tr) ? tr.id : S.selTrack;
  commit(); toast(t('grp.made', tr.name, g.name));
  return g;
}
/** Groupe la piste sélectionnée (Ctrl+G). */
export function groupSelected() {
  if (!S.selTrack) return toast(t('grp.noSel'), 'error');
  groupTrack(S.selTrack);
}
/** Range une tranche dans un groupe existant (refusé s'il ferait une boucle : un groupe dans lui-même ou un de ses membres). */
export function moveToGroup(id: string, group: string) {
  const tr = find(id), p = S.project;
  if (!tr || !isGroup(find(group)) || !canRoute(p, id, group)) return toast(t('grp.loop'), 'error');
  tr.out = group; commit();
}
/** Sort une tranche de son groupe : elle remonte d'un niveau (dans le groupe parent, ou au général). */
export function leaveGroup(id: string) {
  const tr = find(id);
  if (!tr || !isGroup(find(tr.out))) return;
  tr.out = find(tr.out)!.out; commit();
}
/** Dégroupe : les membres sortent là où sortait le groupe, puis le groupe disparaît (Annuler le ramène). */
export function ungroup(id: string) {
  const p = S.project, g = find(id);
  if (!g || !isGroup(g)) return;
  for (const m of members(p, id)) m.out = g.out;
  p.buses = p.buses.filter(b => b.id !== id);
  for (const tr of p.tracks) if (tr.sends) tr.sends = tr.sends.filter(sd => sd.bus !== id);
  commit(); toast(t('grp.ungrouped', g.name));
}
/** Replie ou déplie un groupe (ses membres disparaissent de l'arrangement et du mixeur, le son ne change pas). */
export function toggleFold(id: string) {
  const g = find(id);
  if (!g || !isGroup(g)) return;
  if (g.fold) delete g.fold; else g.fold = true;
  commit();
}
/** Groupes où une tranche peut être rangée (ni elle-même, ni un de ses membres, ni son groupe actuel). */
export const groupTargets = (id: string) => S.project.buses.filter(b => isGroup(b) && b.id !== find(id)?.out && canRoute(S.project, id, b.id));
/** Profondeur d'une tranche dans les groupes (affichage). */
export const groupDepth = (id: string) => ancestors(S.project, id).filter(isGroup).length;
/** Couleur d'une piste ou d'un groupe ; `kids` : aussi tous les membres du groupe, à toute profondeur. */
export function setColor(id: string, color: string, kids = false) {
  const tr = find(id);
  if (!tr) return;
  tr.color = color;
  if (kids) for (const x of [...S.project.tracks, ...S.project.buses]) if (ancestors(S.project, x.id).some(b => b.id === id)) x.color = color;
  commit();
}
