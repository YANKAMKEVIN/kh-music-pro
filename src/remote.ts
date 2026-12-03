/**
 * Télécommande (V29) : une tablette ou un téléphone pilote la lecture, l'enregistrement, les scènes, les clips de la vue Live
 * et les volumes. Deux chemins, même protocole (messages JSON) :
 *  - version bureau : petit serveur sur le réseau local (electron/remote.cjs), protégé par un code à 4 chiffres ;
 *  - navigateur : une autre fenêtre ou un autre onglet du même navigateur (BroadcastChannel), par exemple sur un second écran.
 */
import { toggleRecord } from './actions';
import { engine } from './audio/engine';
import { ensureSession } from './model/session';
import { commit, emit, S } from './store';
import { BAR, BEAT } from './types';

export type RemoteCmd =
  | { t: 'play' } | { t: 'stop' } | { t: 'rec' } | { t: 'metro' } | { t: 'hello' }
  | { t: 'scene'; i: number } | { t: 'cell'; c: number; r: number }
  | { t: 'vol'; i: number; v: number } | { t: 'mute'; i: number } | { t: 'tempo'; v: number };
export interface RemoteState {
  playing: boolean; live: boolean; rec: boolean; metro: boolean; bpm: number; pos: string; name: string;
  tracks: { name: string; color: string; vol: number; mute: boolean }[];
  scenes: string[];
  /** Grille de la vue Live : [piste][scène] = 0 vide, 1 clip, 2 en attente, 3 en lecture. */
  grid: number[][];
}

/** Desktop : pont exposé par la version bureau (electron/preload.cjs). */
type Bridge = { start(): Promise<{ urls: string[]; pin: string; port: number }>; stop(): Promise<boolean>; state(s: string): void; onCmd(fn: (c: unknown) => void): void; onClients(fn: (n: number) => void): void };
const bridge = (): Bridge | undefined => (window as unknown as { khRemote?: Bridge }).khRemote;
export const remote = { server: null as { urls: string[]; pin: string; port: number } | null, clients: 0, onChange: () => { } };
export const hasServer = () => !!bridge();

export function remoteState(): RemoteState {
  // Lecture seule : l'état est relu à chaque dessin, il ne doit pas créer la vue Live (sinon l'annulation se décale).
  const p = S.project, scenes = p.scenes ?? [], s = Math.floor(engine.currentStep() + 1e-6);
  return {
    playing: engine.playing, live: engine.mode === 'live', rec: !!engine.recording, metro: !!p.metronome, bpm: p.bpm, name: p.name,
    pos: `${Math.floor(s / BAR) + 1}.${Math.floor((s % BAR) / BEAT) + 1}`,
    tracks: p.tracks.slice(0, 16).map(t => ({ name: t.name, color: t.color, vol: t.vol, mute: !!t.mute })),
    scenes: scenes.slice(0, 16).map((sc, i) => sc.name || String(i + 1)),
    grid: p.tracks.slice(0, 16).map(t => scenes.slice(0, 16).map((_, r) => {
      const c = t.slots?.[r]; if (!c) return 0;
      if (engine.liveQueued.get(t.id) === c.id) return 2;
      return engine.playing && engine.mode === 'live' && engine.liveActive.get(t.id)?.clipId === c.id ? 3 : 1;
    })),
  };
}

const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null);
/** Ordre reçu de la télécommande. Tout est vérifié : un message mal formé est ignoré. */
export function remoteCmd(raw: unknown) {
  if (!raw || typeof raw !== 'object') return;
  const c = raw as Record<string, unknown>, p = S.project;
  if (c.t !== 'vol') flushVol();
  switch (c.t) {
    case 'hello': break;
    case 'play': if (!engine.playing) void engine.play(); break;
    case 'stop': engine.stop(); break;
    case 'rec': toggleRecord(); break;
    case 'metro': p.metronome = !p.metronome; commit(); break;
    case 'tempo': { const v = num(c.v, 20, 300); if (v !== null) { p.bpm = Math.round(v * 10) / 10; commit(); } break; }
    case 'scene': { ensureSession(p); const i = num(c.i, 0, 999); if (i !== null) void engine.launchScene(Math.round(i)); break; }
    case 'cell': { ensureSession(p);
      const ci = num(c.c, 0, 999), ri = num(c.r, 0, 999); if (ci === null || ri === null) break;
      const tr = p.tracks[Math.round(ci)], clip = tr?.slots?.[Math.round(ri)];
      if (tr && clip) void engine.press(tr.id, clip.id); else if (tr && engine.liveActive.has(tr.id)) void engine.launch(tr.id, null);
      break;
    }
    case 'vol': { const i = num(c.i, 0, 999), v = num(c.v, 0, 1.5), tr = i !== null ? p.tracks[Math.round(i)] : undefined; if (tr && v !== null) { tr.vol = Math.round(v * 100) / 100; engine.sync(); emit(); later(); } break; }
    case 'mute': { const i = num(c.i, 0, 999), tr = i !== null ? p.tracks[Math.round(i)] : undefined; if (tr) { tr.mute = !tr.mute; commit(); } break; }
    default: return;
  }
  queueMicrotask(pushState);
}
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
  bridge()?.onClients(n => { remote.clients = n; remote.onChange(); });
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
