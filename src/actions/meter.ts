// V31 — Changements de signature en cours de morceau : posés au début d'une mesure, ils déplacent les barres de mesure
// qui suivent (règle, grille, métronome, position affichée) sans toucher aux notes, comme dans Logic ou Live.
import { engine } from '../audio/engine';
import { t } from '../i18n';
import { commit, S } from '../store';
import { barIndex, meters, SIGS } from '../types';
import { h, miniDialog, toast } from '../ui/dom';

/** Choix d'une signature (grille de boutons, au clavier et au doigt). Renvoie [num, den], 'remove' ou null. */
export function askSig(title: string, cur: [number, 4 | 8] | null, canRemove: boolean): Promise<[number, 4 | 8] | 'remove' | null> {
  return miniDialog<[number, 4 | 8] | 'remove' | null>(null, (d, done) => {
    d.classList.add('sigask');
    const btns = SIGS.map(([n, den]) => h('button', { type: 'button', class: 'pill sigbtn' + (cur && cur[0] === n && cur[1] === den ? ' on' : ''), 'aria-pressed': String(!!cur && cur[0] === n && cur[1] === den), data: { sig: `${n}/${den}` }, onclick: () => done([n, den]) }, `${n}/${den}`));
    d.append(h('h2', { class: 'asklb' }, title), h('div', { class: 'siggrid', role: 'group', 'aria-label': title }, ...btns),
      h('div', { class: 'sigfoot' },
        canRemove ? h('button', { type: 'button', class: 'pill danger', data: { act: 'sigremove' }, onclick: () => done('remove') }, t('sig.remove')) : '',
        h('button', { type: 'button', class: 'pill', data: { act: 'cancel' }, onclick: () => done(null) }, t('dlg.cancel'))));
    return btns.find(b => b.classList.contains('on')) ?? btns[0];
  });
}
/** Range un changement à la mesure `bar` ; un changement identique à la signature précédente est inutile et retiré. */
function setSigAt(bar: number, v: [number, 4 | 8] | null) {
  const p = S.project;
  let l = (p.sigs ?? []).filter(m => m.bar !== bar);
  if (v) l.push({ bar, sig: v[0], den: v[1] });
  l.sort((a, b) => a.bar - b.bar);
  // Nettoyage : un changement qui redit la signature déjà en vigueur ne sert à rien.
  const keep: typeof l = []; let sig = p.sig || 4, den: 4 | 8 = p.den === 8 ? 8 : 4;
  for (const m of l) { if (m.bar <= 0 || (m.sig === sig && m.den === den)) continue; keep.push(m); sig = m.sig; den = m.den; }
  l = keep;
  if (l.length) p.sigs = l; else delete p.sigs;
}
/** Bouton « Signature + » : change la signature à partir de la mesure où se trouve la tête de lecture. */
export async function addSig() {
  const p = S.project, bar = barIndex(p, Math.max(0, engine.currentStep()) + 1e-6);
  if (bar <= 0) return toast(t('sig.start'));
  const cur = meters(p).filter(m => m.bar <= bar).pop()!;
  const v = await askSig(t('sig.at', bar + 1), [cur.sig, cur.den], false);
  if (!v || v === 'remove') return;
  setSigAt(bar, v); commit(); toast(t('sig.added', `${v[0]}/${v[1]}`, bar + 1));
}
/** Repère de signature dans la règle : changer ou retirer. */
export async function editSig(bar: number) {
  const m = S.project.sigs?.find(x => x.bar === bar); if (!m) return;
  const v = await askSig(t('sig.at', bar + 1), [m.sig, m.den], true);
  if (!v) return;
  setSigAt(bar, v === 'remove' ? null : v); commit();
}
export function removeSig(bar: number) { setSigAt(bar, null); commit(); }
