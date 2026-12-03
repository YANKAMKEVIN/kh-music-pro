// Accompagnement (V26) : la grille d'accords du morceau et les musiciens virtuels (batteur, bassiste, pianiste) qui la jouent.
import { t } from '../i18n';
import { S, commit } from '../store';
import { BAND_STYLES, BAR, chordLabel, chordsEnd, detectChords, parseChord, parseProgression, playBand, setChord, type BandPart, type BandRole, type ChordEv, type Track } from '../types';
import { h, toast } from './dom';

const ROLES: BandRole[] = ['drums', 'bass', 'keys'];
const DEFAULTS: Record<BandRole, BandPart> = {
  drums: { role: 'drums', style: 'pop', intensity: 0.6, complexity: 0.4, seed: 1 },
  bass: { role: 'bass', style: 'root', intensity: 0.6, complexity: 0.4, seed: 1 },
  keys: { role: 'keys', style: 'pop', intensity: 0.6, complexity: 0.4, seed: 1 },
};
/** Réglages changés dans la fenêtre et pas encore joués (gardés le temps de la séance ; le morceau ne change qu'au jeu). */
const draft: Partial<Record<BandRole, BandPart>> = {};

export const bandTrack = (role: BandRole): Track | undefined => S.project.tracks.find(x => x.band?.role === role);
/** Réglages en cours d'un musicien : ceux changés dans la fenêtre, sinon ceux de sa piste, sinon les réglages de départ. */
const partOf = (role: BandRole): BandPart => ({ ...(draft[role] ?? bandTrack(role)?.band ?? DEFAULTS[role]) });

/** Fait jouer un musicien sur la grille : crée sa piste ou remplace sa partie. `variant` = nouvelle graine (autre variation). */
export function playMusician(role: BandRole, set: Partial<BandPart> = {}, variant = false): Track | null {
  const p = S.project;
  if (!p.chords?.length) { toast(t('band.noChords'), 'error'); return null; }
  const tr = bandTrack(role), part: BandPart = { ...partOf(role), ...set };
  if (variant) part.seed = 1 + Math.floor(Math.random() * 2 ** 30);
  delete part.clips;
  const out = playBand(p, part, t('band.' + role), p.tracks.length + 1, tr);
  if (!out) return null;
  delete draft[role];
  S.selTrack = out.id; S.selClip = out.band?.clips?.[0] ?? S.selClip;
  commit();
  toast(t(tr ? 'band.updated' : 'band.created', t('band.' + role)));
  return out;
}

/** Accords d'une mesure (de 0) et texte affiché dans sa case. */
const barChords = (b: number) => (S.project.chords ?? []).filter(c => c.s >= b * BAR - 1e-6 && c.s < (b + 1) * BAR - 1e-6);
/**
 * Écrit les accords d'une mesure depuis le texte de sa case : un à quatre accords répartis dans la mesure (« C G » = deux
 * temps chacun en 4/4), « % » ou vide = l'accord précédent continue. Renvoie faux si un accord est illisible.
 */
