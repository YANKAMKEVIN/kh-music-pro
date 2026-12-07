// V31 — Fenêtre « Versions de la piste » (alternatives) : choisir celle qui joue, en créer une (copie ou vide), renommer, supprimer.
import { deleteAlt, newAlt, renameAlt, switchAlt } from '../actions/alts';
import { t } from '../i18n';
import { findTrack, onChange } from '../store';
import { h } from './dom';

/** Fenêtre ouverte : redessinée à chaque changement du projet (un seul abonnement pour toute la séance). */
let live: (() => void) | null = null, hooked = false;

export function showAlts(trackId: string, back?: HTMLElement | null) {
  if (document.getElementById('alts')) return;
  const dlg = h('dialog', { id: 'alts', 'aria-labelledby': 'alts-title' });
  const render = () => {
    const tr = findTrack(trackId); if (!tr) { dlg.close(); return; }
    const list = tr.alts ?? [];
    const row = (a: { id: string; name: string; clips?: unknown[] }) => {
      const on = a.id === tr.alt, n = on ? tr.clips.length : a.clips?.length ?? 0;
      const name = h('input', { type: 'text', value: a.name, maxLength: 24, 'aria-label': t('alt.rename', a.name), data: { role: 'altname', id: a.id } }) as HTMLInputElement;
      name.onchange = () => renameAlt(trackId, a.id, name.value);
      return h('div', { class: 'altrow' + (on ? ' on' : ''), data: { alt: a.id } },
        h('button', { class: 'pill switch' + (on ? ' on' : ''), role: 'radio', 'aria-checked': String(on), data: { act: 'altplay', id: a.id }, title: t('alt.play'), onclick: () => switchAlt(trackId, a.id) }, on ? '▶ ' + t('alt.playing') : t('alt.play')),
        name, h('span', { class: 'tip' }, t('alt.clips', n)),
        h('button', { class: 'mini danger', data: { act: 'altdel', id: a.id }, title: t('alt.delete'), 'aria-label': t('alt.delete') + ' – ' + a.name, disabled: list.length < 2, onclick: () => deleteAlt(trackId, a.id) }, '✕'));
    };
    dlg.replaceChildren(
      h('h2', { id: 'alts-title' }, t('alt.title', tr.name)),
      h('p', { class: 'tip' }, t('alt.help')),
      list.length ? h('div', { class: 'altlist', role: 'radiogroup', 'aria-label': t('alt.list') }, ...list.map(row)) : h('p', { class: 'tip' }, t('alt.only')),
      h('div', { class: 'mirow' },
        h('button', { class: 'pill accent', data: { act: 'altcopy' }, disabled: !!tr.frozen, onclick: () => newAlt(trackId, 'copy') }, '⧉ ' + t('alt.newCopy')),
        h('button', { class: 'pill', data: { act: 'altempty' }, disabled: !!tr.frozen, onclick: () => newAlt(trackId, 'empty') }, '＋ ' + t('alt.newEmpty'))),
      h('form', { method: 'dialog', class: 'fxfoot' }, h('button', { class: 'pill accent' }, t('lib.close'))));
  };
  // Redessinée à chaque changement (Ctrl+Z compris), en gardant le focus sur le champ en cours.
  if (!hooked) { hooked = true; onChange(() => live?.()); }
  live = () => { const f = document.activeElement as HTMLElement | null, role = f?.dataset.role, id = f?.dataset.id ?? f?.dataset.act; render(); if (role || id) dlg.querySelector<HTMLElement>(role ? `[data-role="${role}"][data-id="${id}"]` : `[data-act="${f!.dataset.act}"]`)?.focus(); };
  dlg.addEventListener('close', () => { live = null; dlg.remove(); back?.focus(); });
  document.body.append(dlg); render(); dlg.showModal();
}
