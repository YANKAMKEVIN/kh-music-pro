/**
 * Sortie MIDI (V29) : instruments externes (synthé, clavier arrangeur comme le Yamaha DGX-670) et horloge envoyée.
 * Les messages partent avec un horodatage (`MIDIOutput.send(data, ms)`) calculé depuis l'heure du contexte audio : ils
 * tombent en même temps que le son interne. `latency` (ms) avance ou retarde tout ce qui sort, pour compenser un appareil lent.
 */
import type { ExtOut } from '../types';

type Out = { id: string; name: string; send(data: number[], ts?: number): void };
export const mout = {
  access: null as MIDIAccess | null,
  /** Ports de sortie connus (nom affiché = nom du port). */
  outs: [] as Out[],
  latency: 0,
  onChange: () => { },
};
try { mout.latency = Math.max(-200, Math.min(200, Number(localStorage.getItem('kh-midiout-lat')) || 0)); } catch { /* stockage désactivé */ }
export const saveLatency = (ms: number) => { mout.latency = Math.round(Math.max(-200, Math.min(200, ms))); try { localStorage.setItem('kh-midiout-lat', String(mout.latency)); } catch { /* stockage désactivé */ } };

let pending: Promise<MIDIAccess | null> | null = null;
/** Accès MIDI partagé (entrées et sorties), demandé une seule fois. */
export function midiAccess(): Promise<MIDIAccess | null> {
  if (!pending) pending = (async () => {
    if (!('requestMIDIAccess' in navigator)) return null;
    // Les surfaces de contrôle demandent les messages système (mode « programmeur ») ; sans l'accord, on se passe d'eux.
    const acc = await navigator.requestMIDIAccess({ sysex: true }).catch(() => navigator.requestMIDIAccess());
    mout.access = acc;
    const list = () => { mout.outs = [...acc.outputs.values()].map(o => ({ id: o.id, name: o.name ?? o.id, send: (d: number[], ts?: number) => o.send(d, ts) })); mout.onChange(); };
    acc.addEventListener('statechange', list); list();
    return acc;
  })().catch(() => { pending = null; return null; });
  return pending;
}
/** Oublie l'accès MIDI (nouvelle demande au prochain appel). */
export const resetMidiAccess = () => { pending = null; mout.access = null; mout.outs = []; };
/** Port de sortie d'après son nom ('' = aucun). */
export const outByName = (name: string) => (name ? mout.outs.find(o => o.name === name) : undefined);

/** Horodatage d'envoi (ms, horloge `performance.now()`) d'un instant du contexte audio. */
export function stampOf(ctx: BaseAudioContext, t: number): number {
  return performance.now() + (t - ctx.currentTime) * 1000 + mout.latency;
}
function send(port: string, data: number[], ts?: number) {
  const o = outByName(port); if (!o) return false;
  try { o.send(data, ts !== undefined && ts > 0 ? ts : undefined); return true; } catch { return false; }
}
const chOf = (e: ExtOut) => (Math.max(1, Math.min(16, e.ch)) - 1) & 0x0f;
const vel7 = (v: number) => Math.max(1, Math.min(127, Math.round(v * 127)));

/** Notes en cours sur chaque port et canal : pour tout couper proprement à l'arrêt. */
const sounding = new Map<string, Set<number>>();
const sk = (e: ExtOut) => e.port + '\u0000' + e.ch;

