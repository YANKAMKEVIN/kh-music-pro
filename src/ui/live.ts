import { arrToSlot, moveSlotTo, newScene, newSlotClip, slotToArr, tapTempo, togglePerfRec } from '../actions';
import { engine } from '../audio/engine';
import { t } from '../i18n';
import { S, commit } from '../store';
import { BAR, BEAT, Clip, ensureSession, launchOf, liveQuant, Track } from '../types';
import { typeIcon } from './icons';
import { followDrag, h, slider } from './dom';
import { openScene, openSlot } from './session-dlg';
import { filterFmt } from './mixer';

/** Vue Live (vue Session, V23) : chaque colonne est une piste, chaque ligne une scène ; les clips de la grille sont à part de l'arrangement. */
export function renderLive(): HTMLElement {
  const p = S.project, scenes = ensureSession(p);
  const cols = p.tracks.map(tr => ({ tr }));
  const grid = h('div', { class: 'lgrid', style: `grid-template-columns:minmax(96px, 128px) repeat(${cols.length}, minmax(132px, 180px))` });
  grid.append(h('div', { class: 'lcorner' }, t('live.scene')));
  for (const { tr } of cols) grid.append(h('div', { class: 'lhead', style: `--c:${tr.color}`, title: tr.name },
    h('span', {}, typeIcon(tr.type, 15), ' ' + tr.name),
    h('button', { class: 'mini mute' + (tr.mute ? ' on' : ''), data: { lmute: tr.id }, title: t('mix.mute'), 'aria-label': `${t('mix.mute')} – ${tr.name}`, 'aria-pressed': String(tr.mute), onclick: () => { tr.mute = !tr.mute; commit(); } }, 'M')));
  scenes.forEach((sc, i) => {
    const info = [sc.bpm ? `${sc.bpm}` : '', sc.sig ? `${sc.sig}/${sc.den ?? 4}` : ''].filter(Boolean).join(' · ');
    grid.append(h('div', { class: 'lslot lsrow', data: { srow: String(i) } },
      h('button', { class: 'lscene', data: { scene: String(i) }, title: t('live.launchScene', i + 1), onclick: () => engine.launchScene(i) },
        h('span', { class: 'lsname' }, `▶ ${sc.name || i + 1}`), info ? h('small', { class: 'lsinfo', data: { role: 'sceneinfo' } }, info) : ''),
      h('button', { class: 'lset', data: { sceneset: String(i) }, title: t('ses.sceneTitle', i + 1), 'aria-label': t('ses.sceneTitle', i + 1), onclick: () => openScene(i) }, '⋯')));
    for (const { tr } of cols) {
      const c = tr.slots![i];
      grid.append(c ? slotCell(tr, c, i) : h('div', { class: 'lslot' },
        h('button', { class: 'lcell none lempty', data: { etrack: tr.id, slot: String(i) }, title: t('ses.newClip', tr.name, i + 1), 'aria-label': t('ses.newClip', tr.name, i + 1), onclick: () => newSlotClip(tr, i) }, h('span', { 'aria-hidden': 'true' }, '＋'))));
    }
  });
  // Une scène de plus, sous la grille.
  grid.append(h('button', { class: 'lscene ladd', data: { act: 'addscene' }, title: t('ses.addScene'), onclick: () => newScene() }, '＋ ' + t('ses.scene')), ...cols.map(() => h('div', { class: 'lgap' })));
  // Prise à la volée (suite, 21/11/2026) : une ligne de boutons ● sous les clips, pour les pistes d'instrument et de batterie.
  grid.append(h('div', { class: 'lcorner lrecl' }, t('live.recRow')));
  for (const { tr } of cols) grid.append(tr.type === 'synth' || tr.type === 'drums'
    ? h('button', { class: 'lcell lrec', style: `--c:${tr.color}`, data: { rec: tr.id }, title: t('live.recTip', tr.name, t(p.liveLen > 1 ? 'ed.bars' : 'ed.bar', p.liveLen)), 'aria-label': t('live.recTip', tr.name, t(p.liveLen > 1 ? 'ed.bars' : 'ed.bar', p.liveLen)), 'aria-pressed': 'false',
      onclick: () => { S.selTrack = tr.id; engine.recordLive(tr.id, p.liveLen); } }, h('span', { class: 'lrdot', 'aria-hidden': 'true' }, '●'), ' ' + t('live.rec'))
    : h('div', { class: 'lcell none' }));
  grid.append(h('button', { class: 'lscene stopall', data: { act: 'stopall' }, title: t('live.stopAll'), onclick: () => engine.stop() }, '■'));
  for (const { tr } of cols) grid.append(h('button', { class: 'lstop', data: { stop: tr.id }, title: t('live.stop', tr.name), 'aria-label': t('live.stop', tr.name), onclick: () => engine.launch(tr.id, null) }, '■'));

  const filt = slider(t('live.filter'), -1, 1, 0.01, p.filter, v => p.filter = Math.abs(v) < 0.04 ? 0 : v, filterFmt, 'wide', false, 0);
  // Effets momentanés : actifs tant que le bouton est maintenu.
  const fxBtn = (name: string) => {
    const b = h('button', { class: 'pill fx', data: { fx: name }, title: t('fx.tip') }, t('fx.' + name));
    // L'effet tenu est suivi hors du bouton : un redessin pendant l'appui (autre doigt, bouton MIDI) ne le laisse plus allumé.
    const set = (on: boolean) => { engine.fx(name, on); document.querySelectorAll(`[data-fx="${name}"]`).forEach(x => x.classList.toggle('on', on)); };
    if (engine.fxOn.has(name)) b.classList.add('on');
    b.onpointerdown = e => {
      e.preventDefault(); const id = e.pointerId; set(true);
      const up = (u: PointerEvent) => { if (u.pointerId !== id) return; set(false); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
      addEventListener('pointerup', up); addEventListener('pointercancel', up);
    };
    b.onkeydown = e => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
        e.preventDefault(); e.stopPropagation(); set(true);
        const up = (u: KeyboardEvent) => { if (u.key !== e.key) return; u.stopPropagation(); set(false); removeEventListener('keyup', up, true); removeEventListener('blur', off); };
        const off = () => { set(false); removeEventListener('keyup', up, true); removeEventListener('blur', off); };
        addEventListener('keyup', up, true); addEventListener('blur', off);
      }
    };
    return b;
  };
  const lq = h('select', { 'aria-label': t('live.q'), title: t('live.qTip'), data: { role: 'liveq' } }, ...[[0, t('grid.bar')], [4, t('grid.beat')], [1, t('live.now')]].map(([v, l]) => h('option', { value: String(v), selected: p.liveQ === v }, String(l))));
  lq.onchange = () => { p.liveQ = +lq.value; commit(); };
  const ll = h('select', { 'aria-label': t('live.recLen'), title: t('live.recLen'), data: { role: 'livelen' } }, ...[1, 2, 4, 8].map(n => h('option', { value: String(n), selected: p.liveLen === n }, t(n > 1 ? 'ed.bars' : 'ed.bar', n))));
  ll.onchange = () => { p.liveLen = +ll.value; commit(); };
  const perf = h('div', { class: 'perf' },
    h('h3', {}, t('live.perf')), h('label', { class: 'fld' }, t('live.q'), lq), h('label', { class: 'fld' }, t('live.recLen'), ll), filt,
    h('div', { class: 'fxgrid' }, fxBtn('echo'), fxBtn('reverb'), fxBtn('stut8'), fxBtn('stut16')),
    h('button', { class: 'pill', data: { act: 'filter0' }, onclick: () => { p.filter = 0; commit(); } }, t('live.filterReset')),
    h('button', { class: 'pill perfrec' + (engine.perfArm ? ' on' : ''), data: { act: 'perfrec' }, 'aria-pressed': String(engine.perfArm), title: t('ses.perfTip'), onclick: togglePerfRec }, h('span', { class: 'lrdot', 'aria-hidden': 'true' }, '●'), ' ' + t('ses.perfRec')),
    h('button', { class: 'pill big', data: { act: 'tap' }, onclick: tapTempo }, `${t('top.tap')} · ${p.bpm} BPM`),
    h('p', { class: 'tip' }, t('live.help')));
  queueMicrotask(refreshLive);
  return h('div', { class: 'live' }, h('div', { class: 'lscroll' }, cols.length ? grid : h('p', { class: 'bigtip' }, t('hint.noTracks'))), perf);
}

