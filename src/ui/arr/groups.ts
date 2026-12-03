// Arrangement : têtes et lignes des groupes de pistes (V21), menu des groupes, nuancier des couleurs.
import { groupTargets, groupTrack, leaveGroup, moveToGroup, setColor, toggleFold, ungroup } from '../../actions';
import { engine } from '../../audio/engine';
import { t } from '../../i18n';
import { commit, S } from '../../store';
import { PALETTE, Project, Track, ancestors, isGroup } from '../../types';
import { h, resettable } from '../dom';
import { icon } from '../icons';
import { meter } from '../meters';

/** Nuancier : douze couleurs ; pour un groupe, une case « aussi ses membres ». `done` referme le menu qui le contient. */
export function swatches(tr: Track, done: () => void) {
  const grp = isGroup(tr);
  const kids = grp ? h('input', { type: 'checkbox', data: { role: 'colorkids' } }) as HTMLInputElement : null;
  return h('div', { class: 'swatches', role: 'group', 'aria-label': `${t('color.title')} – ${tr.name}` },
    h('span', { class: 'swlbl' }, t('color.title')),
    h('div', { class: 'swrow' }, ...PALETTE.map((c, i) => h('button', {
      class: 'sw' + (tr.color === c ? ' on' : ''), style: `--sw:${c}`, data: { color: c }, 'aria-pressed': String(tr.color === c),
      title: t('color.c' + i), 'aria-label': `${t('color.c' + i)} – ${tr.name}`,
      onclick: (e: Event) => { e.stopPropagation(); done(); setColor(tr.id, c, !!kids?.checked); },
    }))),
    kids && h('label', { class: 'swkids' }, kids, ' ' + t('color.kids')));
}

/** Entrées de menu propres aux groupes, pour une piste ou un groupe : grouper, ranger dans un groupe, en sortir. */
export function groupItems(tr: Track, act: (cls: string, txt: string, label: string, fn: () => void, extra?: Record<string, unknown>) => HTMLElement) {
  const inGrp = isGroup(S.project.buses.find(b => b.id === tr.out));
  return [
    act('tgrp', '▤', t('grp.group'), () => groupTrack(tr.id), { data: { act: 'group' } }),
    ...groupTargets(tr.id).map(g => act('tgrpto', '↳', t('grp.moveTo', g.name), () => moveToGroup(tr.id, g.id), { data: { act: 'groupto', group: g.id } })),
    ...(inGrp ? [act('tgrpout', '↰', t('grp.leave'), () => leaveGroup(tr.id), { data: { act: 'groupout' } })] : []),
  ];
}

/** Tête d'un groupe dans l'arrangement : repli, nom, menu ; muet, solo, volume, vumètre. */
export function groupHead(g: Track, depth: number, menuAct: (tmenu: HTMLDetailsElement) => (cls: string, txt: string, label: string, fn: () => void, extra?: Record<string, unknown>) => HTMLElement) {
  const name = h('input', { class: 'tname', value: g.name, title: g.name, 'aria-label': t('grp.name'), spellcheck: false });
  name.onchange = () => { g.name = name.value.trim() || g.name; commit(); };
  name.onkeydown = e => { if (e.key === 'Enter') name.blur(); };
  const tog = (key: 'mute' | 'solo', txt: string) => h('button', {
    class: `mini ${key} ${g[key] ? 'on' : ''}`, title: t(key === 'solo' ? 'grp.solo' : 'mix.mute'), 'aria-label': `${t(key === 'solo' ? 'grp.solo' : 'mix.mute')} – ${g.name}`, 'aria-pressed': String(!!g[key]),
    onclick: (e: Event) => { e.stopPropagation(); g[key] = !g[key]; commit(); },
  }, txt);
  const tmenu = h('details', { class: 'menu tmenu' }), act = menuAct(tmenu);
  tmenu.append(h('summary', { class: 'mini tmore', title: t('grp.menu'), 'aria-label': `${t('grp.menu')} – ${g.name}` }, '⋯'), h('div', { class: 'menu-list' },
    ...groupItems(g, act), h('hr', {}), swatches(g, () => { tmenu.open = false; }), h('hr', {}),
    act('del danger', '✕', t('grp.ungroup'), () => ungroup(g.id), { data: { act: 'ungroup' } })));
  const vol = h('input', { type: 'range', min: '0', max: '1.25', step: '0.01', class: 'tvol', title: t('mix.volume'), 'aria-label': `${t('mix.volume')} – ${g.name}` });
  vol.value = String(g.vol);
  vol.oninput = () => { g.vol = +vol.value; engine.sync(); };
  vol.onchange = () => commit();
  resettable(vol, 1, v => { g.vol = v; engine.sync(); }, commit, t('sl.resetTip'));
  const n = memberCount(S.project, g.id);
  return h('div', { class: 'head ghead' + (g.fold ? ' folded' : ''), data: { id: g.id, group: '1' }, style: `--c:${g.color};--d:${depth}` },
    h('div', { class: 'hrow' },
      h('button', { class: 'mini gfold', data: { act: 'gfold' }, 'aria-expanded': String(!g.fold), title: t(g.fold ? 'grp.unfold' : 'grp.fold'), 'aria-label': `${t(g.fold ? 'grp.unfold' : 'grp.fold')} – ${g.name}`, onclick: (e: Event) => { e.stopPropagation(); toggleFold(g.id); } }, g.fold ? '▸' : '▾'),
      h('span', { class: 'ticon', title: t('grp.title') }, icon('folder')), name, tmenu),
    h('div', { class: 'hrow' }, tog('mute', 'M'), tog('solo', 'S'), h('span', { class: 'gcount', title: t('grp.count', n) }, String(n)), vol),
    meter(g.id, g.name, 'hmeter'));
}
/** Nombre de pistes d'un groupe, à toute profondeur. */
export const memberCount = (p: Project, id: string) => p.tracks.filter(x => ancestors(p, x.id).some(b => b.id === id)).length;

/** Ligne d'un groupe : le résumé des clips de toutes ses pistes, à leur place, dans la couleur de chaque piste. */
export function groupLane(g: Track) {
  const p = S.project, px = S.px, el = h('div', { class: 'glane', data: { group: g.id } });
  for (const tr of p.tracks) if (ancestors(p, tr.id).some(b => b.id === g.id)) for (const c of tr.clips) el.append(h('i', { class: 'gclip', style: `left:${c.start * px}px;width:${Math.max(2, c.len * px)}px;--c:${tr.color}` }));
  return el;
}
