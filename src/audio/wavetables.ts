/**
 * Synthé wavetable (V25) : six tables de huit images chacune. Une image est un cycle d'onde décrit dans le temps (fonction pure,
 * dessinée telle quelle dans l'éditeur) puis décomposée en harmoniques pour Web Audio (PeriodicWave, sans repliement).
 */
export const WT_TABLES = ['basic', 'sync', 'pwm', 'fold', 'vocal', 'digital'] as const;
export type WtTable = typeof WT_TABLES[number];
export const WT_FRAMES = 8;
export const WT_HARMONICS = 64;

const TAU = Math.PI * 2;
const saw = (x: number) => 2 * (x - Math.floor(x + 0.5));
const tri = (x: number) => 1 - 4 * Math.abs(x - Math.floor(x + 0.5));
const sq = (x: number, w = 0.5) => ((x - Math.floor(x)) < w ? 1 : -1);
/** Forme « voyelle » : somme d'harmoniques pondérées par trois formants (fréquences relatives au fondamental de 110 Hz). */
const VOWELS: [number, number, number][] = [[730, 1090, 2440], [530, 1840, 2480], [270, 2290, 3010], [570, 840, 2410], [300, 870, 2240]];
function vowelAmp(h: number, f: number): number {
  const fr = (f * (VOWELS.length - 1)) % VOWELS.length, i = Math.floor(fr), k = fr - i;
  const a = VOWELS[i], b = VOWELS[Math.min(VOWELS.length - 1, i + 1)];
  const hz = h * 110;
  let g = 0;
  for (let j = 0; j < 3; j++) { const fc = a[j] + (b[j] - a[j]) * k, bw = 80 + fc * 0.08; g += [1, 0.6, 0.3][j] / (1 + ((hz - fc) / bw) ** 2); }
  return g / Math.sqrt(h);
}

const vocalRaw = (f: number, ph: number) => { let v = 0; for (let h = 1; h <= 32; h++) v += vowelAmp(h, f) * Math.sin(TAU * h * ph); return v; };
const vocalPeaks = new Map<string, number>();
/** Crête d'une image « voyelle » (pour la ramener entre -1 et 1), mise en cache. */
function vocalPeak(f: number): number {
  const k = f.toFixed(4); let pk = vocalPeaks.get(k);
  if (pk === undefined) { pk = 1e-6; for (let i = 0; i < 512; i++) pk = Math.max(pk, Math.abs(vocalRaw(f, i / 512))); pk *= 1.01; vocalPeaks.set(k, pk); }
  return pk;
}
/** Valeur de l'image `f` (0 à 1 dans la table) à la phase `x` (0 à 1), entre -1 et 1. */
export function wtSample(table: WtTable, f: number, x: number): number {
  const ph = x - Math.floor(x);
  switch (table) {
    case 'basic': {
      // Sinus → triangle → dent de scie → carré, en fondu continu.
      const s = f * 3, i = Math.min(2, Math.floor(s)), k = s - i;
      const shapes = [Math.sin(TAU * ph), tri(ph - 0.25), saw(ph + 0.5), sq(ph)];
      return shapes[i] * (1 - k) + shapes[i + 1] * k;
    }
    case 'sync': { const r = 1 + f * 4; return saw(ph * r + 0.5) * (1 - 0.15 * f); }
    case 'pwm': return sq(ph, 0.5 - f * 0.45) * 0.9;
    case 'fold': { let v = Math.sin(TAU * ph) * (1 + f * 5); for (let n = 0; n < 6 && Math.abs(v) > 1; n++) v = v > 1 ? 2 - v : -2 - v; return v; }
    case 'vocal': return vocalRaw(f, ph) / vocalPeak(f);
    case 'digital': { const q = Math.max(1, Math.round(16 - f * 15)); return Math.round(Math.sin(TAU * ph) * q) / q; }
  }
}

