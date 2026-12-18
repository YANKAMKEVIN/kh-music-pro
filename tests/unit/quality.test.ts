import { beforeEach, describe, expect, it } from 'vitest';
import { ECO_MAX_GRAINS, ECO_MAX_UNISON, effDensity, effUnison, quality, setEco } from '../../src/audio/quality';

describe('qualité du moteur', () => {
  beforeEach(() => { localStorage.clear(); setEco(false); });
  it('par défaut le son d’origine est joué tel quel', () => {
    expect(effUnison(7, true)).toBe(7);
    expect(effDensity(120, true)).toBe(120);
  });
  it('le mode économe plafonne l’unisson et les grains en direct seulement', () => {
    setEco(true);
    expect(effUnison(7, true)).toBe(ECO_MAX_UNISON);
    expect(effUnison(2, true)).toBe(2);
    expect(effDensity(120, true)).toBe(ECO_MAX_GRAINS);
    expect(effDensity(10, true)).toBe(10);
    // Les exports (hors direct) gardent le son complet.
    expect(effUnison(7, false)).toBe(7);
    expect(effDensity(120, false)).toBe(120);
  });
  it('le choix est retenu', () => {
    setEco(true);
    expect(localStorage.getItem('kh-quality')).toBe('eco');
    setEco(false);
    expect(localStorage.getItem('kh-quality')).toBe('normal');
    expect(quality.eco).toBe(false);
  });
});
