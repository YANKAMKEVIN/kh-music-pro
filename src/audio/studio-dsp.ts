/**
 * Calculs des effets de studio V22, sans Web Audio (testés seuls) : courbes de saturation des modèles d'ampli et de pédale,
 * compensation de niveau, réponses impulsionnelles intégrées (toujours les mêmes : écoute et export identiques).
 */
import { AMP_MODELS, AmpModel, IR_NAMES, IrName } from '../model/studiofx';

/** Plage d'entrée couverte par la courbe : ±16 (24 dB au-dessus du niveau plein) ; le gain d'entrée reste automatisable. */
export const SHAPE_RANGE = 16;
const tanh = Math.tanh;
/** Transfert d'un modèle : `u` = son après le gain d'entrée. Toutes les courbes valent 0 en 0 et restent dans [-1, 1]. */
export function ampShape(m: AmpModel, u: number): number {
  switch (m) {
    case 'tape': return tanh(u * 0.8) / tanh(0.8 * SHAPE_RANGE) * (u < 0 ? 0.98 : 1);   // doux, presque symétrique
    case 'tube': return (tanh(u + 0.25) - tanh(0.25)) / (1 + tanh(0.25));                // dissymétrique : harmoniques paires
    case 'overdrive': return (2 / Math.PI) * Math.atan(1.6 * u);
    case 'fuzz': return Math.sign(u) * (1 - Math.exp(-3.5 * Math.abs(u)));               // presque carré
    case 'clean': return u / Math.sqrt(1 + 0.25 * u * u) / 2;   // très progressif
    case 'crunch': return (tanh(1.8 * u + 0.1) - tanh(0.1)) / (1 + tanh(0.1));
    case 'lead': return tanh(3.2 * u);
  }
}
/** Courbe du WaveShaper : `n` points couvrant ±SHAPE_RANGE. */
export function ampCurve(m: AmpModel, n = 8192): Float32Array<ArrayBuffer> {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) c[i] = Math.max(-1, Math.min(1, ampShape(m, (i / (n - 1) * 2 - 1) * SHAPE_RANGE)));
  return c;
}
/**
 * Compensation de niveau (linéaire) : un sinus à -12 dBFS amplifié de `driveDb` sort au même niveau efficace qu'il est entré.
 * Monter le gain ajoute de la saturation sans faire bondir le volume, comme sur une pédale réglée « à l'unité ».
 */
export function ampComp(m: AmpModel, driveDb: number): number {
  const a = 0.25, k = Math.pow(10, driveDb / 20), N = 512; let ei = 0, eo = 0;
  for (let i = 0; i < N; i++) { const x = a * Math.sin(2 * Math.PI * i / N); ei += x * x; const y = ampShape(m, Math.max(-SHAPE_RANGE, Math.min(SHAPE_RANGE, x * k))); eo += y * y; }
  return eo > 1e-12 ? Math.sqrt(ei / eo) : 1;
}
export const ampModel = (v: number): AmpModel => AMP_MODELS[Math.max(0, Math.min(AMP_MODELS.length - 1, Math.round(v)))];
export const irName = (v: number): IrName => IR_NAMES[Math.max(0, Math.min(IR_NAMES.length - 1, Math.round(v)))];

/** Caractère d'une réponse impulsionnelle : durée de réverbération (RT60, s), premières réflexions, brillance, densité. */
interface IrSpec { rt: number; early: number; bright: number; pre: number; spring?: boolean }
const SPECS: Record<IrName, IrSpec> = {
  room: { rt: 0.45, early: 6, bright: 0.55, pre: 0.004 },
  studio: { rt: 0.75, early: 8, bright: 0.8, pre: 0.006 },
  hall: { rt: 2.3, early: 10, bright: 0.5, pre: 0.02 },
  plate: { rt: 1.8, early: 0, bright: 0.9, pre: 0 },
  chamber: { rt: 1.25, early: 8, bright: 0.65, pre: 0.01 },
  cathedral: { rt: 5.5, early: 14, bright: 0.35, pre: 0.035 },
  spring: { rt: 1.9, early: 0, bright: 0.7, pre: 0, spring: true },
};
export const irRt = (n: IrName, decay: number) => SPECS[n].rt * decay;

/** Générateur pseudo-aléatoire à graine (mulberry32) : même réponse à chaque calcul. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/**
 * Réponse impulsionnelle stéréo d'un espace intégré, étirée par `decay` (0,3 à 2). Bruit décroissant à -60 dB en RT60, deux bandes
 * (les aigus s'éteignent plus vite selon la brillance), premières réflexions, et pour le ressort des échos dispersés qui « boinguent ».
 * Énergie ramenée à 1 par canal : un bruit garde à peu près son niveau à 100 % de mélange.
 */
export function makeIr(n: IrName, decay: number, sr: number): Float32Array[] {
  const s = SPECS[n], rt = s.rt * decay, len = Math.max(64, Math.round(sr * Math.min(8, rt * 1.15 + s.pre + 0.05)));
  const out = [new Float32Array(len), new Float32Array(len)];
  out.forEach((d, ch) => {
    const r = rng(1000 + IR_NAMES.indexOf(n) * 17 + ch * 7919), p0 = Math.round(s.pre * sr);
    const kLow = -6.91 / (rt * sr), kHigh = -6.91 / (rt * (0.25 + 0.6 * s.bright) * sr);
    let lp = 0;
    for (let i = p0; i < len; i++) {
      const w = r() * 2 - 1, t = i - p0; lp += (w - lp) * 0.12;   // bruit sombre (passe-bas d'un pôle) et bruit clair
      const fadeIn = Math.min(1, t / (sr * 0.004));
      d[i] = fadeIn * (lp * 2.2 * Math.exp(kLow * t) + (w - lp) * Math.exp(kHigh * t) * s.bright);
    }
    for (let e = 0; e < s.early; e++) {   // premières réflexions : quelques impulsions dans les 80 premières millisecondes
      const at = p0 + Math.round(sr * (0.003 + r() * 0.075)); if (at < len) d[at] += (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5) * Math.exp(kLow * (at - p0)) * 0.9;
    }
    if (s.spring) {   // ressort : retours tous les 33 ms environ, étalés en « chirp » (les graves arrivent après les aigus)
      const T = Math.round(sr * (0.031 + ch * 0.004)), cl = Math.round(sr * 0.012);
      for (let k = 1; k * T < len; k++) {
        const g = Math.exp(kLow * k * T) * 0.6 * (k % 2 ? 1 : -1);
        for (let j = 0; j < cl && k * T + j < len; j++) { const f = 6000 - 5000 * j / cl; d[k * T + j] += g * Math.sin(2 * Math.PI * f * j / sr) * (1 - j / cl); }
      }
    }
    let e = 0; for (const v of d) e += v * v;
    const g = e > 0 ? 1 / Math.sqrt(e) : 0; for (let i = 0; i < len; i++) d[i] *= g;
  });
  return out;
}
