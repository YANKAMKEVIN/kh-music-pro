// Barre de menus du système (V33), côté page : décrit les menus (src/model/appmenu.ts) dans la langue de l'application et
// selon l'état du morceau, les envoie à la version bureau, et exécute la commande choisie. Dans le navigateur, sans version
// bureau, rien n'est envoyé : la page garde ses propres boutons, qui restent la référence (le menu ne fait que les doubler).
import { addTrack, canFreeze, copyClip, deleteClip, deleteTrack, deskFiles, duplicateClip, duplicateTrack, freezeTrack, groupSelected, hasClipCopy, openRecentFile, pasteClip, splitClip, toggleRecord, unfreezeTrack } from '../actions';
import { capture } from '../actions/capture-audio';
import { engine } from '../audio/engine';
import { t } from '../i18n';
import { Command, MenuId, MenuSpec, MenuState, menuSpec } from '../model/appmenu';
import { S, canRedo, canUndo, commit, fileLinked, findClip, findTrack, redo, undo } from '../store';
import { showAlts } from './alts';
import { hasUpdater } from './update';
import { startTour } from './tour';

/** Pont de la version bureau (electron/preload.cjs). */
export interface MenuBridge {
  platform: string;
  set(json: string): void;
  /** `key` : la commande vient d'un raccourci du clavier (et non d'un clic dans le menu). */
  onCommand(fn: (id: string, key: boolean) => void): void;
  /** Commande d'édition du système sur le champ de texte qui a le focus (Annuler, Copier, Coller…). */
  native(op: 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'selectAll'): void;
}
const bridge = (): MenuBridge | null => (window as unknown as { khMenu?: MenuBridge }).khMenu ?? null;
const ISSUES = 'https://github.com/YANKAMKEVIN/kh-music-pro/issues/new';

/** Le focus est-il dans un champ où l'on écrit ? */
function typing(): boolean {
  const a = document.activeElement as HTMLElement | null;
  if (!a) return false;
  if (a.isContentEditable || a.tagName === 'TEXTAREA') return true;
  return a.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button', 'file', 'color'].includes((a as HTMLInputElement).type);
}

let recent: { path: string; name: string }[] = [];
export function menuState(): MenuState {
  const tr = findTrack(S.selTrack), p = S.project;
  return {
    mac: bridge() ? bridge()!.platform === 'darwin' : /Mac/.test(navigator.platform), desk: !!deskFiles(), updater: hasUpdater(),
    text: typing(), canUndo: canUndo(), canRedo: canRedo(), clip: !!findClip(S.selClip), copied: hasClipCopy(),
    track: tr ? { mute: !!tr.mute, solo: !!tr.solo, frozen: !!tr.frozen, canFreeze: canFreeze(tr), tracks: p.tracks.length } : null,
    playing: engine.playing, recording: !!engine.recording, loop: !!p.loop, metro: !!p.metronome, countIn: !!p.countIn, punch: !!p.punch,
    tab: S.tab, recent,
  };
}
export const currentSpec = (): MenuSpec => menuSpec(menuState(), t);

/** Bouton de l'interface qui fait déjà la même chose : le menu le déclenche, pour un comportement identique. */
const press = (id: string) => () => { document.getElementById(id)?.click(); };
/** Réglages (⚙) : le menu s'ouvre, son premier choix prend le focus. */
function openSettings() {
  const d = document.getElementById('mSettings') as HTMLDetailsElement | null; if (!d) return;
  const more = document.getElementById('more') as HTMLDetailsElement | null; if (more) more.open = true;
  d.open = true; (d.querySelector('.menu-list button') as HTMLElement | null)?.focus();
}
const toggleTrack = (k: 'mute' | 'solo') => () => { const tr = findTrack(S.selTrack); if (!tr) return; tr[k] = !tr[k]; commit(); };
const showTab = (tab: typeof S.tab) => () => { (document.querySelector(`#tabs [data-tab=${tab}]`) as HTMLElement | null)?.click(); };
/** Sur le texte d'un champ (rôle du système) ou sur le morceau. */
const edit = (op: 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'selectAll', song: () => void) => () => { if (typing()) bridge()?.native(op); else song(); };

