/**
 * Qualité du moteur : « normale » (le son d'origine, par défaut) ou « économe » (voix des synthés granulaire et à table d'ondes
 * allégées pour les ordinateurs modestes). Le mode économe ne joue que sur l'écoute en direct : les exports restent toujours
 * au son complet.
 */
const KEY = 'kh-quality';
export const quality = { eco: false };
try { quality.eco = localStorage.getItem(KEY) === 'eco'; } catch { /* stockage désactivé */ }

export function setEco(on: boolean) {
  quality.eco = on;
  try { localStorage.setItem(KEY, on ? 'eco' : 'normal'); } catch { /* stockage désactivé */ }
}

/** Plafonds du mode économe. */
export const ECO_MAX_UNISON = 3;
export const ECO_MAX_GRAINS = 40;
/** Unisson réellement joué. */
export const effUnison = (uni: number, live: boolean) => (quality.eco && live ? Math.min(uni, ECO_MAX_UNISON) : uni);
/** Densité de grains réellement jouée (grains par seconde). */
export const effDensity = (dens: number, live: boolean) => (quality.eco && live ? Math.min(dens, ECO_MAX_GRAINS) : dens);
