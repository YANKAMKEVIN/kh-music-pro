// Fenêtre Effets — effets de studio (V21) : égaliseur 8 bandes (courbe à manipuler, analyseur), compresseurs, porte, limiteur,
// utilitaire (interrupteurs), et réductions de gain affichées pendant la lecture.
import { engine } from '../audio/engine';
import { bandStages, stagesDb } from '../audio/dsp-math';
import { t } from '../i18n';
import { commit } from '../store';
import { FX, Insert, PALETTE, PEQ_BANDS, PEQ_TYPES, PRO_TYPES, Track, fxFromNorm, fxToNorm, isSwitchParam, peqBand, peqBandActive } from '../types';
import { h, slider } from './dom';

export const isPro = (type: string) => PRO_TYPES.includes(type);
const hz = (v: number) => (v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 1 : 2) + ' kHz' : Math.round(v) + ' Hz');
const dB = (v: number) => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB';
/** Valeur affichée d'un réglage d'effet de studio. */
export function proFmt(type: string, k: string, v: number): string {
  if (/^f\d$/.test(k) || k === 'x1' || k === 'x2') return hz(v);
  if (/^g\d$/.test(k) || k === 'out' || k === 'makeup' || k === 'gain' || k === 'drive') return dB(v);
  if (/^q\d$/.test(k)) return v.toFixed(2);
  if (/^t\d$/.test(k) || k === 'thr' || k === 'floor' || k === 'ceil') return (k === 'ceil' ? v.toFixed(1) : Math.round(v * 2) / 2) + (k === 'ceil' ? ' dBFS' : ' dB');
  if (/^r\d$/.test(k) || k === 'ratio') return v + ':1';
  if (k === 'att' || k === 'hold' || k === 'rel') return (v < 10 ? v.toFixed(1) : Math.round(v)) + ' ms';
  if (k === 'mix' || k === 'width') return Math.round(v * 100) + ' %';
  if (k === 'bal') return Math.abs(v) < 0.005 ? t('mix.center') : (v < 0 ? t('mix.left') : t('mix.right')) + ' ' + Math.round(Math.abs(v) * 100);
  return v.toFixed(2);
}
/** Curseur d'un réglage : logarithmique pour les fréquences et les temps (la course va de 0 à 1, la valeur reste dans le projet). */
function proSlider(ins: Insert, k: string, label: string, after?: () => void) {
  const d = FX[ins.type].find(x => x[0] === k)!, [, min, max, step, def] = d, log = min > 0 && max / min >= 20;
  const set = (v: number) => { ins.p[k] = v; after?.(); };
  const sl = log
    ? slider(label, 0, 1, 0.001, fxToNorm(ins.type, k, ins.p[k]), x => set(fxFromNorm(ins.type, k, x)), x => proFmt(ins.type, k, fxFromNorm(ins.type, k, x)), '', false, fxToNorm(ins.type, k, def))
    : slider(label, min, max, step, ins.p[k], set, v => proFmt(ins.type, k, v), '', false, def);
  sl.dataset.k = k; return sl;
}
/** Interrupteur (mono, inversion de phase, bande allumée). */
function sw(ins: Insert, k: string, label: string) {
  const on = (ins.p[k] ?? 0) >= 0.5;
  return h('button', { class: 'mini' + (on ? ' on solo' : ''), role: 'switch', 'aria-checked': String(on), data: { k }, 'aria-label': label, title: label, onclick: () => { ins.p[k] = on ? 0 : 1; engine.sync(); commit(); } }, label);
}
/** Réductions de gain d'un effet (une par bande pour le multibande), lues à chaque image. */
const grBox = (tr: Track, ins: Insert) => h('span', { class: 'gr insgr', role: 'status', data: { insgr: ins.id, track: tr.id }, title: t('mix.grTip') }, t('mix.gr', '0'));

/** Corps de la carte d'un effet de studio. */
export function proBody(tr: Track, ins: Insert): HTMLElement {
  const L = (k: string) => t('fxp.' + k);
  switch (ins.type) {
    case 'peq': return peqBody(tr, ins);
    case 'util': return h('div', { class: 'fxbody' }, proSlider(ins, 'gain', L('gain')), proSlider(ins, 'width', L('width')), proSlider(ins, 'bal', L('bal')),
      h('div', { class: 'srow fxsw' }, sw(ins, 'mono', L('mono')), sw(ins, 'phl', L('phl')), sw(ins, 'phr', L('phr'))));
    case 'mbcomp': return h('div', { class: 'fxbody mb' }, proSlider(ins, 'x1', L('x1')), proSlider(ins, 'x2', L('x2')),
      ...[1, 2, 3].map(b => h('fieldset', { class: 'mbband', data: { band: String(b) } }, h('legend', {}, t('mb.b' + b)), proSlider(ins, 't' + b, L('thr')), proSlider(ins, 'r' + b, L('ratio')), proSlider(ins, 'g' + b, L('gain')))),
      grBox(tr, ins));
    default: return h('div', { class: 'fxbody' }, ...FX[ins.type].filter(d => !isSwitchParam(ins.type, d[0])).map(([k]) => proSlider(ins, k, L(k))), ins.type !== 'util' && grBox(tr, ins));
  }
}

