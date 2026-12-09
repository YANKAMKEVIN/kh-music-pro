/**
 * Télécommande (V29) : une tablette ou un téléphone pilote la lecture, l'enregistrement, les scènes, les clips de la vue Live
 * et les volumes. Deux chemins, même protocole (messages JSON) :
 *  - version bureau : petit serveur sur le réseau local (electron/remote.cjs), protégé par un code à 4 chiffres ;
 *  - navigateur : une autre fenêtre ou un autre onglet du même navigateur (BroadcastChannel), par exemple sur un second écran.
 */
import { toggleRecord } from './actions';
import { engine } from './audio/engine';
import { ensureSession } from './model/session';
import { noteOff, noteOn, padHit, padRelease } from './input';
import { canRedo, canUndo, commit, emit, findTrack, redo, S, undo } from './store';
import { padName } from './ui/editor/names';
import { barPos } from './types';
import { padFamily, type PadFamily } from './remote-ui';

export type RemoteCmd =
  | { t: 'play' } | { t: 'stop' } | { t: 'rec' } | { t: 'metro' } | { t: 'hello' }
  | { t: 'scene'; i: number } | { t: 'cell'; c: number; r: number }
  | { t: 'vol'; i: number; v: number } | { t: 'mute'; i: number } | { t: 'tempo'; v: number; g?: 1 }
  // V37 : télécommande 2
  | { t: 'solo'; i: number } | { t: 'pan'; i: number; v: number } | { t: 'mvol'; v: number } | { t: 'loop' }
  | { t: 'undo' } | { t: 'redo' } | { t: 'home' } | { t: 'mark'; i: number } | { t: 'sel'; i: number }
  | { t: 'on'; m: number; v: number } | { t: 'off'; m: number } | { t: 'pad'; r: number; v: number } | { t: 'padUp'; r: number };
/** Genre de piste vu par la télécommande : instrument (joué au clavier), batterie (pads), audio ou autre (rien à jouer). */
export type RemoteKind = 'synth' | 'drums' | 'audio' | 'other';
export interface RemoteState {
  playing: boolean; live: boolean; rec: boolean; metro: boolean; bpm: number; pos: string; name: string;
  /** `lvl` : niveau de sortie (0 à 1, échelle des vumètres de l'application), seulement pendant la lecture. */
  tracks: { name: string; color: string; vol: number; mute: boolean; solo: boolean; pan: number; kind: RemoteKind; lvl: number }[];
  /** V37 : volume et niveau du général, boucle, annuler / rétablir possibles, repères, piste choisie, noms de ses pads. */
  master: number; mlvl: number; loop: boolean; undo: boolean; redo: boolean; marks: string[]; sel: number; pads: string[];
  /** Télécommande 2.1 : famille de chaque pad (pour sa couleur). */
  fams: PadFamily[];
  scenes: string[];
  /** Grille de la vue Live : [piste][scène] = 0 vide, 1 clip, 2 en attente, 3 en lecture. */
  grid: number[][];
}

/** Desktop : pont exposé par la version bureau (electron/preload.cjs). */
type Bridge = { start(): Promise<{ urls: string[]; pin: string; port: number }>; stop(): Promise<boolean>; state(s: string): void; onCmd(fn: (c: unknown) => void): void; onClients(fn: (n: number) => void): void };
const bridge = (): Bridge | undefined => (window as unknown as { khRemote?: Bridge }).khRemote;
export const remote = { server: null as { urls: string[]; pin: string; port: number } | null, clients: 0, onChange: () => { } };
export const hasServer = () => !!bridge();

/** Niveau arrondi (la télécommande n'a pas besoin de plus, et l'état ne change pas pour un rien). */
const lv = (id: string) => (engine.playing ? Math.round(engine.level(id) * 20) / 20 : 0);

