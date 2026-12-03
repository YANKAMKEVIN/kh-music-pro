/** Réglages d'un rack (V24) : ses huit macros, de 0 à 1 (voir racks.ts). À part pour que la table des effets puisse les lister. */
export const MACROS = 8;
export const MACRO_KEYS = Array.from({ length: MACROS }, (_, i) => `m${i + 1}`);
export const RACK_FX: Record<string, [string, number, number, number, number][]> = { rack: MACRO_KEYS.map(k => [k, 0, 1, 0.01, 0] as [string, number, number, number, number]) };