export function setBarText(b: number, text: string): boolean {
  const toks = text.split(/[\s|,]+/).filter(Boolean).slice(0, 4);
  const parsed = toks.map(x => (x === '%' || x === '-' ? 'keep' as const : parseChord(x)));
  if (parsed.some(x => x === null)) return false;
  const p = S.project;
  p.chords = (p.chords ?? []).filter(c => !(c.s >= b * BAR - 1e-6 && c.s < (b + 1) * BAR - 1e-6));
  parsed.forEach((c, i) => { if (c && c !== 'keep') setChord(p, b * BAR + (i * BAR) / toks.length, c); });
  if (!p.chords.length) delete p.chords;
  return true;
}
/** Pose une grille écrite d'un trait (« C G Am F ») à partir de la mesure 1, à la place de l'ancienne. */
export function writeProgression(text: string): number | null {
  const l = parseProgression(text, 0, BAR);
  if (!l) return null;
  if (l.length) S.project.chords = l; else delete S.project.chords;
  return l.length;
}
/** Reconnaît la grille dans les pistes d'instrument du morceau ; renvoie le nombre d'accords trouvés (rien ne change si 0). */
export function recognizeChords(): number {
  const l = detectChords(S.project);
  if (l.length) S.project.chords = l;
  return l.length;
}
/** Grille par mesure venue de l'analyse d'un enregistrement (V20) : « – » = pas d'accord ; les accords répétés sont fusionnés. */
export function chordsFromBars(names: ({ root: number; q: string } | null)[]): ChordEv[] {
  const out: ChordEv[] = [];
  names.forEach((c, i) => { const last = out[out.length - 1]; if (c && !(last && last.root === c.root && last.q === c.q)) out.push({ s: i * BAR, root: c.root, q: c.q }); });
  return out;
}

