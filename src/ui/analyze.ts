import { engine } from '../audio/engine';
import { analyzers, dropTestAnalyzers } from '../analysis';
import { addPartAsTrack, warpNotes } from '../analysis/build';
import type { Ctx, Result } from '../analysis/types';
import { addTexts, t } from '../i18n';
import { S, amend } from '../store';
import { fitVolume, shapePart, stemFor } from '../analysis/fidelity';
import { stemInProject, stemTrack } from '../analysis/stems';
import { h, toast } from './dom';
import { clock } from './library';

addTexts({
  'an.menu': ['Du son à la séquence…', 'From audio to sequence…', 'Del audio a la secuencia…'],
  'an.title': ['Du son à la séquence', 'From audio to sequence', 'Del audio a la secuencia'],
  'an.intro': ['Charge un son (MP3, WAV…) : KH Music Pro retrouve le chant, les notes, le tempo et les instruments, et les ajoute au morceau.', 'Load a sound (MP3, WAV…): KH Music Pro finds the vocal line, notes, tempo and instruments, and adds them to the song.', 'Carga un sonido (MP3, WAV…): KH Music Pro encuentra la voz, las notas, el tempo y los instrumentos, y los añade a la canción.'],
  'an.pick': ['Choisir un son…', 'Choose a sound…', 'Elegir un sonido…'],
  'an.none': ['Aucun son chargé.', 'No sound loaded.', 'Ningún sonido cargado.'],
  'an.loaded': ['{0} · {1}', '{0} · {1}', '{0} · {1}'],
  'an.badFile': ['Ce fichier n\'est pas un son lisible.', 'This file is not a readable sound.', 'Este archivo no es un sonido legible.'],
  'an.run': ['Lancer', 'Run', 'Iniciar'],
  'an.cancel': ['Annuler', 'Cancel', 'Cancelar'],
  'an.done': ['Terminé', 'Done', 'Terminado'],
  'an.failed': ['L\'analyse a échoué : {0}', 'Analysis failed: {0}', 'El análisis falló: {0}'],
  'an.noAnalyzer': ['Aucune analyse disponible pour l\'instant.', 'No analysis available yet.', 'Ningún análisis disponible por ahora.'],
  'an.parts': ['Parties trouvées', 'Parts found', 'Partes encontradas'],
  'an.addPart': ['Ajouter au morceau', 'Add to song', 'Añadir a la canción'],
  'an.addAgain': ['Ajouter encore', 'Add again', 'Añadir otra vez'],
  'an.inSong': ['✓ Ajoutée au morceau : une nouvelle piste en bas de la liste des pistes', '✓ Added to the song: a new track at the bottom of the track list', '✓ Añadida a la canción: una pista nueva al final de la lista de pistas'],
  'an.addTip': ['Ajouter « {0} » au morceau, en nouvelle piste', 'Add “{0}” to the song as a new track', 'Añadir «{0}» a la canción como pista nueva'],
  'an.partInfo': ['{0} notes', '{0} notes', '{0} notas'],
  'an.added': ['« {0} » ajoutée au morceau.', '“{0}” added to the song.', '«{0}» añadida a la canción.'],
  'an.fitted': ['« {0} » calée sur sa vraie piste : volume {1} dB, nuances reprises.', '“{0}” matched to its real stem: volume {1} dB, dynamics kept.', '«{0}» ajustada a su pista real: volumen {1} dB, matices conservados.'],
  'an.fitInfo': ['Calée sur la vraie piste : volume {0} dB', 'Matched to the real stem: volume {0} dB', 'Ajustada a la pista real: volumen {0} dB'],
  'an.fitting': ['Réglage du volume sur la vraie piste…', 'Matching the volume to the real stem…', 'Ajustando el volumen a la pista real…'],
  'an.dropped': ['{0} notes retirées : la vraie piste est muette à cet endroit', '{0} notes removed: the real stem is silent there', '{0} notas quitadas: la pista real está en silencio ahí'],
  'an.realAdded': ['« {0} » ajoutée en sourdine : sa vraie piste séparée, plus juste, joue à sa place.', '“{0}” added muted: its real separated stem, more accurate, plays instead.', '«{0}» añadida en silencio: su pista separada real, más fiel, suena en su lugar.'],
  'an.realInfo': ['Notes en sourdine : la vraie piste séparée sonne à leur place (réactivez la piste de notes pour les entendre)', 'Notes muted: the real separated stem plays instead (unmute the notes track to hear them)', 'Notas en silencio: suena la pista separada real (active la pista de notas para oírlas)'],
  'an.voices': ['{0} notes étouffées : {1} notes au plus en même temps', '{0} notes muted: {1} notes at most at once', '{0} notas apagadas: {1} notas como máximo a la vez'],
  'an.chip': ['🎧 {0} · {1} %', '🎧 {0} · {1} %', '🎧 {0} · {1} %'],
  'an.chipTip': ['Calcul en cours : rouvrir « Du son à la séquence »', 'Working: reopen “From audio to sequence”', 'Calculando: reabrir «Del audio a la secuencia»'],
  'an.bgDone': ['« {0} » est terminé.', '“{0}” is done.', '«{0}» ha terminado.'],
  'an.open': ['Voir', 'View', 'Ver'],
  'an.personal': ['Pour un usage personnel : publier une reprise demande les droits du morceau.', 'For personal use: publishing a cover requires the song\'s rights.', 'Para uso personal: publicar una versión requiere los derechos de la canción.'],
});

