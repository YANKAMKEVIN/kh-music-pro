/** Suivi du tempo et des temps (tempo qui change en cours de morceau) : calculs purs, séparés de vx-dsp.ts pour rester courts. */
const lin = (a: ArrayLike<number>, p: number) => { const i = Math.floor(p), f = p - i; return i < 0 || i + 1 >= a.length ? 0 : a[i] * (1 - f) + a[i + 1] * f; };
// ---------- Tempo qui change en cours de morceau ----------
/** Tempo local (BPM) par fenêtre de 8 s tous les 2 s, choisi par Viterbi : un changement coûte, d'autant plus qu'il est grand
 *  (un doublement coûte plus qu'un vrai ralenti), ce qui garde la même pulsation sauf preuve répétée du contraire. */
export function tempoPath(env: Float32Array, fps: number, bpm0: number): { c: number[]; bpm: number[] } {
  const n = env.length, W = Math.round(8 * fps), H = Math.round(2 * fps);
  const B: number[] = []; for (let b = 50; b <= 210; b += 0.5) B.push(b);
  const em: Float64Array[] = [], cen: number[] = [];
  for (let a = 0; a === 0 || a + W <= n; a += H) {
    const e = env.subarray(a, Math.min(n, a + W)), m = e.length;
    let mean = 0; for (const v of e) mean += v; mean /= m;
    const L = Math.min(m - 1, Math.ceil(60 * fps / 50 * 4) + 2), ac = new Float64Array(L + 1);
    for (let l = 0; l <= L; l++) { let s = 0; for (let i = 0; i + l < m; i++) s += (e[i] - mean) * (e[i + l] - mean); ac[l] = s / (m - l); }
    const z = ac[0] > 0 ? ac[0] : 1, row = new Float64Array(B.length);
    for (let j = 0; j < B.length; j++) {
      const P = 60 * fps / B[j]; let s = 0, k = 1;
      for (; k <= 4 && k * P < L; k++) { const q = k * P; s += Math.max(lin(ac, q - 1), lin(ac, q), lin(ac, q + 1)) / z; }
      row[j] = k > 1 ? s / (k - 1) : 0;
    }
    // la pulsation la plus rapide qui explique presque aussi bien les attaques l'emporte (comme pour le tempo global) :
    // un tempo moitié n'est gardé que si le double explique nettement moins bien les attaques
    const dbl = Float64Array.from(row);
    for (let j = 0; j < B.length; j++) { const j2 = B.indexOf(B[j] * 2); if (j2 >= 0) dbl[j] -= 0.6 * Math.max(0, row[j2] - 0.8 * row[j]); }
    row.set(dbl);
    em.push(row); cen.push((a + Math.min(n, a + W)) / 2);
    if (a + W >= n) break;
  }
  const lam = 1.2, S = B.length, T = em.length;
  let cost = Float64Array.from(B, (b, j) => -em[0][j] + 0.3 * lam * Math.abs(Math.log2(b / bpm0)));
  const back: Int16Array[] = [];
  for (let t = 1; t < T; t++) {
    const nc = new Float64Array(S), bk = new Int16Array(S);
    for (let j = 0; j < S; j++) {
      let best = Infinity, bi = j;
      for (let i = 0; i < S; i++) { const c = cost[i] + lam * Math.abs(Math.log2(B[j] / B[i])); if (c < best) { best = c; bi = i; } }
      nc[j] = best - em[t][j]; bk[j] = bi;
    }
    cost = nc; back.push(bk);
  }
  let j = 0; for (let i = 1; i < S; i++) if (cost[i] < cost[j]) j = i;
  const path = new Array<number>(T); path[T - 1] = B[j];
  for (let t = T - 1; t > 0; t--) { j = back[t - 1][j]; path[t - 1] = B[j]; }
  return { c: cen, bpm: path };
}

/** Temps du morceau un par un (programmation dynamique d'Ellis), avec une période qui suit le tempo local. Renvoie des secondes. */
export function beatTrack(env: Float32Array, fps: number, t0: number, path: { c: number[]; bpm: number[] }): number[] {
  const n = env.length;
  if (n < fps * 2 || !path.bpm.length) return [];
  const per = new Float64Array(n);
  for (let i = 0, k = 0; i < n; i++) {
    while (k + 1 < path.c.length && path.c[k + 1] <= i) k++;
    const b = k + 1 < path.c.length && i > path.c[k] ? path.bpm[k] + (path.bpm[k + 1] - path.bpm[k]) * (i - path.c[k]) / (path.c[k + 1] - path.c[k]) : path.bpm[k];
    per[i] = 60 * fps / b;
  }
  let mx = 0; for (const v of env) mx = Math.max(mx, v);
  const o = Float64Array.from(env, v => v / (mx || 1)), C = new Float64Array(n), prev = new Int32Array(n).fill(-1), alpha = 6;
  for (let i = 0; i < n; i++) {
    const P = per[i], a = Math.max(0, Math.floor(i - 2 * P)), b = Math.floor(i - P / 2);
    let best = 0, bj = -1;
    for (let j = a; j <= b; j++) { const r = Math.log((i - j) / P), v = C[j] - alpha * r * r; if (v > best) { best = v; bj = j; } }
    C[i] = o[i] + best; prev[i] = bj;
  }
  const tail = Math.max(0, Math.floor(n - per[n - 1]));
  let i = tail; for (let k = tail; k < n; k++) if (C[k] > C[i]) i = k;
  const out: number[] = [];
  for (; i >= 0; i = prev[i]) out.push(i / fps + t0);
  return out.reverse();
}