/** Met à jour l'état des cases (en lecture / en attente) et des scènes sans reconstruire la grille. */
export function refreshLive() {
  const rows = { on: new Set<string>(), next: new Set<string>() };
  document.querySelectorAll<HTMLElement>('.lcell[data-clip]').forEach(el => {
    const tid = el.dataset.track!, cid = el.dataset.clip!, active = engine.liveActive.get(tid)?.clipId === cid, queued = engine.liveQueued.get(tid) === cid;
    el.classList.toggle('playing', active && engine.liveQueued.get(tid) === undefined);
    el.classList.toggle('queued', queued);
    el.classList.toggle('ending', active && engine.liveQueued.has(tid) && !queued);
    if (active) rows.on.add(el.dataset.row!);
    if (queued) rows.next.add(el.dataset.row!);
    if (!active) el.style.removeProperty('--p');
    if (!queued) el.querySelector('.lcount')!.textContent = '';
  });
  // Prise à la volée : bouton en attente de la mesure, puis allumé pendant la prise ; le clip qui se remplit est marqué.
  const r = engine.liveRec;
  document.querySelectorAll<HTMLElement>('.lrec').forEach(b => {
    const mine = r?.trackId === b.dataset.rec;
    b.classList.toggle('armed', mine && r!.from === null); b.classList.toggle('on', mine && r!.from !== null);
    b.setAttribute('aria-pressed', String(!!mine));
  });
  document.querySelectorAll<HTMLElement>('.lcell[data-clip]').forEach(el => el.classList.toggle('recording', !!r?.clipId && el.dataset.clip === r.clipId));
  // Scène en cours : tous les clips qui jouent sont sur sa ligne. Scène attendue : tous les clips en attente y sont.
  document.querySelectorAll<HTMLElement>('.lscene[data-scene]').forEach(b => {
    const i = b.dataset.scene!, on = rows.on.size === 1 && rows.on.has(i), next = rows.next.size === 1 && rows.next.has(i) && !on;
    b.classList.toggle('on', on); b.classList.toggle('next', next);
    if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    b.title = t(on ? 'live.sceneOn' : 'live.launchScene', +i + 1);
  });
}