/** Harmoniques (parties réelle et imaginaire) d'une image : transformée de Fourier discrète sur 1024 points. */
export function wtHarmonics(table: WtTable, f: number, n = WT_HARMONICS): { real: Float32Array; imag: Float32Array } {
  const N = 1024, x = new Float32Array(N);
  for (let i = 0; i < N; i++) x[i] = wtSample(table, f, i / N);
  const real = new Float32Array(n + 1), imag = new Float32Array(n + 1);
  for (let h = 1; h <= n; h++) {
    let re = 0, im = 0;
    for (let i = 0; i < N; i++) { const a = TAU * h * i / N; re += x[i] * Math.cos(a); im += x[i] * Math.sin(a); }
    real[h] = (2 * re) / N; imag[h] = (2 * im) / N;
  }
  return { real, imag };
}

const cache = new WeakMap<BaseAudioContext, Map<string, PeriodicWave>>();
/** Onde périodique d'une image (mise en cache par contexte audio). Le niveau est celui de l'image, pas normalisé. */
export function wtWave(ctx: BaseAudioContext, table: WtTable, frame: number): PeriodicWave {
  let m = cache.get(ctx); if (!m) cache.set(ctx, (m = new Map()));
  const key = table + ':' + frame;
  let w = m.get(key);
  if (!w) { const { real, imag } = wtHarmonics(table, frame / (WT_FRAMES - 1)); w = ctx.createPeriodicWave(real, imag, { disableNormalization: true }); m.set(key, w); }
  return w;
}

/** Poids de chaque image pour une position (0 à 1) : les deux images voisines, en fondu linéaire. */
export function wtWeights(pos: number): number[] {
  const x = Math.max(0, Math.min(1, pos)) * (WT_FRAMES - 1), w = new Array(WT_FRAMES).fill(0), i = Math.min(WT_FRAMES - 2, Math.floor(x)), k = x - i;
  w[i] = 1 - k; w[i + 1] = k;
  return w;
}

// ---------- Orgue à tirettes (V25) ----------
/** Tirettes, de 16' à 1' : rang de l'harmonique par rapport au 16' (le fondamental joué est une octave sous la note). */
export const DRAWBAR_HARM = [1, 3, 2, 4, 6, 8, 10, 12, 16];
export const DRAWBAR_FEET = ["16'", "5⅓'", "8'", "4'", "2⅔'", "2'", "1⅗'", "1⅓'", "1'"];
const orgCache = new WeakMap<BaseAudioContext, Map<string, PeriodicWave>>();
/** Onde de l'orgue pour un réglage de tirettes (0 à 8 chacune), niveau ramené pour que tout tiré ne sature pas. */
export function organWave(ctx: BaseAudioContext, bars: number[]): PeriodicWave {
  let m = orgCache.get(ctx); if (!m) orgCache.set(ctx, (m = new Map()));
  const key = bars.join(',');
  let w = m.get(key);
  if (!w) {
    const real = new Float32Array(17), imag = new Float32Array(17), tot = Math.max(1, bars.reduce((s, b) => s + b, 0));
    bars.forEach((b, i) => { imag[DRAWBAR_HARM[i]] += (b / 8) * Math.min(1, 3 / Math.sqrt(tot)); });
    w = ctx.createPeriodicWave(real, imag, { disableNormalization: true }); m.set(key, w);
  }
  return w;
}

