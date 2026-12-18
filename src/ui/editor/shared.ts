import { consolidate, deleteClip, duplicateClip, setLoopToClip, splitClip } from '../../actions';
import { t } from '../../i18n';
import { commit } from '../../store';
import { BAR, Clip, resOf } from '../../types';
import { icon } from '../icons';
import { h } from '../dom';

// Éléments partagés entre le piano roll (editor.ts) et ses sous-modules : ils vivent ici pour que
// les sous-modules n'aient pas à réimporter editor.ts (cycle d'imports).
/** Doigts posés sur le clavier à l'écran (identifiant de pointeur → note), conservés d'un redessin à l'autre. */
export const okbDown = new Map<number, number>();
/** Largeur d'un pas dans le piano roll : suit le zoom (`S.epx`), relue à chaque dessin. */
export let SW = 28;
export const setSW = (v: number) => { SW = v; };
/** Largeur d'un pas et résolution de la grille affichée, pour placer la tête de lecture. */
export const edGrid = { w: 0, res: 1 };
/** Largeur d'un pas et résolution de la grille de batterie affichée, pour placer la tête de lecture. */
export const setEdGrid = (w: number, res: number) => { edGrid.w = w; edGrid.res = res; };
export function lengthSelect(c: Clip, opts: number[]) {
  const sel = h('select', { 'aria-label': t('ed.length'), title: t('ed.length'), data: { role: 'length' } });
  for (const b of opts) sel.append(h('option', { value: String(b * BAR), selected: c.patLen === b * BAR }, t(b > 1 ? 'ed.bars' : 'ed.bar', b)));
  sel.onchange = () => {
    const n = +sel.value;
    if (c.drums) { const cells = Math.max(1, Math.round(n * resOf(c))); c.drums = c.drums.map(r => Array.from({ length: cells }, (_, i) => r[i] ?? 0)); }
    if (c.notes) c.notes = c.notes.filter(x => x.s < n).map(x => ({ ...x, l: Math.min(x.l, n - x.s) }));
    c.patLen = n; c.offset = 0; if (c.len < n) c.len = n;
    commit();
  };
  return h('label', { class: 'fld' }, t('ed.length'), sel);
}
export function clipTools(c: Clip) {
  const name = h('input', { class: 'cname-in', value: c.name, 'aria-label': t('clip.name'), spellcheck: false });
  name.onchange = () => { c.name = name.value.trim() || c.name; commit(); };
  const b = (key: string, ico: string | Node, fn: () => void, cls = '') => h('button', { class: cls, title: t('tip.' + key), data: { act: key }, onclick: fn }, ico, ' ' + t('act.' + key));
  return h('div', { class: 'tools' }, name, b('dup', '⧉', duplicateClip), b('split', '✂', splitClip), b('loop', '⟲', setLoopToClip), b('consolidate', '▣', () => { void consolidate(); }), b('del', icon('trash', 15), deleteClip, 'danger'));
}