/** Part déjà jouée de la boucle d'un clip (0..1), `step` étant la position du Live et `since` le pas où le clip est parti. */
export const loopPart = (step: number, since: number, len: number) => (len > 0 ? ((((step - since) % len) + len) % len) / len : 0);
/** Temps restants avant le prochain départ possible, sur une grille de `q` pas (mesure ou temps) ; 0 si le départ est immédiat. */
export const beatsToLaunch = (step: number, q: number, beat = 4) => (q <= 1 ? 0 : Math.ceil((q - (((step % q) + q) % q)) / beat - 1e-6));

/** À chaque image, en Live : la case qui joue se remplit au fil de sa boucle, la case en attente compte les temps avant son départ. */
export function updateLive() {
  if (engine.mode !== 'live' || !engine.playing) return;
  const step = engine.currentStep(), left = beatsToLaunch(step, liveQuant(S.project.liveQ), BEAT);
  document.querySelectorAll<HTMLElement>('.lcell.playing, .lcell.ending').forEach(el => {
    const a = engine.liveActive.get(el.dataset.track!);
    if (a) el.style.setProperty('--p', loopPart(step, a.since, +el.dataset.len!).toFixed(3));
  });
  document.querySelectorAll<HTMLElement>('.lcell.queued .lcount').forEach(el => { const txt = left ? String(left) : ''; if (el.textContent !== txt) el.textContent = txt; });
}

const MODE_ICON: Record<string, string> = { gate: '⊓', toggle: '⇄', repeat: '↺' };
/** Case pleine : bouton de lancement (appui, relâchement, glissé) et bouton ⋯ de ses réglages. */
function slotCell(tr: Track, c: Clip, i: number): HTMLElement {
  const l = launchOf(c), fol = (c.launch?.follow ?? 'none') !== 'none' || (c.launch?.follow2 ?? 'none') !== 'none';
  const label = t('live.launch', c.name) + (l.mode !== 'trigger' ? ` (${t('ses.m.' + l.mode)})` : '');
  const b = h('button', { class: 'lcell', style: `--c:${tr.color}`, title: label, 'aria-label': label,
    data: { track: tr.id, clip: c.id, row: String(i), slot: String(i), len: String(c.len), mode: l.mode } },
  h('span', { class: 'lplay' }, '▶'), h('span', { class: 'lname' }, c.name),
  l.mode !== 'trigger' ? h('i', { class: 'lmode', 'aria-hidden': 'true' }, MODE_ICON[l.mode]) : '',
  l.legato ? h('i', { class: 'lmode', 'aria-hidden': 'true' }, '∿') : '',
  fol ? h('i', { class: 'lmode lfol', 'aria-hidden': 'true' }, '⤳') : '',
  h('i', { class: 'lcount', 'aria-hidden': 'true' }));
  b.onpointerdown = e => slotPointer(e, b, tr, c, i);
  // Clavier : Entrée ou Espace appuyé = appui, relâché = relâchement (les modes « tenir » et « répéter » suivent la touche).
  b.onkeydown = e => {
    if ((e.key !== ' ' && e.key !== 'Enter') || e.repeat || e.ctrlKey || e.metaKey) return;
    e.preventDefault(); e.stopPropagation(); engine.press(tr.id, c.id);
    const up = (u: KeyboardEvent) => { if (u.key !== e.key) return; removeEventListener('keyup', up, true); engine.release(tr.id, c.id); };
    addEventListener('keyup', up, true);
  };
  // Clic sans pointeur (lecteur d'écran, accès par contacteur) : un appui bref.
  b.onclick = e => { if (e.detail === 0) { engine.press(tr.id, c.id); engine.release(tr.id, c.id); } };
  b.oncontextmenu = e => { e.preventDefault(); openSlot(tr.id, i); };
  return h('div', { class: 'lslot' }, b,
    h('button', { class: 'lset', data: { slotset: c.id }, title: t('ses.slotTitle', tr.name, i + 1), 'aria-label': t('ses.slotTitle', tr.name, i + 1), onclick: () => openSlot(tr.id, i) }, '⋯'));
}