// ---------- Égaliseur 8 bandes ----------
const sel = new Map<string, number>();
const FMIN = 20, FMAX = 20000, DBR = 18;
const typeHasGain = (ty: string) => ty === 'bell' || ty === 'lowshelf' || ty === 'highshelf';
const typeHasQ = (ty: string) => ty !== 'lowshelf' && ty !== 'highshelf';

function peqBody(tr: Track, ins: Insert): HTMLElement {
  const cur = sel.get(ins.id) ?? 3, b = peqBand(ins.p, cur);
  const cv = h('canvas', { class: 'peqc', width: 640, height: 220, tabIndex: 0, data: { peq: ins.id, track: tr.id }, role: 'img', 'aria-label': t('peq.canvas'), title: t('peq.canvasTip') }) as HTMLCanvasElement;
  const tabs = h('div', { class: 'peqtabs', role: 'tablist', 'aria-label': t('peq.bands') }, ...Array.from({ length: PEQ_BANDS }, (_, i) => {
    const n = i + 1, bb = peqBand(ins.p, n);
    return h('button', { class: 'mini peqtab' + (n === cur ? ' sel' : '') + (bb.on ? ' on' : ''), role: 'tab', 'aria-selected': String(n === cur), style: `--bc:${PALETTE[(i * 3) % 12]}`, data: { band: String(n) }, title: t('peq.band', n) + ' — ' + t('peq.t.' + bb.type), onclick: () => { sel.set(ins.id, n); commit(); } }, String(n));
  }));
  const type = h('select', { 'aria-label': t('peq.type', cur), data: { role: 'peqtype' } }, ...PEQ_TYPES.map((ty, i) => h('option', { value: String(i), selected: ty === b.type }, t('peq.t.' + ty))));
  type.onchange = () => { ins.p[`t${cur}`] = +type.value; ins.p[`o${cur}`] = 1; engine.sync(); commit(); };
  const band = h('div', { class: 'peqband', role: 'tabpanel', 'aria-label': t('peq.band', cur), data: { band: String(cur) } },
    sw(ins, `o${cur}`, t('peq.on', cur)), h('label', { class: 'fld' }, t('peq.typeLbl'), type),
    proSlider(ins, `f${cur}`, t('fxp.freq'), () => drawPeq(cv)),
    typeHasGain(b.type) && proSlider(ins, `g${cur}`, t('fxp.gain'), () => drawPeq(cv)),
    typeHasQ(b.type) && proSlider(ins, `q${cur}`, t(b.type === 'bell' || b.type === 'notch' ? 'fxp.q' : 'peq.reso'), () => drawPeq(cv)));
  bindPeq(cv, tr, ins);
  requestAnimationFrame(() => drawPeq(cv));
  return h('div', { class: 'fxbody peq' }, cv, h('p', { class: 'tip peqhelp' }, t('peq.help')), tabs, band, proSlider(ins, 'out', t('fxp.out'), () => drawPeq(cv)));
}

const xOf = (f: number, W: number) => Math.log(f / FMIN) / Math.log(FMAX / FMIN) * W;
const fOf = (x: number, W: number) => FMIN * Math.pow(FMAX / FMIN, Math.max(0, Math.min(1, x / W)));
const yOf = (d: number, H: number) => H / 2 - Math.max(-DBR - 6, Math.min(DBR + 6, d)) / DBR * (H / 2 - 12);
const insOf = (cv: HTMLCanvasElement) => ({ tr: cv.dataset.track!, ins: cv.dataset.peq! });
/** Position de la poignée d'une bande : sa fréquence, et son gain (0 dB pour les coupes et l'encoche). */
const handle = (b: ReturnType<typeof peqBand>, W: number, H: number) => [xOf(b.f, W), yOf(typeHasGain(b.type) ? b.g : 0, H)] as const;