export function remoteState(): RemoteState {
  // Lecture seule : l'état est relu à chaque dessin, il ne doit pas créer la vue Live (sinon l'annulation se décale).
  const p = S.project, scenes = p.scenes ?? [], s = Math.floor(engine.currentStep() + 1e-6);
  return {
    playing: engine.playing, live: engine.mode === 'live', rec: !!engine.recording, metro: !!p.metronome, bpm: p.bpm, name: p.name,
    pos: (() => { const b = barPos(p, s); return `${b.bar}.${b.beat}`; })(),
    tracks: p.tracks.slice(0, 16).map(t => ({ name: t.name, color: t.color, vol: t.vol, mute: !!t.mute, solo: !!t.solo, pan: t.pan ?? 0,
      kind: t.type === 'synth' || t.type === 'drums' || t.type === 'audio' ? t.type : 'other', lvl: lv(t.id) })),
    master: p.master, mlvl: lv('master'), loop: !!p.loop, undo: canUndo(), redo: canRedo(),
    marks: p.markers.slice(0, 32).map(m => m.name),
    sel: p.tracks.slice(0, 16).findIndex(t => t.id === S.selTrack),
    pads: (() => { const t = findTrack(S.selTrack); return t?.type === 'drums' ? Array.from({ length: 16 }, (_, r) => padName(t, r)) : []; })(),
    fams: (() => { const t = findTrack(S.selTrack); return t?.type === 'drums' ? Array.from({ length: 16 }, (_, r) => padFamily(r, t.kit, !!t.pads?.[r])) : []; })(),
    scenes: scenes.slice(0, 16).map((sc, i) => sc.name || String(i + 1)),
    grid: p.tracks.slice(0, 16).map(t => scenes.slice(0, 16).map((_, r) => {
      const c = t.slots?.[r]; if (!c) return 0;
      if (engine.liveQueued.get(t.id) === c.id) return 2;
      return engine.playing && engine.mode === 'live' && engine.liveActive.get(t.id)?.clipId === c.id ? 3 : 1;
    })),
  };
}

