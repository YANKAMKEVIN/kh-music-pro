// Modulateurs (V24) : LFO et enveloppes d'une piste, réglés dans la fenêtre des effets de la piste.
import { t } from '../i18n';
import { commit } from '../store';
import { MAX_MODS, MOD_DIVS, MOD_SHAPES, Mod, Track, modTargets, newMod, parseInsKey } from '../types';
import { h, slider } from './dom';

const ms = (v: number) => (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s');
const pct = (v: number) => Math.round(v * 100) + ' %';
const signed = (v: number) => (v > 0 ? '+' : '') + Math.round(v * 100) + ' %';
/** Nom d'un réglage modulable : réglage de la piste, ou effet › réglage. */
export function targetName(tr: Track, key: string): string {
  const k = parseInsKey(key);
  if (key === 'syn:cut' || key === 'syn:pitch') return t(key === 'syn:cut' ? 'mod.tCut' : 'mod.tPitch');
  if (!k) return t('auto.' + key);
  const i = tr.inserts.findIndex(x => x.id === k.id), ins = tr.inserts[i];
  return ins ? `${i + 1}. ${t('fxn.' + ins.type)} › ${ins.type === 'rack' ? (ins.macros?.[+k.k.slice(1) - 1]?.name || t('fxp.' + k.k)) : t('fxp.' + k.k)}` : key;
}
const divName = (d: number) => (d >= 16 ? t(d > 16 ? 'ed.bars' : 'ed.bar', d / 16) : `1/${16 / d}`);

function modRow(tr: Track, m: Mod, i: number): HTMLElement {
  const targets = modTargets(tr);
  const tg = h('select', { data: { role: 'modtarget' }, 'aria-label': t('mod.target') }, ...targets.map(k => h('option', { value: k, selected: k === m.target }, targetName(tr, k))));
  tg.onchange = () => { m.target = tg.value; commit(); };
  const kind = t(m.kind === 'lfo' ? 'mod.lfo' : 'mod.env');
  const body: (HTMLElement | false)[] = m.kind === 'lfo' ? [
    (() => { const s = h('select', { data: { role: 'modshape' }, 'aria-label': t('mod.shape') }, ...MOD_SHAPES.map(x => h('option', { value: x, selected: x === (m.shape ?? 'sine') }, t('mod.s.' + x)))); s.onchange = () => { m.shape = s.value as Mod['shape']; commit(); }; return h('label', { class: 'fld' }, t('mod.shape'), s); })(),
    h('button', { class: 'mini' + (m.sync ? ' on' : ''), data: { act: 'modsync' }, 'aria-pressed': String(!!m.sync), title: t('mod.syncTip'), onclick: () => { m.sync = !m.sync; commit(); } }, '♩ ' + t('mod.sync')),
    m.sync
      ? (() => { const s = h('select', { data: { role: 'moddiv' }, 'aria-label': t('mod.div') }, ...MOD_DIVS.map(d => h('option', { value: String(d), selected: d === (m.div ?? 16) }, divName(d)))); s.onchange = () => { m.div = +s.value; commit(); }; return h('label', { class: 'fld' }, t('mod.div'), s); })()
      : slider(t('mod.rate'), 0.05, 20, 0.05, m.rate ?? 2, v => { m.rate = v; }, v => v.toFixed(2) + ' Hz', 'modrate', false, 2),
  ] : [
    slider(t('syn.a'), 0.001, 2, 0.001, m.a ?? 0.01, v => { m.a = v; }, ms, '', false, 0.01),
    slider(t('syn.d'), 0.01, 3, 0.01, m.d ?? 0.3, v => { m.d = v; }, ms, '', false, 0.3),
    slider(t('syn.s'), 0, 1, 0.01, m.s ?? 0, v => { m.s = v; }, pct, '', false, 0),
    slider(t('syn.r'), 0.01, 3, 0.01, m.r ?? 0.2, v => { m.r = v; }, ms, '', false, 0.2),
  ];
  const on = m.on !== false;
  return h('div', { class: 'modrow' + (on ? '' : ' off'), data: { mod: m.id, kind: m.kind } },
    h('div', { class: 'srow' },
      h('button', { class: 'mini' + (on ? ' on solo' : ''), data: { act: 'modon' }, 'aria-pressed': String(on), 'aria-label': `${t('fx.on')} – ${kind} ${i + 1}`, onclick: () => { m.on = !on; commit(); } }, on ? 'ON' : 'OFF'),
      h('strong', {}, `${m.kind === 'lfo' ? '∿' : '⟋'} ${kind} ${i + 1}`),
      h('label', { class: 'fld' }, t('mod.target'), tg),
      h('button', { class: 'mini', data: { act: 'moddel' }, 'aria-label': `${t('mod.del')} – ${kind} ${i + 1}`, onclick: () => { tr.mods = tr.mods!.filter(x => x !== m); if (!tr.mods.length) delete tr.mods; commit(); } }, '✕')),
    slider(t('mod.amt'), -1, 1, 0.01, m.amt, v => { m.amt = v; }, signed, 'modamt', false, 0.5),
    ...body.filter(Boolean) as HTMLElement[]);
}

/** Section « Modulation » de la fenêtre des effets d'une piste. */
export function modsPanel(tr: Track): HTMLElement {
  const list = tr.mods ?? [], full = list.length >= MAX_MODS, first = modTargets(tr)[0];
  const add = (kind: 'lfo' | 'env') => { (tr.mods ??= []).push(newMod(kind, kind === 'env' ? 'vol' : first)); commit(); };
  return h('section', { class: 'mods', data: { role: 'mods' } },
    h('h3', {}, t('mod.title')),
    h('p', { class: 'tip' }, t('mod.help')),
    ...list.map((m, i) => modRow(tr, m, i)),
    h('div', { class: 'srow' },
      h('button', { class: 'pill', data: { act: 'modlfo' }, disabled: full, onclick: () => add('lfo') }, '∿ ' + t('mod.addLfo')),
      h('button', { class: 'pill', data: { act: 'modenv' }, disabled: full, onclick: () => add('env') }, '⟋ ' + t('mod.addEnv'))));
}