/** Sections de tempo constant : dans chaque section, presque tous les temps (sauf un sur dix, coups manqués) restent
 *  à moins de `tol` s de la grille régulière qui va du premier au dernier temps de la section. */
export function tempoSections(beats: number[], tol = 0.04): { beat: number; t: number; bpm: number }[] {
  const out: { beat: number; t: number; bpm: number }[] = [];
  for (let i = 0; i + 1 < beats.length;) {
    let j = i + 1;
    for (let k = j + 1; k < beats.length; k++) {
      const per = (beats[k] - beats[i]) / (k - i);
      let bad = 0; for (let q = i + 1; q < k; q++) if (Math.abs(beats[i] + (q - i) * per - beats[q]) > tol) bad++;
      if (bad > Math.max(1, 0.1 * (k - i))) break;
      j = k;
    }
    out.push({ beat: i, t: beats[i], bpm: 60 * (j - i) / (beats[j] - beats[i]) });
    i = j;
  }
  return out;
}

/** Grille de temps régulière par morceaux. Les temps suivis un par un tremblent (quelques centièmes, parfois plus quand le
 *  rythme est discret) : on les remplace par des tronçons de tempo constant, raccordés bout à bout, en ne coupant que si
 *  cela explique nettement mieux les temps (`pen`, en s²), en tronçons d'au moins `minLen` temps (moitié moins quand le tempo glisse).
 *  `secs` : pour chaque tronçon, l'indice de son premier temps et son tempo. */