/** Où tombe un glissé : une case de la grille, ou une piste de l'arrangement (au pas visé). */
function dropAt(x: number, y: number): { track: Track; slot: number } | { track: Track; step: number } | null {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  const cell = el?.closest<HTMLElement>('.lslot')?.querySelector<HTMLElement>('[data-slot]');
  if (cell) { const tr = S.project.tracks.find(z => z.id === (cell.dataset.track ?? cell.dataset.etrack)); return tr ? { track: tr, slot: +cell.dataset.slot! } : null; }
  const lane = el?.closest<HTMLElement>('.lane[data-id]');
  if (lane) {
    const tr = S.project.tracks.find(z => z.id === lane.dataset.id);
    const step = Math.max(0, Math.round((x - lane.getBoundingClientRect().left) / S.px / BAR) * BAR);
    return tr ? { track: tr, step } : null;
  }
  return null;
}
/**
 * Appui sur une case : « tenir » et « répéter » partent dès l'appui et s'arrêtent au relâchement ; les autres modes partent au
 * relâchement s'il n'y a pas eu de glissé. Glisser la case la déplace dans la grille (Alt ou Ctrl : la copie) ou la copie dans
 * l'arrangement. Appui long au doigt : réglages du clip.
 */
function slotPointer(e: PointerEvent, b: HTMLElement, tr: Track, c: Clip, i: number) {
  if (e.button !== 0) return;
  const held = launchOf(c).mode === 'gate' || launchOf(c).mode === 'repeat';
  if (held) engine.press(tr.id, c.id);
  const sx = e.clientX, sy = e.clientY;
  let ghost: HTMLElement | null = null, over: HTMLElement | null = null;
  const hold = e.pointerType !== 'mouse' && !held ? window.setTimeout(() => { stop(); openSlot(tr.id, i); }, 550) : 0;
  const mark = (x: number, y: number) => {
    over?.classList.remove('droptgt'); over = null;
    const d = dropAt(x, y); if (!d) return;
    over = 'slot' in d ? document.querySelector<HTMLElement>(`.lslot [data-slot="${d.slot}"][data-track="${d.track.id}"], .lslot [data-slot="${d.slot}"][data-etrack="${d.track.id}"]`)?.parentElement ?? null
      : document.querySelector<HTMLElement>(`.lane[data-id="${d.track.id}"]`);
    over?.classList.add('droptgt');
  };
  const end = () => { clearTimeout(hold); ghost?.remove(); over?.classList.remove('droptgt'); };
  const stop = followDrag(e, mv => {
    if (!ghost && !held && Math.hypot(mv.clientX - sx, mv.clientY - sy) > 10) {
      clearTimeout(hold);
      ghost = h('div', { class: 'lghost', style: `--c:${tr.color}` }, c.name); document.body.append(ghost);
    }
    if (ghost) { ghost.style.left = mv.clientX + 8 + 'px'; ghost.style.top = mv.clientY + 8 + 'px'; mark(mv.clientX, mv.clientY); }
  }, up => {
    const dragged = !!ghost; end();
    if (held) { engine.release(tr.id, c.id); return; }
    if (!dragged) { if (up.timeStamp - e.timeStamp < 550 || e.pointerType === 'mouse') engine.press(tr.id, c.id); return; }
    const d = dropAt(up.clientX, up.clientY);
    if (!d) return;
    if ('slot' in d) moveSlotTo(tr, i, d.track, d.slot, up.altKey || up.ctrlKey || up.metaKey);
    else slotToArr(tr, i, d.step, d.track);
  }, () => { end(); if (held) engine.release(tr.id, c.id); });
  b.focus({ preventScroll: true });
}
/** Glissé d'un clip de l'arrangement lâché sur une case de la grille : il y est copié. Renvoie vrai si c'est le cas. */
export function dropOnSession(trackId: string, clipId: string, x: number, y: number, before: () => void): boolean {
  const d = dropAt(x, y);
  if (!d || !('slot' in d)) return false;
  before(); arrToSlot(trackId, clipId, d.track.id, d.slot);
  return true;
}
