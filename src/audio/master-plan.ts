/**
 * Assistant de mastering (V22), partie calcul (sans Web Audio, testée seule) : analyse de l'équilibre grave-aigu, comparaison à
 * une courbe de référence, plan de la chaîne du général (égaliseur, compresseur de bus, limiteur).
 */
import { Insert, newInsert } from '../types';

/** Bandes d'analyse (Hz) : graves profonds, graves, médium (la référence), présence, air. */
export const MA_BANDS: [number, number][] = [[30, 90], [90, 300], [300, 2000], [2000, 6000], [6000, 16000]];
/** Pente de la référence (dB par octave de la densité spectrale) : un mix moderne équilibré descend d'environ 4,5 dB par octave. */
export const MA_SLOPE = -4.5;
/**
 * Plafond du limiteur de la chaîne (dBFS). Après la chaîne, la sortie de KH Music Pro passe encore par son propre limiteur, qui
 * remonte tout le son d'environ 1,1 dB (compensation automatique du compresseur du navigateur) : -2,3 dBFS ici donne des crêtes
 * sous -1 dBFS à la sortie, comme le demandent les plateformes de streaming.
 */
export const MA_CEIL = -2.3;
/** Crête visée à la sortie (dBFS). */
export const MA_OUT_CEIL = -1;

export interface MasterAnalysis { lufs: number; peak: number; bands: number[] }
export interface MasterPlan { eq: number[]; glueThr: number; drive: number }
export interface MasterResult { before: MasterAnalysis; after: { lufs: number; peak: number }; plan: MasterPlan; chain: Insert[]; target: number }

/** FFT réelle en place (radix 2), parties réelle et imaginaire. */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
/** Énergie de chaque bande d'analyse (dB), moyennée sur au plus 200 fenêtres de 4096 échantillons réparties sur le morceau. */
export function bandLevels(ch: Float32Array[], sr: number): number[] {
  const N = 4096, len = ch[0].length, frames = Math.max(1, Math.min(200, Math.floor(len / N))), step = Math.max(N, Math.floor(len / frames));
  const pow = new Float64Array(N / 2), win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  for (let o = 0; o + N <= len; o += step) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) { let v = 0; for (const c of ch) v += c[o + i]; re[i] = v / ch.length * win[i]; }
    fft(re, im);
    for (let k = 0; k < N / 2; k++) pow[k] += re[k] * re[k] + im[k] * im[k];
  }
  return MA_BANDS.map(([a, b]) => { let e = 0; for (let k = Math.ceil(a * N / sr); k <= Math.floor(b * N / sr) && k < N / 2; k++) e += pow[k]; return 10 * Math.log10(e + 1e-20); });
}
/** Énergie relative attendue dans chaque bande pour la référence (dB), à partir de sa pente. */
export function refLevels(slope = MA_SLOPE): number[] {
  const a = slope / (10 * Math.log10(2));   // densité en f^a
  return MA_BANDS.map(([lo, hi]) => 10 * Math.log10(Math.abs(a + 1) < 1e-9 ? Math.log(hi / lo) : (Math.pow(hi, a + 1) - Math.pow(lo, a + 1)) / (a + 1)));
}
/**
 * Corrections d'égaliseur (dB) pour les bandes 30-90, 90-300, 2-6 k et 6-16 kHz (le médium sert de référence) : la moitié de l'écart
 * à la référence, au plus ±4 dB. Une bande presque vide (morceau sans graves profonds) n'est pas remontée de force.
 */
export function eqPlan(bands: number[], slope = MA_SLOPE): number[] {
  const ref = refLevels(slope), rel = bands.map((b, i) => b - bands[2] - (ref[i] - ref[2]));
  return [0, 1, 3, 4].map(i => { const d = -rel[i] / 2; return Math.round(Math.max(-4, Math.min(rel[i] < -30 ? 0 : 4, d)) * 2) / 2 + 0; });
}
/** Plan complet à partir de l'analyse : égaliseur, seuil du compresseur (4 dB au-dessus du volume moyen), gain du limiteur. */
export function planMaster(a: MasterAnalysis, target: number): MasterPlan {
  const lu = Number.isFinite(a.lufs) ? a.lufs : -30;
  return { eq: eqPlan(a.bands), glueThr: Math.round(Math.max(-30, Math.min(-6, lu + 4)) * 2) / 2, drive: Math.round(Math.max(0, Math.min(18, target - lu)) * 10) / 10 };
}
/** Chaîne du général correspondant au plan : égaliseur 8 bandes, compresseur de bus 2:1, limiteur à -1 dBFS. */
export function planChain(plan: MasterPlan): Insert[] {
  const eq = newInsert('peq');
  // Bande 2 : plateau grave à 80 Hz ; 3 : cloche 200 Hz ; 6 : cloche 3,5 kHz ; 7 : plateau aigu à 9 kHz. Bande 1 : coupe-bas 25 Hz.
  Object.assign(eq.p, { o1: 1, f1: 25, f2: 80, g2: plan.eq[0], f3: 200, q3: 0.8, g3: plan.eq[1], g4: 0, g5: 0, f6: 3500, q6: 0.8, g6: plan.eq[2], f7: 9000, g7: plan.eq[3] });
  const glue = newInsert('glue'); Object.assign(glue.p, { thr: plan.glueThr, ratio: 2, att: 10, rel: 200, makeup: 0, mix: 1 });
  const lim = newInsert('limiter'); Object.assign(lim.p, { drive: plan.drive, ceil: MA_CEIL, rel: 80 });
  return [eq, glue, lim];
}

