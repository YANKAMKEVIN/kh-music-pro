import { synTarget } from '../../input';
import { mapSlider } from '../learn';
// Réglages des synthés de la V25 : wavetable, granulaire, modélisation physique, orgue à tirettes, piano électrique à lames.
import { audioFiles, loadSample, pickFiles } from '../../actions';
import { engine } from '../../audio/engine';
import { DRAWBAR_FEET, GR_SOURCES, PH_MATS, WT_FRAMES, wtSample, WT_TABLES, type WtTable } from '../../audio/wavetables';
import { t } from '../../i18n';
import { commit } from '../../store';
import type { SynthParams, Track } from '../../types';
import { h, pct, slider } from '../dom';
import { icon } from '../icons';

const ms = (v: number) => Math.round(v) + ' ms';
const sec = (v: number) => (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(1) + ' s');
type NumKey = { [K in keyof SynthParams]-?: SynthParams[K] extends number | undefined ? K : never }[keyof SynthParams];

/** Curseur d'un réglage facultatif (valeur par défaut `def`) : clé de texte `syn.<k>`. */
let curTrack = '';   // piste dont on dessine les réglages (pour l'assignation MIDI, V28)
function num(sp: SynthParams, k: NumKey, min: number, max: number, step: number, def: number, fmt: (v: number) => string, onMove?: () => void) {
  return mapSlider(slider(t('syn.' + k), min, max, step, Math.max(min, Math.min(max, (sp[k] as number | undefined) ?? def)), v => { (sp as unknown as Record<string, number>)[k] = v; onMove?.(); }, fmt, 'eng-' + k, false, def), synTarget(curTrack, k, min, max, step));
}
function pick(sp: SynthParams, k: 'wtTable' | 'grSrc' | 'phMat', role: string, values: readonly string[], prefix: string, def: string) {
  const s = h('select', { 'aria-label': t('syn.' + k), data: { role } }, ...values.map(v => h('option', { value: v, selected: (sp[k] ?? def) === v }, t(prefix + v))));
  s.onchange = () => { sp[k] = s.value; commit(); };
  return h('label', { class: 'fld' }, t('syn.' + k), s);
}
function choice(sp: SynthParams, k: 'orgPerc' | 'orgLes', role: string, opts: [number, string][]) {
  const cur = sp[k] ?? 0;
  return h('div', { class: 'segs', role: 'group', 'aria-label': t('syn.' + k), data: { role } }, h('span', { class: 'lb' }, t('syn.' + k)),
    ...opts.map(([v, key]) => h('button', { class: 'seg' + (cur === v ? ' on' : ''), 'aria-pressed': String(cur === v), data: { v: String(v) }, onclick: () => { sp[k] = v; commit(); } }, t(key))));
}

