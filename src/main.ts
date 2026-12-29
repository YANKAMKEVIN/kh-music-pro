import { installConnections } from './connect';
import { installSurfaces, refreshSurfaces } from './surfaces';
import { installRemote, pushState } from './remote';
import * as V30U from './ui/update';
import * as V31S from './ui/score';
import * as V31SM from './model/score';
import * as V31M from './actions/meter';
import * as V31A from './actions/alts';
import { showAlts } from './ui/alts';
import * as V30L from './ui/lighten';
import { freezeTracks } from './actions';
import { pool, renderLanes } from './audio/pool';
import { lastStems } from './actions/export';
const { installUpdates } = V30U;
import { renderVideo, syncVideo } from './ui/video';
import * as V29O from './audio/midiout';
import * as V29C from './connect';
import * as V29S from './surfaces';
import * as V29R from './remote';
import * as V29V from './actions/video';
import * as V29VU from './ui/video';
import { showConnections } from './ui/connections';
import { runMastering } from './audio/mastering';
import { LOOPS, loopShift, loopClip, loopTrack, traits, presetTags, similarSounds, parseChord, parseProgression, detectChords, chordLabel, setChord, chordAtStep, genPart, playBand } from './types';
import { addLoop, previewLoop, stopLoopPreview, showLoops } from './ui/loops';
import { wtSample, wtHarmonics, PH_MODES, organWave } from './audio/wavetables';
import { newRack, rackChains, macroValue, stripById, padStripId, chainStripId, RACK_PRESETS, newMod, applyMod, modValue, lfoAt, envAt, modTargets } from './types';
import { loadRack, savedRacks } from './ui/rack-racks';
import { equalSlices, detectSlices } from './audio/slices';
import { samplerPlay } from './audio/voices';
import { openMastering } from './ui/master';
import { openScene, openSlot } from './ui/session-dlg';
import { AN, addPart, fits, loadFile, loadSource, resetAnalysis, runAnalyzer, showAnalyze } from './ui/analyze';
import * as fidelity from './analysis/fidelity';
import { analyzers, registerAnalyzer, toNotes } from './analysis';
import { bpLast, bpTranscribe } from './analysis/bp';
import { steadyGrid } from './analysis/vx-dsp';
import { canRevert, chainToStrip, stripGet, stripSet, stripToChain } from './chain';
import { PIANO, padOf, pianoNote } from './keymap';
import './style.css';
import './ui/savealert.css';
import './ui/helpbot.css';
import { watchSaveHealth } from './ui/savealert';
import { arrToSlot, moveSlotTo, newSlotClip, savePerformance, setLaunch, editScene, slotToArr, togglePerfRec, cancelExport, copyClip, deleteClip, duplicateClip, exportJob, groupSelected, groupTrack, jobPct, leaveGroup, moveToGroup, setColor, toggleFold, ungroup, listenSystemOpen, openProjectFile, pasteClip, saveFile, saveFileAs, splitClip, toggleRecord, capture, captureAudio } from './actions';
import { encodeOgg, encodeWav, engine, foldLoop, lastRender, measureLoad, renderGroups, renderOffline, renderOpts } from './audio/engine';
import { noiseData } from './audio/synths';
import { markerSections } from './actions/export';
import { auBridge, createAu, createAuInstrument } from './audio/au';
import { ioBridge } from './audio/native-io';
import { initNative, nativeStartup, setNativeEngine } from './ui/native';
import { liveWams } from './audio/wam';
import { lufs, noteLoudness } from './audio/loudness';
import { BANKS, forgetBank, loadBank, sampleFor, expressiveSample, bankReady, handKit } from './audio/banks';
import * as V39ART from './model/articulations';
import * as V39VCA from './model/vca';
import { AudioRing } from './model/audio-capture';
import { EXPRESSIVE } from './audio/expressive-manifest';
import { padName } from './ui/editor/names';
import { SUSTAIN_BANKS } from './audio/sustain';
import { touchCutoff, touchSoftness } from './audio/graph';
import { stretchBuffer } from './audio/stretch';
import { tuneBuffer } from './audio/tune';
import { exportMidi, importMidi, zip } from './files';
import { setLang, t } from './i18n';
import { allNotesOff, kb, learn, midi, noteOff, noteOn, onMidi, padHit, padRelease } from './input';
import { projectInfo, S, addBuffer, buffers, commit, crash, saveHealth, emit, findTrack, listVersions, loadAutosave, markRecovered, onChange, onSelect, redo, resetHistory, restoreVersion, saveNow, snapshot, undo, versioning } from './store';
import { watchSession } from './session-watch';
import { BAR, BEAT, barPos, meterAt, MIX_PRESETS, barSteps, beatSteps, PRESETS, bpmAt, demoProject, ensureSession, followTarget, sliceClip, writePerformance, groupRows, makeSynth, masterStrip, newBus, newInsert, setBar, setRes, templateProject, timeOf } from './types';
import { followPlayhead, initArrDrop, initArrZoom, recSpan, refreshSelection, renderArr, updateRecView, zoomAt } from './ui/arr';
import { clamp, followDrag, h, toast } from './ui/dom';
import { detectPitch } from './audio/pitch';
import { flashPad, notesKey, readKeyboardLayout, renderEditor, setKeyboardLayout, updateEditorPlayhead, updateTuner } from './ui/editor';
import { refreshRack, showRack } from './ui/rack';
import { startTour } from './ui/tour';
import { clock, createFromTemplate, showLibrary, showVersions, showWelcome } from './ui/library';
import { beatsToLaunch, loopPart, refreshLive, renderLive, updateLive } from './ui/live';
import { renderMixer, sectOpen, stripActive, updateMeters } from './ui/mixer';
import { installLearnPicker } from './ui/learn';
import { CLIP_AT, clipped, peakHold } from './ui/meters';
import { buildTop, initFileInputs, renderTop } from './ui/top';
import { initPowerSaving } from './audio/power';
import * as V27A from './actions/voice';
import * as V28A from './actions/midi';
import * as V28G from './model/groove';
import * as V28T from './model/miditools';
import * as V28C from './model/capture';
import * as V28U from './ui/editor/miditools';
import { showMidiIn } from './ui/midiin';
import { capLog, mpe, mpeExpr, targetsFor, heldKeys } from './input';
import { fine } from './ui/editor/audio-fine';
import { endSplash } from './ui/splash';
import * as V33M from './model/appmenu';
import { currentSpec, installAppMenu, keyHandled, menuState, pushMenu, runCommand } from './ui/appmenu';
import { markedBuffer, beatOfTime, timeOfBeat, cleanMarks, warpCacheSize } from './audio/warp';
import { pitchCurve, findNotes, analyzeVoice, renderFlex } from './audio/flex';
import { onsets } from './audio/stretch';
import { clipEnvAt } from './model/automation';
import { bandTrack, chordsFromBars, playMusician, recognizeChords, setBarText, showBand, writeProgression } from './ui/band';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const help = $<HTMLDialogElement>('help');

