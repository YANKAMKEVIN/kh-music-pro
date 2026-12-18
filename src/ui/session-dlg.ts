// Vue Session (V23) : fenêtres de réglage d'un clip de la grille (lancement, enchaînement) et d'une scène (nom, tempo, signature).
import { copyScene, deleteScene, deleteSlot, duplicateSlot, editScene, newScene, setLaunch, slotToArr } from '../actions';
import { t } from '../i18n';
import { commit, emit, findTrack, S } from '../store';
import { ensureSession, FOLLOW_ACTS, LAUNCH_MODES, SIGS, type FollowAct, type LaunchMode } from '../types';
import { h } from './dom';

const dlg = (id: string) => document.getElementById(id) as HTMLDialogElement;
const close = (_d: HTMLDialogElement) => h('form', { method: 'dialog' }, h('button', { class: 'pill', data: { act: 'close' } }, t('lib.close')));
const pick = (role: string, label: string, opts: [string, string][], val: string, on: (v: string) => void) => {
  const s = h('select', { data: { role }, 'aria-label': label }, ...opts.map(([v, l]) => h('option', { value: v, selected: v === val }, l)));
  s.onchange = () => on(s.value);
  return h('label', { class: 'fld' }, label, s);
};

/** Réglages du clip de la case `i` de la piste : lancement, legato, enchaînements, et actions sur le clip. */
export function openSlot(trackId: string, i: number) {
  const d = dlg('slot'), tr = findTrack(trackId), c = tr?.slots?.[i];
  if (!tr || !c) return;
  const l = c.launch ?? {}, again = () => openSlot(trackId, i);
  const name = h('input', { class: 'cname-in', value: c.name, data: { role: 'sname' }, 'aria-label': t('clip.name'), spellcheck: false });
  name.onchange = () => { c.name = name.value.trim() || c.name; commit(); };
  const acts = FOLLOW_ACTS.map(a => [a, t('ses.f.' + a)] as [string, string]);
  const legato = h('input', { type: 'checkbox', data: { role: 'slegato' }, checked: !!l.legato });
  legato.onchange = () => setLaunch(c, { legato: legato.checked });
  const chance = h('input', { type: 'range', min: '0', max: '100', step: '5', value: String(Math.round((l.chance ?? 1) * 100)), data: { role: 'schance' }, 'aria-label': t('ses.chance') });
  const pct = h('output', { data: { role: 'schancev' } }, `${chance.value} %`);
  chance.oninput = () => { pct.textContent = `${chance.value} %`; };
  chance.onchange = () => setLaunch(c, { chance: +chance.value / 100 });
  const followOn = (l.follow ?? 'none') !== 'none' || (l.follow2 ?? 'none') !== 'none';
  d.replaceChildren(
    h('h2', {}, t('ses.slotTitle', tr.name, i + 1)),
    h('label', { class: 'fld' }, t('clip.name'), name),
    pick('smode', t('ses.mode'), LAUNCH_MODES.map(m => [m, t('ses.m.' + m)]), l.mode ?? 'trigger', v => { setLaunch(c, { mode: v as LaunchMode }); again(); }),
    h('p', { class: 'tip', data: { role: 'smodetip' } }, t('ses.mtip.' + (l.mode ?? 'trigger'))),
    h('label', { class: 'chk' }, legato, ' ' + t('ses.legato')),
    h('fieldset', { class: 'sfollow' },
      h('legend', {}, t('ses.follow')),
      pick('sbars', t('ses.after'), [['0', t('ses.clipLen')], ...[1, 2, 4, 8, 16].map(n => [String(n), t(n > 1 ? 'ed.bars' : 'ed.bar', n)] as [string, string])], String(l.bars ?? 0), v => setLaunch(c, { bars: +v || undefined })),
      pick('sfollow1', t('ses.follow1'), acts, l.follow ?? 'none', v => { setLaunch(c, { follow: v as FollowAct }); again(); }),
      h('label', { class: 'fld' }, t('ses.chance'), h('span', { class: 'rng' }, chance, pct)),
      pick('sfollow2', t('ses.follow2'), acts, l.follow2 ?? 'none', v => { setLaunch(c, { follow2: v as FollowAct }); again(); }),
      h('p', { class: 'tip' }, t(followOn ? 'ses.followOn' : 'ses.followTip'))),
    h('div', { class: 'fxfoot' },
      h('button', { class: 'pill accent', data: { act: 'sedit' }, onclick: () => { S.selTrack = tr.id; S.selClip = c.id; S.tab = 'editor'; d.close(); emit(); } }, '✎ ' + t('ses.edit')),
      h('button', { class: 'pill', data: { act: 's2arr' }, onclick: () => { slotToArr(tr, i); d.close(); } }, '⤓ ' + t('ses.toArrBtn')),
      h('button', { class: 'pill', data: { act: 'sdup' }, onclick: () => { duplicateSlot(tr, i); d.close(); } }, '⧉ ' + t('act.dup')),
      h('button', { class: 'pill danger', data: { act: 'sdel' }, onclick: () => { deleteSlot(tr, i); d.close(); } }, t('act.del')),
      close(d)));
  if (!d.open) d.showModal();
  d.querySelector<HTMLElement>('[data-role=smode]')?.focus();
}

