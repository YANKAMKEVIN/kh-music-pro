// Sampler complet (V24) : forme d'onde, portion lue, mode de jeu, tranches, boucle, lecture à l'envers et warp.
import { audioFiles, loadSample, pickFiles } from '../../actions';
import { engine } from '../../audio/engine';
import { detectSlices, equalSlices, wavePeaks } from '../../audio/slices';
import { t } from '../../i18n';
import { buffers, commit } from '../../store';
import { SmpMode, Track } from '../../types';
import { icon } from '../icons';
import { h, pct, slider, toast } from '../dom';
import { noteName } from './names';

const MODES: SmpMode[] = ['classic', 'oneshot', 'slice'];

export function samplerBox(tr: Track) {
  const sp = tr.synth!;
  const buf = sp.bufferId ? buffers.get(sp.bufferId) : undefined;
  const set = async (f: File) => { const s = await loadSample(f); if (s) { sp.bufferId = s.id; sp.sampleName = s.name; delete sp.slices; sp.smpStart = 0; sp.smpEnd = 1; commit(); engine.previewNote(tr, sp.root); } };
  const root = h('select', { 'aria-label': t('smp.root'), title: t('smp.rootTip'), data: { role: 'smproot' } });
  for (let p = 24; p <= 96; p++) root.append(h('option', { value: String(p), selected: sp.root === p }, noteName(p)));
  root.onchange = () => { sp.root = +root.value; commit(); };
  const top = h('div', { class: 'smp' },
    h('button', { data: { act: 'smpload' }, onclick: () => pickFiles(fs => set(fs[0])) }, icon('folder', 15), ' ' + t('smp.load')),
    h('span', { class: 'sname2' + (sp.bufferId ? '' : ' none') }, sp.sampleName ?? t('smp.none')),
    h('label', { class: 'fld' }, t('smp.root'), root));
  top.ondragover = e => { e.preventDefault(); top.classList.add('over'); };
  top.ondragleave = () => top.classList.remove('over');
  top.ondrop = e => { e.preventDefault(); e.stopPropagation(); top.classList.remove('over'); const f = audioFiles(e.dataTransfer?.files)[0]; if (f) set(f); };
  if (!buf) return top;

  // ----- Forme d'onde : portion lue en clair, tranches en traits ; un appui déplace le repère le plus proche -----
  const cv = h('canvas', { class: 'smpwave', width: '640', height: '80', role: 'img', 'aria-label': t('smp.waveLabel'), data: { role: 'smpwave' } }) as HTMLCanvasElement;
  const x0 = buf.getChannelData(0), peaks = wavePeaks(x0, 320);
  const draw = () => {
    const g = cv.getContext('2d'); if (!g) return;
    const W = cv.width, H = cv.height, a = sp.smpStart ?? 0, b = sp.smpEnd ?? 1;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(0,229,255,0.07)'; g.fillRect(a * W, 0, (b - a) * W, H);
    peaks.forEach(([lo, hi], i) => {
      const f = (i + 0.5) / peaks.length, x = sp.smpRev ? W - (i + 1) * W / peaks.length : i * W / peaks.length;
      g.fillStyle = f >= a && f <= b ? '#38e8ff' : 'rgba(140,160,190,0.35)';
      g.fillRect(x, H / 2 - hi * H / 2, Math.max(1, W / peaks.length - 0.5), Math.max(1, (hi - lo) * H / 2));
    });
    if ((sp.smpMode ?? 'classic') === 'slice') {
      g.fillStyle = '#ffb547';
      for (const s of sp.slices ?? []) if (s >= a && s < b) g.fillRect(s * W, 0, 2, H);
    }
    g.fillStyle = '#7dff9a'; g.fillRect(a * W, 0, 3, H);
    g.fillStyle = '#ff5c8a'; g.fillRect(b * W - 3, 0, 3, H);
  };
  let drag: 'a' | 'b' | null = null;
  const at = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))); };
  const move = (e: PointerEvent) => {
    const f = at(e), a = sp.smpStart ?? 0, b = sp.smpEnd ?? 1;
    if (drag === 'a') sp.smpStart = Math.min(f, b - 0.01); else if (drag === 'b') sp.smpEnd = Math.max(f, a + 0.01);
    syncSliders(); draw(); engine.sync();
  };
  cv.onpointerdown = e => {
    const f = at(e), a = sp.smpStart ?? 0, b = sp.smpEnd ?? 1;
    drag = Math.abs(f - a) <= Math.abs(f - b) ? 'a' : 'b';
    cv.setPointerCapture?.(e.pointerId); move(e);
  };
  cv.onpointermove = e => { if (drag) move(e); };
  cv.onpointerup = cv.onpointercancel = () => { if (drag) { drag = null; commit(); } };

  // ----- Portion lue -----
  const sStart = slider(t('smp.start'), 0, 0.99, 0.001, sp.smpStart ?? 0, v => { sp.smpStart = Math.min(v, (sp.smpEnd ?? 1) - 0.01); draw(); }, pct, 'smpstart', false, 0);
  const sEnd = slider(t('smp.end'), 0.01, 1, 0.001, sp.smpEnd ?? 1, v => { sp.smpEnd = Math.max(v, (sp.smpStart ?? 0) + 0.01); draw(); }, pct, 'smpend', false, 1);
  const syncSliders = () => {
    for (const [lab, v] of [[sStart, sp.smpStart ?? 0], [sEnd, sp.smpEnd ?? 1]] as const) {
      const inp = lab.querySelector('input')!, out = lab.querySelector('.val')!;
      inp.value = String(v); out.textContent = pct(v); inp.setAttribute('aria-valuetext', pct(v));
    }
  };

  // ----- Mode de jeu, boucle, envers -----
  const mode = sp.smpMode ?? 'classic';
  const modeSel = h('select', { 'aria-label': t('smp.mode'), title: t('smp.modeTip'), data: { role: 'smpmode' } },
    ...MODES.map(m => h('option', { value: m, selected: m === mode }, t('smp.m.' + m))));
  modeSel.onchange = () => {
    sp.smpMode = modeSel.value as SmpMode;
    if (sp.smpMode === 'slice' && !(sp.slices?.length)) sp.slices = equalSlices(8, sp.smpStart ?? 0, sp.smpEnd ?? 1);
    commit();
  };
  const toggle = (act: string, on: boolean, label: string, tip: string, fn: () => void) =>
    h('button', { class: 'pill' + (on ? ' on' : ''), 'aria-pressed': String(on), title: tip, data: { act }, onclick: () => { fn(); commit(); } }, label);

  // ----- Tranches -----
  const cut = (pos: number[]) => { sp.slices = pos; sp.smpMode = 'slice'; commit(); toast(t('smp.sliced', pos.length)); };
  const a = sp.smpStart ?? 0, b = sp.smpEnd ?? 1;
  const sliceRow = h('div', { class: 'smprow', role: 'group', 'aria-label': t('smp.slices') },
    h('span', { class: 'lb' }, t('smp.slices')),
    ...[4, 8, 16].map(n => h('button', { class: 'pill', data: { act: 'slice' + n }, title: t('smp.sliceEqTip', n), onclick: () => cut(equalSlices(n, a, b)) }, '÷' + n)),
    h('button', { class: 'pill', data: { act: 'slicehit' }, title: t('smp.sliceHitTip'), onclick: () => cut(detectSlices(x0, buf.sampleRate, 16, a, b)) }, '⚡ ' + t('smp.sliceHit')),
    mode === 'slice' && h('span', { class: 'tip', data: { role: 'slicemap' } },
      t('smp.sliceMap', (sp.slices ?? []).filter(s => s >= a && s < b).length, noteName(sp.root))));

  // ----- Warp : le son suit le tempo du morceau -----
  const warpRow = h('div', { class: 'smprow' },
    toggle('smpwarp', !!sp.smpWarp, '⇆ ' + t('smp.warp'), t('smp.warpTip'), () => { sp.smpWarp = !sp.smpWarp; sp.smpBpm ??= 120; }),
    sp.smpWarp && slider(t('smp.bpm'), 40, 240, 1, sp.smpBpm ?? 120, v => { sp.smpBpm = v; }, v => Math.round(v) + ' BPM', 'smpbpm', false, 120));

  const wrap = h('div', { class: 'smpfull' }, top, cv,
    h('div', { class: 'smprow' },
      h('label', { class: 'fld' }, t('smp.mode'), modeSel),
      toggle('smprev', !!sp.smpRev, '⇋ ' + t('smp.rev'), t('smp.revTip'), () => { sp.smpRev = !sp.smpRev; }),
      mode === 'classic' && toggle('smploop', !!sp.smpLoop, '🔁 ' + t('smp.loop'), t('smp.loopTip'), () => { sp.smpLoop = !sp.smpLoop; })),
    h('div', { class: 'smprow' }, sStart, sEnd), sliceRow, warpRow);
  requestAnimationFrame(draw);
  draw();
  return wrap;
}
