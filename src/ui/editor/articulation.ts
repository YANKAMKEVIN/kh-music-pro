/** Choix de l'articulation dans le piano roll (V39) : pour les notes choisies, sinon pour les prochaines notes de la piste. */
import { t } from '../../i18n';
import { commit } from '../../store';
import type { Note, Track } from '../../types';
import { artIndex, artKind, artsOf, KS_LOW, setArt } from '../../model/articulations';
import { h } from '../dom';
import { noteName } from './names';

/** Lettre affichée sur une note jouée dans une autre articulation (vide pour le son de la piste). */
export const artMark = (tr: Track, n: Note): string => {
  const i = artIndex(tr.synth, n.art);
  return i ? t('art.' + artKind(artsOf(tr.synth)[i]) + 'L') : '';
};

/**
 * Liste des articulations de l'instrument (rien si l'instrument n'en a qu'une). Avec des notes choisies, elle change leur
 * articulation ; sans sélection, elle choisit celle du clavier et des notes ajoutées. Chaque entrée rappelle sa touche
 * d'interrupteur (do 0, do♯ 0…).
 */
export function artTools(tr: Track, selected: () => Note[]) {
  const fam = artsOf(tr.synth);
  if (fam.length < 2) return null;
  const sel = selected(), cur = sel.length ? (sel.every(n => artIndex(tr.synth, n.art) === artIndex(tr.synth, sel[0].art)) ? artIndex(tr.synth, sel[0].art) : -1) : artIndex(tr.synth, tr.art);
  const s = h('select', { 'aria-label': t('art.label'), title: t('art.tip'), data: { role: 'art' } },
    ...(cur < 0 ? [h('option', { value: '-1', selected: true, disabled: true }, t('art.mixed'))] : []),
    ...fam.map((id, i) => h('option', { value: String(i), selected: cur === i }, `${t('art.' + artKind(id))} · ${noteName(KS_LOW + i)}`)));
  s.onchange = () => {
    const i = +s.value, notes = selected();
    if (notes.length) setArt(notes, i);
    if (i > 0) tr.art = i; else delete tr.art;
    commit();
  };
  return h('label', { class: 'fld' }, t('art.label'), s);
}
