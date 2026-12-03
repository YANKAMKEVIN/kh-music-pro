// Assignation MIDI de n'importe quel réglage (V28) : mixeur, effets de toutes les tranches, instruments.
import { ccOf, clearMidiMap, learn } from '../input';
import { t } from '../i18n';
import { emit } from '../store';
import { h } from './dom';
import { icon } from './icons';

/** Marque un réglage comme assignable à un contrôleur MIDI (et affiche le bouton qui lui est relié). */
export function tagMap<T extends HTMLElement>(el: T, target: string): T {
  el.dataset.map = target;
  const cc = ccOf(target);
  if (cc !== undefined) el.dataset.cc = 'CC ' + cc; else delete el.dataset.cc;
  el.classList.toggle('armed', learn.target === target);
  return el;
}
/** Même chose pour un curseur fait par `slider()` (le curseur est dans l'étiquette). */
export function mapSlider<T extends HTMLElement>(sl: T, target: string): T {
  const inp = sl.querySelector('input'); if (inp) tagMap(inp, target);
  sl.classList.add('mappable');
  const cc = ccOf(target); if (cc !== undefined) sl.dataset.cc = 'CC ' + cc;
  return sl;
}
const sync = () => document.body.classList.toggle('learning', learn.on);
/** Bouton « Assigner MIDI » : même mode partout (mixeur, fenêtre des effets, instrument), avec la consigne et l'effacement. */
export function learnBar() {
  sync();
  return h('span', { class: 'learnbar' },
    h('button', { class: 'pill' + (learn.on ? ' on' : ''), data: { act: 'learn' }, 'aria-pressed': String(learn.on), title: t('learn.tip'), onclick: (e: Event) => {
      learn.on = !learn.on; learn.target = ''; sync();
      // Dans une fenêtre, le bouton et la consigne changent sur place.
      const b = e.currentTarget as HTMLElement; b.classList.toggle('on', learn.on); b.setAttribute('aria-pressed', String(learn.on));
      b.parentElement!.querySelector('[role=status]')!.textContent = learn.on ? t('learn.pick') : '';
      emit();
    } }, icon('knob', 16), ' ' + t('learn.title')),
    h('span', { class: 'tip', role: 'status' }, learn.on ? t(learn.target ? 'learn.move' : 'learn.pick') : ''),
    Object.keys(learn.map).length > 0 && h('button', { class: 'pill', data: { act: 'learnclear' }, onclick: clearMidiMap }, t('learn.clear')));
}
/** En mode assignation, un clic (ou Entrée) sur un réglage le désigne au lieu de le modifier, où qu'il soit. */
export function installLearnPicker() {
  const pick = (e: Event) => {
    if (!learn.on) return false;
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-map]') ?? (e.target as HTMLElement).closest('.mappable')?.querySelector<HTMLElement>('[data-map]');
    if (!el) return false;
    e.preventDefault(); e.stopPropagation(); learn.target = el.dataset.map!;
    // Les fenêtres (effets) ne sont pas redessinées par emit() : le réglage désigné est marqué ici.
    document.querySelectorAll('[data-map].armed').forEach(x => x.classList.remove('armed')); el.classList.add('armed');
    document.querySelectorAll('.learnbar [role=status]').forEach(x => { x.textContent = t('learn.move'); });
    emit();
    return true;
  };
  document.addEventListener('pointerdown', pick, true);
  document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && (e.target as HTMLElement).dataset?.map) pick(e); }, true);
  learn.onChange = () => { sync(); emit(); };
}
