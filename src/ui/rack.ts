import { fxTarget } from '../input';
import { learnBar, mapSlider } from './learn';
import { icon } from './icons';
import { addAu, addInsert, addWam, convertAllStrips, convertStrip, moveInsert, moveInsertTo, removeInsert, revertStrip, saveWamStates } from '../actions';
import { canRevert } from '../chain';
import { AuInstance, AuParam, auBridge, auFromPos, auList, auLog, auName, auToPos } from '../audio/au';
import { liveWams, wamKey } from '../audio/wam';
import { engine } from '../audio/engine';
import { autoKeysOf } from '../audio/graph';
import { t } from '../i18n';
import { S, commit } from '../store';
import { FX, Insert, MASTER_ID, PRO_TYPES, STRIP_FX, STUDIO_TYPES, VOICE_FX, Track, allStrips, isStripFx, isVirtualStrip, masterStrip, stripById } from '../types';
import { rackBody } from './rack-racks';
import { modsPanel } from './mods';
import { h, slider, toast } from './dom';
import { isPro, proBody, restorePeqFocus, updateRackLive } from './rack-pro';
import { isStudio, studioBody } from './rack-studio';

const dlg = () => document.getElementById('fx') as HTMLDialogElement;
let current = '';
const find = (): Track | undefined => stripById(S.project, current);

const dB = (v: number) => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB';
const fmt = (type: string, key: string, v: number) =>
  key === 'mix' || key === 'depth' || key === 'fb' || key === 'amt' ? Math.round(v * 100) + ' %'
    : key === 'gain' || key === 'low' || key === 'mid' || key === 'high' ? dB(v)
      : key === 'v' ? (Math.abs(v) < 0.02 ? '—' : (v < 0 ? 'LP ' : 'HP ') + Math.round(Math.abs(v) * 100))
        : key === 'thr' ? Math.round(v) + ' dB' : key === 'ratio' ? v + ':1'
      : key === 'freq' ? (v >= 1000 ? (v / 1000).toFixed(1) + ' kHz' : Math.round(v) + ' Hz')
        : key === 'rate' ? v.toFixed(2) + ' Hz' : key === 'size' ? v.toFixed(1) + ' s' : type === 'delay' && key === 'time' ? v + '/16' : v.toFixed(1);

