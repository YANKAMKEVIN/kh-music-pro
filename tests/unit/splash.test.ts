import { describe, expect, it } from 'vitest';
import { SPLASH_MS, splashWait } from '../../src/ui/splash';

describe('écran d’ouverture : attente avant de le retirer', () => {
  it('première ouverture : on laisse finir l’animation', () => {
    expect(splashWait(0, false, false)).toBe(SPLASH_MS);
    expect(splashWait(600, false, false)).toBe(SPLASH_MS - 600);
  });
  it('application prête après la fin de l’animation : aucune attente de plus', () => {
    expect(splashWait(SPLASH_MS, false, false)).toBe(0);
    expect(splashWait(9000, false, false)).toBe(0);
  });
  it('déjà vu dans la session, ou moins d’animations demandé : pas d’attente', () => {
    expect(splashWait(100, true, false)).toBe(0);
    expect(splashWait(100, false, true)).toBe(0);
  });
  it('horloge incohérente : jamais plus que la durée de l’animation', () => {
    expect(splashWait(-5000, false, false)).toBe(SPLASH_MS);
  });
});
