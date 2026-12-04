import { fxTarget } from '../input';
import { mapSlider } from './learn';
// Fenêtre Effets — effets de studio V22 : saturation et amplis (modèle, égaliseur d'ampli, baffle), réverbération à convolution
// (espace intégré ou réponse impulsionnelle chargée), échos à bande et ping-pong, chorus d'ensemble, flanger.
import { engine } from '../audio/engine';
import { t } from '../i18n';
import { addBuffer, commit } from '../store';
import { FX, Insert, STUDIO_CHOICES, STUDIO_TYPES, Track, fxFromNorm, fxToNorm, isAmpModel, isStudioSwitch, uid } from '../types';
import { h, slider, toast } from './dom';

export const isStudio = (type: string) => STUDIO_TYPES.includes(type);
const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const dB = (v: number) => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB';
const hz = (v: number) => (v >= 1000 ? (v / 1000).toFixed(1) + ' kHz' : Math.round(v) + ' Hz');
/** Valeur affichée d'un réglage. */
export function studioFmt(type: string, k: string, v: number): string {
  // V27 : voix.
  if (type === 'vocoder' && k === 'note') return NOTE_NAMES[((v % 12) + 12) % 12] + (Math.floor(v / 12) - 1);
  if (type === 'vocoder' && (k === 'noise' || k === 'tone')) return Math.round(v * 100) + ' %';
  if (type === 'vocoder' && k === 'react') return Math.round(v) + ' ms';
  if (type === 'voice' && k === 'pitch') return (v > 0 ? '+' : '') + v + ' st';
  if (type === 'voice' && k === 'fine') return (v > 0 ? '+' : '') + v + ' ct';
  if (type === 'voice' && k === 'tone') return v === 0 ? '0' : (v < 0 ? t('vx.dark') : t('vx.bright')) + ' ' + Math.round(Math.abs(v) * 100) + ' %';
  if ((type === 'voice' && k === 'robot')) return Math.round(v * 100) + ' %';
  if (type === 'deess' && k === 'freq') return hz(v);
  if (type === 'deess' && k === 'thr') return v.toFixed(1) + ' dB';
  if (type === 'deess' && k === 'range') return '−' + v.toFixed(1) + ' dB';
  if (k === 'mix' || k === 'depth' || k === 'fb' || k === 'wow' || k === 'age' || k === 'width' || k === 'spread') return Math.round(v * 100) + ' %';
  if (k === 'drive' || k === 'bass' || k === 'mid' || k === 'treble' || k === 'out') return dB(v);
  if (k === 'lowcut' || k === 'highcut' || k === 'tone') return hz(v);
  if (k === 'pre' || k === 'delay') return (v < 10 ? v.toFixed(1) : Math.round(v)) + ' ms';
  if (k === 'time') return v + '/16';
  if (k === 'rate') return v.toFixed(2) + ' Hz';
  if (k === 'decay') return '× ' + v.toFixed(2);
  return v.toFixed(2);
}
function studioSlider(ins: Insert, k: string, stripId = '') {
  const [, min, max, step, def] = FX[ins.type].find(x => x[0] === k)!, log = min > 0 && max / min >= 20, set = (v: number) => { ins.p[k] = v; };
  const label = t('fxp.' + k);
  const sl = log
    ? slider(label, 0, 1, 0.001, fxToNorm(ins.type, k, ins.p[k]), x => set(fxFromNorm(ins.type, k, x)), x => studioFmt(ins.type, k, fxFromNorm(ins.type, k, x)), '', false, fxToNorm(ins.type, k, def))
    : slider(label, min, max, step, ins.p[k], set, v => studioFmt(ins.type, k, v), '', false, def);
  sl.dataset.k = k; return stripId ? mapSlider(sl, fxTarget(stripId, ins.id, k, min, max, step)) : sl;
}
/** Liste à choix (modèle d'ampli, espace de la réverbération). */
function choice(ins: Insert, k: string, names: readonly string[]) {
  const sel = h('select', { 'aria-label': t('fxp.' + k), data: { role: 'studiochoice', k } },
    ...names.map((n, j) => h('option', { value: String(j), selected: Math.round(ins.p[k]) === j }, t(`st.${ins.type}.${n}`))));
  sel.onchange = () => {
    ins.p[k] = +sel.value;
    if (ins.type === 'amp' && k === 'model') ins.p.cab = isAmpModel(names[+sel.value] as never) ? 1 : 0;   // un ampli vient avec son baffle
    if (ins.type === 'convo' && k === 'ir') { delete ins.buf; delete ins.name; }   // choisir un espace intégré remplace le fichier chargé
    engine.sync(); commit();
  };
  return h('label', { class: 'fld' }, t('fxp.' + k), sel);
}
/** Charge une réponse impulsionnelle (fichier audio) dans une réverbération à convolution. */
export async function loadIr(ins: Insert, f: File) {
  try {
    const b = await engine.decode(await f.arrayBuffer());
    if (b.duration > 12) { toast(t('st.irLong'), 'error'); return; }
    const id = 'ir-' + uid(); addBuffer(id, b);
    ins.buf = id; ins.name = f.name.replace(/\.[^.]+$/, ''); engine.sync(); commit(); toast(t('st.irLoaded', ins.name));
  } catch { toast(t('st.irFail'), 'error'); }
}
function irRow(ins: Insert) {
  const file = h('input', { type: 'file', accept: 'audio/*,.wav,.aif,.aiff,.flac,.mp3', hidden: true, data: { role: 'irfile' }, onchange: () => { const f = file.files?.[0]; if (f) loadIr(ins, f); file.value = ''; } }) as HTMLInputElement;
  return h('div', { class: 'srow irrow' },
    h('button', { class: 'pill', data: { act: 'irload' }, title: t('st.irLoadTip'), onclick: () => file.click() }, '📂 ' + t('st.irLoad')),
    ins.buf ? h('span', { class: 'tip', data: { role: 'irname' } }, t('st.irUsed', ins.name ?? '')) : null,
    ins.buf ? h('button', { class: 'mini', data: { act: 'irclear' }, title: t('st.irClear'), 'aria-label': t('st.irClear'), onclick: () => { delete ins.buf; delete ins.name; engine.sync(); commit(); } }, '✕') : null,
    file);
}
/** Corps de la carte d'un effet de studio V22. */
export function studioBody(_tr: Track, ins: Insert): HTMLElement {
  const ch = STUDIO_CHOICES[ins.type] ?? {}, kids: (HTMLElement | null)[] = [];
  for (const [k] of FX[ins.type]) {
    if (ch[k]) kids.push(choice(ins, k, ch[k]));
    else if (isStudioSwitch(ins.type, k)) {
      const on = ins.p[k] >= 0.5;
      kids.push(h('div', { class: 'srow fxsw' }, h('button', { class: 'mini' + (on ? ' on solo' : ''), role: 'switch', 'aria-checked': String(on), data: { k }, 'aria-label': t('fxp.' + k), title: t('fxp.' + k), onclick: () => { ins.p[k] = on ? 0 : 1; engine.sync(); commit(); } }, t('fxp.' + k))));
    } else kids.push(studioSlider(ins, k, _tr.id));
  }
  if (ins.type === 'convo') kids.push(irRow(ins));
  return h('div', { class: 'fxbody studio', data: { studio: ins.type } }, ...kids);
}