/** Réglages de la scène `i` : nom, tempo, signature ; insérer, dupliquer ou supprimer une scène. */
export function openScene(i: number) {
  const d = dlg('scene'), sc = ensureSession(S.project)[i];
  if (!sc) return;
  const name = h('input', { value: sc.name, data: { role: 'scname' }, 'aria-label': t('ses.sceneName'), placeholder: t('ses.sceneN', i + 1), spellcheck: false });
  name.onchange = () => editScene(i, { name: name.value.trim() });
  const bpm = h('input', { type: 'number', min: '20', max: '300', step: '1', inputmode: 'numeric', value: sc.bpm ? String(sc.bpm) : '', placeholder: t('ses.keep'), data: { role: 'scbpm' }, 'aria-label': t('ses.tempo') });
  bpm.onchange = () => { const v = Math.round(+bpm.value); editScene(i, { bpm: bpm.value && v >= 20 && v <= 300 ? v : undefined }); if (bpm.value && !(v >= 20 && v <= 300)) bpm.value = ''; };
  const sigVal = sc.sig ? `${sc.sig}/${sc.den ?? 4}` : '';
  d.replaceChildren(
    h('h2', {}, t('ses.sceneTitle', i + 1)),
    h('label', { class: 'fld' }, t('ses.sceneName'), name),
    h('label', { class: 'fld' }, t('ses.tempo'), bpm),
    pick('scsig', t('ses.sig'), [['', t('ses.keep')], ...SIGS.map(([n, dd]) => [`${n}/${dd}`, `${n}/${dd}`] as [string, string])], sigVal, v => {
      const [n, dd] = v.split('/').map(Number); editScene(i, n ? { sig: n, den: dd as 4 | 8 } : { sig: undefined, den: undefined });
    }),
    h('p', { class: 'tip' }, t('ses.sceneTip')),
    h('div', { class: 'fxfoot' },
      h('button', { class: 'pill', data: { act: 'scadd' }, onclick: () => { newScene(i + 1); d.close(); } }, '＋ ' + t('ses.addScene')),
      h('button', { class: 'pill', data: { act: 'scdup' }, onclick: () => { copyScene(i); d.close(); } }, '⧉ ' + t('act.dup')),
      h('button', { class: 'pill danger', data: { act: 'scdel' }, disabled: (S.project.scenes?.length ?? 0) <= 1, onclick: () => { deleteScene(i); d.close(); } }, t('act.del')),
      close(d)));
  if (!d.open) d.showModal();
  name.focus();
}