/** Image de la table à la position donnée, dessinée telle qu'elle sonne (un cycle). */
function wtView(sp: SynthParams) {
  const cv = h('canvas', { class: 'wtview', width: '360', height: '90', role: 'img', 'aria-label': t('syn.wtView'), data: { role: 'wtview' } }) as HTMLCanvasElement;
  const draw = () => {
    const g = cv.getContext('2d'); if (!g) return;
    const W = cv.width, H = cv.height, table = (sp.wtTable ?? 'basic') as WtTable, pos = sp.wtPos ?? 0;
    g.clearRect(0, 0, W, H);
    // Images voisines en filigrane, image jouée en clair.
    for (let f = 0; f < WT_FRAMES; f++) {
      const ff = f / (WT_FRAMES - 1), on = Math.abs(ff - pos) < 0.5 / (WT_FRAMES - 1);
      g.strokeStyle = on ? 'rgba(56,232,255,0.25)' : 'rgba(140,160,190,0.10)'; g.lineWidth = 1; g.beginPath();
      for (let x = 0; x <= W; x += 3) { const y = H / 2 - wtSample(table, ff, x / W) * H * 0.36 - (f - (WT_FRAMES - 1) / 2) * 2; if (x) g.lineTo(x, y); else g.moveTo(x, y); }
      g.stroke();
    }
    const grad = g.createLinearGradient(0, 0, W, 0); grad.addColorStop(0, '#22d3ee'); grad.addColorStop(0.55, '#a78bfa'); grad.addColorStop(1, '#f472b6');
    g.strokeStyle = grad; g.lineWidth = 2.5; g.beginPath();
    for (let x = 0; x <= W; x++) { const y = H / 2 - wtSample(table, pos, x / W) * H * 0.4; if (x) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
  };
  requestAnimationFrame(draw); draw();
  return { cv, draw };
}

/** Réglages propres au moteur de l'instrument (false si le moteur n'est pas l'un de ceux de la V25). */
export function engineControls(tr: Track): HTMLElement[] | false {
  curTrack = tr.id;
  const sp = tr.synth!;
  switch (sp.engine) {
    case 'wt': {
      const v = wtView(sp);
      return [h('div', { class: 'engbox', data: { engine: 'wt' } }, v.cv, h('div', { class: 'engrow' },
        pick(sp, 'wtTable', 'wttable', WT_TABLES, 'wt.', 'basic'),
        num(sp, 'wtPos', 0, 1, 0.01, 0, pct, v.draw), num(sp, 'wtEnv', -1, 1, 0.01, 0, v => (v > 0 ? '+' : '') + Math.round(v * 100) + ' %'),
        num(sp, 'uni', 1, 7, 1, 1, v => String(v)), num(sp, 'spread', 0, 60, 1, 0, v => v + ' ct')))];
    }
    case 'gran': {
      const srcs = [...GR_SOURCES, 'sample'];
      const load = h('button', { class: 'pill', data: { act: 'grload' }, title: t('syn.grLoadTip'), onclick: () => pickFiles(fs => setSample(fs[0])) }, icon('folder', 14), ' ' + t('smp.load'));
      const setSample = async (f: File) => { const s = await loadSample(f); if (s) { sp.bufferId = s.id; sp.sampleName = s.name; sp.grSrc = 'sample'; commit(); engine.previewNote(tr, sp.root); } };
      const box = h('div', { class: 'engbox', data: { engine: 'gran' } }, h('div', { class: 'engrow' },
        pick(sp, 'grSrc', 'grsrc', srcs, 'gr.', 'cloud'), load,
        sp.grSrc === 'sample' && h('span', { class: 'sname2' + (sp.bufferId ? '' : ' none') }, sp.sampleName ?? t('smp.none'))),
        h('div', { class: 'engrow' },
          num(sp, 'grPos', 0, 1, 0.01, 0.3, pct), num(sp, 'grSize', 10, 500, 1, 120, ms), num(sp, 'grDens', 2, 120, 1, 25, v => v + ' /s'),
          num(sp, 'grSpray', 0, 1, 0.01, 0.1, pct), num(sp, 'grJit', 0, 12, 0.1, 0, v => '± ' + v.toFixed(1) + ' st')));
      box.ondragover = e => { e.preventDefault(); box.classList.add('over'); };
      box.ondragleave = () => box.classList.remove('over');
      box.ondrop = e => { e.preventDefault(); e.stopPropagation(); box.classList.remove('over'); const f = audioFiles(e.dataTransfer?.files)[0]; if (f) setSample(f); };
      return [box];
    }
    case 'phys':
      return [h('div', { class: 'engbox', data: { engine: 'phys' } }, h('div', { class: 'engrow' },
        pick(sp, 'phMat', 'phmat', PH_MATS, 'ph.', 'wood'),
        num(sp, 'phDecay', 0.05, 12, 0.05, 1.5, sec), num(sp, 'phHard', 0, 1, 0.01, 0.5, pct), num(sp, 'phNoise', 0, 1, 0.01, 0.3, pct)))];
    case 'organ': {
      const bars = sp.dbar?.length === 9 ? sp.dbar : (sp.dbar = [8, 8, 8, 0, 0, 0, 0, 0, 0]);
      const colors = ['brown', 'brown', 'white', 'white', 'black', 'white', 'black', 'black', 'white'];
      const db = h('div', { class: 'drawbars', role: 'group', 'aria-label': t('syn.dbar'), data: { role: 'drawbars' } }, ...bars.map((b, i) => {
        const inp = h('input', { type: 'range', min: '0', max: '8', step: '1', value: String(b), 'aria-label': `${t('syn.dbarN')} ${DRAWBAR_FEET[i]}`, 'aria-valuetext': `${DRAWBAR_FEET[i]} : ${b}`, data: { bar: String(i) } }) as HTMLInputElement;
        const out = h('span', { class: 'val' }, String(b));
        inp.oninput = () => { bars[i] = +inp.value; out.textContent = inp.value; inp.setAttribute('aria-valuetext', `${DRAWBAR_FEET[i]} : ${inp.value}`); engine.sync(); };
        inp.onchange = () => commit();
        return h('label', { class: 'dbar ' + colors[i] }, inp, out, h('small', {}, DRAWBAR_FEET[i]));
      }));
      return [h('div', { class: 'engbox', data: { engine: 'organ' } }, db, h('div', { class: 'engrow' },
        choice(sp, 'orgPerc', 'orgperc', [[0, 'org.off'], [2, 'org.p2'], [3, 'org.p3']]),
        choice(sp, 'orgLes', 'orgles', [[0, 'org.off'], [1, 'org.slow'], [2, 'org.fast']]),
        num(sp, 'orgClick', 0, 1, 0.01, 0.3, pct)))];
    }
    case 'tine':
      return [h('div', { class: 'engbox', data: { engine: 'tine' } }, h('div', { class: 'engrow' },
        num(sp, 'epBark', 0, 1, 0.01, 0.4, pct), num(sp, 'epBell', 0, 1, 0.01, 0.4, pct), num(sp, 'epTrem', 0, 1, 0.01, 0, pct)))];
    case 'noise': {
      // V38 : source de bruit pour les bruitages (couleur, bande qui suit la note, balayage à l'attaque)
      const cur = sp.nzColor ?? 'white';
      const colors = h('div', { class: 'segs', role: 'group', 'aria-label': t('syn.nzColor'), data: { role: 'nzcolor' } }, h('span', { class: 'lb' }, t('syn.nzColor')),
        ...(['white', 'pink', 'brown'] as const).map(v => h('button', { class: 'seg' + (cur === v ? ' on' : ''), 'aria-pressed': String(cur === v), data: { v }, title: t('nz.' + v + 'Tip'), onclick: () => { sp.nzColor = v; commit(); } }, t('nz.' + v))));
      const st = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v)) + ' ' + t('syn.semi');
      return [h('div', { class: 'engbox', data: { engine: 'noise' } }, colors, h('div', { class: 'engrow' },
        num(sp, 'nzTrack', 0, 1, 0.01, 0.6, pct), num(sp, 'nzWidth', 0, 1, 0.01, 0.4, pct),
        num(sp, 'nzSweep', -48, 48, 1, 0, st), num(sp, 'nzSweepT', 0.01, 4, 0.01, 0.25, sec),
        num(sp, 'nzGain', -12, 24, 0.5, 0, v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + ' dB')))];
    }
    default: return false;
  }
}