function renderPanel() {
  // Un menu ouvert dans le panneau (Outils MIDI, Groove, quantification…) reste ouvert quand l'écran se redessine
  // pour une autre raison (sauvegarde, analyse qui se termine) : il ne doit pas se refermer sous le doigt.
  const old = $('panel').querySelector<HTMLDetailsElement>('details.tmenu[open]'), act = old?.querySelector<HTMLElement>(':scope > summary')?.dataset.act;
  const ol = old?.querySelector<HTMLElement>(':scope > .menu-list'), pos = ol ? { left: ol.style.left, top: ol.style.top, y: old!.dataset.y, sc: ol.scrollTop } : null;
  renderPanelNow();
  if (!act || !pos) return;
  const d = $('panel').querySelector<HTMLElement>(`details.tmenu > summary[data-act="${act}"]`)?.parentElement as HTMLDetailsElement | null;
  if (!d) return;
  const l = d.querySelector<HTMLElement>(':scope > .menu-list')!;
  d.classList.add('kept'); l.style.left = pos.left; l.style.top = pos.top; if (pos.y !== undefined) d.dataset.y = pos.y;
  d.open = true; l.scrollTop = pos.sc;
}
function renderPanelNow() {
  $('panel').replaceChildren(S.tab === 'editor' ? renderEditor() : S.tab === 'mixer' ? renderMixer() : renderLive());
  document.querySelectorAll<HTMLElement>('#tabs button').forEach(b => {
    const on = b.dataset.tab === S.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on));
  });
}

