// V27 — édition fine d'un clip audio : repères de warp, enveloppe de volume du clip, notes de la voix.
import { addWarpMark, analyzeFlex, clearEnv, clearWarpMarks, editFlexNote, marksOnTransients, moveWarpMark, removeEnvPoint, removeWarpMark, resetFlex, setAlgo, setEnvPoint, snapFlex, transients } from '../../actions/voice';
import { pitchCurve, flexPitch, FLEX_HOP, edited } from '../../audio/flex';
import { STRETCH_ALGOS, type StretchAlgo } from '../../audio/stretch';
import { beatOfTime, cleanMarks, timeOfBeat } from '../../audio/warp';
import { t } from '../../i18n';
import { buffers, commit, emit, S } from '../../store';
import { Clip, Track, type Pt } from '../../types';
import { fitCanvas } from '../canvas';
import { drawAudio } from '../arr';
import { clamp, followDrag, h } from '../dom';
import { noteName } from './names';

export type FineTab = 'sound' | 'warp' | 'env' | 'voice';
export const FINE_TABS: FineTab[] = ['sound', 'warp', 'env', 'voice'];
/** Onglet ouvert dans l'éditeur de clip audio (réglage d'interface, hors projet). */
export const fine = { tab: 'sound' as FineTab, note: 0 };

/** Barre d'onglets de l'éditeur audio : Son, Warp, Enveloppe, Notes de la voix (flèches gauche/droite entre onglets). */
export function fineTabs() {
  const bar = h('div', { class: 'segs finetabs', role: 'tablist', 'aria-label': t('fine.title') },
    ...FINE_TABS.map(k => h('button', {
      class: 'seg' + (fine.tab === k ? ' on' : ''), role: 'tab', 'aria-selected': String(fine.tab === k), tabIndex: fine.tab === k ? 0 : -1,
      data: { fine: k }, title: t(`fine.${k}Tip` as any), onclick: () => { fine.tab = k; emit(); },
    }, t(`fine.${k}` as any))));
  bar.onkeydown = e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const i = (FINE_TABS.indexOf(fine.tab) + (e.key === 'ArrowRight' ? 1 : FINE_TABS.length - 1)) % FINE_TABS.length;
    fine.tab = FINE_TABS[i]; emit();
    queueMicrotask(() => document.querySelector<HTMLElement>(`.finetabs [data-fine="${fine.tab}"]`)?.focus());
  };
  return bar;
}

const refocus = (sel: string) => queueMicrotask(() => document.querySelector<HTMLElement>(sel)?.focus());
const btn = (act: string, label: string, tip: string, fn: () => void, disabled = false) => h('button', { class: 'pill', data: { act }, title: tip, disabled, onclick: fn }, label);