// ---------- Modélisation physique : modes de vibration (V25) ----------
export const PH_MATS = ['wood', 'metal', 'glass', 'bell', 'skin', 'string'] as const;
export type PhMat = typeof PH_MATS[number];
/** Modes : rapport de fréquence, niveau et durée relative (1 = celle du fondamental). Valeurs mesurées sur des objets réels. */
export const PH_MODES: Record<PhMat, [number, number, number][]> = {
  wood: [[1, 1, 1], [3.93, 0.45, 0.35], [9.15, 0.2, 0.15], [16.5, 0.08, 0.08]],
  metal: [[1, 1, 1], [2.76, 0.6, 0.8], [5.4, 0.4, 0.6], [8.93, 0.25, 0.45], [13.34, 0.12, 0.3]],
  glass: [[1, 1, 1], [2.32, 0.55, 0.9], [4.25, 0.35, 0.7], [6.63, 0.2, 0.5], [9.38, 0.1, 0.35]],
  bell: [[0.5, 0.6, 1.2], [1, 1, 1], [1.19, 0.5, 0.8], [1.56, 0.45, 0.6], [2, 0.4, 0.5], [2.51, 0.25, 0.35], [3.01, 0.15, 0.25]],
  skin: [[1, 1, 1], [1.59, 0.7, 0.6], [2.14, 0.5, 0.45], [2.3, 0.4, 0.4], [2.65, 0.3, 0.3], [2.92, 0.2, 0.25]],
  string: [[1, 1, 1], [2.003, 0.5, 0.8], [3.009, 0.33, 0.65], [4.018, 0.25, 0.5], [5.03, 0.2, 0.4], [6.045, 0.14, 0.3], [7.06, 0.1, 0.25]],
};
/** Modes joués pour une dureté de maillet (0 = feutre : les aigus disparaissent ; 1 = métal : tous présents). */
export function phModes(mat: PhMat, hard: number): [number, number, number][] {
  const h = Math.max(0, Math.min(1, hard));
  return PH_MODES[mat].map(([r, g, d], i) => [r, i === 0 ? g : g * Math.pow(h, 0.5 + i * 0.35), d]);
}

// ---------- Granulaire : sons sources intégrés (V25) ----------
export const GR_SOURCES = ['cloud', 'voice', 'glass', 'breath'] as const;
export type GrSource = typeof GR_SOURCES[number] | 'sample';
/** Note de départ des sons intégrés : do 3 (130,81 Hz). */
export const GR_ROOT = 130.81;
/** Échantillons d'un son intégré (2 secondes, à la fréquence d'échantillonnage donnée). Déterministe. */
export function grSourceData(name: typeof GR_SOURCES[number], sr: number): Float32Array {
  const n = Math.floor(sr * 2), x = new Float32Array(n), f0 = GR_ROOT;
  let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
  if (name === 'breath') {
    // Souffle : bruit filtré autour du fondamental et de ses premières harmoniques (filtres résonants simples).
    const res = [1, 2, 3].map(h => ({ w: TAU * f0 * h / sr, y1: 0, y2: 0, g: 1 / h }));
    for (let i = 0; i < n; i++) { const e = rnd(); let v = 0; for (const r of res) { const y = e * 0.02 + 2 * 0.995 * Math.cos(r.w) * r.y1 - 0.995 * 0.995 * r.y2; r.y2 = r.y1; r.y1 = y; v += y * r.g; } x[i] = v; }
  } else {
    const parts: [number, number, number][] = name === 'cloud' ? Array.from({ length: 24 }, (_, i) => [(i % 12) + 1 + (i >= 12 ? 0.004 : 0), 1 / ((i % 12) + 1), rnd() * TAU])
      : name === 'voice' ? Array.from({ length: 30 }, (_, i) => [i + 1, vowelAmp(i + 1, 0) * 1.4, rnd() * TAU])
        : Array.from({ length: 6 }, (_, i) => [[1, 2.32, 4.25, 6.63, 9.38, 12.1][i], [1, 0.5, 0.35, 0.25, 0.15, 0.1][i], rnd() * TAU]);
    for (const [h, g, ph] of parts) { const w = TAU * f0 * h / sr; if (f0 * h > sr / 2.2) continue; for (let i = 0; i < n; i++) x[i] += g * Math.sin(w * i + ph); }
    // Léger mouvement lent du niveau, pour que les grains pris à des endroits différents ne soient pas identiques.
    for (let i = 0; i < n; i++) x[i] *= 0.8 + 0.2 * Math.sin(TAU * 0.7 * i / sr);
  }
  let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(x[i]));
  if (pk > 0) for (let i = 0; i < n; i++) x[i] *= 0.8 / pk;
  return x;
}