const RUN: Record<Command, () => void> = {
  'app.settings': openSettings, 'app.updates': press('bUpd'),
  'file.new': press('bNew'), 'file.open': press('bOpen'), 'file.save': press('bSave'), 'file.saveAs': press('bSaveAs'), 'file.rename': press('bRename'),
  'file.versions': press('bVersions'), 'file.import': press('bImport'), 'file.importMidi': press('bMidiIn'), 'file.analyze': press('bAnalyze'), 'file.video': press('bVideo'),
  'file.recentClear': () => { void deskFiles()?.clearRecent().then(() => { recent = []; pushMenu(); }); },
  'exp.wav': press('bExport'), 'exp.mp3': press('bMp3'), 'exp.stems': press('bStems'), 'exp.midi': press('bMidiOut'), 'exp.score': press('bScore'), 'exp.options': press('bExpOpts'),
  'edit.undo': edit('undo', undo), 'edit.redo': edit('redo', redo),
  'edit.cut': edit('cut', () => { if (copyClip()) deleteClip(); }), 'edit.copy': edit('copy', () => { copyClip(); }), 'edit.paste': edit('paste', () => { pasteClip(); }),
  'edit.duplicate': duplicateClip, 'edit.split': splitClip, 'edit.delete': deleteClip, 'edit.selectAll': edit('selectAll', () => { }),
  'track.drums': () => { addTrack('drums'); }, 'track.synth': () => { addTrack('synth'); }, 'track.audio': () => { addTrack('audio'); },
  'track.duplicate': () => { if (S.selTrack) duplicateTrack(S.selTrack); }, 'track.delete': () => { if (S.selTrack) deleteTrack(S.selTrack); },
  'track.group': groupSelected, 'track.mute': toggleTrack('mute'), 'track.solo': toggleTrack('solo'),
  'track.freeze': () => { const tr = findTrack(S.selTrack); if (tr?.frozen) unfreezeTrack(tr.id); else if (tr) void freezeTrack(tr.id); },
  'track.alts': () => { if (S.selTrack) showAlts(S.selTrack); }, 'track.lighten': press('bLite'),
  'tr.play': () => engine.toggle(), 'tr.stop': () => engine.stop(), 'tr.start': () => engine.seek(0), 'tr.rec': () => { toggleRecord(); }, 'tr.capture': () => { capture(); },
  'tr.loop': press('bLoop'), 'tr.metro': press('bMetro'), 'tr.countIn': press('bCount'), 'tr.punch': press('bPunch'),
  'tr.tap': press('bTap'), 'tr.tempo': press('bTempoAdd'), 'tr.sig': press('bSigAdd'), 'tr.marker': press('bMark'),
  'view.editor': showTab('editor'), 'view.mixer': showTab('mixer'), 'view.live': showTab('live'),
  'view.zoomIn': press('bZoomIn'), 'view.zoomOut': press('bZoomOut'), 'view.notes': press('bNotes'),
  'tools.band': press('bBand'), 'tools.loops': press('bLoops'), 'tools.analyze': press('bAnalyze'), 'tools.score': press('bScore'), 'tools.video': press('bVideo'),
  'tools.connections': press('bConn'), 'tools.midi': press('bMidi'), 'tools.audio': press('bAudio'), 'tools.lighten': press('bLite'),
  'help.shortcuts': () => (document.getElementById('help') as HTMLDialogElement | null)?.showModal(), 'help.tour': startTour,
  'help.report': () => { window.open(ISSUES, '_blank', 'noopener'); },
};

/** Les raccourcis que la page gère elle-même (Cmd+Z, Cmd+S…) : si le système relaie aussi la touche au menu, on ne la joue pas deux fois. */
let keyAt = -1e9;
export function keyHandled() { keyAt = performance.now(); }
const KEYED = new Set<string>(['edit.undo', 'edit.redo', 'edit.copy', 'edit.paste', 'edit.duplicate', 'edit.split', 'file.save', 'file.saveAs', 'file.open', 'track.group']);

/** Exécute une commande reçue de la barre de menus. Renvoie false pour un identifiant inconnu (refusé, sans rien faire). */
export function runCommand(id: string, fromKey = false): boolean {
  if (fromKey && KEYED.has(id) && performance.now() - keyAt < 250) return true;
  const r = /^recent\.(\d+)$/.exec(id);
  if (r) { const f = recent[+r[1]]; if (f) void openRecentFile(f.path, f.name); return !!f; }
  const fn = (RUN as Record<string, (() => void) | undefined>)[id as MenuId];
  if (!fn) return false;
  fn();
  pushMenu();   // Copier, changer d'onglet… ne redessinent pas toujours l'écran : l'état des menus est renvoyé quand même
  return true;
}

let last = '', timer = 0;
/** Envoie les menus à la version bureau, seulement s'ils ont changé (au plus une fois par image). */
export function pushMenu() {
  const b = bridge(); if (!b || timer) return;
  timer = requestAnimationFrame(() => {
    timer = 0;
    const b = bridge(); if (!b) return;
    const json = JSON.stringify(currentSpec());
    if (json !== last) { last = json; b.set(json); }
  });
}
async function refreshRecent() {
  const d = deskFiles(); if (!d) return;
  try { recent = (await d.recent()).slice(0, 10).map(f => ({ path: f.path, name: f.name })); } catch { recent = []; }
  pushMenu();
}

/** Branche la barre de menus : à appeler une fois au démarrage, puis `pushMenu()` à chaque changement d'écran. */
let wired = false;
export function installAppMenu() {
  const b = bridge(); if (!b) return;
  b.onCommand((id, key) => { runCommand(String(id), !!key); });
  // Chemin principal : la version bureau appelle cette fonction comme un geste de l'utilisateur (voir electron/menu.cjs),
  // ce qui permet d'ouvrir le choix d'un fichier ; le message ci-dessus reste le secours.
  (window as unknown as { __khMenu?: (id: string, key: boolean) => void }).__khMenu = (id, key) => { runCommand(String(id), !!key); };
  last = '';
  if (wired) { void refreshRecent(); pushMenu(); return; }
  wired = true;
  // Projet enregistré ou ouvert : la liste des projets récents a changé.
  fileLinked.push(() => { void refreshRecent(); });
  // Champ de texte pris ou quitté : Annuler, Copier, Coller… changent de cible.
  document.addEventListener('focusin', pushMenu); document.addEventListener('focusout', pushMenu);
  addEventListener('focus', () => { void refreshRecent(); });
  void refreshRecent();
  pushMenu();
}
