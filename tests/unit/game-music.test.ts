import { describe, expect, it } from 'vitest';
import { markerSections } from '../../src/model/project';
import { noiseData } from '../../src/audio/synths';
import { blankProject, contentEnd } from '../../src/types';

describe('V38 : sections entre repères', () => {
  const proj = () => {
    const p = blankProject();
    p.tracks[0].clips = [{ id: 'c', name: 'c', start: 0, len: 64, offset: 0, patLen: 64 } as never];
    return p;
  };
  it('repères triés ; chaque section va jusqu’au repère suivant, la dernière jusqu’à la fin du morceau', () => {
    const p = proj(); p.markers = [{ s: 32, name: 'B' }, { s: 0, name: 'A' }];
    expect(markerSections(p)).toEqual([{ name: 'A', from: 0, to: 32 }, { name: 'B', from: 32, to: contentEnd(p) }]);
  });
  it('sans repère : aucune section ; deux repères au même endroit ou après la fin : sections vides sautées', () => {
    const p = proj(); expect(markerSections(p)).toEqual([]);
    p.markers = [{ s: 16, name: 'X' }, { s: 16, name: 'Y' }, { s: 10_000, name: 'Z' }];
    const s = markerSections(p); expect(s.every(x => x.to > x.from)).toBe(true); expect(s.map(x => x.name)).toEqual(['Y']);
  });
});

describe('V38 : couleurs de bruit', () => {
  it('crête ramenée à 0,9, valeurs finies, tirage reproductible', () => {
    for (const c of ['white', 'pink', 'brown']) {
      const a = noiseData(c, 20000, 3), b = noiseData(c, 20000, 3);
      expect(Math.max(...a.map(Math.abs))).toBeCloseTo(0.9, 5);
      expect(a.every(Number.isFinite)).toBe(true); expect(Array.from(a)).toEqual(Array.from(b));
    }
  });
  it('plus la couleur est sombre, plus le signal varie lentement (moins d’aigus)', () => {
    const hf = (d: Float32Array) => { let e = 0, x = 0; for (let i = 1; i < d.length; i++) { x += (d[i] - d[i - 1]) ** 2; e += d[i] ** 2; } return x / e; };
    const w = hf(noiseData('white', 1 << 15)), p = hf(noiseData('pink', 1 << 15)), b = hf(noiseData('brown', 1 << 15));
    expect(w).toBeGreaterThan(p * 2); expect(p).toBeGreaterThan(b * 2);
  });
});