/** Valeur d'un réglage d'Audio Unit, selon son unité (codes Core Audio). */
function auFmt(pr: AuParam, v: number): string {
  const n = (x: number, d = 1) => (Math.abs(x) >= 100 ? Math.round(x).toString() : x.toFixed(d));
  switch (pr.unit) {
    case 2: return v >= 0.5 ? 'ON' : 'OFF';
    case 1: case 11: case 12: return String(Math.round(v));
    case 3: return n(v) + ' %';
    case 4: return n(v, 2) + ' s';
    case 24: return n(v) + ' ms';
    case 8: case 7: return v >= 1000 ? (v / 1000).toFixed(2) + ' kHz' : n(v) + ' Hz';
    case 9: case 20: return n(v) + ' ct';
    case 10: return n(v) + ' st';
    case 13: return (v > 0 ? '+' : '') + n(v) + ' dB';
    case 15: return n(v) + '°';
    case 25: return n(v, 2) + ':1';
    case 22: return n(v) + ' BPM';
    default: return n(v, 2);
  }
}
/** Réglages d'un plugin du Mac : un curseur par réglage, lu dans le plugin une fois chargé. */
function auBody(tr: Track, ins: Insert, body: HTMLElement) {
  if (!auBridge()) { body.append(h('p', { class: 'tip', data: { au: 'unavailable' } }, t('au.unavailable'))); return; }
  const inst = liveWams.get(wamKey(tr.id, ins.id)) as AuInstance | undefined;
  if (!inst) { body.append(h('p', { class: 'tip', data: { wam: 'loading' } }, t('wam.loading'))); return; }
  if (!inst.params.length) { body.append(h('p', { class: 'tip', data: { au: 'noparams' } }, t('au.noParams'))); return; }
  const grid = h('div', { class: 'aupar', data: { au: 'params' } }, ...inst.params.map(pr => {
    const k = String(pr.address), cur = ins.p[k] ?? pr.value;
    // Réglage à choix avec des noms de valeurs : une liste ; marche/arrêt : un interrupteur.
    if (pr.unit === 1 && pr.values?.length) {
      const sel = h('select', { 'aria-label': pr.name, onchange: () => { ins.p[k] = +sel.value; delete ins.preset; engine.sync(); commit(); } },
        ...pr.values.map((name, j) => h('option', { value: String(pr.min + j), selected: Math.round(cur) === pr.min + j }, name)));
      return h('label', { class: 'sl', data: { addr: k, kind: 'list' } }, h('span', { class: 'lb' }, pr.name), sel);
    }
    if (pr.unit === 2) {
      const on = cur >= 0.5;
      const sw = h('button', { class: 'mini' + (on ? ' on solo' : ''), role: 'switch', 'aria-checked': String(on), 'aria-label': pr.name, onclick: () => { ins.p[k] = on ? 0 : 1; delete ins.preset; engine.sync(); commit(); } }, on ? t('au.on') : t('au.off'));
      return h('div', { class: 'sl', data: { addr: k, kind: 'switch' } }, h('span', { class: 'lb' }, pr.name), sw);
    }
    const whole = pr.unit === 1 || pr.unit === 2 || pr.unit === 11 || pr.unit === 12;
    const step = whole ? 1 : (pr.max - pr.min) / 1000 || 0.001, val = ins.p[k] ?? pr.value;
    // Fréquences : curseur logarithmique (la course est en position 0 à 1, la valeur reste en Hz dans le projet).
    const sl = auLog(pr)
      ? slider(pr.name, 0, 1, 0.001, auToPos(pr, val), x => { ins.p[k] = auFromPos(pr, x); delete ins.preset; }, x => auFmt(pr, auFromPos(pr, x)), '', false, auToPos(pr, pr.def))
      : slider(pr.name, pr.min, pr.max, step, val, v => { ins.p[k] = v; delete ins.preset; }, v => auFmt(pr, v), '', false, pr.def);
    sl.dataset.addr = k; sl.dataset.scale = auLog(pr) ? 'log' : 'lin';
    return sl;
  }));
  const reset = h('button', { class: 'pill', data: { act: 'aureset' }, onclick: () => { ins.p = Object.fromEntries(inst.params.map(pr => [String(pr.address), pr.def])); delete ins.preset; commit(); } }, '↺ ' + t('au.reset'));
  // Préréglages d'usine : le plugin les charge, puis ses réglages sont recopiés dans le projet (écoute et export identiques).
  if (inst.presets.length) {
    const sel = h('select', { 'aria-label': t('au.preset'), data: { role: 'aupreset' } }, h('option', { value: '' }, t('au.presetNone')),
      ...inst.presets.map(pr => h('option', { value: String(pr.number), selected: ins.preset === pr.number }, pr.name)));
    sel.onchange = () => {
      const n = Number(sel.value), name = sel.selectedOptions[0]?.textContent ?? '';
      if (sel.value === '') return;
      const vals = inst.preset(n);
      if (!vals) { toast(t('au.presetFail'), 'error'); return; }
      ins.p = Object.fromEntries(vals.map(pr => [String(pr.address), pr.value])); ins.preset = n;
      commit(); toast(t('au.presetSet', name));
    };
    body.append(h('label', { class: 'fld' }, t('au.preset'), sel));
  }
  // Fenêtre graphique du plugin (V17, module natif récent) : la vraie interface du plugin, dans une fenêtre du Mac.
  const br = auBridge();
  if (br?.uiOpen) body.append(h('button', { class: 'pill', data: { act: 'auwindow' }, title: t('au.windowTip'), onclick: () => openAuWindow(tr, ins, inst) }, '🪟 ' + t('au.window')));
  body.append(grid, reset);
}

