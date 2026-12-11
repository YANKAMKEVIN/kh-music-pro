// V37 — Calculs de la télécommande 2, sans interface (testés à part) : disposition du clavier selon la largeur,
// ordre des pads, force de frappe selon l'endroit touché, tempo tapé.
export { noteName } from './model/solfege';

/** Largeur minimale d'une touche blanche : au moins 44 px au doigt, plus une marge. */
export const KEY_MIN = 48;
export interface KeyPos { off: number; black: boolean; x: number }
/**
 * Touches qui tiennent dans la largeur : des octaves entières (une au moins, trois au plus), plus le Do du dessus
 * s'il reste la place. `x` : position en largeurs de touche blanche (les noires sont centrées sur la séparation).
 */
export function keyLayout(width: number): { white: number; span: number; keys: KeyPos[] } {
  const fit = Math.max(7, Math.floor((width - 28) / KEY_MIN)), octaves = Math.max(1, Math.min(3, Math.floor(fit / 7)));
  const span = octaves * 12 + (fit > octaves * 7 ? 1 : 0), keys: KeyPos[] = [];
  let w = 0;
  for (let off = 0; off < span; off++) {
    const black = [1, 3, 6, 8, 10].includes(off % 12);
    keys.push({ off, black, x: black ? w - 0.5 : w });
    if (!black) w++;
  }
  return { white: w, span, keys };
}
/** Pads de 1 à 16 rangés comme sur une boîte à rythmes : 1 à 4 en bas, 13 à 16 en haut (ordre d'affichage, ligne par ligne). */
export const padGrid = () => [12, 13, 14, 15, 8, 9, 10, 11, 4, 5, 6, 7, 0, 1, 2, 3];
/** Force de frappe selon la hauteur du doigt sur la touche ou le pad : doux en haut, fort en bas (0,3 à 1). */
export function velocityAt(r: { top: number; height: number }, y: number) {
  const k = r.height > 0 ? (y - r.top) / r.height : 0.75;
  return Math.round((0.3 + 0.7 * Math.max(0, Math.min(1, k))) * 100) / 100;
}
/**
 * Tempo tapé : moyenne des derniers intervalles (quatre au plus). Une pause de plus de 2 s recommence le comptage.
 * `taps` est complété sur place ; renvoie le tempo à une décimale (20 à 300), ou 0 tant qu'il n'y a pas deux appuis.
 */
export function tapTempo(taps: number[], now: number) {
  if (taps.length && now - taps[taps.length - 1] > 2000) taps.length = 0;
  taps.push(now); if (taps.length > 5) taps.shift();
  if (taps.length < 2) return 0;
  const avg = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
  return Math.round(Math.max(20, Math.min(300, 60000 / avg)) * 10) / 10;
}

// ---------- Télécommande 2.1 : écran plein, familles de pads, dB, tempo glissé ----------
/** Famille d'un pad, pour sa couleur : grosse caisse, caisse claire, charleys, toms, cymbales ou percussions. */
export type PadFamily = 'kick' | 'snare' | 'hat' | 'tom' | 'cym' | 'perc';
const FAM: PadFamily[] = ['kick', 'snare', 'snare', 'hat', 'hat', 'tom', 'snare', 'perc', 'kick', 'snare', 'tom', 'tom', 'perc', 'cym', 'cym', 'perc'];
/** Kit percussions : tout en percussions ; pad remplacé par un échantillon ou un instrument : famille inconnue, percussions aussi. */
export const padFamily = (r: number, kit?: string, custom = false): PadFamily => (kit === 'percussion' || kit === 'djembe' || custom ? 'perc' : FAM[r] ?? 'perc');
/** Volume (gain) en décibels, comme sur une console : « 0 dB » au gain 1, « −∞ » au silence. */
export function dbText(g: number) {
  if (!(g > 0.0005)) return '−∞';
  const d = 20 * Math.log10(g), r = Math.round(d * 10) / 10;
  return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(1) + ' dB';
}
/** Tempo glissé au doigt : 1 BPM tous les 4 px vers le haut, entier, de 20 à 300. */
export const dragTempo = (start: number, dy: number) => Math.max(20, Math.min(300, Math.round(start - dy / 4)));
/** Deux rangées de clavier (l'octave du dessus en haut) quand l'écran est étroit et assez haut : téléphone tenu debout. */
export const keyRows = (w: number, avail: number) => (w < 700 && avail >= 2 * 150 + 10 ? 2 : 1);
/** Crête d'un vumètre : suit un niveau qui monte, redescend doucement ensuite. */
export const peakHold = (prev: number, lvl: number, fall = 0.03) => Math.max(lvl, prev - fall, 0);