/** Dessine la grille, le spectre joué (analyseur), la courbe de l'égaliseur et les poignées des bandes. */
export function drawPeq(cv: HTMLCanvasElement, p?: Record<string, number>) {
  const g = cv.getContext('2d'); if (!g) return;
  const { tr, ins } = insOf(cv), W = cv.width, H = cv.height, sr = engine.ctx.sampleRate;
  const prm = p ?? (cv as HTMLCanvasElement & { khP?: Record<string, number> }).khP;
  if (!prm) return;
  g.clearRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1; g.fillStyle = 'rgba(255,255,255,.35)'; g.font = '10px ui-monospace, monospace';
  for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) { const x = xOf(f, W); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); g.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), x + 3, H - 4); }
  for (const d of [-12, -6, 0, 6, 12]) { const y = yOf(d, H); g.strokeStyle = d ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.2)'; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); if (d) g.fillText((d > 0 ? '+' : '') + d, 3, y - 3); }
  // Analyseur : spectre de la sortie de l'égaliseur pendant la lecture.
  const an = engine.mix.insAnalyser(tr, ins);
  if (an && engine.playing) {
    const fd = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(fd);
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, 'rgba(34,211,238,.45)'); grad.addColorStop(1, 'rgba(34,211,238,.04)');
    g.fillStyle = grad; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 3) { const f = fOf(x, W), i = Math.min(fd.length - 1, Math.round(f / (sr / 2) * fd.length)), v = Math.max(0, Math.min(1, (fd[i] + 100) / 80)); g.lineTo(x, H - v * (H - 14)); }
    g.lineTo(W, H); g.closePath(); g.fill();
  }
  // Courbe : somme des bandes allumées, plus le gain de sortie.
  const bands = Array.from({ length: PEQ_BANDS }, (_, i) => peqBand(prm, i + 1)), st = bands.filter(b => b.on && peqBandActive(b)).flatMap(bandStages);
  const curve = (x: number) => stagesDb(st, fOf(x, W), sr) + (prm.out ?? 0);
  g.beginPath();
  for (let x = 0; x <= W; x += 2) { const y = yOf(curve(x), H); if (x) g.lineTo(x, y); else g.moveTo(x, y); }
  g.strokeStyle = '#e0f7ff'; g.lineWidth = 2.2; g.shadowColor = 'rgba(34,211,238,.8)'; g.shadowBlur = 10; g.stroke(); g.shadowBlur = 0;
  g.lineTo(W, yOf(0, H)); g.lineTo(0, yOf(0, H)); g.closePath(); g.fillStyle = 'rgba(34,211,238,.10)'; g.fill();
  const cur = sel.get(ins) ?? 3;
  bands.forEach((b, i) => {
    const [x, y] = handle(b, W, H), c = PALETTE[(i * 3) % 12], on = b.on;
    g.beginPath(); g.arc(x, y, i + 1 === cur ? 9 : 7, 0, Math.PI * 2);
    g.fillStyle = on ? c : 'rgba(20,24,40,.9)'; g.fill(); g.lineWidth = i + 1 === cur ? 2.5 : 1.5; g.strokeStyle = on ? '#fff' : c; g.stroke();
    g.fillStyle = on ? '#06101c' : c; g.font = 'bold 10px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), x, y + 0.5);
    g.textAlign = 'start'; g.textBaseline = 'alphabetic';
  });
}