/** Note programmée (arrangement, Live) : départ à `t`, fin à `t + dur` (secondes du contexte audio). */
export function extNote(ctx: BaseAudioContext, e: ExtOut, p: number, v: number, t: number, dur: number) {
  const c = chOf(e);
  if (!send(e.port, [0x90 | c, p & 0x7f, vel7(v)], stampOf(ctx, t))) return;
  send(e.port, [0x80 | c, p & 0x7f, 0], stampOf(ctx, t + dur));
  const k = sk(e), s = sounding.get(k) ?? new Set(); s.add(p); sounding.set(k, s);
}
/** Note jouée en direct (clavier) : départ tout de suite, fin au relâchement. */
export function extOn(e: ExtOut, p: number, v: number) {
  if (send(e.port, [0x90 | chOf(e), p & 0x7f, vel7(v)])) { const k = sk(e), s = sounding.get(k) ?? new Set(); s.add(p); sounding.set(k, s); }
}
export function extOff(e: ExtOut, p: number) { send(e.port, [0x80 | chOf(e), p & 0x7f, 0]); sounding.get(sk(e))?.delete(p); }
/** Contrôle continu (pitch bend −1..1, modulation et pression 0..1) vers l'instrument externe. */
export function extCtl(e: ExtOut, k: 'pb' | 'mod' | 'at', v: number) {
  const c = chOf(e);
  if (k === 'pb') { const b = Math.max(0, Math.min(16383, Math.round((v + 1) * 8192))); send(e.port, [0xe0 | c, b & 0x7f, b >> 7]); }
  else if (k === 'mod') send(e.port, [0xb0 | c, 1, Math.round(v * 127)]);
  else send(e.port, [0xd0 | c, Math.round(v * 127)]);
}
/** Son de l'instrument externe : banque (CC0 et CC32) puis programme. Rien n'est envoyé sans programme choisi. */
export function extProgram(e: ExtOut, ts?: number) {
  if (e.prog === undefined) return;
  const c = chOf(e);
  if (e.msb !== undefined) send(e.port, [0xb0 | c, 0, e.msb], ts);
  if (e.lsb !== undefined) send(e.port, [0xb0 | c, 32, e.lsb], ts);
  send(e.port, [0xc0 | c, e.prog], ts);
}
/** Arrêt : relâche chaque note envoyée, puis « toutes les notes coupées » (CC123) et pédale levée sur chaque canal utilisé. */
export function extAllOff(exts: ExtOut[]) {
  for (const [k, s] of sounding) {
    const [port, ch] = k.split('\u0000'), e = { port, ch: +ch };
    for (const p of s) send(port, [0x80 | chOf(e), p, 0]);
  }
  sounding.clear();
  const seen = new Set<string>();
  for (const e of exts) {
    if (seen.has(sk(e))) continue; seen.add(sk(e));
    send(e.port, [0xb0 | chOf(e), 64, 0]); send(e.port, [0xb0 | chOf(e), 123, 0]);
  }
}

// ---------- Horloge MIDI envoyée (maître) ----------
/** Horloge : `send` = le logiciel donne le tempo aux appareils ; `port` = un port précis ('' = toutes les sorties). */
export const clockOut = { send: false, port: '' };
export const clockIn = { follow: false, bpm: 0, last: 0 };
try { const c = JSON.parse(localStorage.getItem('kh-clock') || 'null'); if (c) { clockOut.send = !!c.send; clockOut.port = String(c.port ?? ''); clockIn.follow = !!c.follow; } } catch { /* stockage désactivé */ }
export const saveClock = () => { try { localStorage.setItem('kh-clock', JSON.stringify({ send: clockOut.send, port: clockOut.port, follow: clockIn.follow })); } catch { /* stockage désactivé */ } };
const clockPorts = () => (clockOut.port ? mout.outs.filter(o => o.name === clockOut.port) : mout.outs);
function clockSend(data: number[], ts?: number) { for (const o of clockPorts()) try { o.send(data, ts !== undefined && ts > 0 ? ts : undefined); } catch { /* port fermé */ } }

/** Six impulsions d'horloge par double-croche (24 par noire), réparties sur la durée du pas. */
export function clockStep(ctx: BaseAudioContext, t: number, dur: number) {
  if (!clockOut.send) return;
  for (let i = 0; i < 6; i++) clockSend([0xf8], stampOf(ctx, t + i * dur / 6));
}
/** Départ : position (en doubles-croches, « Song Position Pointer ») puis « continuer », ou « départ » depuis le début. */
export function clockStart(ctx: BaseAudioContext, t: number, step: number) {
  if (!clockOut.send) return;
  const pos = Math.max(0, Math.min(16383, Math.round(step))), ts = stampOf(ctx, t) - 1;
  if (pos === 0) clockSend([0xfa], ts);
  else { clockSend([0xf2, pos & 0x7f, pos >> 7]); clockSend([0xfb], ts); }
}
export function clockStop() { if (clockOut.send) clockSend([0xfc]); }

// ---------- Horloge MIDI reçue (esclave) ----------
const ticks: number[] = [];
/** Tempo déduit des dernières impulsions reçues (moyenne glissante sur deux temps), 0 tant qu'il n'y en a pas assez. */
export function clockTick(ms: number): number {
  if (ticks.length && ms - ticks[ticks.length - 1] > 500) ticks.length = 0;   // l'horloge s'était arrêtée
  ticks.push(ms); if (ticks.length > 49) ticks.shift();
  if (ticks.length < 25) return 0;
  const per = (ticks[ticks.length - 1] - ticks[0]) / (ticks.length - 1);
  const bpm = 60000 / (per * 24);
  clockIn.bpm = bpm > 20 && bpm < 400 ? Math.round(bpm * 10) / 10 : 0; clockIn.last = ms;
  return clockIn.bpm;
}
export const clockReset = () => { ticks.length = 0; clockIn.bpm = 0; };
