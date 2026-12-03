// Racks (V24) : chaînes en parallèle, huit macros et leurs liens, préréglages de rack (usine et personnels).
import { t } from '../i18n';
import { commit } from '../store';
import { FX, Insert, MACRO_KEYS, MAX_CHAINS, RACK_PRESETS, Track, chainStripId, cloneRack, macroTargets, newChain, pruneMacros } from '../types';
import { ask, h, slider, toast } from './dom';

/** Racks enregistrés par l'utilisateur, dans ce navigateur. */
const MINE = 'kh-racks';
export const savedRacks = (): { name: string; rack: Insert }[] => { try { return JSON.parse(localStorage.getItem(MINE) || '[]'); } catch { return []; } };
const pct = (v: number) => Math.round(v * 100) + ' %';
const panFmt = (v: number) => (Math.abs(v) < 0.02 ? 'C' : (v < 0 ? 'G ' : 'D ') + Math.round(Math.abs(v) * 100));

/** Remplace le contenu d'un rack par celui d'un préréglage (l'effet garde son identifiant : automation et modulateurs le suivent). */
export function loadRack(ins: Insert, from: Insert) {
  const x = cloneRack(from);
  ins.chains = x.chains; ins.macros = x.macros; ins.p = { ...x.p };
}
/** Libellé d'un réglage pilotable : chaîne › effet › réglage. */
const targetLabel = (r: Insert, chain: string, insId: string, k: string) => {
  const ch = r.chains?.find(c => c.id === chain), i = ch?.inserts.find(x => x.id === insId);
  const ci = (r.chains ?? []).indexOf(ch!) + 1;
  return `${ch?.name || t('rack.chainN', ci)} › ${i ? t('fxn.' + i.type) : '?'} › ${t('fxp.' + k)}`;
};