/** Signature de l'élément qui a le focus : balise, attributs data-*, aria-label, et rang parmi les éléments identiques. */
function focusKey(): { sel: string; i: number } | null {
  const a = document.activeElement as HTMLElement | null;
  // Seulement les boutons et les curseurs : un champ texte ou une liste qui garderait le focus bloquerait les raccourcis (Espace…).
  if (!a || a.closest('dialog') || !(a.tagName === 'BUTTON' || (a.tagName === 'INPUT' && (a as HTMLInputElement).type === 'range'))) return null;
  const esc = (v: string) => v.replace(/["\\]/g, '\\$&');
  let sel = a.tagName.toLowerCase();
  for (const at of [...a.attributes]) if (at.name.startsWith('data-') || at.name === 'aria-label' || at.name === 'type') sel += `[${at.name}="${esc(at.value)}"]`;
  return { sel, i: [...document.querySelectorAll(sel)].indexOf(a) };
}
/** Au clavier, chaque réglage redessine l'écran : le focus revient sur le même contrôle, au lieu de repartir en haut de la page. */
function keepFocus(draw: () => void) {
  const k = focusKey(), before = document.activeElement;
  draw();
  if (!k || (before && before.isConnected) || k.i < 0) return;
  const el = document.querySelectorAll<HTMLElement>(k.sel)[k.i];
  el?.focus({ preventScroll: true });
}

function renderAll() { keepFocus(() => { setBar(barSteps(S.project.sig || 4, S.project.den), beatSteps(S.project.sig || 4, S.project.den)); engine.sync(); refreshRack(); renderArr(); renderPanel(); renderTop(); }); refreshSurfaces(); pushState(); renderVideo(); pushMenu(); }
onChange(renderAll);
onSelect(() => {
  refreshSelection(); pushMenu();
  if (S.tab === 'editor') keepFocus(renderPanel);
  else document.querySelectorAll<HTMLElement>('.strip[data-id]').forEach(e => e.classList.toggle('sel', e.dataset.id === S.selTrack));
});
engine.onLive = () => { refreshLive(); refreshSurfaces(); pushState(); };
engine.onBanks = st => st === 'failed' ? toast(t('toast.bankFailed'), 'error') : toast(t(st === 'loading' ? 'toast.bankLoading' : 'toast.bankReady'));
midi.onChange = renderTop;

document.querySelectorAll<HTMLElement>('#tabs button').forEach(b => b.onclick = () => { S.tab = b.dataset.tab as typeof S.tab; renderPanel(); pushMenu(); });
$('split').onpointerdown = e => {
  e.preventDefault();
  const main = document.querySelector('main') as HTMLElement;
  const mv = (ev: PointerEvent) => { main.style.gridTemplateRows = `1fr ${clamp(innerHeight - ev.clientY, 140, innerHeight - 220)}px`; };
  followDrag(e, mv, () => { });
};

// ---------- Clavier ----------
const down = new Map<string, number>();

/** Le focus vient-il de la touche Tab (navigation au clavier) plutôt que d'un clic ou d'un doigt ? */
let focusByTab = false;
addEventListener('keydown', e => { if (e.key === 'Tab') focusByTab = true; }, true);
installConnections(); installSurfaces(); installRemote(); void installUpdates(); installAppMenu();
{ const a = engine.onStart, b = engine.onHalt; engine.onStart = (t, s) => { a(t, s); setTimeout(pushState, 0); pushMenu(); }; engine.onHalt = () => { b(); setTimeout(pushState, 0); pushMenu(); }; }   // V29 : sortie MIDI, horloge, surfaces de contrôle
installLearnPicker();   // V28 : en mode « Assigner MIDI », un clic désigne n'importe quel réglage
addEventListener('pointerdown', () => { focusByTab = false; }, true);
addEventListener('keydown', e => {
  const el = e.target as HTMLElement;
  if (document.querySelector('dialog[open], .tour')) return;
  if (el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'range')) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (el.tagName !== 'INPUT' && notesKey(e)) { e.preventDefault(); return; }
  if (mod) {
    const fn = ({ z: e.shiftKey ? redo : undo, y: redo, d: duplicateClip, e: splitClip, s: e.shiftKey ? saveFileAs : saveFile, o: openProjectFile, g: groupSelected } as Record<string, () => void>)[k];
    if (fn) { e.preventDefault(); keyHandled(); fn(); }
    else if (k === 'c' && !getSelection()?.toString()) { if (copyClip()) { e.preventDefault(); keyHandled(); pushMenu(); } }
    else if (k === 'v') { if (pasteClip()) { e.preventDefault(); keyHandled(); } }
    return;
  }
  if (e.altKey) return;
  // Espace lance ou arrête la lecture, sauf sur un bouton atteint au clavier (Tab) : il actionne alors ce bouton,
  // comme partout ailleurs. Un bouton juste cliqué à la souris ou au doigt garde le focus : Espace reste la lecture.
  // (:focus-visible ne suffit pas : Chromium le rallume dès qu'une touche est pressée.)
  if (e.code === 'Space' && el.tagName === 'BUTTON' && focusByTab) return;
  if (e.code === 'Space') { e.preventDefault(); engine.toggle(); return; }
  if (e.key === 'Enter' && el.tagName !== 'BUTTON') { engine.seek(0); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { deleteClip(); return; }
  if (e.key === '?') { help.showModal(); return; }
  // Onglet Live : les chiffres lancent les scènes.
  if (S.tab === 'live' && /^Digit[1-9]$/.test(e.code)) { engine.launchScene(+e.code.slice(5) - 1); return; }
  const tr = findTrack(S.selTrack);
  if (tr?.type === 'synth') {
    if (e.code in PIANO) {
      if (!e.repeat && !down.has(e.code)) { const m = pianoNote(e.code, kb.octave)!; down.set(e.code, m); noteOn(m); }
      return;
    }
    if (e.code === 'KeyZ' || e.code === 'KeyX') { kb.octave = clamp(kb.octave + (e.code === 'KeyZ' ? -1 : 1), -3, 3); toast(t('toast.octave', (kb.octave > 0 ? '+' : '') + kb.octave)); return; }
  }
  if (tr?.type === 'drums') {
    const i = padOf(e.code);
    if (i >= 0) { if (!e.repeat) { padHit(i, 1, tr); flashPad(i); } return; }
  }
  if (e.code === 'KeyR' && e.shiftKey) capture();   // V28/V39 : capture après coup de ce qui vient d'être joué (notes ou son)
  else if (e.code === 'KeyR') toggleRecord();
  else if (k === 'l') $('bLoop').click();
  else if (k === 'm') $('bMetro').click();
});
addEventListener('keyup', e => { const pi = padOf(e.code); if (pi >= 0) padRelease(pi); const m = down.get(e.code); if (m !== undefined) { down.delete(e.code); noteOff(m); } });
addEventListener('blur', () => { down.clear(); allNotesOff(); });

// ---------- Boucle d'affichage ----------
const still = matchMedia('(prefers-reduced-motion: reduce)');
/**
 * État du témoin du temps : allumé pendant le premier tiers de chaque temps, accentué sur le premier temps de la mesure
 * (et à chaque clic du décompte). `still` (moins d'animations) : allumé sans clignoter tant que ça joue.
 */
export function beatLight(playing: boolean, countLeft: number, step: number, bar: number, still: boolean, beat = 4): { on: boolean; acc: boolean } {
  if (!playing) return { on: false, acc: false };
  if (still) return { on: true, acc: false };
  if (countLeft > 0) return { on: Math.ceil(countLeft) - countLeft < 0.34, acc: true };
  return { on: (step % beat) / beat < 0.34, acc: Math.floor(step / beat) % Math.max(1, Math.round(bar / beat)) === 0 };
}
function frame() {
  const step = engine.currentStep(), p = S.project, live = engine.mode === 'live';
  const ph = document.getElementById('ph');
  if (ph) { ph.style.transform = `translateX(${(live ? engine.pos : step) * S.px}px)`; ph.style.opacity = live ? '.3' : '1'; }
  const s = Math.floor(step + 1e-6), sec = live ? step * 15 / p.bpm : timeOf(p, step);
  // Avec des changements de tempo, l'afficheur suit le tempo en vigueur sous la tête de lecture.
  const bpmEl = $<HTMLInputElement>('bpm'); if (p.tempos.length && !live && document.activeElement !== bpmEl) bpmEl.value = String(bpmAt(p, step));
  // Décompte : un grand 4 · 3 · 2 · 1 remplace le compteur, pour savoir quand jouer même sans entendre les clics.
  const left = engine.countLeft(), count = Math.ceil(left - 1e-6), posEl = $('pos');
  const bp = barPos(p, s);   // signature en vigueur sous la tête de lecture (V31)
  posEl.textContent = count ? String(count) : `${bp.bar}.${bp.beat}.${bp.sub}`;   // mesure.temps.double-croche (6/8 : temps d'une noire pointée)
  posEl.closest('.display')!.classList.toggle('count', count > 0);
  // Témoin du temps : un point bat à chaque temps, plus vif sur le premier de la mesure ; fixe si le système demande moins d'animations.
  const mt = live ? null : meterAt(p, step), b = mt ? beatLight(engine.playing, left, step - mt.s, mt.len, still.matches, mt.beat) : beatLight(engine.playing, left, step, BAR, still.matches, BEAT), dot = $('beat');
  dot.classList.toggle('on', b.on); dot.classList.toggle('acc', b.acc);
  $('time').textContent = `${Math.floor(sec / 60)}:${(sec % 60).toFixed(1).padStart(4, '0')}`;
  document.body.classList.toggle('playing', engine.playing);
  document.body.classList.toggle('recording', !!engine.recording);
  document.body.classList.toggle('livemode', live);
  $('bPlay').textContent = engine.playing ? '❚❚' : '▶';
  followPlayhead(step, engine.playing && !live);
  if (engine.playing && !live) {
    const arr = $('arr'), x = step * S.px, view = arr.clientWidth - 256;
    if (x > arr.scrollLeft + view - 40 || x < arr.scrollLeft) arr.scrollLeft = Math.max(0, x - 80);
  }
  updateEditorPlayhead(step); updateTuner(); syncVideo(live ? 0 : step, engine.playing); updateRecView(step);
  updateMeters(); updateLive();
  requestAnimationFrame(frame);
}

// ---------- Démarrage ----------
function rebuild() { buildTop(onLang); renderAll(); }
function onLang() { rebuild(); }
// Lettres des touches affichées d'après le vrai clavier (relu au retour dans la fenêtre : un clavier a pu être branché).
readKeyboardLayout(rebuild);
watchSaveHealth(saveFile);
addEventListener('focus', () => readKeyboardLayout(rebuild));

/** Après une fermeture inattendue : le morceau est déjà rouvert depuis la sauvegarde automatique ; on le dit, avec un accès aux versions. */
function crashNotice() {
  const fmt = new Intl.DateTimeFormat(document.documentElement.lang, { dateStyle: 'medium', timeStyle: 'medium' });
  const d = h('dialog', { id: 'crash', class: 'crash', 'aria-labelledby': 'crashT' },
    h('h2', { id: 'crashT' }, t('crash.title')),
    h('p', {}, t('crash.body', crash.name || S.project.name, crash.at ? fmt.format(crash.at) : '—')),
    h('div', { class: 'vrow' },
      h('button', { class: 'pill', data: { act: 'crashvers' }, onclick: () => { d.close(); showVersions(); } }, t('crash.versions')),
      h('button', { class: 'pill accent', data: { act: 'crashok' }, onclick: () => d.close() }, t('crash.ok'))));
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal();
  (d.querySelector('[data-act=crashok]') as HTMLElement).focus();
}

(async () => {
  await loadAutosave();
  await watchSession(() => { markRecovered().catch(() => { }); if (!document.querySelector('dialog[open]')) crashNotice(); });
  resetHistory();
  S.selTrack = S.project.tracks[0]?.id ?? '';
  S.selClip = S.project.tracks[0]?.clips[0]?.id ?? '';
  initArrDrop(); initArrZoom(); initFileInputs(); listenSystemOpen();
  // Téléphone (audit D3) : le morceau s'ouvre avec quatre mesures visibles au lieu d'une et demie.
  if (matchMedia('(max-width: 760px)').matches) S.px = clamp((innerWidth - 156 - 12) / (4 * barSteps(S.project.sig || 4, S.project.den)), 3, 44);
  rebuild();
  const splash = endSplash();   // l'écran d'ouverture d'index.html finit son animation puis laisse la place à l'application
  engine.prepare().then(() => emit()); // instruments réels du projet rouvert
  // Version bureau macOS : moteur audio natif, activé par défaut (sauf s'il a été désactivé dans les Réglages audio).
  initNative();
  // Onglet caché sans rien qui joue : le moteur audio se met en veille (une lecture volontaire n'est jamais coupée).
  initPowerSaving(engine);
  requestAnimationFrame(frame);
  // Version d'ouverture : on peut toujours revenir au morceau tel qu'il était au démarrage.
  snapshot(crash.found ? 'crash' : 'open').catch(() => { });
  // Les fenêtres d'accueil attendent la fin de l'écran d'ouverture (elles passeraient devant lui).
  splash.then(() => {
    let welcome = false;
    try { if (!localStorage.getItem('kh-welcome')) { welcome = true; showWelcome(); localStorage.setItem('kh-welcome', '1'); } } catch { /* stockage désactivé */ }
    if (crash.found && !welcome && !document.querySelector('dialog[open]')) crashNotice();
  });
})();

// Point d'accès pour les tests automatisés (QA) et le débogage.
Object.assign(window, { kh: { v39: { handKit, art: V39ART, vca: V39VCA, capture, captureAudio, AudioRing }, v38: { encodeOgg, foldLoop, markerSections, noiseData }, v33: { model: V33M, spec: currentSpec, state: menuState, run: runCommand, push: pushMenu, installAppMenu }, analysis: { steadyGrid, bp: bpLast, bpTranscribe, AN, loadSource, loadFile, reset: resetAnalysis, runAnalyzer, addPart, fits, fidelity, showAnalyze, analyzers, registerAnalyzer, toNotes }, recSpan, clock, projectInfo, showWelcome, loopPart, beatsToLaunch, meters: { CLIP_AT, clipped, peakHold }, mixSect: sectOpen, stripActive, beatLight, zoomAt, exportJob, jobPct, cancelExport, S, engine, buffers, addBuffer, commit, emit, renderOffline, encodeWav, renderOpts, renderGroups, exportMidi, importMidi, zip, stretchBuffer, tuneBuffer, kb, learn, showLibrary, createFromTemplate, MIX_PRESETS, setRes, newBus, showRack, newInsert, chain: { stripToChain, chainToStrip, canRevert, stripGet, stripSet }, groups: { groupTrack, moveToGroup, leaveGroup, ungroup, toggleFold, setColor, groupRows }, master: { masterStrip, runMastering, openMastering }, session: { ensureSession, writePerformance, followTarget, sliceClip, savePerformance, setLaunch, editScene, slotToArr, arrToSlot, moveSlotTo, newSlotClip, openSlot, openScene, togglePerfRec }, v31: { score: V31S, scoreModel: V31SM, meter: V31M, alts: V31A, showAlts }, v30: { update: V30U, lighten: V30L, freezeTracks, pool, renderLanes, lastStems }, v29: { out: V29O, connect: V29C, surfaces: V29S, remote: V29R, video: V29V, videoUi: V29VU, showConnections }, v28: { midi: V28A, groove: V28G, tools: V28T, capture: V28C, ui: V28U, showMidiIn, capLog, mpe, mpeExpr, targetsFor, heldKeys }, v27: { voice: V27A, fine, warp: { markedBuffer, beatOfTime, timeOfBeat, cleanMarks, warpCacheSize }, flex: { pitchCurve, findNotes, analyzeVoice, renderFlex }, onsets, clipEnvAt }, v26: { parseChord, parseProgression, detectChords, chordLabel, setChord, chordAtStep, genPart, playBand, playMusician, setBarText, writeProgression, recognizeChords, chordsFromBars, showBand, bandTrack }, v25: { loops: { LOOPS, loopShift, loopClip, loopTrack, addLoop, previewLoop, stopLoopPreview, showLoops }, sounds: { traits, presetTags, similarSounds }, wt: { wtSample, wtHarmonics, PH_MODES, organWave } }, v24: { racks: { newRack, rackChains, macroValue, stripById, padStripId, chainStripId, RACK_PRESETS, loadRack, savedRacks }, mods: { newMod, applyMod, modValue, lfoAt, envAt, modTargets }, slices: { equalSlices, detectSlices }, samplerPlay }, liveWams, lastRender, timeOf, bpmAt, bar: () => BAR, PRESETS, makeSynth, detectPitch, startTour, lufs, templateProject, noteOn, noteOff, padHit, padName, onMidi, setLang: (l: 'fr' | 'en' | 'es') => { setLang(l); rebuild(); }, demoProject, resetHistory, listenSystemOpen, measureLoad, store: { saveHealth, versioning, listVersions, restoreVersion, snapshot, saveNow, crash }, showVersions, banks: { BANKS, EXPRESSIVE, forgetBank, SUSTAIN_BANKS, loadBank, sampleFor, expressiveSample, bankReady, noteLoudness, touchSoftness, touchCutoff }, createAu, createAuInstrument, auBridge, ioBridge, setNativeEngine, initNative, nativeStartup, setKeyboardLayout: (m: Record<string, string> | null) => { setKeyboardLayout(m && new Map(Object.entries(m))); rebuild(); } } });

// Application installable et utilisable hors-ligne (version construite uniquement).
if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', async () => {
  try {
    await navigator.serviceWorker.register('sw.js');
    const reg = await navigator.serviceWorker.ready;
    const urls = performance.getEntriesByType('resource').map(e => e.name).filter(u => u.startsWith(location.origin));
    reg.active?.postMessage({ cache: urls });
  } catch { /* hors-ligne indisponible : l'application fonctionne quand même */ }
});
