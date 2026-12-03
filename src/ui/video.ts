// V29 — Fenêtre de la vidéo : l'image suit la tête de lecture (lecture, arrêt, déplacement), sans son (le son se met sur
// une piste audio avec « Extraire le son »). Fenêtre flottante, déplaçable, de deux tailles.
import { extractVideoAudio, removeVideo, setVideoAt, videoEvents } from '../actions/video';
import { engine } from '../audio/engine';
import { t } from '../i18n';
import { emit, loadVideoBlob, S } from '../store';
import { timeOf } from '../types';
import { h } from './dom';

let panel: HTMLElement | null = null, vid: HTMLVideoElement | null = null, blob: Blob | null = null, url = '', loadedId = '';
let big = false, pos: { x: number; y: number } | null = null;

/** Instant de la vidéo (s) qui correspond au pas `step` du morceau ; négatif ou au-delà de la fin = pas d'image. */
export function videoTimeAt(step: number): number {
  const v = S.project.video; if (!v) return NaN;
  return timeOf(S.project, step) - v.at;
}

async function load(id: string) {
  loadedId = id;
  const b = await loadVideoBlob(id);
  if (loadedId !== id) return;
  setBlob(b ?? null);
}
function setBlob(b: Blob | null) {
  if (url) URL.revokeObjectURL(url);
  blob = b; url = b ? URL.createObjectURL(b) : '';
  if (vid) { if (url) vid.src = url; else vid.removeAttribute('src'); }
  renderVideo();
}
videoEvents.onLoad = b => { loadedId = S.project.video?.id ?? ''; setBlob(b); };

/** Fenêtre à jour avec le projet (appelé à chaque changement). Retirer le champ « départ » encore en saisie déclenche
 *  sa validation, donc un dessin dans le dessin : on le remet à la fin, sinon l'image se retrouve hors de la fenêtre. */
let drawing = false, again = false;
export function renderVideo() {
  if (drawing) { again = true; return; }
  drawing = true;
  try { draw(); } finally { drawing = false; }
  if (again) { again = false; renderVideo(); }
}
function draw() {
  const v = S.project.video;
  if (!v || !S.videoShow) { panel?.remove(); panel = null; vid = null; if (!v && url) { URL.revokeObjectURL(url); url = ''; blob = null; loadedId = ''; } return; }
  if (v.id !== loadedId) { void load(v.id); }
  if (!panel) {
    vid = h('video', { muted: true, playsInline: true, preload: 'auto', 'aria-label': t('vid.label') }) as HTMLVideoElement;
    vid.muted = true; if (url) vid.src = url;
    panel = h('section', { id: 'video', class: 'vidwin', 'aria-label': t('vid.title') });
    document.body.append(panel);
  }
  panel.classList.toggle('big', big);
  if (pos) { panel.style.left = pos.x + 'px'; panel.style.top = pos.y + 'px'; panel.style.right = 'auto'; panel.style.bottom = 'auto'; }
  const at = h('input', { type: 'number', step: '0.1', value: String(v.at), 'aria-label': t('vid.at'), title: t('vid.atTip'), data: { role: 'vidat' } }) as HTMLInputElement;
  at.onchange = () => setVideoAt(+at.value);
  const head = h('header', { class: 'vidhead', title: t('vid.drag') }, h('strong', {}, '🎬 ' + v.name),
    h('button', { class: 'mini', data: { act: 'vidsize' }, title: t('vid.size'), 'aria-label': t('vid.size'), 'aria-pressed': String(big), onclick: () => { big = !big; renderVideo(); } }, big ? '▭' : '▢'),
    h('button', { class: 'mini', data: { act: 'vidhide' }, title: t('vid.hide'), 'aria-label': t('vid.hide'), onclick: () => { S.videoShow = false; emit(); } }, '✕'));
  head.onpointerdown = e => {
    if ((e.target as HTMLElement).closest('button') || !panel) return;
    const r = panel.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    head.setPointerCapture(e.pointerId);
    head.onpointermove = m => { pos = { x: Math.max(0, Math.min(innerWidth - 120, m.clientX - dx)), y: Math.max(0, Math.min(innerHeight - 60, m.clientY - dy)) }; panel!.style.left = pos.x + 'px'; panel!.style.top = pos.y + 'px'; panel!.style.right = 'auto'; panel!.style.bottom = 'auto'; };
    head.onpointerup = () => { head.onpointermove = null; };
  };
  const missing = !blob && loadedId === v.id;
  panel.replaceChildren(head,
    h('div', { class: 'vidbox' }, vid!, missing && h('p', { class: 'tip', role: 'status' }, t('vid.missing'))),
    h('div', { class: 'vidbar' },
      h('label', { class: 'fld' }, t('vid.at'), at, ' s'),
      h('button', { class: 'pill', data: { act: 'vidaudio' }, disabled: !blob, onclick: () => { void extractVideoAudio(blob); } }, '♪ ' + t('vid.extract')),
      h('button', { class: 'pill danger', data: { act: 'vidremove' }, onclick: removeVideo }, t('vid.remove'))));
  syncVideo(engine.currentStep(), engine.playing, true);
}

/** Suit la tête de lecture (appelé à chaque image) : position, lecture et pause, vitesse selon le tempo n'est pas nécessaire. */
export function syncVideo(step: number, playing: boolean, force = false) {
  if (!vid || !S.project.video || !vid.src) return;
  const want = videoTimeAt(step), inside = want >= 0 && want <= S.project.video.dur;
  vid.style.visibility = inside ? 'visible' : 'hidden';
  const run = playing && inside && engine.mode === 'arr';
  if (run) {
    if (vid.paused) { vid.currentTime = want; void vid.play().catch(() => { }); }
    else if (Math.abs(vid.currentTime - want) > 0.08) vid.currentTime = want;   // trop d'écart : on recale
  } else {
    if (!vid.paused) vid.pause();
    if (inside && (force || Math.abs(vid.currentTime - want) > 0.03)) vid.currentTime = want;
  }
}