/** État de l'analyse en cours : le son chargé et ce qui a été trouvé. Gardé tant que la page est ouverte. */
export const AN: Ctx = {
  source: null,
  result: { parts: [] },
  input(stem) { const b = stem && AN.result.stems?.[stem]; return b || AN.source!.buffer; },
};
const running = new Map<string, AbortController>();
const progress = new Map<string, number>();

/** Charge un son déjà décodé (sert aussi à la QA). Efface les résultats précédents. */
export function loadSource(name: string, buffer: AudioBuffer) {
  for (const c of running.values()) c.abort();
  running.clear(); progress.clear();
  AN.source = { name, buffer }; AN.result = { parts: [] } as Result; fits.clear();
  render();
}

/** Oublie le son et les résultats (QA). */
export function resetAnalysis() { for (const c of running.values()) c.abort(); running.clear(); progress.clear(); fits.clear(); AN.source = null; AN.result = { parts: [] }; dropTestAnalyzers(); dlg()?.remove(); document.getElementById('anChip')?.remove(); }

export async function loadFile(f: File) {
  try { loadSource(f.name, await engine.decode(await f.arrayBuffer())); }
  catch { toast(t('an.badFile'), 'error'); }
}

/** Lance une analyse par son identifiant ; renvoie quand elle est finie (sert aussi à la QA). */
export async function runAnalyzer(id: string) {
  const a = analyzers().find(x => x.id === id);
  if (!a || !AN.source || running.has(id)) return;
  const ctl = new AbortController(); running.set(id, ctl); progress.set(id, 0); render(); paintChip();
  let ok = false;
  try { await a.run(AN, f => { progress.set(id, f); paintProgress(id); paintChip(); }, ctl.signal); progress.set(id, 1); ok = !ctl.signal.aborted; }
  catch (e) { progress.delete(id); if (!ctl.signal.aborted) toast(t('an.failed', String((e as Error)?.message || e)), 'error'); }
  finally { running.delete(id); render(); paintChip(); }
  // Fenêtre fermée pendant le calcul (on a continué à travailler) : un message le dit, avec un bouton pour revenir aux résultats.
  if (ok && !dlg()?.open) toast(t('an.bgDone', a.title()), 'info', { action: { label: t('an.open'), fn: showAnalyze } });
}

/** Ajout d'une partie, pour l'affichage et la QA : piste séparée lue, notes retirées ou étouffées, volume calé (dB, null tant
 *  que le calcul tourne ou s'il est impossible). `done` se résout quand le volume est réglé. */
export interface Fit {
  /** partie ajoutée en sourdine, sa vraie piste séparée sonnant à sa place (guitare, piano) */
  real?: boolean; realAdded?: boolean; stem: string | null; dropped: number; cut: number; voices: number; db: number | null; vol: number | null; pending: boolean; done: Promise<void> }
export const fits = new Map<string, Fit>();

/** Ajoute une partie au morceau. Si sa vraie piste séparée existe, la partie en reprend les nuances (force de chaque note) et,
 *  juste après l'ajout, le volume de la piste est calé sur celui de la vraie piste (un seul Ctrl+Z annule le tout). */