// ---------- Warp : repères sur les attaques ----------
export function warpView(tr: Track, c: Clip) {
  const buf = c.bufferId ? buffers.get(c.bufferId) : undefined;
  if (!buf) return h('p', { class: 'tip pad-x' }, t('fine.noSound'));
  const src = c.srcBpm ?? S.project.bpm, k = src / 15;
  const marks = () => cleanMarks(c.marks, buf.duration);
  const total = () => beatOfTime(marks(), src, buf.duration);
  const trs = transients(buf);
  const algo = h('select', { 'aria-label': t('algo.label'), title: t('algo.tip'), data: { role: 'algo' } },
    ...STRETCH_ALGOS.map(a => h('option', { value: a, selected: (c.algo ?? 'complex') === a }, t(`algo.${a}` as any))));
  algo.onchange = () => setAlgo(algo.value as StretchAlgo);
  const cv = h('canvas', { class: 'finecv' });
  const box = h('div', { class: 'finebox warpbox', data: { role: 'warpbox' }, title: t('wm.boxTip') }, cv);
  const draw = () => {
    const w = cv.clientWidth || 800, hh = cv.clientHeight || 130, g = fitCanvas(cv, w, hh), B = total(), m = marks();
    g.clearRect(0, 0, w, hh);
    // Grille : temps (4 pas) et mesures (16 pas), au tempo d'origine du son.
    for (let b = 0; b <= B; b += 4) { const x = b / B * w; g.fillStyle = b % 16 ? 'rgba(255,255,255,.06)' : 'rgba(255,255,255,.16)'; g.fillRect(x, 0, 1, hh); }
    // Le son tel qu'il sera joué : chaque colonne lit l'instant du son que les repères y placent.
    const d = buf.getChannelData(0), sr = buf.sampleRate; g.fillStyle = tr.color;
    for (let x = 0; x < w; x++) {
      const a = Math.floor(timeOfBeat(m, src, x / w * B) * sr), z = Math.max(a + 1, Math.floor(timeOfBeat(m, src, (x + 1) / w * B) * sr));
      let pk = 0; const st = Math.max(1, Math.floor((z - a) / 64));
      for (let i = a; i < z && i < d.length; i += st) pk = Math.max(pk, Math.abs(d[i]));
      const y = pk * hh * 0.46; g.fillRect(x, hh / 2 - y, 1, Math.max(1, y * 2));
    }
    // Attaques détectées : petits traits en haut.
    g.fillStyle = 'rgba(255,214,102,.8)';
    for (const s of trs) g.fillRect(beatOfTime(m, src, s) / B * w, 0, 1, 8);
    // Fin du clip dans le son (là où le clip s'arrête).
    return { B, w };
  };
  const place = () => {
    const { B } = draw();
    box.querySelectorAll('.wmark').forEach(el => el.remove());
    marks().forEach((mk, i) => {
      const el = h('button', {
        class: 'wmark', data: { i: String(i) }, style: `left:${mk.b / B * 100}%`,
        'aria-label': t('wm.mark', i + 1, (mk.b / 4 + 1).toFixed(2), mk.t.toFixed(3)), title: t('wm.markTip'),
      });
      el.onpointerdown = e => {
        e.preventDefault(); e.stopPropagation(); el.focus();
        const r = box.getBoundingClientRect(), B0 = total();
        followDrag(e, ev => {
          let b = (ev.clientX - r.left) / r.width * B0; if (!ev.altKey) b = Math.round(b);
          moveWarpMark(i, b, false); el.style.left = (c.marks![i].b / B0 * 100) + '%'; draw();
        }, () => { commit(); refocus(`.wmark[data-i="${i}"]`); }, () => emit());
      };
      el.onkeydown = e => {
        const st = e.shiftKey ? 0.25 : 1;
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') moveWarpMark(i, mk.b + (e.key === 'ArrowRight' ? st : -st));
        else if (e.key === 'Delete' || e.key === 'Backspace') { removeWarpMark(i); refocus('.warpbox'); }
        else if (e.key === 'Tab') return;
        else return;
        e.preventDefault(); e.stopPropagation();
        if (e.key.startsWith('Arrow')) refocus(`.wmark[data-i="${i}"]`);
      };
      el.oncontextmenu = e => { e.preventDefault(); removeWarpMark(i); };
      box.append(el);
    });
  };
  // Double clic (ou double toucher) : un repère à cet endroit, calé sur l'attaque la plus proche.
  box.ondblclick = e => {
    if ((e.target as HTMLElement).closest('.wmark')) return;
    const r = box.getBoundingClientRect(), b = (e.clientX - r.left) / r.width * total();
    const i = addWarpMark(timeOfBeat(marks(), src, b));
    if (i >= 0) refocus(`.wmark[data-i="${i}"]`);
  };
  box.tabIndex = 0;
  queueMicrotask(place);
  const n = c.marks?.length ?? 0;
  return h('div', { class: 'fine', data: { view: 'warp' } },
    h('div', { class: 'ebar' }, h('span', { class: 'sect' }, t('fine.warp')),
      h('label', { class: 'fld' }, t('algo.label'), algo),
      btn('wmauto', t('wm.auto'), t('wm.autoTip'), () => marksOnTransients(true)),
      btn('wmfree', t('wm.free'), t('wm.freeTip'), () => marksOnTransients(false)),
      btn('wmclear', t('wm.clear'), t('wm.clearTip'), clearWarpMarks, !n),
      h('span', { class: 'cstat', role: 'status' }, n ? t('wm.count', n) : t('wm.none')),
      !c.warp && h('span', { class: 'tip' }, t('wm.needWarp'))),
    box, h('p', { class: 'tip pad-x' }, t('wm.help', (buf.duration * k / 4).toFixed(1))));
}

