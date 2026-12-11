/**
 * Capture MIDI après coup (V28) : tout ce qui est joué au clavier (MIDI, ordinateur, écran) est gardé en mémoire, même sans
 * enregistrer. « Capturer » en fait un clip : la dernière phrase jouée (ce qui suit le dernier silence de plus de 3 s).
 * Joué pendant la lecture de l'arrangement : chaque note garde sa place dans le morceau. Joué à l'arrêt : la phrase part
 * de la tête de lecture, au tempo du projet, sans être recalée sur la grille.
 */
import type { Note } from '../types';

/** Un coup joué : piste, hauteur (ou rangée du pad), force, instants (secondes du contexte audio) et pas du morceau si la lecture tournait. */
export interface Played { track: string; drum: boolean; p: number; v: number; t0: number; t1: number; s0: number | null; s1: number | null; art?: number }
export const CAPTURE = { keep: 120, gap: 3, max: 2000 };

export class CaptureLog {
  ev: Played[] = [];
  private open = new Map<string, Played>();
  on(track: string, drum: boolean, p: number, v: number, t: number, step: number | null, art = 0) {
    const e: Played = { track, drum, p, v: Math.round(Math.max(0.01, Math.min(1, v)) * 100) / 100, t0: t, t1: drum ? t + 0.05 : t, s0: step, s1: drum && step !== null ? step + 0.25 : step };
    if (art > 0) e.art = art; // articulation jouée (V39), gardée par la capture
    this.ev.push(e); if (!drum) this.open.set(track + ':' + p, e);
    // Mémoire bornée : on oublie ce qui a plus de deux minutes, et au-delà de 2000 coups.
    const old = t - CAPTURE.keep; while (this.ev.length && (this.ev.length > CAPTURE.max || this.ev[0].t1 < old && !this.isOpen(this.ev[0]))) this.ev.shift();
  }
  off(track: string, p: number, t: number, step: number | null) {
    const e = this.open.get(track + ':' + p); if (!e) return;
    this.open.delete(track + ':' + p); e.t1 = Math.max(e.t0 + 0.02, t); e.s1 = e.s0 !== null && step !== null && step >= e.s0 ? step : e.s0 !== null ? e.s0 + 0.25 : null;
  }
  private isOpen(e: Played) { return [...this.open.values()].includes(e); }
  clear() { this.ev = []; this.open.clear(); }
  /** Dernière phrase jouée (sur la piste du dernier coup), notes encore tenues fermées à `now`. */
  phrase(now: number): Played[] {
    if (!this.ev.length) return [];
    const tr = this.ev[this.ev.length - 1].track, list = this.ev.filter(e => e.track === tr).map(e => (this.isOpen(e) ? { ...e, t1: now } : e));
    let i = list.length - 1, start = list[i].t0;
    while (i > 0) { const prevEnd = Math.max(...list.slice(0, i).map(e => e.t1)); if (start - prevEnd > CAPTURE.gap) break; i--; start = list[i].t0; }
    return list.slice(i);
  }
}

/**
 * Notes d'une phrase, en pas depuis `origin` : à leur place dans le morceau si toute la phrase a été jouée pendant la lecture,
 * sinon au temps près à partir de `origin` (tête de lecture) au tempo `bpm`. Renvoie aussi le début et la fin, en pas absolus.
 */
export function phraseNotes(ph: Played[], origin: number, bpm: number): { notes: Note[]; from: number; to: number } {
  const step = 15 / bpm, placed = ph.every(e => e.s0 !== null), t0 = Math.min(...ph.map(e => e.t0));
  const r = (x: number) => Math.round(x * 1000) / 1000;
  const abs = ph.map(e => placed
    ? { p: e.p, s: e.s0!, l: Math.max(1 / 24, (e.s1 ?? e.s0! + 0.25) - e.s0!), v: e.v, art: e.art }
    : { p: e.p, s: origin + (e.t0 - t0) / step, l: Math.max(1 / 24, (e.t1 - e.t0) / step), v: e.v, art: e.art });
  const from = Math.min(...abs.map(n => n.s)), to = Math.max(...abs.map(n => n.s + n.l));
  return { notes: abs.map(n => ({ p: n.p, s: r(n.s), l: r(n.l), v: n.v, ...(n.art ? { art: n.art } : {}) })), from, to };
}