export function addPart(id: string) {
  const part = AN.result.parts.find(p => p.id === id);
  if (!part) return null;
  const stemName = part.kind === 'drums' ? null : stemFor(part, AN.result), stem = stemName ? AN.result.stems![stemName]! : null;
  const shaped = part.kind === 'drums' ? { notes: part.notes, dropped: 0, cut: 0 } : shapePart(part, stem);
  const tr = addPartAsTrack({ ...part, notes: warpNotes(AN.result, shaped.notes) }, AN.result.bpm || S.project.bpm, { fromSec: AN.result.beatOffset || 0, grid: part.kind === 'melody' ? 0.25 : 0.5 });  // grille fine : le phrasé d'origine est gardé
  // Guitare et piano : les notes trouvées dans des accords restent approximatives (notes en trop, restes de percussions dans la
  // piste séparée). Quand l'instrument a sa propre piste séparée, c'est elle qu'on entend : elle est ajoutée au-dessus de la
  // partie, et la partie rejouée est ajoutée en sourdine (notes à modifier, à réentendre en la réactivant). Même pas d'annulation.
  const real = (part.kind === 'guitar' || part.kind === 'piano') && stemName === part.kind ? stemName : null;
  let realAdded = false;
  if (real) amend(() => {
    tr.mute = true;
    if (stemInProject(AN as Ctx, real)) return;
    const st = stemTrack(AN as Ctx, real, S.project.tracks.filter(x => x.type === 'audio').length + 1);
    if (st) { S.project.tracks.splice(S.project.tracks.indexOf(tr), 0, st); realAdded = true; }
  });
  const fit: Fit = { stem: stemName, dropped: shaped.dropped, cut: shaped.cut, voices: part.kind === 'guitar' ? 6 : 10, db: null, vol: null, pending: !!stem, done: Promise.resolve(), real: !!real, realAdded };
  fits.set(id, fit);
  toast(real ? t('an.realAdded', part.name) : t('an.added', part.name));
  if (stem) fit.done = fitVolume(part, shaped.notes, stem, tr.vol).then(r => {
    fit.pending = false;
    if (r) {
      fit.db = r.db; fit.vol = r.vol;
      const x = S.project.tracks.find(k => k.id === tr.id);   // piste déjà retirée (Ctrl+Z) : rien à régler
      if (x) { amend(() => { x.vol = r.vol; }); toast(t('an.fitted', part.name, fmtDb(r.db))); }
    }
    render();
  });
  render();
  return tr;
}
const fmtDb = (d: number) => (d > 0.05 ? '+' : d < -0.05 ? '−' : '') + Math.abs(d).toLocaleString(document.documentElement.lang || 'fr', { maximumFractionDigits: 1 });

const dlg = () => document.getElementById('analyze') as HTMLDialogElement | null;

/** Lignes d'information d'une partie ajoutée (volume calé, notes retirées ou étouffées, sourdine). */
function fitLines(id: string) {
  const f = fits.get(id);
  return !f ? [] : [
    f.pending ? t('an.fitting') : f.db !== null ? t('an.fitInfo', fmtDb(f.db)) : '',
    f.dropped ? t('an.dropped', f.dropped) : '', f.cut ? t('an.voices', f.cut, f.voices) : '', f.real ? t('an.realInfo') : ''].filter(Boolean);
}

/**
 * Bouton « Ajouter au morceau » juste sous le résultat d'une analyse (0.35.0) : avant, il n'existait qu'en bas de la fenêtre,
 * dans « Parties trouvées », et passait inaperçu. Après l'ajout, la ligne confirme (« ✓ Ajoutée au morceau ») et le bouton
 * devient « Ajouter encore » ; le focus y reste pour le clavier.
 */
function withAdd(view: HTMLElement | null, id?: string): (HTMLElement | string)[] {
  const add = id ? inlineAdd(id) : null;
  if (!add) return view ? [view] : [];
  // placé juste sous la phrase « N notes, de … à … » du résultat, avant ses réglages
  const sum = view?.querySelector('[data-role=summary], [data-role=found]');
  if (sum) { sum.after(add); return [view!]; }
  return view ? [view, add] : [add];
}
function inlineAdd(id: string) {
  const p = AN.result.parts.find(x => x.id === id);
  if (!p || !p.notes.length) return null;
  const done = fits.has(id), info = fitLines(id);
  return h('div', { class: 'an-add', data: { add: id } },
    h('div', { class: 'fxfoot' },
      h('button', { class: done ? 'pill' : 'pill accent', data: { role: 'add' }, title: t('an.addTip', p.name), 'aria-label': t('an.addTip', p.name),
        onclick: () => { addPart(id); dlg()?.querySelector<HTMLButtonElement>(`[data-add="${id}"] [data-role=add]`)?.focus(); } },
        done ? t('an.addAgain') : '➕ ' + t('an.addPart')),
      done ? h('span', { class: 'lufs', role: 'status', data: { role: 'added' } }, t('an.inSong')) : ''),
    info.length ? h('p', { class: 'tip', role: 'status', data: { role: 'fit' } }, info.join(' · ')) : '');
}

