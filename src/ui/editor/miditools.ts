// V28 — Interface du MIDI créatif dans l'éditeur : groove du clip, outils MIDI (strum, rythme, variation, hasard),
// accord mémorisé, et vue pas à pas des notes (séquenceur).
import { commitClipGroove, deleteGroove, extractGroove, grooveName, memorizeChord, randomizeNotes, rhythmNotes, setGroove, strumNotes, varyNotes } from '../../actions/midi';
import { engine } from '../../audio/engine';
import { t } from '../../i18n';
import { GROOVES } from '../../model/groove';
import { stepInScale } from '../../model/miditools';
import { commit, emit, S } from '../../store';
import { BAR, BEAT, snapToScale, type Clip, type Note, type Track } from '../../types';
import { clamp, followDrag, h, pct, slider } from '../dom';
import { noteName } from './names';
import { setEdGrid } from '../editor';

const pill = (act: string, label: string | Node, fn: () => void, tip = '') => h('button', { class: 'pill', data: { act }, title: tip || undefined, onclick: fn }, label);

// ---------- Groove ----------
/** Menu « Groove » d'un clip de notes ou de batterie : choix, dosage, groove tiré du clip, application définitive. */
export function grooveMenu(c: Clip) {
  const d = h('details', { class: 'menu tmenu gmenu' });
  const cur = c.groove, own = S.project.grooves ?? [];
  const sel = h('select', { 'aria-label': t('groove.label'), data: { role: 'groove' } },
    h('option', { value: '' }, t('groove.off')),
    h('optgroup', { label: t('groove.factory') }, ...GROOVES.map(g => h('option', { value: g.id, selected: cur?.id === g.id }, t('groove.' + g.id)))),
    own.length ? h('optgroup', { label: t('groove.mine') }, ...own.map(g => h('option', { value: g.id, selected: cur?.id === g.id }, g.name))) : null);
  sel.onchange = () => setGroove(sel.value);
  const amt = slider(t('groove.amt'), 0, 1.3, 0.05, cur?.amt ?? 1, v => { if (c.groove) c.groove.amt = v; }, pct, 'gamt', false, 1);
  if (!cur) amt.querySelector('input')!.disabled = true;
  const mine = cur && own.some(g => g.id === cur.id);
  d.append(
    h('summary', { class: 'pill' + (cur ? ' on' : ''), title: t('groove.tip'), data: { act: 'gmenu' } }, '≈ ' + (cur ? grooveName(cur.id) : t('groove.label'))),
    h('div', { class: 'menu-list' },
      h('label', { class: 'fld' }, t('groove.label'), sel), amt,
      h('p', { class: 'tip' }, t('groove.help')),
      pill('gextract', '⇣ ' + t('groove.extract'), () => { const id = extractGroove(); if (id) setGroove(id); }, t('groove.extractTip')),
      cur && c.notes && pill('gcommit', '✓ ' + t('groove.commit'), () => { d.open = false; commitClipGroove(); }, t('groove.commitTip')),
      mine && pill('gdelete', '✕ ' + t('groove.delete'), () => deleteGroove(cur!.id))));
  return d;
}

