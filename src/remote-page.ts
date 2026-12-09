// V29 — Page de la télécommande (tablette, téléphone, autre fenêtre). V37 : télécommande 2, en quatre onglets
// (Live, Mixeur, Jouer, Repères), avec vumètres, solo, panoramique, volume général, boucle, annuler, tempo −/+ et « Tap »,
// et un clavier et des pads joués au doigt. Reçoit l'état de l'application et lui envoie des ordres, par le réseau
// (version bureau, code à 4 chiffres) ou par BroadcastChannel (autre fenêtre du même navigateur, `?bc=1`).
import './remote.css';
import { t } from './i18n';
import type { RemoteCmd, RemoteState } from './remote';
import { h } from './ui/dom-lite';
import { padGrid, keyLayout, noteName, tapTempo, velocityAt } from './remote-ui';

const root = document.getElementById('rm')!;
const q = new URLSearchParams(location.search);
let send: (c: RemoteCmd) => void = () => { };
let st: RemoteState | null = null, status = t('rm.connecting');

function connect() {
  if (q.has('bc') || typeof WebSocket !== 'function') {
    const bc = new BroadcastChannel('kh-remote');
    bc.onmessage = e => { const d = e.data as { state?: string }; if (d?.state) { st = JSON.parse(d.state); status = ''; draw(); } };
    send = c => bc.postMessage({ cmd: c });
    send({ t: 'hello' });
    setTimeout(() => { if (!st) { status = t('rm.noApp'); draw(); } }, 1500);
    return;
  }
  const pin = q.get('pin') || sessionStorage.getItem('kh-pin') || '';
  if (!/^\d{4}$/.test(pin)) { askPin(); return; }
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?pin=${pin}`);
  ws.onopen = () => { sessionStorage.setItem('kh-pin', pin); status = ''; if (new URLSearchParams(location.search).has('pin')) history.replaceState(null, '', location.pathname); ws.send(JSON.stringify({ t: 'hello' })); };
  ws.onmessage = e => { st = JSON.parse(String(e.data)); draw(); };
  ws.onclose = e => { if (e.code === 4001) { sessionStorage.removeItem('kh-pin'); askPin(t('rm.badPin')); return; } status = t('rm.lost'); st = null; draw(); setTimeout(connect, 2000); };
  send = c => { if (ws.readyState === 1) ws.send(JSON.stringify(c)); };
}
function askPin(err = '') {
  const inp = h('input', { inputmode: 'numeric', pattern: '[0-9]{4}', maxlength: '4', autocomplete: 'off', 'aria-label': t('rm.pin'), data: { role: 'pin' } }) as HTMLInputElement;
  const form = h('form', { class: 'pin' }, h('h1', {}, t('rm.title')), h('label', {}, t('rm.pinAsk'), inp), err && h('p', { class: 'err', role: 'alert' }, err), h('button', { class: 'big' }, t('rm.join')));
  form.onsubmit = e => { e.preventDefault(); if (/^\d{4}$/.test(inp.value)) { q.set('pin', inp.value); connect(); } };
  root.replaceChildren(form); inp.focus();
}

// ---------- Onglets ----------
type Tab = 'live' | 'mix' | 'play' | 'marks';
const TABS: [Tab, string, string][] = [['live', '▦', 'rm.tabLive'], ['mix', '⫼', 'rm.tabMix'], ['play', '♫', 'rm.tabPlay'], ['marks', '⚑', 'rm.tabMarks']];
let tab: Tab = (() => { const v = sessionStorage.getItem('kh-rm-tab'); return TABS.some(x => x[0] === v) ? v as Tab : 'live'; })();
function showTab(v: Tab) {
  tab = v; sessionStorage.setItem('kh-rm-tab', v);
  root.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => { const on = b.dataset.tab === v; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
  root.querySelectorAll<HTMLElement>('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== v; });
}

// ---------- Clavier : octave choisie sur cet appareil ----------
let oct = +(sessionStorage.getItem('kh-rm-oct') ?? 4);
const fingers = new Map<number, number>();   // doigt → note tenue
const releaseAll = () => { for (const m of fingers.values()) send({ t: 'off', m }); fingers.clear(); root.querySelectorAll('.key.down').forEach(k => k.classList.remove('down')); };

const cls = ['', 'clip', 'queued', 'playing'];
let sent = { v: 0, at: -1e9 };   // dernier tempo envoyé
let shape = '';   // pistes, scènes, repères, piste choisie et largeur : tant qu'ils ne changent pas, on met à jour sur place
/** Dessine la télécommande. L'état arrive plusieurs fois par seconde pendant la lecture : les boutons restent les mêmes
 *  (un bouton remplacé entre l'appui et le relâcher du doigt perdrait le geste), seuls leurs états changent. */
function draw() {
  if (!st) { shape = ''; releaseAll(); root.replaceChildren(h('div', { class: 'wait' }, h('div', { class: 'orb', 'aria-hidden': 'true' }), h('h1', {}, t('rm.title')), h('p', { role: 'status' }, status))); return; }
  const s = st, key = JSON.stringify([s.name, s.tracks.map(tr => [tr.name, tr.color, tr.kind]), s.scenes, s.marks, s.sel, s.pads, keyLayout(innerWidth).white]);
  if (key !== shape || !root.querySelector('.faders')) { releaseAll(); build(s); shape = key; root.dataset.shape = key; }
  update(s);
}

function build(s: RemoteState) {
  const b = (act: string, label: string, aria: string, cmd: () => RemoteCmd) => h('button', { class: 'big', data: { act }, 'aria-label': aria, title: aria, onclick: () => send(cmd()) }, label);
  const small = (act: string, label: string, aria: string, fn: () => void) => h('button', { class: 'sq', data: { act }, 'aria-label': aria, title: aria, onclick: fn }, label);
  const tempo = h('input', { type: 'number', min: '20', max: '300', step: '0.1', value: String(s.bpm), 'aria-label': t('rm.tempo'), data: { role: 'tempo' } }) as HTMLInputElement;
  const setTempo = (v: number) => { sent = { v, at: performance.now() }; send({ t: 'tempo', v }); };
  tempo.onchange = () => setTempo(+tempo.value);
  // Appuis rapides sur −/+ : on part du dernier tempo envoyé tant que l'application n'a pas encore répondu.
  const nudge = (d: number) => setTempo(Math.max(20, Math.min(300, Math.round((performance.now() - sent.at < 1500 ? sent.v : st?.bpm ?? s.bpm) + d))));
  const taps: number[] = [];
  const tap = small('tap', t('rm.tap'), t('rm.tapTip'), () => { const v = tapTempo(taps, performance.now()); if (v) setTempo(v); });

  // Live : grille des clips et scènes
  const grid = h('div', { class: 'grid', role: 'grid', 'aria-label': t('rm.grid'), style: `--cols:${s.tracks.length}` },
    h('div', { class: 'row head', role: 'row' }, h('span', {}), ...s.tracks.map(tr => h('span', { class: 'tn', style: `--c:${tr.color}`, role: 'columnheader' }, tr.name))),
    ...s.scenes.map((name, r) => h('div', { class: 'row', role: 'row' },
      h('button', { class: 'scene', data: { scene: String(r) }, 'aria-label': t('rm.scene', name), onclick: () => send({ t: 'scene', i: r }) }, '▶ ' + name),
      ...s.tracks.map((tr, c) => h('button', { class: 'cell', role: 'gridcell', style: `--c:${tr.color}`, data: { c: String(c), r: String(r) }, 'aria-label': `${tr.name} · ${name}`, onclick: () => send({ t: 'cell', c, r }) })))));
  const live = h('section', { class: 'panel', data: { panel: 'live' }, role: 'tabpanel', 'aria-label': t('rm.tabLive') },
    s.scenes.length ? grid : h('p', { class: 'empty' }, t('rm.noScenes')));

  // Mixeur : une tranche par piste (vumètre, volume, muet, solo, panoramique) et le général
  const strip = (i: number | 'm') => {
    const tr = i === 'm' ? null : s.tracks[i], name = tr ? tr.name : t('rm.master'), color = tr ? tr.color : '#e8eefc';
    const f = h('input', { type: 'range', min: '0', max: i === 'm' ? '1.25' : '1.5', step: '0.01', value: String(tr ? tr.vol : s.master), 'aria-label': t('rm.vol', name), data: i === 'm' ? { role: 'mvol' } : { vol: String(i) } }) as HTMLInputElement;
    f.oninput = () => send(i === 'm' ? { t: 'mvol', v: +f.value } : { t: 'vol', i, v: +f.value });
    const meter = h('div', { class: 'meter', 'aria-hidden': 'true', data: { meter: String(i) } }, h('i', {}));
    const kids: (HTMLElement | false)[] = [h('div', { class: 'fwrap' }, meter, f)];
    if (i !== 'm') {
      const pan = h('input', { type: 'range', class: 'pan', min: '-1', max: '1', step: '0.01', value: String(s.tracks[i].pan), 'aria-label': t('rm.pan', name), data: { pan: String(i) } }) as HTMLInputElement;
      pan.oninput = () => send({ t: 'pan', i, v: +pan.value });
      pan.ondblclick = () => { pan.value = '0'; send({ t: 'pan', i, v: 0 }); };
      kids.push(h('div', { class: 'ms' },
        h('button', { class: 'mute', data: { mute: String(i) }, 'aria-label': t('rm.mute', name), title: t('rm.mute', name), onclick: () => send({ t: 'mute', i }) }, 'M'),
        h('button', { class: 'solo', data: { solo: String(i) }, 'aria-label': t('rm.solo', name), title: t('rm.solo', name), onclick: () => send({ t: 'solo', i }) }, 'S')), pan);
    }
    kids.push(h('span', { class: 'sn' }, name));
    return h('div', { class: 'fader' + (i === 'm' ? ' master' : ''), style: `--c:${color}` }, ...kids);
  };
  const mix = h('section', { class: 'panel', data: { panel: 'mix' }, role: 'tabpanel', 'aria-label': t('rm.tabMix') },
    h('div', { class: 'faders' }, ...s.tracks.map((_, i) => strip(i)), strip('m')));

  // Jouer : choix de la piste, puis clavier (instrument) ou pads (batterie)
  const playable = s.tracks.map((tr, i) => ({ tr, i })).filter(x => x.tr.kind === 'synth' || x.tr.kind === 'drums');
  const picker = h('div', { class: 'picker', role: 'radiogroup', 'aria-label': t('rm.pickTrack') }, ...playable.map(({ tr, i }) =>
    h('button', { class: 'chip', role: 'radio', 'aria-checked': String(i === s.sel), style: `--c:${tr.color}`, data: { sel: String(i) }, onclick: () => send({ t: 'sel', i }) }, (tr.kind === 'drums' ? '◼ ' : '♪ ') + tr.name)));
  const cur = s.tracks[s.sel];
  let surface: HTMLElement;
  if (!playable.length) surface = h('p', { class: 'empty' }, t('rm.noPlayable'));
  else if (!cur || (cur.kind !== 'synth' && cur.kind !== 'drums')) surface = h('p', { class: 'empty' }, t('rm.pickHint'));
  else if (cur.kind === 'drums') surface = pads(s.pads, cur.color);
  else surface = keyboard(cur.color);
  const play = h('section', { class: 'panel', data: { panel: 'play' }, role: 'tabpanel', 'aria-label': t('rm.tabPlay') }, picker, surface);

  // Repères : début du morceau et repères de la règle
  const marks = h('section', { class: 'panel', data: { panel: 'marks' }, role: 'tabpanel', 'aria-label': t('rm.tabMarks') },
    h('div', { class: 'marks' },
      h('button', { class: 'mark', data: { act: 'home' }, onclick: () => send({ t: 'home' }) }, '⏮ ' + t('rm.home')),
      ...s.marks.map((m, i) => h('button', { class: 'mark', data: { mark: String(i) }, 'aria-label': t('rm.goMark', m), onclick: () => send({ t: 'mark', i }) }, '⚑ ' + m))),
    !s.marks.length && h('p', { class: 'empty' }, t('rm.noMarks')));

  const tabs = h('nav', { class: 'tabs', role: 'tablist', 'aria-label': t('rm.title') }, ...TABS.map(([v, ic, k]) =>
    h('button', { role: 'tab', data: { tab: v }, onclick: () => showTab(v), onkeydown: (e: KeyboardEvent) => {
      const i = TABS.findIndex(x => x[0] === v), d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (d) { const n = TABS[(i + d + TABS.length) % TABS.length][0]; showTab(n); root.querySelector<HTMLElement>(`[data-tab=${n}]`)?.focus(); }
    } }, h('span', { 'aria-hidden': 'true' }, ic), h('b', {}, t(k)))));

  root.replaceChildren(
    h('header', {},
      h('span', { class: 'dot', 'aria-hidden': 'true' }),
      h('strong', {}, s.name),
      h('div', { class: 'lcd' }, h('span', { class: 'pos', data: { role: 'pos' }, 'aria-label': t('rm.position') }), h('small', {}, t('rm.barBeat'))),
      h('div', { class: 'tempo' },
        small('tdown', '−', t('rm.tempoDown'), () => nudge(-1)),
        h('label', {}, tempo, h('small', {}, 'BPM')),
        small('tup', '+', t('rm.tempoUp'), () => nudge(1)), tap)),
    h('nav', { class: 'transport', 'aria-label': t('rm.transport') },
      b('stop', '■', t('rm.stop'), () => ({ t: 'stop' })), b('play', '▶', t('rm.play'), () => (st?.playing ? { t: 'stop' } : { t: 'play' })),
      b('rec', '●', t('rm.rec'), () => ({ t: 'rec' })), b('loop', '⟲', t('rm.loop'), () => ({ t: 'loop' })), b('metro', '♪', t('rm.metro'), () => ({ t: 'metro' })),
      b('undo', '↶', t('rm.undo'), () => ({ t: 'undo' })), b('redo', '↷', t('rm.redo'), () => ({ t: 'redo' }))),
    live, mix, play, marks, tabs);
  showTab(tab);
}

/** Pads de batterie 4 × 4 (pad 1 en bas à gauche, comme sur une boîte à rythmes) ; plus fort en tapant vers le bas du pad. */
function pads(names: string[], color: string) {
  const el = h('div', { class: 'pads', style: `--c:${color}`, role: 'group', 'aria-label': t('rm.pads') }, ...padGrid().map(r =>
    h('button', { class: 'pad', data: { pad: String(r) }, 'aria-label': names[r] ?? String(r + 1) }, h('b', {}, String(r + 1)), h('span', {}, names[r] ?? ''))));
  el.onpointerdown = e => {
    const p = (e.target as HTMLElement).closest<HTMLElement>('.pad'); if (!p) return;
    e.preventDefault(); const r = +p.dataset.pad!;
    send({ t: 'pad', r, v: velocityAt(p.getBoundingClientRect(), e.clientY) });
    p.classList.remove('hit'); void p.offsetWidth; p.classList.add('hit');
    navigator.vibrate?.(8);
    const up = () => { send({ t: 'padUp', r }); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
  el.onkeydown = e => { const p = (e.target as HTMLElement).closest<HTMLElement>('.pad'); if (p && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); send({ t: 'pad', r: +p.dataset.pad!, v: 0.85 }); } };
  return el;
}

/** Clavier : autant d'octaves que la largeur le permet, touches d'au moins 44 px ; plusieurs doigts, glissando d'une touche à l'autre. */
function keyboard(color: string) {
  const lay = keyLayout(innerWidth), base = 12 * (oct + 1);
  const label = h('span', { class: 'oct', data: { role: 'oct' } }, noteName(base) + ' – ' + noteName(base + lay.span - 1));
  const setOct = (d: number) => { const n = Math.max(0, Math.min(8, oct + d)); if (n === oct) return; releaseAll(); oct = n; sessionStorage.setItem('kh-rm-oct', String(n)); shape = ''; if (st) draw(); };
  const keys = h('div', { class: 'keys', style: `--c:${color};--w:${lay.white}`, role: 'group', 'aria-label': t('rm.keys') }, ...lay.keys.map(k =>
    h('button', { class: 'key ' + (k.black ? 'black' : 'white'), style: `--x:${k.x}`, data: { key: String(base + k.off) }, 'aria-label': noteName(base + k.off), tabindex: '-1' }, k.off % 12 === 0 ? h('span', {}, noteName(base + k.off)) : '')));
  const keyAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>('.key');
  const press = (id: number, el: HTMLElement | null | undefined, y: number) => {
    const prev = fingers.get(id), m = el && keys.contains(el) ? +el.dataset.key! : undefined;
    if (prev === m) return;
    if (prev !== undefined) { send({ t: 'off', m: prev }); fingers.delete(id); if (![...fingers.values()].includes(prev)) keys.querySelector(`[data-key="${prev}"]`)?.classList.remove('down'); }
    if (m !== undefined && el) { fingers.set(id, m); el.classList.add('down'); send({ t: 'on', m, v: velocityAt(el.getBoundingClientRect(), y) }); }
  };
  keys.onpointerdown = e => { e.preventDefault(); const tg = e.target as HTMLElement; if (tg.hasPointerCapture?.(e.pointerId)) tg.releasePointerCapture(e.pointerId); press(e.pointerId, keyAt(e.clientX, e.clientY), e.clientY); };
  keys.onpointermove = e => { if (fingers.has(e.pointerId)) press(e.pointerId, keyAt(e.clientX, e.clientY), e.clientY); };
  const lift = (e: PointerEvent) => press(e.pointerId, null, 0);
  keys.onpointerup = lift; keys.onpointercancel = lift; keys.onpointerleave = lift;
  keys.oncontextmenu = e => e.preventDefault();
  return h('div', { class: 'kbd' },
    h('div', { class: 'octs' }, h('button', { class: 'sq', data: { act: 'octdown' }, 'aria-label': t('rm.octDown'), title: t('rm.octDown'), onclick: () => setOct(-1) }, '◀'), label,
      h('button', { class: 'sq', data: { act: 'octup' }, 'aria-label': t('rm.octUp'), title: t('rm.octUp'), onclick: () => setOct(1) }, '▶')),
    keys, h('p', { class: 'hint' }, t('rm.velHint')));
}

function update(s: RemoteState) {
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel), active = document.activeElement;
  const press = (el: HTMLElement | null, on: boolean) => { if (!el) return; el.classList.toggle('on', on); el.setAttribute('aria-pressed', String(on)); };
  $('[data-role=pos]')!.textContent = s.pos;
  root.classList.toggle('playing', s.playing); root.classList.toggle('recording', s.rec);
  const tempo = $<HTMLInputElement>('[data-role=tempo]')!; if (tempo !== active && tempo.value !== String(s.bpm)) tempo.value = String(s.bpm);
  const play = $('[data-act=play]')!, lb = s.playing ? '❚❚' : '▶'; if (play.textContent !== lb) play.textContent = lb;
  press(play, s.playing); press($('[data-act=rec]'), s.rec); press($('[data-act=metro]'), s.metro); press($('[data-act=loop]'), s.loop);
  ($('[data-act=undo]') as HTMLButtonElement).disabled = !s.undo; ($('[data-act=redo]') as HTMLButtonElement).disabled = !s.redo;
  root.querySelectorAll<HTMLButtonElement>('.cell').forEach(el => {
    const c = +el.dataset.c!, v = s.grid[c]?.[+el.dataset.r!] ?? 0, k = 'cell ' + cls[v];
    if (el.className !== k) el.className = k;
    el.disabled = !v && !s.grid[c]?.some(x => x === 3);
  });
  const anySolo = s.tracks.some(tr => tr.solo);
  s.tracks.forEach((tr, i) => {
    const f = $<HTMLInputElement>(`[data-vol="${i}"]`)!; if (f !== active && f.value !== String(tr.vol)) f.value = String(tr.vol);   // pas sous le doigt
    const pn = $<HTMLInputElement>(`[data-pan="${i}"]`)!; if (pn !== active && pn.value !== String(tr.pan)) pn.value = String(tr.pan);
    press($(`[data-mute="${i}"]`), tr.mute); press($(`[data-solo="${i}"]`), tr.solo);
    $(`[data-meter="${i}"]`)?.style.setProperty('--l', String(tr.lvl));
    $(`[data-meter="${i}"]`)?.parentElement?.parentElement?.classList.toggle('silenced', tr.mute || (anySolo && !tr.solo));
  });
  const mv = $<HTMLInputElement>('[data-role=mvol]')!; if (mv !== active && mv.value !== String(s.master)) mv.value = String(s.master);
  $('[data-meter="m"]')?.style.setProperty('--l', String(s.mlvl));
}

// L'écran reste allumé tant que la télécommande est affichée (si l'appareil le permet).
let lock: { release(): Promise<void> } | null = null;
async function keepAwake() { try { if (document.visibilityState === 'visible' && !lock) { const wl = (navigator as unknown as { wakeLock?: { request(k: 'screen'): Promise<{ release(): Promise<void>; addEventListener(e: string, f: () => void): void }> } }).wakeLock; const l = await wl?.request('screen'); if (l) { lock = l; l.addEventListener('release', () => { lock = null; }); } } } catch { /* refusé : sans conséquence */ } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void keepAwake(); else releaseAll(); });
addEventListener('pointerdown', () => void keepAwake(), { once: true });
addEventListener('blur', releaseAll);
let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = window.setTimeout(() => { if (st && keyLayout(innerWidth).white !== +(root.querySelector<HTMLElement>('.keys')?.style.getPropertyValue('--w') || 0)) draw(); }, 150); });

document.title = t('rm.title') + ' · KH Music Pro';
draw(); connect();