/**
 * Ouvre la fenêtre du plugin et la suit tant qu'elle est ouverte : distribue les clics et les touches du Mac à la fenêtre
 * (toutes les 30 ms), et relit ses réglages (toutes les 300 ms) pour les recopier dans le projet : ce qu'on règle dans la
 * fenêtre s'enregistre, s'annule et passe à l'export comme un curseur de KH Music Pro. Pendant la lecture d'une
 * automation de ce plugin, les valeurs lues viennent de la courbe : elles ne sont pas recopiées.
 */
const uiFollow = new Map<string, number>();
export function openAuWindow(tr: Track, ins: Insert, inst: AuInstance) {
  const br = auBridge();
  if (!br?.uiOpen) return;
  try { br.uiOpen(inst.auId); } catch { toast(t('au.uiFail'), 'error'); return; }
  const key = tr.id + ':' + ins.id;
  if (uiFollow.has(key)) return;
  let n = 0, pending = 0;
  const timer = window.setInterval(() => {
    if (!br.uiIsOpen?.(inst.auId) || liveWams.get(wamKey(tr.id, ins.id)) !== inst) { clearInterval(timer); uiFollow.delete(key); return; }
    br.uiPump?.();
    if (++n % 10 || (engine.playing && autoKeysOf(tr, ins.id).size)) return;
    let changed = false;
    for (const p of br.params(inst.auId) ?? []) {
      const k = String(p.address), cur = ins.p[k] ?? inst.params.find(q => q.address === p.address)?.value;
      if (cur === undefined || Math.abs(p.value - cur) > 1e-6 * Math.max(1, Math.abs(cur))) { ins.p[k] = p.value; changed = true; }
    }
    if (changed) { delete ins.preset; clearTimeout(pending); pending = window.setTimeout(() => commit(), 300); }
  }, 30);
  uiFollow.set(key, timer);
}

function card(tr: Track, ins: Insert, i: number) {
  const name = ins.type === 'rack' ? '▦ ' + t('fxn.rack') : ins.type === 'wam' ? (ins.name || t('fx.wam')) : ins.type === 'au' ? '🍎 ' + (ins.name || t('au.plugin')) : t('fxn.' + ins.type);
  // Poignée : on fait glisser la carte à sa nouvelle place (à la souris ou au doigt) ; au clavier, ▲ ▼ ou Alt + flèches sur la poignée.
  const grip = h('button', { class: 'mini fxgrip', data: { act: 'fxgrip' }, title: t('fx.drag'), 'aria-label': `${t('fx.drag')} – ${name}` }, '⠿');
  grip.onkeydown = e => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); refocus = ins.id; moveInsert(tr.id, ins.id, e.key === 'ArrowUp' ? -1 : 1); } };
  grip.onpointerdown = e => dragCard(e, tr, ins);
  const btn = (act: string, label: string, tip: string, fn: () => void, off = false) => h('button', { class: 'mini', data: { act }, title: tip, 'aria-label': `${tip} – ${name}`, disabled: off, onclick: fn }, label);
  // Effets de studio (V21) : leur propre présentation (courbe de l'égaliseur, interrupteurs, réductions de gain).
  const body = ins.type === 'rack' ? rackBody(tr, ins, id => showRack(id)) : isPro(ins.type) ? proBody(tr, ins) : isStudio(ins.type) ? studioBody(tr, ins) : h('div', { class: 'fxbody' }, ...(FX[ins.type] ?? []).map(([k, min, max, step, def]) => mapSlider(slider(t('fxp.' + k), min, max, step, ins.p[k], v => { ins.p[k] = v; }, v => fmt(ins.type, k, v), '', false, def), fxTarget(tr.id, ins.id, k, min, max, step))));
  if (ins.type === 'wam') {
    // L'interface du plugin est fournie par le plugin lui-même, dès qu'il est chargé.
    const inst = liveWams.get(wamKey(tr.id, ins.id));
    if (!inst) body.append(h('p', { class: 'tip', data: { wam: 'loading' } }, t('wam.loading')));
    else if (inst.createGui) inst.createGui().then(gui => { gui.dataset.wam = 'gui'; body.append(gui); }, () => body.append(h('p', { class: 'tip' }, t('wam.noGui'))));
    else body.append(h('p', { class: 'tip' }, t('wam.noGui')));
  }
  if (ins.type === 'au') auBody(tr, ins, body);
  return h('div', { class: 'fxcard' + (ins.on ? '' : ' off'), data: { ins: ins.id } },
    h('div', { class: 'fxhead' },
      h('button', { class: 'mini' + (ins.on ? ' on solo' : ''), data: { act: 'fxon' }, 'aria-pressed': String(ins.on), title: t('fx.on'), 'aria-label': `${t('fx.on')} – ${name}`, onclick: () => { ins.on = !ins.on; commit(); } }, ins.on ? 'ON' : 'OFF'),
      grip, h('strong', {}, `${i + 1}. ${name}`),
      btn('fxup', '▲', t('fx.up'), () => moveInsert(tr.id, ins.id, -1), i === 0), btn('fxdown', '▼', t('fx.down'), () => moveInsert(tr.id, ins.id, 1), i === tr.inserts.length - 1),
      btn('fxdel', '✕', t('fx.del'), () => removeInsert(tr.id, ins.id))),
    body);
}

