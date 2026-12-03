/**
 * Étirement temporel sans changement de hauteur (WSOLA) et transposition sans changement de durée.
 * Le son est découpé en grains qui se recouvrent ; chaque grain est recalé sur la forme d'onde
 * précédente pour éviter les à-coups.
 */
function wsola(ch: Float32Array[], ratio: number, sr: number, tonal = false): Float32Array[] {
  const n = ch[0].length, outLen = Math.max(1, Math.round(n * ratio));
  if (Math.abs(ratio - 1) < 1e-4) return ch.map(c => c.slice());
  // Tonal (V27) : grains deux fois plus longs et pas de traitement des attaques : les notes tenues restent lisses.
  const hs = Math.round(sr * (tonal ? 0.06 : 0.03)), win = hs * 2, ha = hs / ratio, tol = Math.round(sr * 0.012);
  const w = new Float32Array(win);
  for (let i = 0; i < win; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / win);
  const ref = ch[0], out = ch.map(() => new Float32Array(outLen + win));
  const at = (i: number) => (i >= 0 && i < n ? ref[i] : 0);
  // Attaques (V17) : sans précaution, un coup bref tombé au bord d'un grain est presque effacé par le fondu, ou répété
  // quand on allonge. Chaque attaque est donc confiée au grain dont le centre est le plus proche de son instant d'arrivée
  // (instant d'origine × rapport : elle reste exactement à l'heure), les grains précédents s'arrêtent avant elle, et les
  // suivants continuent naturellement le son tant qu'ils la contiendraient encore : elle n'est jamais effacée ni doublée.
  const on = tonal ? [] : onsets(ref, sr);
  let prev = 0, oi = 0, last = -Infinity;
  for (let k = 0; k * hs < outLen; k++) {
    let start = Math.round(k * ha), fixed = false;
    while (oi < on.length && on[oi] <= last) oi++;
    if (oi < on.length) {
      const oo = on[oi] * ratio;                                   // instant d'arrivée de l'attaque dans le son étiré
      if (oo < k * hs + 1.5 * hs) { start = Math.round(on[oi] - (oo - k * hs)); last = on[oi]; oi++; fixed = true; }
      else if (start + win > on[oi]) { start = on[oi] - win; fixed = true; }
    }
    if (!fixed && k > 0 && start <= last && last < start + win) { start = prev + hs; fixed = true; }  // l'attaque déjà jouée ne revient pas
    if (!fixed && k > 0) {
      // Cherche, autour de la position idéale, le grain qui prolonge le mieux le précédent.
      const want = prev + hs; let best = -Infinity, bd = 0;
      for (let d = -tol; d <= tol; d += 2) {
        let c = 0;
        for (let i = 0; i < hs; i += 4) c += at(start + d + i) * at(want + i);
        if (c > best) { best = c; bd = d; }
      }
      start += bd;
    }
    const o = k * hs;
    for (let c = 0; c < ch.length; c++) {
      const src = ch[c], dst = out[c];
      // Premier grain : pas de fondu d'entrée (rien ne le recouvre), le début du son reste net.
      for (let i = 0; i < win; i++) { const j = start + i; if (j >= 0 && j < n) dst[o + i] += src[j] * (k === 0 && i < hs ? 1 : w[i]); }
    }
    prev = start;
  }
  return out.map(c => c.subarray(0, outLen));
}

/** Débuts de coups (transitoires) : énergie d'une tranche de 5 ms au moins 8 fois (9 dB) celle de la précédente, et audible. En échantillons. */
export function onsets(d: Float32Array, sr: number): number[] {
  const F = Math.max(1, Math.round(sr * 0.005)), out: number[] = []; let prev = 0;
  for (let s = 0; s + F <= d.length; s += F) {
    let e = 0; for (let i = s; i < s + F; i++) e += d[i] * d[i]; e /= F;
    // Instant précis : premier échantillon au-dessus du dixième de l'énergie moyenne de la tranche (début de la montée).
    if (e > 1e-5 && e > prev * 8) { let i = s; while (i < s + F - 1 && d[i] * d[i] < e * 0.1) i++; out.push(i); }
    prev = e;
  }
  return out;
}

/** Rééchantillonnage linéaire : `speed` > 1 raccourcit et monte la hauteur. */
function resample(c: Float32Array, speed: number): Float32Array {
  const len = Math.max(1, Math.round(c.length / speed)), out = new Float32Array(len);
  for (let i = 0; i < len; i++) { const x = i * speed, j = Math.floor(x), f = x - j; out[i] = (c[j] ?? 0) * (1 - f) + (c[j + 1] ?? c[j] ?? 0) * f; }
  return out;
}

/**
 * Mode « batterie » (V27) : le son est coupé à chaque attaque et chaque tranche est rejouée telle quelle, à sa nouvelle place.
 * Rien n'est étiré : les coups restent intacts. En accélérant, une tranche s'arrête (fondu de 4 ms) où commence la suivante ;
 * en ralentissant, elle s'éteint en douceur avant la suivante, sans rien répéter.
 */
function beats(ch: Float32Array[], ratio: number, sr: number): Float32Array[] {
  const n = ch[0].length, outLen = Math.max(1, Math.round(n * ratio));
  if (Math.abs(ratio - 1) < 1e-4) return ch.map(c => c.slice());
  const on = onsets(ch[0], sr).filter((x, i, a) => x > 0 && (i === 0 || x - a[i - 1] > sr * 0.03));
  const cuts = [0, ...on], F = Math.round(sr * 0.004), out = ch.map(() => new Float32Array(outLen));
  cuts.forEach((a, k) => {
    const b = k + 1 < cuts.length ? cuts[k + 1] : n, dst0 = Math.round(a * ratio), next = k + 1 < cuts.length ? Math.round(b * ratio) : outLen;
    // Accéléré : la tranche est coupée où commence la suivante. Ralenti : elle garde sa durée et s'éteint sur son dernier quart.
    const len = Math.max(0, Math.min(next - dst0, b - a)), tail = Math.max(1, Math.min(len, ratio > 1 ? Math.round((b - a) * 0.25) : F));
    for (let c = 0; c < ch.length; c++) for (let i = 0; i < len; i++) {
      const g = (i > len - tail ? (len - i) / tail : 1) * (k > 0 && i < 8 ? (i + 1) / 8 : 1);
      out[c][dst0 + i] += ch[c][a + i] * g;
    }
  });
  return out;
}

/** Algorithme d'étirement (V27) : batterie (tranches aux attaques), tonal (notes tenues), complexe (mélange, le réglage d'avant). */
export type StretchAlgo = 'beats' | 'tonal' | 'complex';
export const STRETCH_ALGOS: StretchAlgo[] = ['beats', 'tonal', 'complex'];

/**
 * @param ratio durée finale / durée d'origine (2 = deux fois plus long)
 * @param semis transposition en demi-tons, sans effet sur la durée (le mode batterie ne transpose pas)
 */
export function stretchBuffer(buf: AudioBuffer, ratio: number, semis: number, algo: StretchAlgo = 'complex'): AudioBuffer {
  const r = algo === 'beats' ? 1 : Math.pow(2, semis / 12);
  let ch: Float32Array[] = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
  ch = algo === 'beats' ? beats(ch, ratio, buf.sampleRate) : wsola(ch, ratio * r, buf.sampleRate, algo === 'tonal');
  if (semis && algo !== 'beats') ch = ch.map(c => resample(c, r));
  const out = new AudioBuffer({ length: ch[0].length, numberOfChannels: ch.length, sampleRate: buf.sampleRate });
  ch.forEach((c, i) => out.getChannelData(i).set(c));
  return out;
}
