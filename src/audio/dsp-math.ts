/**
 * Calculs du mixage de pro (V21), sans Web Audio : coefficients et réponse des filtres du second ordre (formules de la
 * spécification Web Audio, donc identiques aux nœuds du navigateur), bandes de l'égaliseur paramétrique, répartition des
 * bandes du compresseur multibande, mesure du volume perçu en direct (LUFS momentané, court terme, intégré) et vumètre RMS.
 * Tout est pur et testé (tests/unit/dsp.test.ts).
 */
import { PeqBand } from '../model/profx';

export type BqType = 'lowpass' | 'highpass' | 'peaking' | 'notch' | 'allpass' | 'lowshelf' | 'highshelf';
/** Un filtre tel qu'on le règle sur un BiquadFilterNode : `q` dans l'unité qu'attend le navigateur (dB pour passe-bas et passe-haut). */
export interface Stage { type: BqType; f: number; q: number; gain: number }
type Coefs = [number, number, number, number, number, number]; // b0 b1 b2 a0 a1 a2

/** Coefficients d'un filtre (Audio EQ Cookbook, tel que repris par la spécification Web Audio). */
export function coefs(s: Stage, sr: number): Coefs {
  const f = Math.max(1, Math.min(sr / 2 - 1, s.f)), w = 2 * Math.PI * f / sr, cw = Math.cos(w), sw = Math.sin(w), A = Math.pow(10, s.gain / 40);
  switch (s.type) {
    case 'lowpass': case 'highpass': {
      const a = sw / (2 * Math.pow(10, s.q / 20)), lp = s.type === 'lowpass';
      return lp ? [(1 - cw) / 2, 1 - cw, (1 - cw) / 2, 1 + a, -2 * cw, 1 - a] : [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2, 1 + a, -2 * cw, 1 - a];
    }
    case 'peaking': { const a = sw / (2 * s.q); return [1 + a * A, -2 * cw, 1 - a * A, 1 + a / A, -2 * cw, 1 - a / A]; }
    case 'notch': { const a = sw / (2 * s.q); return [1, -2 * cw, 1, 1 + a, -2 * cw, 1 - a]; }
    case 'allpass': { const a = sw / (2 * s.q); return [1 - a, -2 * cw, 1 + a, 1 + a, -2 * cw, 1 - a]; }
    case 'lowshelf': case 'highshelf': {
      const a = sw / 2 * Math.SQRT2, k = 2 * a * Math.sqrt(A), sg = s.type === 'lowshelf' ? 1 : -1;
      return [A * ((A + 1) - sg * (A - 1) * cw + k), sg * 2 * A * ((A - 1) - sg * (A + 1) * cw), A * ((A + 1) - sg * (A - 1) * cw - k),
        (A + 1) + sg * (A - 1) * cw + k, -sg * 2 * ((A - 1) + sg * (A + 1) * cw), (A + 1) + sg * (A - 1) * cw - k];
    }
  }
}
/** Réponse complexe d'un filtre à la fréquence `f` : [partie réelle, partie imaginaire]. */
export function response(c: Coefs, f: number, sr: number): [number, number] {
  const w = 2 * Math.PI * f / sr, c1 = Math.cos(w), s1 = -Math.sin(w), c2 = Math.cos(2 * w), s2 = -Math.sin(2 * w);
  const nr = c[0] + c[1] * c1 + c[2] * c2, ni = c[1] * s1 + c[2] * s2, dr = c[3] + c[4] * c1 + c[5] * c2, di = c[4] * s1 + c[5] * s2, d = dr * dr + di * di;
  return [(nr * dr + ni * di) / d, (ni * dr - nr * di) / d];
}
export const cmul = (a: [number, number], b: [number, number]): [number, number] => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
export const magDb = (z: [number, number]) => 10 * Math.log10(Math.max(1e-24, z[0] * z[0] + z[1] * z[1]));
/** Réponse en dB d'une suite de filtres. */
export function stagesDb(st: Stage[], f: number, sr: number): number {
  let z: [number, number] = [1, 0];
  for (const s of st) z = cmul(z, response(coefs(s, sr), f, sr));
  return magDb(z);
}

const toDbQ = (q: number) => 20 * Math.log10(Math.max(1e-3, q));
/** Facteurs de qualité d'un Butterworth du 8e ordre (quatre filtres du second ordre en cascade : coupure à -3 dB, sans bosse). */
const BW8 = [0.5098, 0.6013, 0.9000, 2.5629];
/** Filtres qui réalisent une bande de l'égaliseur paramétrique (vide si la bande ne change rien). */
export function bandStages(b: PeqBand): Stage[] {
  const g = b.g, q = Math.max(0.1, b.q);
  switch (b.type) {
    case 'lowcut': return [{ type: 'highpass', f: b.f, q: toDbQ(q), gain: 0 }];
    case 'highcut': return [{ type: 'lowpass', f: b.f, q: toDbQ(q), gain: 0 }];
    // Coupe raide : la largeur réglée accentue (ou adoucit) la résonance du dernier étage, les autres restent ceux d'un Butterworth.
    case 'lowcut48': case 'highcut48': return BW8.map((bq, i) => ({ type: b.type === 'lowcut48' ? 'highpass' : 'lowpass', f: b.f, q: toDbQ(i === 3 ? bq * q / Math.SQRT1_2 : bq), gain: 0 }));
    case 'notch': return [{ type: 'notch', f: b.f, q, gain: 0 }];
    case 'bell': return [{ type: 'peaking', f: b.f, q, gain: g }];
    case 'lowshelf': return [{ type: 'lowshelf', f: b.f, q, gain: g }];
    case 'highshelf': return [{ type: 'highshelf', f: b.f, q, gain: g }];
  }
}