/** Position entière dans [0, n[, sinon null (un index hors limites n'est pas ramené au bord : il est refusé). */
const idx = (v: unknown, n: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < n ? v : null);
const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null);
/** Ordre reçu de la télécommande. Tout est vérifié : un message mal formé est ignoré. */
export function remoteCmd(raw: unknown) {
  if (!raw || typeof raw !== 'object') return;
  const c = raw as Record<string, unknown>, p = S.project;
  if (!(c.t === 'tempo' && c.g === 1) && c.t !== 'vol' && c.t !== 'pan' && c.t !== 'mvol' && c.t !== 'on' && c.t !== 'off' && c.t !== 'pad' && c.t !== 'padUp') flushVol();
  const trackAt = (x: unknown) => { const i = idx(x, p.tracks.length); return i !== null ? p.tracks[i] : undefined; };
  switch (c.t) {
    case 'hello': break;
    case 'play': if (!engine.playing) void engine.play(); break;
    case 'stop': engine.stop(); break;
    case 'rec': toggleRecord(); break;
    case 'metro': p.metronome = !p.metronome; commit(); break;
    // même tempo : pas d'étape d'annulation vide ; `g` : tempo glissé au doigt, une seule étape d'annulation quand le doigt s'arrête
    case 'tempo': { const v = num(c.v, 20, 300), b = v !== null ? Math.round(v * 10) / 10 : null; if (b !== null && b !== p.bpm) { p.bpm = b; if (c.g === 1) { engine.sync(); emit(); later(); } else commit(); } break; }
    case 'scene': { ensureSession(p); const i = num(c.i, 0, 999); if (i !== null) void engine.launchScene(Math.round(i)); break; }
    case 'cell': { ensureSession(p);
      const ci = num(c.c, 0, 999), ri = num(c.r, 0, 999); if (ci === null || ri === null) break;
      const tr = p.tracks[Math.round(ci)], clip = tr?.slots?.[Math.round(ri)];
      if (tr && clip) void engine.press(tr.id, clip.id); else if (tr && engine.liveActive.has(tr.id)) void engine.launch(tr.id, null);
      break;
    }
    case 'vol': { const i = num(c.i, 0, 999), v = num(c.v, 0, 1.5), tr = i !== null ? p.tracks[Math.round(i)] : undefined; if (tr && v !== null) { tr.vol = Math.round(v * 100) / 100; engine.sync(); emit(); later(); } break; }
    case 'mute': { const i = num(c.i, 0, 999), tr = i !== null ? p.tracks[Math.round(i)] : undefined; if (tr) { tr.mute = !tr.mute; commit(); } break; }
    case 'solo': { const tr = trackAt(c.i); if (tr) { tr.solo = !tr.solo; commit(); } break; }
    case 'pan': { const tr = trackAt(c.i), v = num(c.v, -1, 1); if (tr && v !== null) { tr.pan = Math.round(v * 100) / 100; engine.sync(); emit(); later(); } break; }
    case 'mvol': { const v = num(c.v, 0, 1.25); if (v !== null) { p.master = Math.round(v * 100) / 100; engine.sync(); emit(); later(); } break; }
    case 'loop': p.loop = !p.loop; commit(); break;
    case 'undo': undo(); break;
    case 'redo': redo(); break;
    case 'home': engine.seek(0); break;
    case 'mark': { const i = idx(c.i, p.markers.length); if (i !== null) engine.seek(p.markers[i].s); break; }
    case 'sel': { const tr = trackAt(c.i); if (tr) { S.selTrack = tr.id; emit(); } break; }
    // Jeu en direct : comme le clavier de l'ordinateur (piste choisie ou pistes armées, enregistré si ● est allumé).
    case 'on': { const m = idx(c.m, 128), v = num(c.v, 0.05, 1); if (m !== null && v !== null) { held.add(m); noteOn(m, v); } return; }
    case 'off': { const m = idx(c.m, 128); if (m !== null) { held.delete(m); noteOff(m); } return; }
    case 'pad': { const r = idx(c.r, 16), v = num(c.v, 0.05, 1); if (r !== null && v !== null) padHit(r, v); return; }
    case 'padUp': { const r = idx(c.r, 16); if (r !== null) padRelease(r); return; }
    default: return;
  }
  queueMicrotask(pushState);
}
/** Notes tenues depuis la télécommande : relâchées si elle s'en va sans les lâcher (liaison coupée, téléphone mis en veille). */
const held = new Set<number>();
export function remoteGone() { for (const m of held) noteOff(m); held.clear(); }
/** Volume glissé : un seul enregistrement (annulable) quand le doigt s'arrête. */
let saveT = 0;
const later = () => { clearTimeout(saveT); saveT = window.setTimeout(() => { saveT = 0; commit(); }, 500); };
/** Un autre ordre arrive pendant qu'un volume attend : le volume est enregistré d'abord, chaque geste reste une étape d'annulation. */
function flushVol() { if (saveT) { clearTimeout(saveT); saveT = 0; commit(); } }

let bc: BroadcastChannel | null = null, last = '';
/** Envoie l'état s'il a changé (appelé à chaque changement et régulièrement pendant la lecture). */
export function pushState() {
  if (!bc && !remote.server) return;
  const s = JSON.stringify(remoteState()); if (s === last) return; last = s;
  bc?.postMessage({ state: s });
  if (remote.server) bridge()?.state(s);
}
/** À brancher une fois au démarrage : écoute les fenêtres du même navigateur et le pont de la version bureau. */
export function installRemote() {
  if (typeof BroadcastChannel === 'function') {
    bc = new BroadcastChannel('kh-remote');
    bc.onmessage = e => { const d = e.data as { cmd?: unknown }; if (d?.cmd) { if ((d.cmd as { t?: string }).t === 'hello') last = ''; remoteCmd(d.cmd); } };
  }
  bridge()?.onClients(n => { if (n < remote.clients) remoteGone(); remote.clients = n; remote.onChange(); });
  bridge()?.onCmd(c => { if ((c as { t?: string })?.t === 'hello') last = ''; remoteCmd(c); });
  window.setInterval(() => { if (engine.playing) pushState(); }, 200);
}
/** Version bureau : démarre ou arrête le serveur de la télécommande sur le réseau local. */
export async function toggleServer(): Promise<boolean> {
  const b = bridge(); if (!b) return false;
  if (remote.server) { await b.stop(); remote.server = null; }
  else { remote.server = await b.start(); last = ''; pushState(); }
  remote.onChange(); return true;
}
