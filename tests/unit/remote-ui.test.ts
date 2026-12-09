import { describe, expect, it } from 'vitest';
import { KEY_MIN, dbText, dragTempo, keyLayout, keyRows, padFamily, padGrid, peakHold, tapTempo, velocityAt } from '../../src/remote-ui';

describe('télécommande 2 : clavier, pads, force, tempo tapé', () => {
  it('le clavier tient dans la largeur avec des touches blanches d’au moins 44 px', () => {
    for (const w of [360, 390, 430, 768, 1024, 1366, 2560]) {
      const k = keyLayout(w);
      expect((w - 28) / k.white).toBeGreaterThanOrEqual(44);
      if (k.white > 7) expect((w - 28) / k.white).toBeGreaterThanOrEqual(KEY_MIN - 1e-9);
      expect(k.keys.length).toBe(k.span);
      expect(k.keys.filter(x => !x.black).length).toBe(k.white);
      expect(k.span % 12 <= 1).toBe(true);   // octaves entières, plus le Do du dessus si la place reste
    }
    expect(keyLayout(390)).toMatchObject({ white: 7, span: 12 });
    expect(keyLayout(1024).span).toBe(25);
    expect(keyLayout(2560).span).toBe(37);   // trois octaves au plus
  });
  it('touches noires centrées entre deux blanches', () => {
    const k = keyLayout(1024).keys;
    expect(k.find(x => x.off === 1)!.x).toBe(0.5);
    expect(k.find(x => x.off === 6)!.x).toBe(3.5);
    expect(k.find(x => x.off === 13)!.x).toBe(7.5);
  });
  it('pads 1 à 16 comme sur une boîte à rythmes : 1 en bas à gauche, 16 en haut à droite', () => {
    const g = padGrid();
    expect([...g].sort((a, b) => a - b)).toEqual([...Array(16).keys()]);
    expect(g.slice(12)).toEqual([0, 1, 2, 3]);
    expect(g.slice(0, 4)).toEqual([12, 13, 14, 15]);
  });
  it('force : douce en haut, forte en bas, bornée', () => {
    const r = { top: 100, height: 200 };
    expect(velocityAt(r, 100)).toBe(0.3);
    expect(velocityAt(r, 300)).toBe(1);
    expect(velocityAt(r, 200)).toBe(0.65);
    expect(velocityAt(r, -50)).toBe(0.3);
    expect(velocityAt(r, 999)).toBe(1);
    expect(velocityAt({ top: 0, height: 0 }, 10)).toBeGreaterThan(0.3);
  });
  it('tempo tapé : moyenne des derniers appuis, recommence après une pause, borné', () => {
    const taps: number[] = [];
    expect(tapTempo(taps, 0)).toBe(0);
    expect(tapTempo(taps, 500)).toBe(120);
    expect(tapTempo(taps, 1000)).toBe(120);
    expect(tapTempo(taps, 1520)).toBeCloseTo(118.4, 1);
    expect(tapTempo(taps, 5000)).toBe(0);   // pause : nouveau comptage
    expect(taps).toEqual([5000]);
    const fast: number[] = []; tapTempo(fast, 0); expect(tapTempo(fast, 50)).toBe(300);
    const slow: number[] = []; tapTempo(slow, 0); expect(tapTempo(slow, 1999)).toBeCloseTo(30, 0);
    for (let i = 0; i < 10; i++) tapTempo(fast, 100 + i * 400);
    expect(fast.length).toBe(5);
  });
  it('2.1 : familles des pads (kit standard, kit percussions, pad remplacé)', () => {
    expect([0, 8].map(r => padFamily(r))).toEqual(['kick', 'kick']);
    expect([1, 2, 6, 9].every(r => padFamily(r) === 'snare')).toBe(true);
    expect([3, 4].every(r => padFamily(r) === 'hat')).toBe(true);
    expect([5, 10, 11].every(r => padFamily(r) === 'tom')).toBe(true);
    expect([13, 14].every(r => padFamily(r) === 'cym')).toBe(true);
    expect([7, 12, 15].every(r => padFamily(r) === 'perc')).toBe(true);
    expect(padFamily(0, 'percussion')).toBe('perc');
    expect(padFamily(0, undefined, true)).toBe('perc');
    expect(padFamily(99)).toBe('perc');
  });
  it('2.1 : volume en dB comme sur une console', () => {
    expect(dbText(1)).toBe('0.0 dB');
    expect(dbText(0.5)).toBe('−6.0 dB');
    expect(dbText(1.5)).toBe('+3.5 dB');
    expect(dbText(1.25)).toBe('+1.9 dB');
    expect(dbText(0)).toBe('−∞');
    expect(dbText(NaN)).toBe('−∞');
    expect(dbText(0.999)).toBe('0.0 dB');   // pas de « −0.0 »
  });
  it('2.1 : tempo glissé, rangées du clavier, crête des vumètres', () => {
    expect(dragTempo(100, -40)).toBe(110);
    expect(dragTempo(100, 24)).toBe(94);
    expect(dragTempo(290, -400)).toBe(300);
    expect(dragTempo(25, 400)).toBe(20);
    expect(keyRows(360, 400)).toBe(2);
    expect(keyRows(360, 250)).toBe(1);
    expect(keyRows(1024, 900)).toBe(1);
    expect(peakHold(0, 0.6)).toBe(0.6);
    expect(peakHold(0.9, 0.5)).toBeCloseTo(0.87);
    expect(peakHold(0.01, 0)).toBe(0);
  });
});
