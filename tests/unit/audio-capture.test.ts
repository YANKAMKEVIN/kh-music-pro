// V39 — Capture audio après coup : mémoire de l'entrée, découpe de la dernière phrase.
import { describe, expect, it } from 'vitest';
import { AUDIO_CAPTURE, AudioRing } from '../../src/model/audio-capture';

const SR = 8000, B = 128;
/** Remplit la mémoire : `plan` = suite de [secondes, son (amplitude) ou 0], pas du morceau donné par `step(t)`. */
function feed(ring: AudioRing, plan: [number, number][], step: (t: number) => number | null = () => null, stereo = false) {
  let f = 0;
  for (const [sec, amp] of plan) {
    const n = Math.round(sec * SR);
    for (let k = 0; k < n; k += B) {
      const c = new Float32Array(B).map((_, i) => amp * Math.sin(2 * Math.PI * 440 * (f + i) / SR));
      ring.push(f, stereo ? [c, c.map(x => -x)] : [c], step(f / SR)); f += B;
    }
  }
  return f;
}

describe('mémoire de l’entrée audio', () => {
  it('rien que du silence : rien à capturer', () => {
    const r = new AudioRing(SR); feed(r, [[2, 0]]);
    expect(r.phrase()).toBeNull(); expect(r.lastLoud).toBe(-1);
  });
  it('garde au plus une minute, en oubliant le plus ancien', () => {
    const r = new AudioRing(SR); feed(r, [[75, 0.1]]);
    expect(r.seconds).toBeLessThanOrEqual(AUDIO_CAPTURE.keep + B / SR);
    expect(r.seconds).toBeGreaterThan(AUDIO_CAPTURE.keep - 1);
  });
  it('la dernière phrase seulement : un silence de plus de 3 s sépare deux phrases', () => {
    const r = new AudioRing(SR); feed(r, [[1, 0.2], [4, 0], [1.5, 0.3], [1, 0]]);
    const ph = r.phrase()!;
    // 1,5 s de son, plus l'avance (0,25 s) et la traîne (0,5 s).
    expect(ph.dur).toBeCloseTo(1.5 + AUDIO_CAPTURE.pre + AUDIO_CAPTURE.post, 1);
    let peak = 0; for (const x of ph.ch[0]) peak = Math.max(peak, Math.abs(x));
    expect(peak).toBeGreaterThan(0.25);
    // Le début (l'avance) est du silence, puis vient le son.
    expect(Math.max(...ph.ch[0].subarray(0, Math.round(0.2 * SR)).map(Math.abs))).toBe(0);
  });
  it('une respiration de moins de 3 s ne coupe pas la phrase', () => {
    const r = new AudioRing(SR); feed(r, [[5, 0], [1, 0.2], [2, 0], [1, 0.2], [0.2, 0]]);
    expect(r.phrase()!.dur).toBeCloseTo(4 + AUDIO_CAPTURE.pre + 0.2, 1);
  });
  it('un son très faible (bruit de fond) ne compte pas comme une phrase', () => {
    const r = new AudioRing(SR); feed(r, [[2, 0.002]]);
    expect(r.phrase()).toBeNull();
  });
  it('stéréo gardée, mono restée mono', () => {
    const r = new AudioRing(SR); feed(r, [[0.5, 0.2]], undefined, true);
    const ph = r.phrase()!; expect(ph.ch.length).toBe(2);
    const i = ph.ch[0].findIndex(x => Math.abs(x) > 0.1); expect(ph.ch[1][i]).toBeCloseTo(-ph.ch[0][i], 5);
    const m = new AudioRing(SR); feed(m, [[0.5, 0.2]]); expect(m.phrase()!.ch.length).toBe(1);
  });
  it('jouée pendant la lecture : la phrase garde le pas entendu à son début', () => {
    const r = new AudioRing(SR); const perSec = 8;   // 120 BPM : 8 doubles-croches par seconde
    feed(r, [[2, 0], [1, 0.2], [0.6, 0]], t => 16 + t * perSec);
    const ph = r.phrase()!;
    expect(ph.step).not.toBeNull();
    expect(ph.step!).toBeCloseTo(16 + (2 - AUDIO_CAPTURE.pre) * perSec, 0);
  });
  it('jouée en partie à l’arrêt : elle part de la tête de lecture (pas de place connue)', () => {
    const r = new AudioRing(SR);
    feed(r, [[1, 0.2], [0.6, 0]], t => (t < 0.5 ? null : t * 8));
    expect(r.phrase()!.step).toBeNull();
  });
  it('vider la mémoire efface tout', () => {
    const r = new AudioRing(SR); feed(r, [[1, 0.2]]); r.clear();
    expect(r.phrase()).toBeNull(); expect(r.seconds).toBe(0); expect(r.lastLoud).toBe(-1);
  });
  it('l’instant du dernier son est donné en secondes du contexte audio', () => {
    const r = new AudioRing(SR); feed(r, [[1, 0.2], [2, 0]]);
    expect(r.phrase()!.lastLoud).toBeCloseTo(1, 1);
    expect(r.phrase()!.t0).toBe(0);
  });
});