/** Poignées à la souris ou au doigt (fréquence et gain, molette pour la largeur), et au clavier sur la courbe. */
function bindPeq(cv: HTMLCanvasElement, tr: Track, ins: Insert) {
  (cv as HTMLCanvasElement & { khP?: Record<string, number> }).khP = ins.p;
  const pos = (e: MouseEvent) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height] as const; };
  const near = (x: number, y: number) => {
    let best = 0, bd = 26;
    for (let n = 1; n <= PEQ_BANDS; n++) { const [hx, hy] = handle(peqBand(ins.p, n), cv.width, cv.height), d = Math.hypot(hx - x, hy - y); if (d < bd) { bd = d; best = n; } }
    return best;
  };
  const clampF = (f: number) => Math.max(FMIN, Math.min(FMAX, Math.round(f)));
  const live = () => { engine.sync(); drawPeq(cv); };
  cv.onpointerdown = e => {
    const [x, y] = pos(e), n = near(x, y);
    if (!n) return;
    e.preventDefault(); cv.setPointerCapture?.(e.pointerId);
    // Double-clic ou double-tape sur une poignée : allume ou éteint la bande (détecté ici, car la fenêtre est redessinée entre les deux).
    const now = performance.now(), wasOn = peqBand(ins.p, n).on;
    if (lastTap && lastTap.ins === ins.id && lastTap.n === n && now - lastTap.t < 400) {
      ins.p[`o${n}`] = lastTap.on ? 0 : 1; lastTap = null; sel.set(ins.id, n); engine.sync(); commit(); return;
    }
    lastTap = { ins: ins.id, n, t: now, on: wasOn };
    const changed = !wasOn || sel.get(ins.id) !== n;
    sel.set(ins.id, n);
    if (!wasOn) ins.p[`o${n}`] = 1;
    let moved = false;
    cv.onpointermove = ev => {
      const [mx, my] = pos(ev), b = peqBand(ins.p, n);
      ins.p[`f${n}`] = clampF(fOf(mx, cv.width));
      if (typeHasGain(b.type)) ins.p[`g${n}`] = Math.round(Math.max(-DBR, Math.min(DBR, (cv.height / 2 - my) / (cv.height / 2 - 12) * DBR)) * 10) / 10;
      moved = true; live();
    };
    const up = () => { cv.onpointermove = null; cv.onpointerup = cv.onpointercancel = null; if (moved) lastTap = null; if (moved || changed) commit(); else drawPeq(cv); };
    cv.onpointerup = up; cv.onpointercancel = up;
    live();
  };
  cv.onwheel = e => {
    const [x, y] = pos(e), n = near(x, y) || (sel.get(ins.id) ?? 3), b = peqBand(ins.p, n);
    if (!typeHasQ(b.type)) return;
    e.preventDefault();
    ins.p[`q${n}`] = Math.round(Math.max(0.1, Math.min(18, b.q * Math.pow(1.1, e.deltaY < 0 ? 1 : -1))) * 100) / 100; live();
    clearTimeout(wheelT); wheelT = window.setTimeout(() => commit(), 300);
  };
  // Clavier : 1 à 8 choisit la bande, ← → la fréquence, ↑ ↓ le gain, Page ↑ ↓ la largeur, Entrée allume ou éteint la bande.
  cv.onkeydown = e => {
    const n = sel.get(ins.id) ?? 3, b = peqBand(ins.p, n), big = e.shiftKey ? 4 : 1;
    if (/^[1-8]$/.test(e.key)) { sel.set(ins.id, +e.key); refocus(tr, ins); commit(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') ins.p[`f${n}`] = clampF(b.f * Math.pow(1.03, (e.key === 'ArrowRight' ? 1 : -1) * big));
    else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && typeHasGain(b.type)) ins.p[`g${n}`] = Math.max(-DBR, Math.min(DBR, Math.round((b.g + (e.key === 'ArrowUp' ? 0.5 : -0.5) * big) * 10) / 10));
    else if ((e.key === 'PageUp' || e.key === 'PageDown') && typeHasQ(b.type)) ins.p[`q${n}`] = Math.round(Math.max(0.1, Math.min(18, b.q * Math.pow(1.15, e.key === 'PageUp' ? 1 : -1))) * 100) / 100;
    else if (e.key === 'Enter') ins.p[`o${n}`] = b.on ? 0 : 1;
    else return;
    e.preventDefault(); e.stopPropagation();
    if (!/^[1-8]$/.test(e.key)) { refocus(tr, ins); live(); commit(); }
  };
}
let wheelT = 0;
let lastTap: { ins: string; n: number; t: number; on: boolean } | null = null;
/** Après un redessin de la fenêtre, le focus revient sur la courbe de cet égaliseur. */
let focusPeq = '';
const refocus = (_tr: Track, ins: Insert) => { focusPeq = ins.id; };
export function restorePeqFocus() { if (focusPeq) { document.querySelector<HTMLElement>(`canvas.peqc[data-peq="${focusPeq}"]`)?.focus(); focusPeq = ''; } }

/** À chaque image tant que la fenêtre Effets est ouverte : analyseurs et réductions de gain. */
export function updateRackLive() {
  document.querySelectorAll<HTMLCanvasElement>('#fx canvas.peqc').forEach(cv => drawPeq(cv));
  document.querySelectorAll<HTMLElement>('#fx [data-insgr]').forEach(el => {
    const r = engine.mix.insGr(el.dataset.track!, el.dataset.insgr!);
    el.textContent = r.length > 1 ? t('mix.grMulti', r.map(v => (v < -0.2 ? v.toFixed(1) : '0')).join(' / ')) : t('mix.gr', r[0] !== undefined && r[0] < -0.2 ? r[0].toFixed(1) : '0');
  });
}
