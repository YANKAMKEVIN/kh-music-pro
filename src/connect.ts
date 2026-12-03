// V29 — Connexions : branche la sortie MIDI (instruments externes, horloge) et l'horloge reçue sur le moteur.
import { engine } from './audio/engine';
import { clockIn, clockReset, clockStart, clockStep, clockStop, clockTick, extAllOff, extProgram, stampOf } from './audio/midiout';
import { midiTaps } from './input';
import { emit, S } from './store';
import type { ExtOut } from './types';

const exts = (): ExtOut[] => S.project.tracks.flatMap(t => (t.ext ? [t.ext] : []));

/** À brancher une fois au démarrage. */
export function installConnections() {
  engine.onTick = (t, dur) => clockStep(engine.ctx, t, dur);
  engine.onStart = (t, step) => {
    // Chaque instrument externe reçoit son son (banque et programme) juste avant la première note.
    for (const e of exts()) extProgram(e, stampOf(engine.ctx, t) - 5);
    clockStart(engine.ctx, t, step);
  };
  engine.onHalt = () => { clockStop(); extAllOff(exts()); };
  midiTaps.push(clockTap);
}

let tempoShown = 0;
/**
 * Horloge reçue (esclave) : le tempo suit les impulsions (24 par noire) ; départ, suite, arrêt et position du morceau
 * pilotent la lecture. Les messages temps réel sont toujours consommés (ils ne sont jamais des notes).
 */
export function clockTap(d: Uint8Array | number[], _port: string): boolean {
  const b = d[0];
  if (b === 0xf2 && d.length >= 3) { if (clockIn.follow && !engine.playing) { engine.pos = d[1] | (d[2] << 7); emit(); } return true; }
  if (b < 0xf8) return false;
  if (!clockIn.follow) return true;
  if (b === 0xf8) {
    const bpm = clockTick(performance.now());
    if (bpm && Math.abs(bpm - S.project.bpm) >= 0.3) {
      S.project.bpm = bpm;
      const now = performance.now(); if (now - tempoShown > 250) { tempoShown = now; emit(); }
    }
  } else if (b === 0xfa) { clockReset(); engine.stop(); engine.pos = 0; void engine.play(); }
  else if (b === 0xfb) { if (!engine.playing) void engine.play(); }
  else if (b === 0xfc) { if (engine.playing) engine.stop(); }
  return true;
}
