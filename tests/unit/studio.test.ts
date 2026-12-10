import { describe, expect, it } from 'vitest';
import { SHAPE_RANGE, ampComp, ampCurve, ampShape, irRt, makeIr } from '../../src/audio/studio-dsp';
import { MA_BANDS, eqPlan, planChain, planMaster, refLevels } from '../../src/audio/master-plan';
import { AMP_MODELS, FX, IR_NAMES, STUDIO_FX, STUDIO_TYPES, fxAutomatable, isStudioSwitch, newInsert } from '../../src/types';

describe('saturation et amplis', () => {
  it('chaque modèle vaut 0 en 0, reste dans [-1, 1] et monte avec le son', () => {
    for (const m of AMP_MODELS) {
      expect(Math.abs(ampShape(m, 0))).toBeLessThan(1e-9);
      let prev = -Infinity;
      for (let u = -SHAPE_RANGE; u <= SHAPE_RANGE; u += 0.25) { const y = ampShape(m, u); expect(Math.abs(y)).toBeLessThanOrEqual(1 + 1e-9); expect(y).toBeGreaterThanOrEqual(prev - 1e-9); prev = y; }
    }
  });
  it('la courbe couvre ±16 et passe par 0 au milieu', () => {
    const c = ampCurve('lead', 8193);
    expect(c.length).toBe(8193); expect(Math.abs(c[4096])).toBeLessThan(1e-6); expect(c[0]).toBeLessThan(-0.99); expect(c[8192]).toBeGreaterThan(0.99);
  });
  it('la compensation garde le niveau efficace d\'un sinus à -12 dBFS, quel que soit le gain', () => {
    for (const m of AMP_MODELS) for (const d of [0, 12, 30]) {
      const k = Math.pow(10, d / 20), g = ampComp(m, d); let ei = 0, eo = 0;
      for (let i = 0; i < 512; i++) { const x = 0.25 * Math.sin(2 * Math.PI * i / 512); ei += x * x; const y = g * ampShape(m, x * k); eo += y * y; }
      expect(Math.abs(10 * Math.log10(eo / ei))).toBeLessThan(0.01);
    }
  });
  it('la lampe est dissymétrique (harmoniques paires), la fuzz presque carrée', () => {
    expect(Math.abs(ampShape('tube', 2) + ampShape('tube', -2))).toBeGreaterThan(0.02);
    expect(ampShape('fuzz', 1)).toBeGreaterThan(0.95);
  });
});

describe('réponses impulsionnelles intégrées', () => {
  it('identiques à chaque calcul, énergie 1 par canal, deux canaux différents', () => {
    for (const n of IR_NAMES) {
      const a = makeIr(n, 1, 22050), b = makeIr(n, 1, 22050);
      expect(a[0]).toEqual(b[0]);
      for (const d of a) { let e = 0; for (const v of d) e += v * v; expect(e).toBeCloseTo(1, 5); }
      expect(a[0].some((v, i) => Math.abs(v - a[1][i]) > 1e-6)).toBe(true);
    }
  });
  it('la durée suit l\'espace et le réglage « durée »', () => {
    expect(makeIr('cathedral', 1, 8000)[0].length).toBeGreaterThan(makeIr('room', 1, 8000)[0].length * 5);
    expect(makeIr('hall', 2, 8000)[0].length).toBeGreaterThan(makeIr('hall', 1, 8000)[0].length * 1.8);
    expect(irRt('hall', 0.5)).toBeCloseTo(irRt('hall', 1) / 2);
  });
  it('décroît d\'environ 60 dB en RT60', () => {
    const sr = 8000, d = makeIr('hall', 1, sr)[0], rt = irRt('hall', 1);
    const e = (a: number, b: number) => { let s = 0; for (let i = Math.round(a * sr); i < Math.round(b * sr); i++) s += d[i] * d[i]; return s / (b - a); };
    const drop = 10 * Math.log10(e(0.1, 0.2) / e(0.1 + rt / 2, 0.2 + rt / 2));
    expect(drop).toBeGreaterThan(22); expect(drop).toBeLessThan(40);
  });
});