export function rackBody(tr: Track, ins: Insert, open: (stripId: string) => void): HTMLElement {
  ins.chains ??= [newChain()]; ins.macros ??= MACRO_KEYS.map(() => ({ name: '', maps: [] }));
  // Préréglages : usine, puis ceux de l'utilisateur ; « Enregistrer » garde ce rack sous un nom.
  const mine = savedRacks();
  const pre = h('select', { data: { role: 'rackpreset' }, 'aria-label': t('rack.preset') }, h('option', { value: '' }, t('rack.preset') + '…'),
    h('optgroup', { label: t('rack.factory') }, ...Object.keys(RACK_PRESETS).map(k => h('option', { value: 'f:' + k }, t('rack.p.' + k)))),
    ...mine.length ? [h('optgroup', { label: t('rack.mine'), data: { role: 'rackmine' } }, ...mine.map((m, i) => h('option', { value: 'm:' + i }, m.name)))] : []);
  pre.onchange = () => {
    const v = pre.value; if (!v) return;
    const src = v.startsWith('f:') ? RACK_PRESETS[v.slice(2)]?.() : mine[+v.slice(2)]?.rack;
    if (!src) return;
    loadRack(ins, src); commit(); toast(t('rack.loaded', pre.selectedOptions[0]?.textContent ?? ''));
  };
  const save = h('button', { class: 'pill', data: { act: 'racksave' }, onclick: async () => {
    const n = (await ask(t('rack.saveAs'), t('fxn.rack')))?.trim();
    if (!n) return;
    const list = savedRacks().filter(x => x.name !== n); list.push({ name: n, rack: cloneRack(ins) });
    try { localStorage.setItem(MINE, JSON.stringify(list)); toast(t('rack.saved', n)); commit(); } catch { toast(t('rack.saveFail'), 'error'); }
  } }, '💾 ' + t('rack.save'));

  // Chaînes.
  const chains = h('div', { class: 'rchains', data: { role: 'chains' } }, ...ins.chains.map((ch, i) => {
    const nm = h('input', { value: ch.name, placeholder: t('rack.chainN', i + 1), data: { role: 'chname' }, 'aria-label': t('rack.chainName', i + 1), spellcheck: false });
    nm.onchange = () => { ch.name = nm.value.trim(); commit(); };
    const n = ch.inserts.length;
    return h('div', { class: 'rchain' + (ch.on ? '' : ' off'), data: { chain: ch.id } },
      h('button', { class: 'mini' + (ch.on ? ' on solo' : ''), data: { act: 'chon' }, 'aria-pressed': String(ch.on), 'aria-label': `${t('rack.chainOn')} – ${ch.name || t('rack.chainN', i + 1)}`, onclick: () => { ch.on = !ch.on; commit(); } }, ch.on ? 'ON' : 'OFF'),
      nm,
      slider(t('mix.volume'), 0, 1.5, 0.01, ch.vol, v => { ch.vol = v; }, pct, 'rvol', false, 1),
      slider(t('mix.pan'), -1, 1, 0.01, ch.pan, v => { ch.pan = Math.abs(v) < 0.03 ? 0 : v; }, panFmt, 'rpan', false, 0),
      h('button', { class: 'pill', data: { act: 'chopen' }, title: t('rack.chainFxTip'), onclick: () => open(chainStripId(tr.id, ins.id, ch.id)) }, `⛓ ${t('rack.chainFx')}${n ? ` (${n})` : ''}`),
      h('button', { class: 'mini', data: { act: 'chdel' }, disabled: ins.chains!.length <= 1, title: t('rack.chainDel'), 'aria-label': `${t('rack.chainDel')} – ${ch.name || t('rack.chainN', i + 1)}`, onclick: () => { ins.chains = ins.chains!.filter(x => x !== ch); pruneMacros(ins); commit(); } }, '✕'));
  }),
  h('button', { class: 'pill', data: { act: 'chadd' }, disabled: ins.chains.length >= MAX_CHAINS, onclick: () => { ins.chains!.push(newChain()); commit(); } }, '＋ ' + t('rack.chainAdd')));

  // Macros : un bouton chacune, son nom, ses liens (réglage, bornes), et « Lier » pour en ajouter.
  const targets = macroTargets(ins);
  const macros = h('div', { class: 'rmacros', data: { role: 'macros' } }, ...ins.macros.map((m, i) => {
    const key = MACRO_KEYS[i], label = m.name || t('fxp.' + key);
    const nm = h('input', { value: m.name, placeholder: t('fxp.' + key), data: { role: 'mname' }, 'aria-label': t('rack.macroName', i + 1), spellcheck: false });
    nm.onchange = () => { m.name = nm.value.trim(); commit(); };
    const link = h('select', { data: { role: 'mlink' }, 'aria-label': t('rack.link', label), disabled: !targets.length },
      h('option', { value: '' }, targets.length ? '＋ ' + t('rack.linkTo') + '…' : t('rack.noTarget')),
      ...targets.map(x => h('option', { value: `${x.chain.id}|${x.ins.id}|${x.k}` }, targetLabel(ins, x.chain.id, x.ins.id, x.k))));
    link.onchange = () => {
      const [chain, iid, k] = link.value.split('|'), tg = targets.find(x => x.chain.id === chain && x.ins.id === iid && x.k === k);
      if (!tg) return;
      const def = FX[tg.ins.type].find(d => d[0] === k)!;
      m.maps.push({ chain, ins: iid, k, min: def[1], max: def[2] }); commit();
    };
    return h('div', { class: 'macro', data: { macro: String(i) } },
      nm, slider(label, 0, 1, 0.01, ins.p[key] ?? 0, v => { ins.p[key] = v; }, pct, 'mval', false, 0),
      ...m.maps.map((x, j) => {
        const num = (role: string, v: number, setv: (n: number) => void) => {
          const inp = h('input', { type: 'number', step: 'any', value: String(+v.toFixed(3)), data: { role }, 'aria-label': `${t(role === 'lmin' ? 'rack.min' : 'rack.max')} – ${targetLabel(ins, x.chain, x.ins, x.k)}` });
          inp.onchange = () => { if (Number.isFinite(+inp.value) && inp.value !== '') { setv(+inp.value); commit(); } };
          return inp;
        };
        return h('div', { class: 'mlinkrow', data: { link: String(j) } },
          h('span', { class: 'mlabel' }, targetLabel(ins, x.chain, x.ins, x.k)),
          num('lmin', x.min, v => { x.min = v; }), '→', num('lmax', x.max, v => { x.max = v; }),
          h('button', { class: 'mini', data: { act: 'lunlink' }, 'aria-label': `${t('rack.unlink')} – ${targetLabel(ins, x.chain, x.ins, x.k)}`, onclick: () => { m.maps.splice(j, 1); commit(); } }, '✕'));
      }),
      link);
  }));
  return h('div', { class: 'fxbody rack' },
    h('div', { class: 'srow' }, h('label', { class: 'fld' }, t('rack.preset'), pre), save),
    h('h4', {}, t('rack.chains')), h('p', { class: 'tip' }, t('rack.chainsTip')), chains,
    h('h4', {}, t('rack.macros')), h('p', { class: 'tip' }, t('rack.macrosTip')), macros);
}
