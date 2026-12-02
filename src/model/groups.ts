/**
 * Groupes de pistes (V21). Un groupe est un bus marqué `grp` : les pistes (et les autres groupes ou bus) qui y sortent sont
 * ses membres. Un groupe peut sortir dans un autre groupe : les groupes s'imbriquent. Dans l'arrangement et le mixeur, un
 * groupe s'affiche à la place de son premier membre, ses membres en dessous, décalés ; replié (`fold`), ses membres sont cachés.
 * Aucune boucle n'est possible : une tranche ne peut pas sortir dans elle-même ni dans un de ses membres.
 */
import type { Project, Track } from '../types';

export const isGroup = (b: Track | undefined): boolean => !!b?.grp;
const busOf = (p: Project, id: string) => p.buses.find(b => b.id === id);

/** Groupes et bus qui contiennent une tranche, du plus proche au plus lointain (s'arrête sur une boucle, qui ne devrait pas exister). */
export function ancestors(p: Project, id: string): Track[] {
  const out: Track[] = [], seen = new Set([id]);
  let cur = [...p.tracks, ...p.buses].find(t => t.id === id)?.out ?? '';
  while (cur && !seen.has(cur)) { const b = busOf(p, cur); if (!b) break; out.push(b); seen.add(cur); cur = b.out; }
  return out;
}
/** Vrai si `id` est `group` lui-même ou l'un de ses membres, à n'importe quelle profondeur. */
export const inside = (p: Project, id: string, group: string) => id === group || ancestors(p, id).some(b => b.id === group);
/** La tranche `id` peut-elle sortir dans le bus `to` sans créer de boucle ? */
export const canRoute = (p: Project, id: string, to: string) => !to || (!!busOf(p, to) && !inside(p, to, id));
/** Sortie utilisable d'une tranche : un bus existant qui ne crée pas de boucle, sinon le général (''). */
export const validOut = (p: Project, t: Track) => (t.out && t.out !== t.id && busOf(p, t.out) && !ancestors(p, t.out).some(b => b.id === t.id) ? t.out : '');

/** Profondeur d'un bus dans les groupes (0 = sort au général) : sert à créer les tranches parentes avant leurs membres. */
export const busDepth = (p: Project, id: string) => ancestors(p, id).length;

/** Une ligne de l'arrangement (ou du mixeur) : une piste ou un groupe, avec sa profondeur et son groupe direct. */
export interface Row { kind: 'track' | 'group'; t: Track; depth: number; parent: string }
/**
 * Lignes affichées, dans l'ordre : chaque groupe à la place de son premier membre (dans l'ordre des pistes), ses membres
 * en dessous ; un groupe sans piste à la fin. `all` : aussi les membres des groupes repliés.
 */
export function groupRows(p: Project, all = false): Row[] {
  const groups = p.buses.filter(isGroup), gids = new Set(groups.map(g => g.id));
  const kids = new Map<string, Track[]>(), roots: Track[] = [];
  const parentOf = (t: Track) => { const o = validOut(p, t); return gids.has(o) ? o : ''; };
  for (const t of [...p.tracks, ...groups]) { const g = parentOf(t); if (g) (kids.get(g) ?? kids.set(g, []).get(g)!).push(t); else roots.push(t); }
  // Place d'un élément : celle de sa première piste (récursivement) ; un groupe vide après toutes les pistes, dans l'ordre des bus.
  const idx = new Map(p.tracks.map((t, i) => [t.id, i])), memo = new Map<string, number>();
  const key = (t: Track, seen = new Set<string>()): number => {
    if (idx.has(t.id)) return idx.get(t.id)!;
    if (memo.has(t.id)) return memo.get(t.id)!;
    if (seen.has(t.id)) return Infinity;
    seen.add(t.id);
    const k = Math.min(Infinity, ...(kids.get(t.id) ?? []).map(c => key(c, seen)));
    const v = Number.isFinite(k) ? k : p.tracks.length + groups.indexOf(t);
    memo.set(t.id, v); return v;
  };
  const rows: Row[] = [];
  const walk = (list: Track[], depth: number, parent: string) => {
    for (const t of [...list].sort((a, b) => key(a) - key(b) || (gids.has(a.id) ? -1 : 1))) {
      if (gids.has(t.id)) {
        rows.push({ kind: 'group', t, depth, parent });
        if (all || !t.fold) walk(kids.get(t.id) ?? [], depth + 1, t.id);
      } else rows.push({ kind: 'track', t, depth, parent });
    }
  };
  walk(roots, 0, '');
  return rows;
}

/** Un solo est-il actif quelque part (piste ou groupe) ? */
export const anySolo = (p: Project) => p.tracks.some(t => t.solo) || p.buses.some(b => isGroup(b) && b.solo);
/** Une piste passe-t-elle le solo ? Elle est en solo, ou l'un de ses groupes l'est (le solo d'un groupe vaut pour tous ses membres). */
export const soloOk = (p: Project, t: Track, solo = anySolo(p)) => !solo || t.solo || ancestors(p, t.id).some(b => isGroup(b) && b.solo);

/** Membres directs d'un groupe (pistes, groupes et bus qui y sortent). */
export const members = (p: Project, g: string) => [...p.tracks, ...p.buses].filter(t => t.out === g);

/** Palette des couleurs de piste (V21) : douze teintes lisibles sur le fond sombre, dans l'ordre du cercle chromatique. */
export const PALETTE = ['#f87171', '#fb923c', '#fbbf24', '#a3e635', '#34d399', '#2dd4bf', '#22d3ee', '#60a5fa', '#818cf8', '#a78bfa', '#e879f9', '#f472b6'] as const;