/** Carte à remettre sous le focus après un déplacement au clavier (la fenêtre est redessinée). */
let refocus = '';
/** Glisser-déposer d'une carte : la place visée est celle du milieu de carte le plus proche du pointeur. */
function dragCard(e: PointerEvent, tr: Track, ins: Insert) {
  const card = (e.currentTarget as HTMLElement).closest<HTMLElement>('.fxcard'), list = card?.parentElement;
  if (!card || !list) return;
  e.preventDefault();
  const y0 = e.clientY; let target = tr.inserts.indexOf(ins), moved = false;
  card.classList.add('drag');
  const move = (ev: PointerEvent) => {
    const dy = ev.clientY - y0; if (Math.abs(dy) > 4) moved = true;
    card.style.transform = `translateY(${dy}px)`;
    const mids = [...list.children].filter(c => c !== card).map(c => { const b = c.getBoundingClientRect(); return b.top + b.height / 2; });
    target = mids.filter(m => m < ev.clientY).length;
    list.querySelectorAll('.fxcard').forEach(c => c.classList.remove('dropb', 'dropa'));
    const others = [...list.children].filter(c => c !== card);
    if (others[target]) others[target].classList.add('dropb'); else others[others.length - 1]?.classList.add('dropa');
  };
  const up = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    card.classList.remove('drag'); card.style.transform = '';
    list.querySelectorAll('.fxcard').forEach(c => c.classList.remove('dropb', 'dropa'));
    if (moved) moveInsertTo(tr.id, ins.id, target);
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}

/** Mode de la tranche (fixe ou chaîne) et passage de l'un à l'autre. */
function modeBar(tr: Track) {
  if (tr.strip !== 'chaine') return h('div', { class: 'fxmode', data: { mode: 'fixe' } },
    h('p', { class: 'tip' }, t('fx.help')),
    h('div', { class: 'srow' },
      h('button', { class: 'pill', data: { act: 'chainconv' }, title: t('chain.convTip'), onclick: () => convertStrip(tr.id) }, '⛓ ' + t('chain.conv')),
      h('button', { class: 'pill', data: { act: 'chainall' }, title: t('chain.allTip'), onclick: convertAllStrips }, t('chain.all'))));
  const ok = canRevert(tr);
  return h('div', { class: 'fxmode', data: { mode: 'chaine' } },
    h('p', { class: 'tip' }, t('fx.helpChain')),
    h('div', { class: 'srow' },
      h('button', { class: 'pill', data: { act: 'chainback' }, disabled: !ok, title: t(ok ? 'chain.backTip' : 'chain.cantRevert'), onclick: () => revertStrip(tr.id) }, '↩ ' + t('chain.back')),
      !ok && h('span', { class: 'tip', data: { role: 'chainwhy' } }, t('chain.cantRevert'))));
}