// ---------- Outils MIDI ----------
/** Menu « Outils MIDI » du piano roll : agit sur les notes choisies, sinon sur tout le clip. */
export function midiToolsMenu(target: () => Note[]) {
  const d = h('details', { class: 'menu tmenu mtmenu' }), m = S.mt;
  const go = (fn: () => void) => () => { d.open = false; fn(); };
  const num = (role: string, label: string, min: number, max: number, v: number, set: (x: number) => void) => {
    const s = h('select', { 'aria-label': label, data: { role } }, ...Array.from({ length: max - min + 1 }, (_, i) => h('option', { value: String(min + i), selected: v === min + i }, String(min + i))));
    s.onchange = () => set(+s.value); return h('label', { class: 'fld' }, label, s);
  };
  const div = h('select', { 'aria-label': t('mt.div'), data: { role: 'mtdiv' } }, ...[[1, '1/16'], [2, '1/8'], [4, '1/4']].map(([v, l]) => h('option', { value: String(v), selected: m.div === v }, String(l))));
  div.onchange = () => { m.div = +div.value; };
  d.append(
    h('summary', { class: 'pill', title: t('mt.tip'), data: { act: 'mtmenu' } }, '✦ ' + t('mt.menu')),
    h('div', { class: 'menu-list mtlist' },
      h('h4', {}, t('mt.strum')),
      slider(t('mt.strumAmt'), 0.05, 1, 0.05, m.strum, v => { m.strum = v; }, v => `${Math.round(v * 100)} %`, 'mtstrum', true),
      h('div', { class: 'mirow' },
        pill('strumup', '↗ ' + t('mt.up'), go(() => strumNotes(target(), m.strum, 'up'))),
        pill('strumdown', '↘ ' + t('mt.down'), go(() => strumNotes(target(), m.strum, 'down')))),
      h('h4', {}, t('mt.rhythm')),
      h('div', { class: 'mirow' },
        num('mtk', t('mt.hits'), 1, 16, m.k, x => { m.k = x; }), num('mtn', t('mt.steps'), 2, 16, m.n, x => { m.n = x; }),
        h('label', { class: 'fld' }, t('mt.div'), div), num('mtrot', t('mt.rot'), 0, 15, m.rot, x => { m.rot = x; })),
      pill('rhythm', '◔ ' + t('mt.rhythmGo'), go(() => rhythmNotes(target(), { k: Math.min(m.k, m.n), n: m.n, div: m.div, rot: m.rot })), t('mt.rhythmTip')),
      h('h4', {}, t('mt.vary')),
      slider(t('mt.varyAmt'), 0.1, 1, 0.05, m.vary, v => { m.vary = v; }, pct, 'mtvary', true),
      pill('vary', '∿ ' + t('mt.varyGo'), go(() => varyNotes(target(), m.vary, ++m.seed)), t('mt.varyTip')),
      h('h4', {}, t('mt.random')),
      slider(t('mt.rPitch'), 0, 1, 0.05, m.rp / 12, v => { m.rp = Math.round(v * 12); }, v => `± ${Math.round(v * 12)}`, 'mtrp', true),
      slider(t('mt.rVel'), 0, 1, 0.05, m.rv, v => { m.rv = v; }, pct, 'mtrv', true),
      slider(t('mt.rTime'), 0, 1, 0.05, m.rt, v => { m.rt = v; }, pct, 'mtrt', true),
      pill('randomize', '⚄ ' + t('mt.randomGo'), go(() => randomizeNotes(target(), { pitch: m.rp / 12, vel: m.rv, time: m.rt }, ++m.seed)), t('mt.randomTip'))));
  return d;
}

/** Bouton « Mémoriser » de l'accord tenu (chord trigger). */
export const memorizeButton = () => pill('cmem', '◈ ' + t('cm.memorize'), () => { if (memorizeChord()) emit(); }, t('cm.tip'));

// ---------- Vue pas à pas ----------
const ROWS = 16;
let base = -1, baseOwner = '', pos = { r: 0, s: 0 };
/** Hauteurs des lignes, de la plus haute à la plus basse : 16 degrés de la gamme du projet (ou demi-tons) à partir de `base`. */
export function stepRows(lo: number): number[] {
  const P = S.project, out: number[] = [];
  let p = P.scale !== 'off' ? snapToScale(P, lo) : lo;
  for (let i = 0; i < ROWS; i++) { out.push(p); p = stepInScale(P, p, 1); }
  return out.reverse();
}
const at = (c: Clip, p: number, s: number) => c.notes!.filter(n => n.p === p && n.s >= s - 1e-6 && n.s < s + 1 - 1e-6);