describe('définitions des effets V22', () => {
  it('six effets (et les trois effets de voix de la V27), réglages valides, listes et interrupteurs non automatisables', () => {
    expect(STUDIO_TYPES).toEqual(['amp', 'convo', 'tape', 'pingpong', 'ensemble', 'flanger', 'vocoder', 'voice', 'deess']);
    for (const ty of STUDIO_TYPES) {
      expect(FX[ty]).toBe(STUDIO_FX[ty]);
      const ins = newInsert(ty);
      for (const [k, min, max, , def] of FX[ty]) { expect(def).toBeGreaterThanOrEqual(min); expect(def).toBeLessThanOrEqual(max); expect(ins.p[k]).toBe(def); }
    }
    expect(fxAutomatable('amp', 'model')).toBe(false); expect(fxAutomatable('amp', 'cab')).toBe(false); expect(isStudioSwitch('convo', 'ir')).toBe(true);
    expect(fxAutomatable('amp', 'drive')).toBe(true); expect(fxAutomatable('convo', 'decay')).toBe(false); expect(fxAutomatable('convo', 'mix')).toBe(true);
    expect(fxAutomatable('flanger', 'rate')).toBe(true);
    expect(fxAutomatable('vocoder', 'chord')).toBe(false); expect(fxAutomatable('deess', 'listen')).toBe(false); expect(fxAutomatable('voice', 'pitch')).toBe(true);
  });
});

describe('assistant de mastering', () => {
  it('un morceau déjà à la référence ne reçoit aucune correction', () => {
    expect(eqPlan(refLevels())).toEqual([0, 0, 0, 0]);
  });
  it('trop de graves → graves baissés ; aigus éteints → air remonté, jamais plus de 4 dB', () => {
    const r = refLevels(), bass = r.map((v, i) => v + (i === 1 ? 6 : 0)), dark = r.map((v, i) => v - (i === 4 ? 20 : 0));
    expect(eqPlan(bass)[1]).toBe(-3); expect(eqPlan(dark)[3]).toBe(4);
    const empty = r.map((v, i) => v - (i === 0 ? 50 : 0)); expect(eqPlan(empty)[0]).toBe(0);   // pas de graves profonds : rien n'est forcé
  });
  it('plan : gain du limiteur = écart au volume visé ; chaîne égaliseur, compresseur, limiteur', () => {
    const pl = planMaster({ lufs: -20, peak: -3, bands: refLevels() }, -14);
    expect(pl.drive).toBe(6); expect(pl.glueThr).toBe(-16);
    const ch = planChain(pl); expect(ch.map(i => i.type)).toEqual(['peq', 'glue', 'limiter']);
    expect(ch[2].p.drive).toBe(6); expect(ch[2].p.ceil).toBeLessThan(-1);
    expect(MA_BANDS).toHaveLength(5);
  });
});

describe('V39 : durée réelle des espaces de la réverb à convolution', () => {
  /** T30 par intégration de Schroeder (de -5 à -35 dB, doublé), comme on mesure une salle. */
  const t30 = (d: Float32Array, sr: number) => {
    const e = new Float64Array(d.length); let acc = 0;
    for (let i = d.length - 1; i >= 0; i--) { acc += d[i] * d[i]; e[i] = acc; }
    const db = (i: number) => 10 * Math.log10(e[i] / e[0]);
    let a = 0; while (db(a) > -5) a++; let b = a; while (b < d.length - 1 && db(b) > -35) b++;
    return 2 * (b - a) / sr;
  };
  it('chaque espace dure ce qu\'il annonce (à 12 % près), sur les deux canaux, à 44,1 et 48 kHz', () => {
    for (const sr of [44100, 48000]) for (const n of IR_NAMES) for (const ch of makeIr(n, 1, sr)) {
      const t = t30(ch, sr); expect(Math.abs(t - irRt(n, 1)) / irRt(n, 1), `${n} ${sr} : ${t.toFixed(2)} s`).toBeLessThan(0.12);
    }
  });
  it('la cathédrale dure plus longtemps que la salle, la salle que la plaque, la plaque que la chambre, la chambre que le studio et la pièce (bug du test de nuit du 9/12 : mesure faussée par la mélodie, pas par la réverb)', () => {
    const T = Object.fromEntries(IR_NAMES.map(n => [n, t30(makeIr(n, 1, 44100)[0], 44100)]));
    expect(T.cathedral).toBeGreaterThan(2 * T.hall); expect(T.hall).toBeGreaterThan(T.plate); expect(T.plate).toBeGreaterThan(T.chamber);
    expect(T.chamber).toBeGreaterThan(T.studio); expect(T.studio).toBeGreaterThan(T.room);
  });
  it('le réglage « durée » étire l\'espace : 2 × plus long à 2, moitié moins à 0,5', () => {
    const base = t30(makeIr('hall', 1, 44100)[0], 44100);
    expect(t30(makeIr('hall', 2, 44100)[0], 44100) / base).toBeGreaterThan(1.8);
    expect(t30(makeIr('hall', 0.5, 44100)[0], 44100) / base).toBeLessThan(0.6);
  });
});
