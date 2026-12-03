// Général (V22) : chaîne d'effets du général, latence compensée affichée, assistant de mastering.
import { engine } from '../audio/engine';
import { MasterResult, runMastering } from '../audio/mastering';
import { t } from '../i18n';
import { S, commit } from '../store';
import { MASTER_ID, masterStrip } from '../types';
import { icon } from './icons';
import { h, toast } from './dom';
import { showRack } from './rack';

const dlg = () => document.getElementById('master') as HTMLDialogElement;
const fdb = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : '—');

/** Commandes de la tranche du général : effets du général (avec leur nombre), assistant, latence compensée. */
export function masterTools(): HTMLElement {
  const n = S.project.mstrip?.inserts.length ?? 0, pdc = engine.mix.pdcMax;
  return h('div', { class: 'mtools2' },
    h('div', { class: 'srow' },
      h('button', { class: 'mini' + (n ? ' on' : ''), data: { act: 'masterfx' }, title: t('mfx.tip'), onclick: () => showRack(MASTER_ID) }, icon('fx', 15), ' ' + t('mfx.btn') + (n ? ` (${n})` : '')),
      h('button', { class: 'mini', data: { act: 'mastering' }, title: t('ma.tip'), onclick: openMastering }, '✨ ' + t('ma.btn'))),
    h('p', { class: 'tip pdc', role: 'status', data: { role: 'pdc' }, title: t('pdc.tip') }, pdc > 0 ? t('pdc.on', (pdc * 1000).toFixed(1)) : t('pdc.off')));
}

let target = -14, last: MasterResult | null = null, busy = false;
/** Fenêtre de l'assistant : cible, écoute, propositions, puis « Appliquer » (annulable). */
export function openMastering() {
  last = null; render(); if (!dlg().open) dlg().showModal();
  dlg().querySelector<HTMLElement>('[data-role=matarget]')?.focus();
}
function render() {
  const d = dlg();
  const sel = h('select', { data: { role: 'matarget' }, 'aria-label': t('ma.target') }, ...[-14, -11, -9, -16].map(v => h('option', { value: String(v), selected: v === target }, t('ma.t' + -v))));
  sel.onchange = () => { target = +sel.value; last = null; render(); };
  const status = h('p', { class: 'tip', role: 'status', data: { role: 'mastatus' } }, busy ? t('ma.busy') : last ? t('ma.done') : t('ma.intro'));
  const run = h('button', { class: 'pill accent', data: { act: 'marun' }, disabled: busy, onclick: async () => {
    busy = true; render();
    try { last = await runMastering(S.project, target, n => { const st = d.querySelector('[data-role=mastatus]'); if (st) st.textContent = t('ma.step' + n); }); }
    catch { toast(t('ma.fail'), 'error'); last = null; }
    busy = false; render(); d.querySelector<HTMLElement>(last ? '[data-act=maapply]' : '[data-act=marun]')?.focus();
  } }, '✨ ' + t('ma.run'));
  const rows = last && h('table', { class: 'matable', data: { role: 'maresult' } },
    h('tr', {}, h('th', {}, ''), h('th', {}, t('ma.before')), h('th', {}, t('ma.after'))),
    h('tr', { data: { row: 'lufs' } }, h('td', {}, t('ma.lufs')), h('td', {}, fdb(last.before.lufs) + ' LUFS'), h('td', {}, fdb(last.after.lufs) + ' LUFS')),
    h('tr', { data: { row: 'peak' } }, h('td', {}, t('ma.peak')), h('td', {}, fdb(last.before.peak) + ' dBFS'), h('td', {}, fdb(last.after.peak) + ' dBFS')));
  const plan = last && h('ul', { class: 'maplan', data: { role: 'maplan' } },
    ...['low', 'lowmid', 'pres', 'air'].map((k, i) => h('li', { data: { eq: k } }, t('ma.eq.' + k) + ' : ' + (last!.plan.eq[i] > 0 ? '+' : '') + last!.plan.eq[i].toFixed(1) + ' dB')),
    h('li', { data: { role: 'maglue' } }, t('ma.glue', last.plan.glueThr.toFixed(1))),
    h('li', { data: { role: 'malim' } }, t('ma.lim', last.plan.drive.toFixed(1))));
  const apply = last && h('button', { class: 'pill accent', data: { act: 'maapply' }, onclick: () => {
    const m = masterStrip(S.project); m.inserts = structuredClone(last!.chain); S.project.target = last!.target;
    commit(); toast(t('ma.applied')); d.close();
  } }, t('ma.apply'));
  d.replaceChildren(...([
    h('h2', {}, '✨ ' + t('ma.title')),
    h('label', { class: 'fld' }, t('ma.target'), sel),
    status, rows, plan,
    last && h('p', { class: 'tip' }, t('ma.replace')),
    h('div', { class: 'fxfoot' }, run, apply, h('form', { method: 'dialog' }, h('button', { class: 'pill' }, t('lib.close'))))].filter(Boolean) as Node[]));
}