export function showBand(focusBar?: number) {
  if (document.getElementById('band')) return;
  const p = S.project;
  let extra = 0;
  const dlg = h('dialog', { id: 'band', 'aria-labelledby': 'band-title' });
  const status = h('p', { class: 'band-status', role: 'status', 'aria-live': 'polite' });
  const say = (msg: string, err = false) => { status.textContent = msg; status.classList.toggle('err', err); };
  const grid = h('ol', { class: 'band-grid', 'aria-label': t('band.grid') });
  const players = h('div', { class: 'band-players' });

  function renderGrid(focus?: number) {
    const bars = Math.max(4, chordsEnd(p) / BAR) + extra;
    grid.replaceChildren();
    for (let b = 0; b < bars; b++) {
      const own = barChords(b), prev = [...(p.chords ?? [])].reverse().find(c => c.s < b * BAR - 1e-6);
      const inp = h('input', {
        type: 'text', value: own.map(chordLabel).join(' '), placeholder: prev ? '%' : '—', autocomplete: 'off', spellcheck: false,
        'aria-label': t('band.bar', b + 1), data: { bar: String(b) },
      });
      inp.onchange = () => {
        if (!setBarText(b, inp.value)) { inp.setAttribute('aria-invalid', 'true'); say(t('band.badChord', inp.value), true); return; }
        commit(); say(''); renderGrid(b); renderPlayers();
      };
      inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); inp.dispatchEvent(new Event('change')); grid.querySelector<HTMLInputElement>(`[data-bar="${b + 1}"]`)?.focus(); } };
      grid.append(h('li', {}, h('small', { 'aria-hidden': 'true' }, String(b + 1)), inp));
    }
    if (focus !== undefined) grid.querySelector<HTMLInputElement>(`[data-bar="${focus}"]`)?.focus();
  }

  const prog = h('input', { type: 'text', placeholder: t('band.progPh'), 'aria-label': t('band.prog'), autocomplete: 'off', spellcheck: false, data: { role: 'band-prog' } });
  const write = () => {
    const n = writeProgression(prog.value);
    if (n === null) { prog.setAttribute('aria-invalid', 'true'); say(t('band.badProg'), true); return; }
    prog.removeAttribute('aria-invalid'); commit(); say(t('band.written', n)); renderGrid(); renderPlayers();
  };
  prog.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); write(); } };

  function renderPlayers() {
    const has = !!p.chords?.length;
    players.replaceChildren();
    for (const role of ROLES) {
      const tr = bandTrack(role), part = partOf(role);
      const keep = (k: keyof BandPart, v: string | number) => { (part as unknown as Record<string, unknown>)[k] = v; draft[role] = { ...part }; };
      const style = h('select', { 'aria-label': t('band.style', t('band.' + role)), data: { role: 'band-style' } },
        ...BAND_STYLES[role].map(s => h('option', { value: s, selected: s === part.style }, t('bandst.' + role + '.' + s))));
      style.onchange = () => keep('style', style.value);
      const range = (k: 'intensity' | 'complexity') => {
        const out = h('span', { class: 'val' }, Math.round(part[k] * 100) + ' %');
        const inp = h('input', { type: 'range', min: '0', max: '100', step: '5', value: String(Math.round(part[k] * 100)), 'aria-label': t('band.' + k, t('band.' + role)), data: { role: 'band-' + k } });
        inp.setAttribute('aria-valuetext', out.textContent!);
        inp.oninput = () => { keep(k, +inp.value / 100); out.textContent = inp.value + ' %'; inp.setAttribute('aria-valuetext', out.textContent); };
        return h('label', { class: 'sl' }, h('span', { class: 'lb' }, t('band.' + k + 'L')), inp, out);
      };
      const go = (variant: boolean) => { if (playMusician(role, {}, variant)) { say(t(variant ? 'band.varied' : 'band.played', t('band.' + role))); renderPlayers(); } };
      players.append(h('section', { class: 'band-card' + (tr ? ' on' : ''), data: { band: role }, 'aria-label': t('band.' + role) },
        h('h3', {}, t('band.icon.' + role) + ' ' + t('band.' + role)),
        h('label', { class: 'fld' }, h('span', {}, t('band.styleL')), style),
        range('intensity'), range('complexity'),
        h('div', { class: 'band-acts' },
          h('button', { class: 'pill accent', disabled: !has, data: { act: 'band-play' }, onclick: () => go(false) }, tr ? t('band.update') : t('band.play')),
          h('button', { class: 'pill', disabled: !has || !tr, title: t('band.variantTip'), data: { act: 'band-variant' }, onclick: () => go(true) }, '🎲 ' + t('band.variant')))));
    }
    const all = h('button', { class: 'pill accent', disabled: !has, data: { act: 'band-all' }, onclick: () => { let n = 0; for (const r of ROLES) if (playMusician(r)) n++; say(t('band.allDone', n)); renderPlayers(); } }, t('band.all'));
    players.append(h('p', { class: 'band-hint' }, has ? '' : t('band.needChords'), all));
  }

  dlg.append(
    h('header', { class: 'sound-head' }, h('h2', { id: 'band-title' }, t('band.title')), h('button', { class: 'pill', data: { act: 'band-close' }, onclick: () => dlg.close() }, t('sounds.close'))),
    h('p', { class: 'tip' }, t('band.intro')),
    h('h3', {}, t('band.grid')),
    h('div', { class: 'band-prog' }, prog, h('button', { class: 'pill', data: { act: 'band-write' }, onclick: write }, t('band.write'))),
    grid,
    h('div', { class: 'band-acts' },
      h('button', { class: 'pill', data: { act: 'band-bar' }, onclick: () => { extra++; renderGrid(Math.max(4, chordsEnd(p) / BAR) + extra - 1); } }, '＋ ' + t('band.addBar')),
      h('button', { class: 'pill', title: t('band.detectTip'), data: { act: 'band-detect' }, onclick: () => { const n = recognizeChords(); if (n) { commit(); say(t('band.detected', n)); renderGrid(); renderPlayers(); } else say(t('band.detectNone'), true); } }, '🔎 ' + t('band.detect')),
      h('button', { class: 'pill', data: { act: 'band-clear' }, onclick: () => { if (!p.chords?.length) return; delete p.chords; extra = 0; commit(); say(t('band.cleared')); renderGrid(); renderPlayers(); } }, t('band.clear'))),
    h('h3', {}, t('band.players')),
    players, status);
  dlg.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dlg.close(); } });
  dlg.addEventListener('close', () => { dlg.remove(); document.getElementById('bBand')?.focus(); });
  document.body.append(dlg); renderGrid(); renderPlayers(); dlg.showModal();
  if (focusBar !== undefined) grid.querySelector<HTMLInputElement>(`[data-bar="${focusBar}"]`)?.focus(); else prog.focus();
}
