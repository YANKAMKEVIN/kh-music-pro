/**
 * Découpage d'un son pour le sampler (V24) : en parts égales, ou aux attaques (montées soudaines d'énergie). Pur et testé.
 * Les positions sont des fractions du son (0 à 1), triées, la première au début de la portion choisie.
 */
export function equalSlices(n: number, a = 0, b = 1): number[] {
  const k = Math.max(1, Math.min(64, Math.round(n)));
  return Array.from({ length: k }, (_, i) => a + (b - a) * i / k);
}
/** Attaques du son entre `a` et `b` (fractions) : au plus `max` tranches, au moins 60 ms entre deux. */
export function detectSlices(x: Float32Array, sr: number, max = 16, a = 0, b = 1): number[] {
  const n = x.length, i0 = Math.floor(a * n), i1 = Math.floor(b * n), hop = 256, win = 512;
  const env: number[] = [];
  for (let i = i0; i + win <= i1; i += hop) { let e = 0; for (let j = 0; j < win; j++) e += x[i + j] * x[i + j]; env.push(10 * Math.log10(e / win + 1e-10)); }
  if (env.length < 3) return [a];
  // Montée d'énergie d'une trame à l'autre (en dB), seulement quand le son n'est pas quasi silencieux.
  const peak = Math.max(...env), flux = env.map((e, i) => (i && e > peak - 50 ? Math.max(0, e - env[i - 1]) : 0));
  const mean = flux.reduce((s, v) => s + v, 0) / flux.length, sd = Math.sqrt(flux.reduce((s, v) => s + (v - mean) ** 2, 0) / flux.length);
  const thr = Math.max(3, mean + 1.5 * sd), gap = Math.ceil(0.06 * sr / hop);
  const cand: { i: number; v: number }[] = [];
  for (let i = 1; i < flux.length - 1; i++) if (flux[i] >= thr && flux[i] >= flux[i - 1] && flux[i] >= flux[i + 1]) cand.push({ i, v: flux[i] });
  // Les plus fortes d'abord, espacées d'au moins `gap` trames ; le début de la portion compte toujours.
  const keep: number[] = [];
  for (const c of cand.sort((p, q) => q.v - p.v)) { if (keep.length >= max - 1) break; if (c.i > gap && keep.every(k => Math.abs(k - c.i) >= gap)) keep.push(c.i); }
  return [a, ...keep.sort((p, q) => p - q).map(i => (i0 + i * hop + win - hop / 2) / n)];
}
/** Profil du son pour l'affichage : minimum et maximum par colonne. */
export function wavePeaks(x: Float32Array, cols: number): [number, number][] {
  const out: [number, number][] = [], step = x.length / cols;
  for (let c = 0; c < cols; c++) {
    let lo = 0, hi = 0;
    for (let i = Math.floor(c * step), e = Math.min(x.length, Math.floor((c + 1) * step)); i < e; i++) { const v = x[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    out.push([lo, hi]);
  }
  return out;
}
