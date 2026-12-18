import { describe, expect, it } from 'vitest';
import { detectDrums, type DrumHit } from '../../src/analysis/drums/dsp';
import { findLoop, fitGrid, gmOf, posOf, toGridRows, toNotesGM } from '../../src/analysis/drums/pattern';
import { SR_LO, chordAt, range, transcribeBass, type PolyNote } from '../../src/analysis/poly/core';
import { bpNotes } from '../../src/analysis/bp/core';
import { BAR } from '../../src/types';

const hit = (t: number, cls: DrumHit['cls'], extra: Partial<DrumHit> = {}): DrumHit => ({ t, cls, vel: 0.8, ...extra });

describe('batterie : numéros General MIDI', () => {
  it('grosse caisse, caisse claire et tom', () => {
    expect(gmOf(hit(0, 'kick'))).toBe(36);
    expect(gmOf(hit(0, 'snare'))).toBe(38);
    expect(gmOf(hit(0, 'tom'))).toBe(45);
  });
  it('charleston fermé, ouvert, cymbale selon l’extinction', () => {
    expect(gmOf(hit(0, 'hat', { decay: 900 }), 900)).toBe(42);
    expect(gmOf(hit(0, 'hat', { decay: 100 }), 900)).toBe(46);
    expect(gmOf(hit(0, 'hat', { decay: 40 }), 900)).toBe(49);
  });
  it('toNotesGM sépare trois toms par la hauteur et borne la vélocité', () => {
    const n = toNotesGM([hit(0, 'tom', { pitch: 80 }), hit(1, 'tom', { pitch: 150 }), hit(2, 'tom', { pitch: 300, vel: 5 })]);
    expect(n.map(x => x.midi)).toEqual([45, 47, 50]);
    expect(n[2].vel).toBe(1);
  });
});

describe('batterie : grille et motif', () => {
  const bpm = 120, st = 15 / bpm;
  const beat = (): { t: number; d: number; midi: number; vel: number }[] => {
    const out = [];
    for (let bar = 0; bar < 4; bar++) {
      const t0 = bar * st * BAR;
      out.push({ t: t0, d: 0.1, midi: 36, vel: 1 }, { t: t0 + 4 * st, d: 0.1, midi: 38, vel: 0.9 }, { t: t0 + 8 * st, d: 0.1, midi: 36, vel: 1 }, { t: t0 + 12 * st, d: 0.1, midi: 38, vel: 0.9 });
      for (let i = 0; i < 16; i += 2) out.push({ t: t0 + i * st, d: 0.05, midi: 42, vel: 0.5 });
    }
    return out;
  };
  it('fitGrid trouve le premier temps d’un rythme calé et pas de swing', () => {
    const g = fitGrid(beat(), bpm);
    expect(g.bpm).toBe(bpm);
    expect(Math.abs(g.offset)).toBeLessThan(st / 2);
    expect(g.swing).toBeLessThan(0.2);
  });
  it('fitGrid sur rien rend la grille vide', () => {
    expect(fitGrid([], 100)).toEqual({ bpm: 100, offset: 0, swing: 0 });
  });
  it('posOf et toGridRows placent les coups sur les bons pas', () => {
    const g = fitGrid(beat(), bpm), { rows, len } = toGridRows(beat(), g);
    expect(len).toBe(4 * BAR);
    expect(Math.round(posOf(4 * st, g))).toBe(4);
    expect(rows.some(r => r[0] > 0)).toBe(true);
    expect(rows.flat().filter(v => v > 0).length).toBeGreaterThan(30);
  });
  it('findLoop reconnaît une mesure qui se répète', () => {
    const g = fitGrid(beat(), bpm), { rows, len } = toGridRows(beat(), g);
    const l = findLoop(rows, len);
    expect(l.bars).toBe(1);
    expect(l.share).toBeGreaterThan(0.8);
    expect(l.pat.flat().some(v => v > 0)).toBe(true);
  });
});

describe('batterie : détection dans le son', () => {
  it('trouve des coups de grosse caisse réguliers', () => {
    const sr = 22050, x = new Float32Array(sr * 6);
    for (let t = 0.3; t < 5.5; t += 0.5) {
      const s0 = Math.floor(t * sr);
      for (let i = 0; i < sr * 0.2; i++) { const tt = i / sr; x[s0 + i] += Math.sin(2 * Math.PI * (55 * tt + 40 * (1 - Math.exp(-tt * 30)) / 30)) * Math.exp(-tt * 22); }
    }
    const scan = detectDrums(x, sr);
    const kicks = scan.hits.filter(h => h.cls === 'kick');
    expect(scan.sr).toBe(sr);
    expect(kicks.length).toBeGreaterThanOrEqual(8);
    expect(Math.abs(kicks[1].t - kicks[0].t - 0.5)).toBeLessThan(0.05);
  });
  it('ne trouve rien dans le silence', () => {
    expect(detectDrums(new Float32Array(22050 * 2), 22050).hits).toEqual([]);
  });
});

describe('basse et accords', () => {
  const n = (midi: number, t: number, d: number, vel = 0.8): PolyNote => ({ midi, t, d, vel });
  it('chordAt reconnaît do majeur, la mineur et la septième', () => {
    expect(chordAt([n(48, 0, 2), n(52, 0, 2), n(55, 0, 2)], 0, 2)).toEqual({ root: 0, q: '' });
    expect(chordAt([n(57, 0, 2), n(60, 0, 2), n(64, 0, 2)], 0, 2)).toEqual({ root: 9, q: 'm' });
    expect(chordAt([n(43, 0, 2), n(47, 0, 2), n(50, 0, 2), n(53, 0, 2)], 0, 2)).toEqual({ root: 7, q: '7' });
  });
  it('chordAt rend null sans note qui sonne', () => {
    expect(chordAt([n(48, 10, 1)], 0, 2)).toBeNull();
  });
  it('range donne la plus grave et la plus aiguë', () => {
    expect(range([n(40, 0, 1), n(60, 0, 1), n(50, 0, 1)])).toEqual([40, 60]);
    expect(range([])).toBeNull();
  });
  it('transcribeBass suit une ligne de deux notes', () => {
    const x = new Float32Array(Math.floor(SR_LO * 2)), f = [55, 82.41];
    for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin(2 * Math.PI * f[i < x.length / 2 ? 0 : 1] * i / SR_LO);
    const notes = transcribeBass(x);
    expect(notes.map(v => v.midi)).toEqual([33, 40]);
    expect(notes[1].t).toBeGreaterThan(notes[0].t);
  });
});

describe('modèle de notes (bp) : cartes vers notes', () => {
  it('une note tenue devient une note, un silence n’en donne aucune', () => {
    const nF = 60, KEYS = 88, frames = new Float32Array(nF * KEYS), onsets = new Float32Array(nF * KEYS), k = 60 - 21;
    for (let i = 10; i < 40; i++) frames[i * KEYS + k] = 0.9;
    onsets[10 * KEYS + k] = 0.9;
    const notes = bpNotes({ frames, onsets, n: nF });
    expect(notes).toHaveLength(1);
    expect(notes[0].midi).toBe(60);
    expect(notes[0].d).toBeGreaterThan(0.2);
    expect(bpNotes({ frames: new Float32Array(nF * KEYS), onsets: new Float32Array(nF * KEYS), n: nF })).toEqual([]);
  });
});