/**
 * Petit indicateur en bas de l'écran pendant qu'une analyse tourne fenêtre fermée (0.33.1) : nom et pourcentage ;
 * le toucher rouvre la fenêtre. Caché quand la fenêtre est ouverte ou que rien ne tourne.
 */
export function paintChip() {
  const id = [...running.keys()][0], a = id ? analyzers().find(x => x.id === id) : undefined;
  let chip = document.getElementById('anChip') as HTMLButtonElement | null;
  if (!a || dlg()?.open) { chip?.remove(); return; }
  if (!chip) { chip = h('button', { id: 'anChip', class: 'pill anchip', title: t('an.chipTip'), 'aria-label': t('an.chipTip'), onclick: showAnalyze }) as HTMLButtonElement; document.body.append(chip); }
  chip.textContent = t('an.chip', a.title(), Math.round((progress.get(id) ?? 0) * 100));
}

function paintProgress(id: string) {
  const bar = dlg()?.querySelector<HTMLElement>(`[data-an="${id}"] .xprog`);
  if (!bar) return;
  const f = progress.get(id) ?? 0;
  bar.setAttribute('aria-valuenow', String(Math.round(f * 100)));
  bar.style.setProperty('--p', String(f));
  (bar.firstElementChild as HTMLElement).textContent = Math.round(f * 100) + ' %';
}

function render() {
  const d = dlg();
  if (!d) return;
  const file = h('input', { type: 'file', accept: 'audio/*,.mp3,.wav,.ogg,.m4a,.flac,.aac', hidden: true, onchange: () => { const f = file.files?.[0]; if (f) loadFile(f); file.value = ''; } }) as HTMLInputElement;
  const src = AN.source;
  const list = analyzers();
  const rows = list.map(a => {
    const busy = running.has(a.id), off = a.unavailable?.() || null;
    return h('section', { class: 'an-row', data: { an: a.id } },
      h('h3', {}, a.title()),
      h('p', { class: 'tip' }, a.help()),
      a.options?.(AN) || '',
      h('div', { class: 'fxfoot' },
        busy ? h('button', { class: 'pill', onclick: () => running.get(a.id)?.abort() }, '✕ ' + t('an.cancel'))
          : h('button', { class: 'pill accent', disabled: !src || !!off, data: { role: 'run' }, onclick: () => runAnalyzer(a.id) }, t('an.run')),
        busy && h('div', { class: 'xprog', role: 'progressbar', 'aria-label': a.title(), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('span', {})),
        !busy && progress.get(a.id) === 1 && h('span', { class: 'lufs', role: 'status' }, '✓ ' + t('an.done'))),
      off && h('p', { class: 'tip err' }, off),
      ...(src && progress.get(a.id) === 1 ? withAdd(a.view?.(AN) || null, a.part) : []));
  });
  const parts = AN.result.parts;
  d.replaceChildren(
    h('h2', { id: 'anT' }, '🎧 ' + t('an.title')),
    h('p', { class: 'tip' }, t('an.intro')),
    h('div', { class: 'fxfoot' }, file, h('button', { id: 'anPick', class: 'pill accent', onclick: () => file.click() }, t('an.pick')),
      h('span', { id: 'anSrc', role: 'status' }, src ? t('an.loaded', src.name, clock(src.buffer.duration)) : t('an.none'))),
    ...(list.length ? rows : [h('p', { class: 'tip' }, t('an.noAnalyzer'))]),
    parts.length ? h('section', { class: 'an-parts', id: 'anParts' },
      h('h3', {}, t('an.parts')),
      ...parts.map(p => {
        const info = fitLines(p.id);
        return h('div', { class: 'an-part', data: { part: p.id } },
          h('div', { class: 'fxfoot' },
            h('span', {}, `${p.name} · ${t('an.partInfo', p.notes.length)}`),
            h('button', { class: 'pill', onclick: () => addPart(p.id) }, t('an.addPart'))),
          info.length ? h('p', { class: 'tip', role: 'status', data: { role: 'fit' } }, info.join(' · ')) : '');
      })) : '',
    h('p', { class: 'tip' }, t('an.personal')),
    h('form', { method: 'dialog' }, h('button', { class: 'pill' }, t('lib.close'))));
  for (const id of running.keys()) paintProgress(id);
}

export function showAnalyze() {
  let d = dlg();
  if (!d) { d = h('dialog', { id: 'analyze', class: 'analyze', 'aria-labelledby': 'anT' }); d.addEventListener('close', paintChip); document.body.append(d); }
  render();
  if (!d.open) d.showModal();
  paintChip();
}