// ---------- Enveloppe de volume du clip ----------
export function envView(tr: Track, c: Clip) {
  const cv = h('canvas', { class: 'finecv' });
  const box = h('div', { class: 'finebox envbox', data: { role: 'envbox' }, title: t('env.boxTip') }, cv);
  const env = () => c.env ?? [];
  const draw = () => {
    const w = cv.clientWidth || 800, hh = cv.clientHeight || 130, g = fitCanvas(cv, w, hh);
    g.clearRect(0, 0, w, hh); g.fillStyle = tr.color; g.globalAlpha = 0.5;
    if (c.bufferId) drawAudio(g, c, w, hh);
    g.globalAlpha = 1;
    const pts = env().length ? env() : [{ s: 0, v: 1 }, { s: c.len, v: 1 }];
    g.strokeStyle = '#ffd666'; g.lineWidth = 2; g.beginPath();
    g.moveTo(0, (1 - pts[0].v) * hh);
    for (const p of pts) g.lineTo(p.s / c.len * w, (1 - p.v) * hh);
    g.lineTo(w, (1 - pts[pts.length - 1].v) * hh); g.stroke();
  };
  const at = (e: { clientX: number; clientY: number }) => {
    const r = box.getBoundingClientRect(), g = e instanceof MouseEvent && e.altKey ? 0 : Math.max(0.25, S.snap / 4);
    let s = clamp((e.clientX - r.left) / r.width * c.len, 0, c.len); if (g) s = Math.round(s / g) * g;
    return { s, v: clamp(1 - (e.clientY - r.top) / r.height, 0, 1) };
  };
  const place = () => {
    draw();
    box.querySelectorAll('.envpt').forEach(el => el.remove());
    env().forEach((p, i) => {
      const el = h('button', {
        class: 'envpt', data: { i: String(i) }, style: `left:${p.s / c.len * 100}%;top:${(1 - p.v) * 100}%`,
        'aria-label': t('env.point', i + 1, Math.round(p.v * 100)), title: t('env.pointTip'),
      });
      let cur: Pt = p;
      el.onpointerdown = e => {
        e.preventDefault(); e.stopPropagation(); el.focus();
        followDrag(e, ev => {
          const n = at(ev); removeEnvPoint0(c, cur); cur = setEnvPoint(n.s, n.v, false)!;
          el.style.left = cur.s / c.len * 100 + '%'; el.style.top = (1 - cur.v) * 100 + '%'; draw();
        }, () => { commit(); const j = env().indexOf(cur); refocus(`.envpt[data-i="${j}"]`); }, () => emit());
      };
      el.onkeydown = e => {
        const ds = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, dv = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
        if (ds || dv) {
          removeEnvPoint0(c, p);
          const n = setEnvPoint(p.s + ds * (e.shiftKey ? 0.25 : 1), p.v + dv * (e.shiftKey ? 0.01 : 0.05))!;
          refocus(`.envpt[data-i="${env().indexOf(n)}"]`);
        } else if (e.key === 'Delete' || e.key === 'Backspace') { removeEnvPoint(p.s); refocus('.envbox'); }
        else return;
        e.preventDefault(); e.stopPropagation();
      };
      el.oncontextmenu = e => { e.preventDefault(); removeEnvPoint(p.s); };
      box.append(el);
    });
  };
  // Clic sur une zone vide : un point à cet endroit (glisser pour l'ajuster tout de suite).
  box.onpointerdown = e => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.envpt')) return;
    e.preventDefault();
    const n = at(e); let cur = setEnvPoint(n.s, n.v, false)!; place();
    followDrag(e, ev => { const m = at(ev); removeEnvPoint0(c, cur); cur = setEnvPoint(m.s, m.v, false)!; place(); }, () => commit(), () => commit());
  };
  box.tabIndex = 0;
  box.onkeydown = e => {
    // Au clavier : Entrée pose un point au milieu du clip, puis les flèches le déplacent.
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); const p = setEnvPoint(Math.round(c.len / 2), 1)!; refocus(`.envpt[data-i="${env().indexOf(p)}"]`);
  };
  queueMicrotask(place);
  const n = env().length;
  return h('div', { class: 'fine', data: { view: 'env' } },
    h('div', { class: 'ebar' }, h('span', { class: 'sect' }, t('fine.env')),
      btn('envfade', t('env.dip'), t('env.dipTip'), () => dipEnv(c)),
      btn('envclear', t('env.clear'), t('env.clearTip'), clearEnv, !n),
      h('span', { class: 'cstat', role: 'status' }, n ? t('env.count', n) : t('env.none'))),
    box, h('p', { class: 'tip pad-x' }, t('env.help')));
}
/** Retire un point précis sans enregistrer (pendant un glissement). */
function removeEnvPoint0(c: Clip, p: Pt) { if (c.env) c.env = c.env.filter(x => x !== p); }
/** Raccourci : creux de volume au milieu du clip (pour faire de la place à une voix, par exemple). */
function dipEnv(c: Clip) {
  const L = c.len; c.env = [{ s: 0, v: 1 }, { s: L * 0.3, v: 1 }, { s: L * 0.4, v: 0.4 }, { s: L * 0.6, v: 0.4 }, { s: L * 0.7, v: 1 }, { s: L, v: 1 }];
  commit();
}

