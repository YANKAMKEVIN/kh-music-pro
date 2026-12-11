/** Faders VCA dans le mixeur (V39) : une tranche par VCA, et sur chaque piste le choix du VCA qu'elle suit. */
import { engine } from '../audio/engine';
import { t } from '../i18n';
import { S, commit } from '../store';
import type { Track } from '../types';
import { VCA_MAX, addVca, assignVca, commitVca, deleteVca, vcaMembers, type Vca } from '../model/vca';
import { h, pct, resettable } from './dom';

/** Bouton de la barre du mixeur : crée un VCA vide (les pistes le choisissent ensuite dans leur tranche). */
export const vcaAddButton = () => h('button', { class: 'pill', data: { act: 'vcaadd' }, title: t('vca.addTip'), onclick: () => { addVca(S.project); commit(); } }, '＋ ' + t('vca.add'));

/** VCA suivi par une tranche (rien tant que le projet n'a pas de VCA). */
export function vcaSel(tr: Track) {
  const list = S.project.vcas ?? [];
  if (!list.length) return null;
  const sel = h('select', { class: 'mpreset vcasel', 'aria-label': `${t('vca.sel')} – ${tr.name}`, title: t('vca.selTip'), data: { role: 'vca' } },
    h('option', { value: '', selected: !tr.vca }, t('vca.none')), ...list.map(v => h('option', { value: v.id, selected: tr.vca === v.id }, '◆ ' + v.name)));
  sel.onchange = () => { assignVca(S.project, tr, sel.value); commit(); };
  return sel;
}

/** Tranche d'un VCA : nom, fader (0 à 1,25), coupure, nombre de pistes, report dans les faders, suppression. */
export function vcaStrip(v: Vca) {
  const p = S.project, n = vcaMembers(p, v.id).length;
  const name = h('input', { class: 'tname', value: v.name, 'aria-label': t('vca.name'), spellcheck: false });
  name.onchange = () => { v.name = name.value.trim() || v.name; commit(); };
  name.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') name.blur(); };
  const label = `${t('vca.fader')} – ${v.name}`;
  const inp = h('input', { type: 'range', class: 'vert', min: '0', max: String(VCA_MAX), step: '0.01', 'aria-label': label, title: label, data: { role: 'vcavol' } });
  inp.value = String(v.vol);
  const out = h('span', { class: 'val' }, pct(v.vol));
  const apply = (x: number) => { v.vol = x; out.textContent = pct(x); engine.sync(); };
  inp.oninput = () => apply(+inp.value); inp.onchange = () => commit();
  resettable(inp, 1, apply, commit, t('sl.resetTip'));
  const mute = h('button', { class: `mini mute ${v.mute ? 'on' : ''}`, title: t('vca.mute'), 'aria-label': `${t('vca.mute')} – ${v.name}`, 'aria-pressed': String(!!v.mute), data: { act: 'vcamute' }, onclick: () => { if (v.mute) delete v.mute; else v.mute = true; commit(); } }, 'M');
  return h('div', { class: 'strip vca', data: { vca: v.id }, style: `--c:${v.color}` },
    h('div', { class: 'shead' }, h('span', { class: 'sname', 'aria-hidden': 'true' }, '◆'), name,
      h('button', { class: 'mini del', data: { act: 'vcadel' }, title: t('vca.del'), 'aria-label': `${t('vca.del')} – ${v.name}`, onclick: () => { deleteVca(p, v.id); commit(); } }, '✕')),
    h('p', { class: 'tip', data: { role: 'vcacount' } }, t('vca.members', n)),
    h('div', { class: 'fwrap' }, inp), out,
    h('div', { class: 'srow' }, mute,
      h('button', { class: 'mini', data: { act: 'vcacommit' }, title: t('vca.commitTip'), disabled: !n || v.vol === 1, onclick: () => { commitVca(p, v.id); commit(); } }, t('vca.commit'))),
    h('p', { class: 'tip' }, t('vca.tip')));
}