/**
 * Répartition en trois bandes du compresseur multibande (Linkwitz-Riley du 4e ordre) : grave = passe-bas² à x1 puis passe-tout
 * à x2 (pour rester en phase avec les deux autres) ; médium = passe-haut² à x1 puis passe-bas² à x2 ; aigu = passe-haut² à x1 puis
 * passe-haut² à x2. Sans compression, la somme des trois bandes a un gain de 0 dB à toutes les fréquences.
 */
export function crossoverStages(x1: number, x2: number): Stage[][] {
  const bw = toDbQ(Math.SQRT1_2), lp = (f: number): Stage => ({ type: 'lowpass', f, q: bw, gain: 0 }), hp = (f: number): Stage => ({ type: 'highpass', f, q: bw, gain: 0 });
  return [[lp(x1), lp(x1), { type: 'allpass', f: x2, q: Math.SQRT1_2, gain: 0 }], [hp(x1), hp(x1), lp(x2), lp(x2)], [hp(x1), hp(x1), hp(x2), hp(x2)]];
}
/** Réponse complexe de la somme de plusieurs chaînes de filtres (pour vérifier la répartition multibande). */
export function sumDb(chains: Stage[][], f: number, sr: number): number {
  let r = 0, i = 0;
  for (const st of chains) { let z: [number, number] = [1, 0]; for (const s of st) z = cmul(z, response(coefs(s, sr), f, sr)); r += z[0]; i += z[1]; }
  return magDb([r, i]);
}

// ---------- Volume perçu en direct (ITU-R BS.1770 / EBU R128) ----------
/** Volume en LUFS d'une puissance pondérée K (somme des canaux). */
export const lufsOf = (p: number) => (p > 0 ? -0.691 + 10 * Math.log10(p) : -Infinity);
/**
 * Mesure en direct à partir de blocs de 100 ms (puissance pondérée K, somme des canaux) : momentané (400 ms), court terme (3 s),
 * intégré depuis le début de la lecture (fenêtres de 400 ms toutes les 100 ms, seuil absolu -70 LUFS puis relatif -10 LU).
 */
export class LoudnessMeter {
  private blocks: number[] = [];
  private wins: number[] = [];
  /** Plus fort momentané et plus forte crête (échantillon) depuis le début de la mesure. */
  maxM = -Infinity; peak = 0;
  reset() { this.blocks = []; this.wins = []; this.maxM = -Infinity; this.peak = 0; }
  push(power: number, peak = 0) {
    this.blocks.push(power); this.peak = Math.max(this.peak, peak);
    if (this.blocks.length > 30) this.blocks.shift();
    if (this.blocks.length >= 4) { const w = this.avg(4); this.wins.push(w); this.maxM = Math.max(this.maxM, lufsOf(w)); }
  }
  private avg(n: number) { const b = this.blocks.slice(-n); return b.reduce((a, v) => a + v, 0) / b.length; }
  get momentary() { return this.blocks.length ? lufsOf(this.avg(4)) : -Infinity; }
  get shortTerm() { return this.blocks.length ? lufsOf(this.avg(30)) : -Infinity; }
  get integrated() {
    const abs = this.wins.filter(p => lufsOf(p) > -70);
    if (!abs.length) return -Infinity;
    const rel = lufsOf(abs.reduce((a, v) => a + v, 0) / abs.length) - 10, kept = abs.filter(p => lufsOf(p) > rel);
    return kept.length ? lufsOf(kept.reduce((a, v) => a + v, 0) / kept.length) : -Infinity;
  }
}

/** Vumètre RMS : moyenne quadratique lissée (constante de temps `tau` secondes, 300 ms comme un vumètre de studio). */
export const rmsStep = (prevMs: number, ms: number, dt: number, tau = 0.3) => prevMs + (ms - prevMs) * (1 - Math.exp(-Math.max(0, dt) / tau));
/** Échelle des vumètres de KH Music Pro : -54 dB → 0, +3 dB → 1. */
export const meterPos = (amp: number) => (amp > 0.0005 ? Math.max(0, Math.min(1, (20 * Math.log10(amp) + 54) / 57)) : 0);

/**
 * Gain de compensation automatique (linéaire) que le compresseur intégré du navigateur (DynamicsCompressorNode) ajoute de lui-même.
 * Même courbe que Chrome, Firefox et Safari (code d'origine commun) : genou exponentiel puis pente 1/ratio, compensation =
 * (1 / gain de la courbe à 0 dBFS)^0,6. Nos compresseurs le divisent pour que le seuil réduise vraiment le son et que seul le
 * « gain de compensation » réglé par l'utilisateur le remonte.
 */
export function autoMakeup(thrDb: number, kneeDb: number, ratio: number): number {
  const lin = (d: number) => Math.pow(10, d / 20), dB = (x: number) => 20 * Math.log10(Math.max(x, 1e-12));
  const lt = lin(thrDb), kneeThrDb = thrDb + kneeDb, kt = lin(kneeThrDb), slope = 1 / ratio;
  const knee = (x: number, k: number) => (x < lt ? x : lt + (1 - Math.exp(-k * (x - lt))) / k);
  const slopeAt = (x: number, k: number) => { if (x < lt) return 1; const x2 = x * 1.001; return (dB(knee(x2, k)) - dB(knee(x, k))) / (dB(x2) - dB(x)); };
  let lo = 0.1, hi = 10000, k = 5;
  for (let i = 0; i < 15; i++) { if (slopeAt(kt, k) < slope) hi = k; else lo = k; k = Math.sqrt(lo * hi); }
  const sat = (x: number) => (x < kt ? knee(x, k) : lin(dB(knee(kt, k)) + slope * (dB(x) - kneeThrDb)));
  return Math.pow(1 / sat(1), 0.6);
}