/** Séquenceur de notes : une case par double-croche et par degré ; clic = note d'un pas, Maj ou clic droit = note douce. */
export function stepSeq(tr: Track, c: Clip): HTMLElement {
  if (baseOwner !== c.id || base < 0) {
    baseOwner = c.id;
    const ps = c.notes!.map(n => n.p);
    base = ps.length ? clamp(Math.min(...ps), 24, 96 - 12) : 48 + S.project.key;
  }
  const rows = stepRows(base), cols = c.patLen!;
  pos = { r: clamp(pos.r, 0, ROWS - 1), s: clamp(pos.s, 0, cols - 1) };
  const grid = h('div', { class: 'dgrid sgrid ed-grid', role: 'group', 'aria-label': t('step.grid'), style: '--cw:30px' });
  rows.forEach((p, r) => {
    const line = h('div', { class: 'drow' }, h('button', { class: 'dlabel', title: t('step.listen'), onclick: () => engine.previewNote(tr, p) }, h('span', {}, noteName(p))));
    for (let s = 0; s < cols; s++) {
      const ns = at(c, p, s), v = ns.length ? Math.max(...ns.map(n => n.v)) : 0, hold = !v && c.notes!.some(n => n.p === p && n.s < s - 1e-6 && n.s + n.l > s + 1e-6);
      line.append(h('button', {
        class: `cell${v ? ' on' : ''}${v && v < 0.7 ? ' soft' : ''}${hold ? ' hold' : ''}${Math.floor(s / BEAT) % 2 ? ' alt' : ''}${s > 0 && s % BAR === 0 ? ' barstart' : ''}${s % 8 === 0 ? ' page' : ''}`,
        data: { r: String(r), s: String(s) }, 'aria-label': `${noteName(p)} ${s + 1}`, 'aria-pressed': String(!!v), tabindex: r === pos.r && s === pos.s ? '0' : '-1',
      }));
    }
    grid.append(line);
  });
  const set = (el: HTMLElement, v: number) => {
    const p = rows[+el.dataset.r!], s = +el.dataset.s!, ns = at(c, p, s);
    if (!v) { if (!ns.length) return; c.notes = c.notes!.filter(n => !ns.includes(n)); }
    else if (ns.length) { if (ns.every(n => n.v === v)) return; ns.forEach(n => { n.v = v; }); }
    else { c.notes!.push({ p, s, l: 1, v, ...(tr.art ? { art: tr.art } : {}) }); if (!engine.playing) engine.previewNote(tr, p); }
    el.classList.toggle('on', !!v); el.classList.toggle('soft', v > 0 && v < 0.7); el.setAttribute('aria-pressed', String(!!v));
  };
  grid.onpointerdown = e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.cell'); if (!el) return;
    e.preventDefault();
    const cur = at(c, rows[+el.dataset.r!], +el.dataset.s!)[0]?.v ?? 0;
    const v = e.shiftKey || e.button === 2 ? (cur && cur < 0.7 ? 0.9 : 0.5) : cur ? 0 : 0.9;
    set(el, v);
    followDrag(e, ev => { const x = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('.cell'); if (x && grid.contains(x)) set(x, v); }, () => commit());
  };
  grid.oncontextmenu = e => e.preventDefault();
  grid.addEventListener('focusin', e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.cell'); if (!el) return;
    pos = { r: +el.dataset.r!, s: +el.dataset.s! };
    grid.querySelectorAll<HTMLElement>('.cell[tabindex="0"]').forEach(x => { if (x !== el) x.tabIndex = -1; }); el.tabIndex = 0;
  });
  grid.onkeydown = e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.cell'); if (!el) return;
    const r = +el.dataset.r!, s = +el.dataset.s!;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); set(el, at(c, rows[r], s).length ? 0 : 0.9); commit(); return; }
    const to = ({ ArrowRight: [r, s + 1], ArrowLeft: [r, s - 1], ArrowDown: [r + 1, s], ArrowUp: [r - 1, s], Home: [r, 0], End: [r, cols - 1] } as Record<string, number[]>)[e.key];
    if (to && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault(); e.stopPropagation();
      grid.querySelector<HTMLElement>(`.cell[data-r="${clamp(to[0], 0, ROWS - 1)}"][data-s="${clamp(to[1], 0, cols - 1)}"]`)?.focus();
    }
  };
  grid.append(h('div', { class: 'ed-ph' }));
  setEdGrid(34, 1);
  const shift = (n: number) => { base = clamp(n, 24, 96 - 12); emit(); };
  const bar = h('div', { class: 'tools' },
    h('span', { class: 'tip' }, t('step.range', noteName(rows[ROWS - 1]), noteName(rows[0]))),
    pill('stepdown', '▼', () => shift(base - 12), t('step.down')), pill('stepup', '▲', () => shift(base + 12), t('step.up')));
  bar.querySelectorAll('button').forEach(b => b.setAttribute('aria-label', b.title));
  return h('div', { class: 'escroll stepwrap' }, bar, grid);
}
