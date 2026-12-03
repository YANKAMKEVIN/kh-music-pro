// V28 — Entrée MIDI d'une piste : canal, zone de touches, armement (plusieurs pistes depuis un clavier), MPE.
import { setMidiIn } from '../actions/midi';
import { t } from '../i18n';
import { mpe, saveMpe } from '../input';
import { findTrack, S } from '../store';
import { h } from './dom';
import { noteName } from './editor/names';

/** Fenêtre « Entrée MIDI » de la piste. */
export function showMidiIn(trackId: string, back?: HTMLElement | null) {
  if (document.getElementById('midiin')) return;
  const tr = findTrack(trackId); if (!tr || tr.type === 'audio') return;
  const dlg = h('dialog', { id: 'midiin', 'aria-labelledby': 'midiin-title' });
  const render = () => {
    const m = tr.midiIn ?? { ch: 0, lo: 0, hi: 127, arm: false };
    const ch = h('select', { 'aria-label': t('mi.channel'), data: { role: 'mich' } },
      h('option', { value: '0', selected: !m.ch }, t('mi.anyCh')), ...Array.from({ length: 16 }, (_, i) => h('option', { value: String(i + 1), selected: m.ch === i + 1 }, t('mi.ch', i + 1))));
    ch.onchange = () => { setMidiIn(tr.id, { ch: +ch.value }); render(); };
    const key = (role: string, label: string, v: number, set: (x: number) => void) => {
      const s = h('select', { 'aria-label': label, data: { role } }, ...Array.from({ length: 128 }, (_, p) => h('option', { value: String(p), selected: p === v }, noteName(p))));
      s.onchange = () => { set(+s.value); render(); }; return h('label', { class: 'fld' }, label, s);
    };
    const arm = h('button', { class: 'pill switch' + (m.arm ? ' on' : ''), role: 'switch', 'aria-checked': String(m.arm), data: { act: 'miarm' }, onclick: () => { setMidiIn(tr.id, { arm: !m.arm }); render(); } }, '● ' + t('mi.arm'));
    const mp = h('button', { class: 'pill switch' + (mpe.on ? ' on' : ''), role: 'switch', 'aria-checked': String(mpe.on), data: { act: 'mpe' }, title: t('mpe.tip'), onclick: () => { mpe.on = !mpe.on; saveMpe(); render(); } }, t('mpe.label'));
    const range = h('select', { 'aria-label': t('mpe.range'), data: { role: 'mperange' }, disabled: !mpe.on }, ...[12, 24, 48, 96].map(v => h('option', { value: String(v), selected: mpe.range === v }, `± ${v}`)));
    range.onchange = () => { mpe.range = +range.value; saveMpe(); };
    const armed = S.project.tracks.filter(x => x.midiIn?.arm).map(x => x.name);
    dlg.replaceChildren(
      h('h2', { id: 'midiin-title' }, t('mi.title', tr.name)),
      h('p', { class: 'tip' }, t('mi.help')),
      h('div', { class: 'mirow' }, arm, h('label', { class: 'fld' }, t('mi.channel'), ch)),
      h('div', { class: 'mirow' }, key('milo', t('mi.lo'), m.lo, x => setMidiIn(tr.id, { lo: x, hi: Math.max(x, m.hi) })), key('mihi', t('mi.hi'), m.hi, x => setMidiIn(tr.id, { hi: x, lo: Math.min(x, m.lo) })),
        h('button', { class: 'pill', data: { act: 'mifull' }, onclick: () => { setMidiIn(tr.id, { lo: 0, hi: 127 }); render(); } }, t('mi.full'))),
      h('p', { class: 'tip', role: 'status', data: { role: 'miarmed' } }, armed.length ? t('mi.armed', armed.join(', ')) : t('mi.noneArmed')),
      h('h3', {}, t('mpe.title')),
      h('div', { class: 'mirow' }, mp, h('label', { class: 'fld' }, t('mpe.range'), range)),
      h('p', { class: 'tip' }, t('mpe.help')),
      h('form', { method: 'dialog', class: 'fxfoot' }, h('button', { class: 'pill accent' }, t('lib.close'))));
  };
  dlg.addEventListener('close', () => { dlg.remove(); (back ?? document.querySelector<HTMLElement>(`.head[data-id="${tr.id}"] .tmore`))?.focus(); });
  document.body.append(dlg); render(); dlg.showModal();
}