// ---------- Notes de la voix ----------
export function voiceView(tr: Track, c: Clip) {
  const fx = c.flex, src = fx ? buffers.get(fx.src) : c.bufferId ? buffers.get(c.bufferId) : undefined;
  const head = h('div', { class: 'ebar' }, h('span', { class: 'sect' }, t('fine.voice')),
    btn('flexfind', t(fx ? 'flex.again' : 'flex.find'), t('flex.findTip'), () => { analyzeFlex(); fine.note = 0; }, !src),
    fx && btn('flexsnap', t('flex.snap'), t('flex.snapTip'), () => snapFlex(1)),
    fx && btn('flexreset', t('flex.resetBtn'), t('flex.resetTip'), resetFlex),
    fx && h('span', { class: 'cstat', role: 'status' }, t('flex.count', fx.notes.length, fx.notes.filter(edited).length)));
  if (!fx || !src) return h('div', { class: 'fine', data: { view: 'voice' } }, head, h('p', { class: 'tip pad-x' }, t('flex.intro')));
  const notes = fx.notes; fine.note = clamp(fine.note, 0, notes.length - 1);
  const curve = pitchCurve(src);
  let lo = Math.min(...notes.map(n => Math.min(n.p, n.p + n.shift))) - 2, hi = Math.max(...notes.map(n => Math.max(n.p, n.p + n.shift))) + 2;
  if (hi - lo < 12) { const m = (hi + lo) / 2; lo = m - 6; hi = m + 6; }
  const D = src.duration, yOf = (p: number) => (hi - p) / (hi - lo);
  const cv = h('canvas', { class: 'finecv' });
  const box = h('div', { class: 'finebox voicebox', data: { role: 'voicebox' } }, cv);
  queueMicrotask(() => {
    const w = cv.clientWidth || 800, hh = cv.clientHeight || 170, g = fitCanvas(cv, w, hh);
    // Lignes de demi-tons (les do plus marqués), puis la courbe chantée, et la courbe corrigée par-dessus.
    for (let p = Math.ceil(lo); p <= hi; p++) { g.fillStyle = p % 12 === 0 ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.05)'; g.fillRect(0, yOf(p) * hh, w, 1); }
    const line = (col: string, f: (k: number, p: number) => number) => {
      g.strokeStyle = col; g.lineWidth = 1.5; g.beginPath(); let on = false;
      for (let k = 0; k < curve.length; k++) {
        const p = curve[k]; if (!(p > 0)) { on = false; continue; }
        const x = k * FLEX_HOP / D * w, y = yOf(f(k, p)) * hh;
        if (on) g.lineTo(x, y); else g.moveTo(x, y); on = true;
      }
      g.stroke();
    };
    line('rgba(220,230,255,.35)', (_, p) => p);
    line('#ffd666', (k, p) => { const tt = k * FLEX_HOP, n = notes.find(x => tt >= x.t0 && tt < x.t1); return n ? flexPitch(n, p) : p; });
  });
  notes.forEach((n, i) => {
    const el = h('button', {
      class: 'fxnote' + (i === fine.note ? ' on' : '') + (edited(n) ? ' ed' : ''), data: { i: String(i) },
      style: `left:${n.t0 / D * 100}%;width:${Math.max(0.6, (n.t1 - n.t0) / D * 100)}%;top:calc(${yOf(n.p + n.shift) * 100}% - 9px)`,
      'aria-label': t('flex.note', i + 1, noteName(Math.round(n.p + n.shift)), signed(n.shift)), 'aria-pressed': String(i === fine.note), title: t('flex.noteTip'),
    }, noteName(Math.round(n.p + n.shift)));
    el.onpointerdown = e => {
      e.preventDefault(); el.focus();
      const r = box.getBoundingClientRect(), y0 = e.clientY, s0 = n.shift, per = r.height / (hi - lo);
      let moved = false, shift = s0;
      followDrag(e, ev => {
        const d = (y0 - ev.clientY) / per; if (Math.abs(d) > 0.3) moved = true;
        shift = ev.altKey ? s0 + d : Math.round(n.p + s0 + d) - n.p;
        el.style.top = `calc(${yOf(n.p + shift) * 100}% - 9px)`;
      }, () => { fine.note = i; if (moved) editFlexNote(i, { shift }); else emit(); refocus(`.fxnote[data-i="${i}"]`); }, () => emit());
    };
    el.onkeydown = e => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const d = e.key === 'ArrowUp' ? 1 : -1;
        editFlexNote(i, { shift: e.shiftKey ? n.shift + d * 0.1 : Math.round(n.p + n.shift + d) - n.p });
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') fine.note = clamp(i + (e.key === 'ArrowRight' ? 1 : -1), 0, notes.length - 1), emit();
      else if (e.key === '0' || e.key === 'Delete' || e.key === 'Backspace') editFlexNote(i, { shift: 0, vib: 1, len: 1 });
      else return;
      e.preventDefault(); e.stopPropagation(); refocus(`.fxnote[data-i="${fine.note}"]`);
    };
    box.append(el);
  });
  const n = notes[fine.note];
  // Réglages de la note choisie : appliqués au relâchement (le calcul du son prend un instant).
  const knob = (key: 'shift' | 'vib' | 'len', min: number, max: number, step: number, fmt: (v: number) => string, def: number) => {
    const out = h('span', { class: 'val' }, fmt(n[key]));
    const inp = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': t(`flex.${key}` as any), data: { role: 'flex' + key } });
    inp.value = String(n[key]); inp.setAttribute('aria-valuetext', fmt(n[key]));
    inp.oninput = () => { out.textContent = fmt(+inp.value); inp.setAttribute('aria-valuetext', out.textContent); };
    inp.onchange = () => editFlexNote(fine.note, { [key]: +inp.value });
    inp.ondblclick = () => editFlexNote(fine.note, { [key]: def });
    return h('label', { class: 'sl', title: t(`flex.${key}Tip` as any) }, h('span', { class: 'lb' }, t(`flex.${key}` as any)), inp, out);
  };
  return h('div', { class: 'fine', data: { view: 'voice' } }, head,
    h('div', { class: 'ebar' }, h('span', { class: 'sect' }, t('flex.sel', fine.note + 1, noteName(Math.round(n.p + n.shift)))),
      knob('shift', -12, 12, 0.05, v => signed(v) + ' ' + t('flex.st'), 0),
      knob('vib', 0, 2, 0.05, v => Math.round(v * 100) + ' %', 1),
      knob('len', 0.5, 2, 0.05, v => Math.round(v * 100) + ' %', 1)),
    box, h('p', { class: 'tip pad-x' }, t('flex.help')));
}
const signed = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(Number.isInteger(Math.round(v * 100) / 100) ? 0 : 2);