function render() {
  const tr = find(), d = dlg();
  if (!tr) { if (d.open) d.close(); return; }
  // Le contenu est recréé : après une conversion (ou un retour), le focus va sur la commande qui la remplace.
  const was = d.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.act : undefined;
  const macs = auList(), virt = isVirtualStrip(tr.id);
  const add = h('select', { 'aria-label': t('fx.add'), data: { role: 'fxadd' } }, h('option', { value: '' }, '＋ ' + t('fx.add') + '…'),
    ...Object.keys(FX).filter(k => k !== 'wam' && !isStripFx(k) && !isPro(k) && !isStudio(k)).map(k => h('option', { value: k }, t('fxn.' + k))),
    // Effets de studio (V21) : égaliseur 8 bandes, compresseurs, porte, limiteur, utilitaire.
    h('optgroup', { label: t('fx.proGroup'), data: { role: 'profx' } }, ...PRO_TYPES.map(k => h('option', { value: k }, t('fxn.' + k)))),
    // Couleurs et espaces (V22) : saturation et amplis, réverbération à convolution, échos à bande et ping-pong, ensemble, flanger.
    h('optgroup', { label: t('fx.studioGroup'), data: { role: 'studiofx' } }, ...STUDIO_TYPES.filter(k => !VOICE_FX.includes(k)).map(k => h('option', { value: k }, t('fxn.' + k)))),
    // Voix (V27) : vocodeur, transformateur de voix, dé-esseur.
    h('optgroup', { label: t('fx.voiceGroup'), data: { role: 'voicefx' } }, ...VOICE_FX.map(k => h('option', { value: k }, t('fxn.' + k)))),
    // Étages de tranche : un de chaque au plus (ceux déjà présents sont grisés).
    h('optgroup', { label: t('fx.stripGroup'), data: { role: 'stripfx' } }, ...STRIP_FX.map(k => h('option', { value: k, disabled: tr.inserts.some(i => i.type === k) }, t('fxn.' + k)))),
    // Racks (V24) : chaînes en parallèle et macros ; pas de rack dans la chaîne d'un rack.
    !current.startsWith('chain~') && h('optgroup', { label: t('fx.rackGroup'), data: { role: 'rackfx' } }, h('option', { value: 'rack' }, t('fxn.rack'))),
    // Plugins : seulement sur une vraie tranche (pas dans la chaîne d'un pad ou d'un rack).
    !virt && h('optgroup', { label: t('fx.wam') }, h('option', { value: 'wam:wam/kh-tape/index.js' }, 'KH Tape Echo'), h('option', { value: 'wam:?' }, t('wam.url'))),
    // Plugins Audio Unit installés sur le Mac (version bureau macOS seulement).
    ...macs.length && !virt ? [h('optgroup', { label: '🍎 ' + t('au.group'), data: { role: 'aulist' } }, ...macs.map(d => h('option', { value: `au:${d.type}:${d.subtype}:${d.manufacturer}` }, auName(d.name))))] : []);
  add.onchange = () => {
    const v = add.value; add.value = '';
    if (v.startsWith('au:')) { const d = macs.find(x => `au:${x.type}:${x.subtype}:${x.manufacturer}` === v); if (d) addAu(tr.id, v.slice(3), auName(d.name)); }
    else if (v.startsWith('wam:')) addWam(tr.id, v === 'wam:?' ? null : v.slice(4), v === 'wam:?' ? undefined : 'KH Tape Echo'); else if (v) addInsert(tr.id, v);
  };
  // Tranches virtuelles (V24) : chaîne d'un pad ou d'une chaîne de rack ; retour au rack qui la contient.
  const parts = tr.id.split('~'), parent = parts[0] === 'chain' ? parts.slice(1, -2).join('~') : '';
  const owner = parent ? stripById(S.project, parent) : undefined, rackIns = owner?.inserts.find(i => i.id === parts[parts.length - 2]);
  const title = parts[0] === 'pad' ? `${tr.name} › ${t('pad.chain', +parts[2] + 1)}`
    : parts[0] === 'chain' ? `${owner?.id === MASTER_ID ? t('mix.master') : owner?.name ?? ''} › ${t('fxn.rack')} › ${tr.name || t('rack.chainN', (rackIns?.chains ?? []).findIndex(c => c.id === parts[parts.length - 1]) + 1)}`
      : tr.id === MASTER_ID ? t('mix.master') : tr.name;
  const isTrack = S.project.tracks.some(x => x.id === tr.id);
  d.replaceChildren(...[
    h('h2', {}, icon('fx', 22), `${t('fx.title')} — ${title}`),
    parent && h('button', { class: 'pill', data: { act: 'rackback' }, onclick: () => showRack(parent) }, '← ' + t('rack.back')),
    // Chaîne du général (V22) : pas de tranche fixe à convertir, une phrase d'explication à la place.
    virt ? h('p', { class: 'tip', data: { role: 'virtfx' } }, t(parts[0] === 'pad' ? 'pad.chainHelp' : 'rack.chainHelp'))
      : tr.id === MASTER_ID ? h('p', { class: 'tip', data: { role: 'masterfx' } }, t('mfx.help')) : modeBar(tr),
    tr.inserts.length ? h('div', { class: 'fxlist' }, ...tr.inserts.map((ins, i) => card(tr, ins, i))) : h('p', { class: 'tip', data: { empty: '1' } }, t('fx.none')),
    // Modulateurs (V24) : sur les pistes seulement.
    isTrack && modsPanel(tr),
    h('div', { class: 'fxfoot' }, add, learnBar(), h('form', { method: 'dialog' }, h('button', { class: 'pill accent' }, t('lib.close'))))].filter(Boolean) as Node[]);
  const swap: Record<string, string> = { chainconv: 'chainback', chainall: 'chainback', chainback: 'chainconv' };
  if (was && swap[was] && !refocus) {
    const q = (act: string) => d.querySelector<HTMLElement>(`[data-act=${act}]:not(:disabled)`);
    (q(was) ?? q(swap[was]) ?? d.querySelector<HTMLElement>('[data-role=fxadd]'))?.focus();
  }
  if (refocus) { d.querySelector<HTMLElement>(`.fxcard[data-ins="${refocus}"] [data-act=fxgrip]`)?.focus(); refocus = ''; }
  restorePeqFocus();
}

/** Ouvre la chaîne d'effets d'une tranche (piste ou bus). */
export function showRack(trackId: string) {
  if (trackId === MASTER_ID) masterStrip(S.project);   // la chaîne du général se crée à sa première ouverture
  current = trackId; render();
  const d = dlg();
  // L'événement de fermeture arrive en différé : s'il suit une réouverture immédiate, la fenêtre est de nouveau ouverte, on l'ignore.
  d.onclose = () => { if (d.open) return; saveWamStates(); current = ''; };
  if (!d.open) {
    d.showModal();
    // Analyseurs et réductions de gain des effets de studio, à chaque image tant que la fenêtre reste ouverte.
    const loop = () => { if (!d.open) return; updateRackLive(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
}
/** À appeler quand le projet change : met à jour la fenêtre si elle est ouverte. */
export function refreshRack() { if (dlg().open && current) render(); }
engine.mix.onWam = (tid, iid, ok) => {
  const au = allStrips(S.project).find(x => x.id === tid)?.inserts.find(i => i.id === iid)?.type === 'au';
  if (!ok) toast(t(au ? 'au.failed' : 'wam.failed'), 'error');
  refreshRack();
};