export function steadyBeats(B: number[], minLen = 12, pen = 0.06, fine = true): { beats: number[]; secs: { beat: number; bpm: number }[] } {
  const n = B.length;
  if (n < 3) return { beats: B.slice(), secs: n === 2 && B[1] > B[0] ? [{ beat: 0, bpm: 60 / (B[1] - B[0]) }] : [] };
  const sk = new Float64Array(n + 1), skk = new Float64Array(n + 1), sy = new Float64Array(n + 1), sky = new Float64Array(n + 1), syy = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { const y = B[i] - B[0]; sk[i + 1] = sk[i] + i; skk[i + 1] = skk[i] + i * i; sy[i + 1] = sy[i] + y; sky[i + 1] = sky[i] + i * y; syy[i + 1] = syy[i] + y * y; }
  // droite des moindres carrés sur les temps i..j : pente (s par temps), ordonnée, somme des carrés des écarts
  const fit = (i: number, j: number) => {
    const m = j - i + 1, a1 = sk[j + 1] - sk[i], a2 = skk[j + 1] - skk[i], b1 = sy[j + 1] - sy[i], b2 = sky[j + 1] - sky[i], b3 = syy[j + 1] - syy[i];
    const den = m * a2 - a1 * a1, a = den ? (m * b2 - a1 * b1) / den : 0, b = (b1 - a * a1) / m;
    return { a, b, sse: Math.max(0, b3 - a * b2 - b * b1) };
  };
  const L = Math.min(minLen, n), best = new Float64Array(n + 1).fill(Infinity), back = new Int32Array(n + 1);
  best[0] = 0;
  for (let e = L; e <= n; e++) for (let s = 0; s <= e - L; s++) {
    if (best[s] === Infinity) continue;
    const f = fit(s, e - 1); if (f.a <= 0) continue;
    const c = best[s] + f.sse + pen; if (c < best[e]) { best[e] = c; back[e] = s; }
  }
  if (best[n] === Infinity) return { beats: B.slice(), secs: [{ beat: 0, bpm: 60 * (n - 1) / (B[n - 1] - B[0]) }] };
  const cuts: number[] = []; for (let e = n; e > 0; e = back[e]) cuts.push(back[e]);
  cuts.reverse();
  // tempo qui glisse (accélération, ralenti progressif) : là où les temps s'écartent durablement de la droite
  // (médiane sur 5 temps, pour ignorer les à-coups isolés), on recoupe le tronçon en deux
  let starts: number[] = [];
  const refine = (s: number, e: number) => {
    // droite des moindres carrés sans les temps manifestement mal placés (à plus de 80 ms) : ils ne la font pas pencher
    const line = (keep: (k: number) => boolean) => {
      let m = 0, a1 = 0, a2 = 0, b1 = 0, b2 = 0;
      for (let k = s; k <= e; k++) if (keep(k)) { const y = B[k] - B[0]; m++; a1 += k; a2 += k * k; b1 += y; b2 += k * y; }
      const den = m * a2 - a1 * a1, a = den ? (m * b2 - a1 * b1) / den : 0; return { a, b: m ? (b1 - a * a1) / m : 0, m };
    };
    const f0 = line(() => true), f1 = line(k => Math.abs(B[k] - B[0] - (f0.a * k + f0.b)) <= 0.08), f = f1.m >= 6 && f1.a > 0 ? f1 : f0;
    const r: number[] = []; for (let k = s; k <= e; k++) r.push(B[k] - B[0] - (f.a * k + f.b));
    let worst = 0;
    for (let i = 0; i < r.length; i++) { const w = r.slice(Math.max(0, i - 2), i + 3).sort((u, v) => u - v); worst = Math.max(worst, Math.abs(w[w.length >> 1])); }
    if (e - s + 1 >= 12 && worst > 0.03) { const m = (s + e + 1) >> 1; refine(s, m - 1); refine(m, e); } else starts.push(s);
  };
  if (fine) cuts.forEach((s, q) => refine(s, (cuts[q + 1] ?? n) - 1)); else starts = cuts;
  // tronçons voisins au même tempo (à 0,5 % près) : un seul
  starts = starts.filter((s, q) => !q || Math.abs(fit(s, (starts[q + 1] ?? n) - 1).a / fit(starts[q - 1], s - 1).a - 1) >= 0.005);
  const lines = starts.map((s, q) => fit(s, (starts[q + 1] ?? n) - 1));
  // nœuds : début, chaque raccord (moyenne des deux droites, pour ne pas dériver), fin
  const kn = [...starts, n - 1], T = [lines[0].b];
  for (let q = 1; q < starts.length; q++) { const i = starts[q]; T.push((lines[q - 1].a * i + lines[q - 1].b + lines[q].a * i + lines[q].b) / 2); }
  T.push(lines[lines.length - 1].a * (n - 1) + lines[lines.length - 1].b);
  const beats = new Array<number>(n), secs: { beat: number; bpm: number }[] = [];
  for (let q = 0; q < starts.length; q++) {
    const a = (T[q + 1] - T[q]) / (kn[q + 1] - kn[q]);
    secs.push({ beat: kn[q], bpm: 60 / a });
    for (let k = kn[q]; k <= kn[q + 1]; k++) beats[k] = B[0] + T[q] + (k - kn[q]) * a;
  }
  return { beats, secs };
}
/** Tronçons suivis à la moitié ou au double du tempo principal (`ref`, ou celui qui dure le plus) : on les ramène à sa pulsation,
 *  en glissant un temps entre deux ou en n'en gardant qu'un sur deux. Renvoie `null` s'il n'y a rien à changer. */
export function foldBeats(R: number[], secs: { beat: number; bpm: number }[], ref = 0): number[] | null {
  const n = R.length, end = (q: number) => secs[q + 1]?.beat ?? n - 1, dur = new Map<number, number>();
  secs.forEach((x, q) => { let key = x.bpm; for (const k of dur.keys()) if (Math.abs(x.bpm / k - 1) < 0.03) key = k; dur.set(key, (dur.get(key) ?? 0) + R[end(q)] - R[x.beat]); });
  let main = 0, md = -1; for (const [k, v] of dur) if (v > md) { md = v; main = k; }
  // le tempo trouvé sur tout le morceau l'emporte s'il est bien suivi quelque part (sinon : le tempo qui dure le plus)
  for (const k of dur.keys()) if (ref && Math.abs(k / ref - 1) < 0.05) main = k;
  const out: number[] = []; let ch = false;
  secs.forEach((x, q) => {
    const r = main / x.bpm;
    for (let k = x.beat; k < end(q); k++) {
      if (Math.abs(r / 2 - 1) < 0.05) { out.push(R[k], (R[k] + R[k + 1]) / 2); ch = true; }
      else if (Math.abs(r * 2 - 1) < 0.05) { ch = true; if ((k - x.beat) % 2 === 0) out.push(R[k]); }
      else out.push(R[k]);
    }
  });
  out.push(R[n - 1]);
  return ch ? out : null;
}
/** Temps suivis → grille régulière par morceaux, à la pulsation principale. */
export function steadyGrid(raw: number[], ref = 0) {
  const g = steadyBeats(raw, 12, 0.06, false), f = foldBeats(g.beats, g.secs, ref);
  return steadyBeats(f ?? raw);
}

