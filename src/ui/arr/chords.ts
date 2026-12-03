// Piste d'accords (V26) dans l'arrangement : un bloc par accord, sous la règle ; clic = modifier, clic droit = enlever.
import { t } from '../../i18n';
import { S, commit } from '../../store';
import { BAR, chordLabel, chordSpans, setChord } from '../../types';
import { h } from '../dom';
import { showBand } from '../band';

export const chordHead = () => h('div', { class: 'chordhead' },
  h('span', { class: 'clbl' }, t('band.lane')),
  h('button', { class: 'mini', title: t('band.btnTip'), 'aria-label': t('band.btnTip'), data: { act: 'chord-edit' }, onclick: () => showBand() }, '✎'));

export function chordLane(total: number) {
  const px = S.px, lane = h('div', { class: 'chordlane', role: 'group', 'aria-label': t('band.lane'), style: `width:${total * px}px` });
  for (const sp of chordSpans(S.project)) {
    const name = chordLabel(sp.c), bar = Math.floor(sp.s / BAR);
    lane.append(h('button', {
      class: 'chord', style: `left:${sp.s * px}px;width:${Math.max(2, (sp.e - sp.s) * px - 2)}px`,
      title: t('band.chordTip', name, bar + 1), 'aria-label': t('band.chordTip', name, bar + 1), data: { chord: String(sp.s) },
      onclick: () => showBand(bar),
      oncontextmenu: (e: Event) => { e.preventDefault(); setChord(S.project, sp.s, null); if (!S.project.chords?.length) delete S.project.chords; commit(); },
    }, name));
  }
  return lane;
}
