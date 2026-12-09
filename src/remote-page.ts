// V29 — Page de la télécommande (tablette, téléphone, autre fenêtre) : transport, scènes, grille de la vue Live, volumes.
// Reçoit l'état de l'application et lui envoie des ordres, par le réseau (version bureau, code à 4 chiffres) ou par
// BroadcastChannel (autre fenêtre du même navigateur, `?bc=1`).
import './remote.css';
import { t } from './i18n';
import type { RemoteCmd, RemoteState } from './remote';
import { h } from './ui/dom-lite';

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
const cls = ['', 'clip', 'queued', 'playing'];
let shape = '';   // pistes et scènes affichées : tant qu'elles ne changent pas, on met à jour sur place
/** Dessine la télécommande. L'état arrive plusieurs fois par seconde pendant la lecture : les boutons restent les mêmes
 *  (un bouton remplacé entre l'appui et le relâcher du doigt perdrait le geste), seuls leurs états changent. */
function draw() {
  if (!st) { shape = ''; root.replaceChildren(h('div', { class: 'wait' }, h('h1', {}, t('rm.title')), h('p', { role: 'status' }, status))); return; }
  const s = st, key = JSON.stringify([s.name, s.tracks.map(tr => [tr.name, tr.color]), s.scenes]);
  if (key !== shape || !root.querySelector('.faders')) { build(s); shape = key; root.dataset.shape = key; }
  update(s);
}
function build(s: RemoteState) {
  const b = (act: string, label: string, cmd: () => RemoteCmd) => h('button', { class: 'big', data: { act }, onclick: () => send(cmd()) }, label);
  const tempo = h('input', { type: 'number', min: '20', max: '300', step: '0.1', value: String(s.bpm), 'aria-label': t('rm.tempo'), data: { role: 'tempo' } }) as HTMLInputElement;
  tempo.onchange = () => send({ t: 'tempo', v: +tempo.value });
  const grid = h('div', { class: 'grid', role: 'grid', 'aria-label': t('rm.grid'), style: `--cols:${s.tracks.length}` },
    h('div', { class: 'row head', role: 'row' }, h('span', {}), ...s.tracks.map(tr => h('span', { class: 'tn', style: `--c:${tr.color}`, role: 'columnheader' }, tr.name))),
    ...s.scenes.map((name, r) => h('div', { class: 'row', role: 'row' },
      h('button', { class: 'scene', data: { scene: String(r) }, 'aria-label': t('rm.scene', name), onclick: () => send({ t: 'scene', i: r }) }, '▶ ' + name),
      ...s.tracks.map((tr, c) => h('button', { class: 'cell', role: 'gridcell', style: `--c:${tr.color}`, data: { c: String(c), r: String(r) }, 'aria-label': `${tr.name} · ${name}`, onclick: () => send({ t: 'cell', c, r }) })))));
  const faders = h('div', { class: 'faders' }, ...s.tracks.map((tr, i) => {
    const f = h('input', { type: 'range', min: '0', max: '1.5', step: '0.01', value: String(tr.vol), 'aria-label': t('rm.vol', tr.name), data: { vol: String(i) } }) as HTMLInputElement;
    f.oninput = () => send({ t: 'vol', i, v: +f.value });
    return h('div', { class: 'fader', style: `--c:${tr.color}` }, f, h('button', { class: 'mute', data: { mute: String(i) }, onclick: () => send({ t: 'mute', i }) }, 'M'), h('span', {}, tr.name));
  }));
  root.replaceChildren(
    h('header', {}, h('strong', {}, s.name), h('span', { class: 'pos', data: { role: 'pos' } }), h('label', { class: 'tempo' }, tempo, ' BPM')),
    h('nav', { class: 'transport' }, b('stop', '■', () => ({ t: 'stop' })), b('play', '▶', () => (st?.playing ? { t: 'stop' } : { t: 'play' })), b('rec', '●', () => ({ t: 'rec' })), b('metro', '♪', () => ({ t: 'metro' }))),
    grid, faders);
}
function update(s: RemoteState) {
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel)!, active = document.activeElement;
  const press = (el: HTMLElement, on: boolean) => { el.classList.toggle('on', on); if (on) el.setAttribute('aria-pressed', 'true'); else el.removeAttribute('aria-pressed'); };
  $('[data-role=pos]').textContent = s.pos;
  const tempo = $<HTMLInputElement>('[data-role=tempo]'); if (tempo !== active && tempo.value !== String(s.bpm)) tempo.value = String(s.bpm);
  const play = $('[data-act=play]'), lb = s.playing ? '❚❚' : '▶'; if (play.textContent !== lb) play.textContent = lb;
  press(play, s.playing); press($('[data-act=rec]'), s.rec); press($('[data-act=metro]'), s.metro);
  root.querySelectorAll<HTMLButtonElement>('.cell').forEach(el => {
    const c = +el.dataset.c!, v = s.grid[c]?.[+el.dataset.r!] ?? 0, k = 'cell ' + cls[v];
    if (el.className !== k) el.className = k;
    el.disabled = !v && !s.grid[c]?.some(x => x === 3);
  });
  s.tracks.forEach((tr, i) => {
    const f = $<HTMLInputElement>(`[data-vol="${i}"]`); if (f !== active && f.value !== String(tr.vol)) f.value = String(tr.vol);   // pas sous le doigt
    const m = $(`[data-mute="${i}"]`); m.classList.toggle('on', tr.mute); m.setAttribute('aria-pressed', String(tr.mute));
  });
}
document.title = t('rm.title') + ' · KH Music Pro';
draw(); connect();
