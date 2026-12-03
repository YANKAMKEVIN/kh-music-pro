// V30 — « Alléger le projet » : on coche les pistes d'instrument les plus lourdes, elles sont gelées (rendues en audio)
// toutes en même temps, un rendu par cœur libre de l'ordinateur. La lecture n'a plus à calculer leurs instruments et effets.
import { canFreeze, freezeTracks, unfreezeTrack } from '../actions';
import { renderLanes } from '../audio/pool';
import { t } from '../i18n';
import { S } from '../store';
import type { Track } from '../types';
import { h, toast } from './dom';

/** Coût estimé d'une piste à la lecture : l'instrument, plus ses effets (une réverb ou un plugin comptent davantage). */
export function trackCost(tr: Track): number {
  const fx = (tr.inserts ?? []).filter(i => i.on).reduce((a, i) => a + (i.type === 'reverb' || i.type === 'conv' || i.type === 'au' || !!i.url ? 3 : 1), 0);
  const inst = tr.type === 'drums' ? 1 : tr.synth?.engine === 'au' ? 3 : 2;
  return inst + fx;
}
const weight = (c: number) => (c >= 5 ? 'heavy' : c >= 3 ? 'mid' : 'light');

export function showLighten(back?: HTMLElement | null) {
  if (document.getElementById('lite')) return;
  const dlg = h('dialog', { id: 'lite', 'aria-labelledby': 'lite-title' });
  const picked = new Set<string>();
  for (const tr of S.project.tracks) if (canFreeze(tr) && trackCost(tr) >= 3) picked.add(tr.id);
  let busy = false, status = '';
  const render = () => {
    const list = S.project.tracks.filter(canFreeze), frozen = S.project.tracks.filter(x => x.frozen);
    for (const id of [...picked]) if (!list.some(x => x.id === id)) picked.delete(id);
    const row = (tr: Track) => {
      const c = trackCost(tr), w = weight(c), on = picked.has(tr.id);
      const box = h('input', { type: 'checkbox', checked: on, disabled: busy, data: { role: 'litepick', id: tr.id }, 'aria-label': t('lite.pick', tr.name) }) as HTMLInputElement;
      box.onchange = () => { if (box.checked) picked.add(tr.id); else picked.delete(tr.id); render(); };
      return h('label', { class: 'literow', style: `--c:${tr.color}` }, box, h('span', { class: 'litename' }, tr.name), h('span', { class: 'litew ' + w }, t('lite.' + w)));
    };
    const lanes = Math.min(renderLanes(), Math.max(1, picked.size));
    dlg.replaceChildren(
      h('h2', { id: 'lite-title' }, t('lite.title')),
      h('p', { class: 'tip' }, t('lite.help')),
      list.length ? h('div', { class: 'litelist', role: 'group', 'aria-label': t('lite.list') }, ...list.map(row)) : h('p', { class: 'tip' }, t('lite.none')),
      h('p', { class: 'tip', data: { role: 'litecores' } }, t('lite.cores', navigator.hardwareConcurrency || 2, lanes)),
      h('div', { class: 'mirow' },
        h('button', { class: 'pill accent', data: { act: 'litego' }, disabled: busy || !picked.size, onclick: go }, '❄ ' + t('lite.go', picked.size)),
        frozen.length ? h('button', { class: 'pill', data: { act: 'liteundo' }, disabled: busy, onclick: () => { for (const x of frozen) unfreezeTrack(x.id); status = t('lite.thawed', frozen.length); render(); } }, t('lite.thaw', frozen.length)) : ''),
      h('p', { class: 'tip', role: 'status', 'aria-live': 'polite', data: { role: 'litestate' } }, status),
      h('form', { method: 'dialog', class: 'fxfoot' }, h('button', { class: 'pill accent', disabled: busy }, t('lib.close'))));
  };
  const go = async () => {
    if (busy || !picked.size) return;
    busy = true; status = t('lite.working', 0, picked.size); render();
    try {
      const r = await freezeTracks([...picked], (d, n) => { status = t('lite.working', d, n); const st = dlg.querySelector('[data-role=litestate]'); if (st) st.textContent = status; });
      picked.clear(); status = t('lite.done', r.done, r.lanes);
      toast(status);
    } catch { status = t('frz.fail'); toast(status, 'error'); }
    busy = false; if (dlg.isConnected) render();
  };
  dlg.addEventListener('cancel', e => { if (busy) e.preventDefault(); });
  dlg.addEventListener('close', () => { dlg.remove(); back?.focus(); });
  document.body.append(dlg); render(); dlg.showModal();
}
