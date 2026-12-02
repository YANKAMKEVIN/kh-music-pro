import { describe, expect, it } from 'vitest';
import { LoudnessMeter, autoMakeup, bandStages, coefs, crossoverStages, lufsOf, meterPos, rmsStep, stagesDb, sumDb } from '../../src/audio/dsp-math';
import { FX, PEQ_BANDS, PRO_FX, fxAutomatable, isSwitchParam, newInsert, peqBand, peqBandActive } from '../../src/types';

const SR = 48000;
const band = (type: string, f: number, g = 0, q = 0.71) => ({ on: true, type: type as never, f, g, q });

describe('filtres de l\'égaliseur 8 bandes (formules du navigateur)', () => {
  it('une cloche donne exactement son gain à sa fréquence, rien loin d\'elle', () => {
    const st = bandStages(band('bell', 1000, 6, 1));
    expect(stagesDb(st, 1000, SR)).toBeCloseTo(6, 3);
    expect(Math.abs(stagesDb(st, 50, SR))).toBeLessThan(0.1);
    expect(Math.abs(stagesDb(st, 15000, SR))).toBeLessThan(0.1);
  });
  it('plateaux : le gain entier d\'un côté, rien de l\'autre', () => {
    expect(stagesDb(bandStages(band('lowshelf', 200, -9)), 20, SR)).toBeCloseTo(-9, 1);
    expect(Math.abs(stagesDb(bandStages(band('lowshelf', 200, -9)), 10000, SR))).toBeLessThan(0.1);
    expect(stagesDb(bandStages(band('highshelf', 4000, 5)), 19000, SR)).toBeGreaterThan(4.5);
  });
  it('coupe-bas 12 dB/oct : -3 dB à la coupure, environ -12 dB une octave en dessous', () => {
    const st = bandStages(band('lowcut', 100, 0, Math.SQRT1_2));
    expect(stagesDb(st, 100, SR)).toBeCloseTo(-3.01, 1);
    expect(stagesDb(st, 50, SR)).toBeCloseTo(-12.3, 0);
    expect(Math.abs(stagesDb(st, 2000, SR))).toBeLessThan(0.05);
  });
  it('coupe-haut 48 dB/oct : -3 dB à la coupure, plus de 45 dB d\'atténuation une octave au-dessus, sans bosse avant', () => {
    const st = bandStages(band('highcut48', 2000, 0, Math.SQRT1_2));
    expect(st).toHaveLength(4);
    expect(stagesDb(st, 2000, SR)).toBeCloseTo(-3, 0);
    expect(stagesDb(st, 4000, SR)).toBeLessThan(-45);
    for (const f of [200, 500, 1000, 1500]) expect(stagesDb(st, f, SR)).toBeLessThan(0.05);
  });
  it('encoche : creuse profondément sa fréquence', () => {
    expect(stagesDb(bandStages(band('notch', 3000, 0, 4)), 3000, SR)).toBeLessThan(-60);
  });
  it('réglages par défaut : huit bandes, toutes neutres (le son ne change pas à l\'ajout)', () => {
    const ins = newInsert('peq');
    for (let n = 1; n <= PEQ_BANDS; n++) expect(peqBandActive(peqBand(ins.p, n))).toBe(false);
    expect(peqBand(ins.p, 1).type).toBe('lowcut'); expect(peqBand(ins.p, 8).type).toBe('highcut');
  });
  it('interrupteurs et types de bande ne s\'automatisent pas ; fréquence, gain et largeur oui', () => {
    expect(fxAutomatable('peq', 'o3')).toBe(false); expect(fxAutomatable('peq', 't3')).toBe(false);
    expect(fxAutomatable('peq', 'f3')).toBe(true); expect(fxAutomatable('peq', 'g3')).toBe(true); expect(fxAutomatable('peq', 'q3')).toBe(true);
    expect(fxAutomatable('util', 'mono')).toBe(false); expect(fxAutomatable('util', 'width')).toBe(true);
    expect(isSwitchParam('limiter', 'ceil')).toBe(false);
  });
  it('les coefficients ne divergent pas aux extrêmes (20 Hz, 20 kHz, largeur minimale)', () => {
    for (const [ty, f] of [['bell', 20], ['bell', 20000], ['lowcut48', 20], ['highcut', 20000]] as const) {
      for (const s of bandStages(band(ty, f, 18, 0.1))) expect(coefs(s, 44100).every(Number.isFinite)).toBe(true);
    }
  });
});

describe('compresseur multibande', () => {
  it('sans compression, la somme des trois bandes est plate à 0 dB (Linkwitz-Riley)', () => {
    const chains = crossoverStages(200, 3000);
    for (const f of [20, 60, 150, 200, 260, 1000, 2500, 3000, 3500, 8000, 16000]) expect(Math.abs(sumDb(chains, f, SR))).toBeLessThan(0.01);
  });
  it('chaque bande garde sa zone : graves sous 200 Hz, médiums au milieu, aigus au-dessus de 3 kHz', () => {
    const [lo, mid, hi] = crossoverStages(200, 3000);
    expect(stagesDb(lo, 60, SR)).toBeGreaterThan(-0.5); expect(stagesDb(lo, 2000, SR)).toBeLessThan(-40);
    expect(stagesDb(mid, 800, SR)).toBeGreaterThan(-1); expect(stagesDb(mid, 40, SR)).toBeLessThan(-40);
    expect(stagesDb(hi, 10000, SR)).toBeGreaterThan(-0.5); expect(stagesDb(hi, 500, SR)).toBeLessThan(-40);
  });
});

describe('volume perçu en direct (LUFS)', () => {
  // Sinus pleine échelle à 1 kHz : -3,01 LUFS selon BS.1770 (la pondération K vaut à peu près 0 dB à 1 kHz, deux canaux).
  const sine1k = 2 * 0.5 * Math.pow(10, 0.0029);   // puissance pondérée, deux canaux
  it('momentané, court terme et intégré d\'un son constant sont égaux', () => {
    const m = new LoudnessMeter();
    for (let i = 0; i < 50; i++) m.push(sine1k, 1);
    expect(m.momentary).toBeCloseTo(lufsOf(sine1k), 6);
    expect(m.shortTerm).toBeCloseTo(m.momentary, 6);
    expect(m.integrated).toBeCloseTo(m.momentary, 6);
    expect(m.peak).toBe(1);
  });
  it('l\'intégré ignore le silence (seuil absolu) et les passages très faibles (seuil relatif)', () => {
    const m = new LoudnessMeter(), loud = Math.pow(10, (-14 + 0.691) / 10), quiet = Math.pow(10, (-40 + 0.691) / 10);
    for (let i = 0; i < 100; i++) m.push(loud);
    for (let i = 0; i < 100; i++) m.push(0);
    for (let i = 0; i < 100; i++) m.push(quiet);
    expect(Math.abs(m.integrated + 14)).toBeLessThan(0.1);   // les fenêtres à cheval sur la fin du son pèsent un peu
    expect(m.momentary).toBeCloseTo(-40, 1);
  });
  it('le momentané suit 400 ms, le court terme 3 s ; tout repart de zéro à la remise à zéro', () => {
    const m = new LoudnessMeter(), a = Math.pow(10, (-20 + 0.691) / 10), b = Math.pow(10, (-10 + 0.691) / 10);
    for (let i = 0; i < 30; i++) m.push(a);
    for (let i = 0; i < 4; i++) m.push(b);
    expect(m.momentary).toBeCloseTo(-10, 1);
    expect(m.shortTerm).toBeGreaterThan(-20); expect(m.shortTerm).toBeLessThan(-14);
    m.reset();
    expect(m.momentary).toBe(-Infinity); expect(m.integrated).toBe(-Infinity);
  });
  it('vumètre RMS : lissé sur 300 ms, et même échelle que la crête', () => {
    let ms = 0;
    for (let i = 0; i < 18; i++) ms = rmsStep(ms, 1, 1 / 60);   // 300 ms à 60 images par seconde
    expect(ms).toBeGreaterThan(0.6); expect(ms).toBeLessThan(0.66);
    expect(meterPos(1)).toBeCloseTo(54 / 57, 6); expect(meterPos(0)).toBe(0);
  });
});

describe('définitions des effets de studio', () => {
  it('chaque réglage a une valeur par défaut dans sa plage', () => {
    for (const [type, defs] of Object.entries(PRO_FX)) for (const [k, min, max, , def] of defs) {
      expect(def, `${type}.${k}`).toBeGreaterThanOrEqual(min); expect(def, `${type}.${k}`).toBeLessThanOrEqual(max);
      expect(FX[type]).toBe(defs);
    }
  });
});

describe('compensation automatique du compresseur du navigateur', () => {
  it('nulle quand le compresseur ne comprime pas (ratio 1)', () => {
    expect(autoMakeup(-30, 6, 1)).toBeCloseTo(1, 2);
  });
  it('genou dur : 0,6 × la réduction à 0 dBFS', () => {
    const want = Math.pow(10, (0.6 * 27) / 20);   // seuil -30, ratio 10 : 0 dBFS ressort à -27 dB
    expect(Math.abs(autoMakeup(-30, 0, 10) / want - 1)).toBeLessThan(0.02);
  });
  it('croît avec le seuil plus bas et le ratio plus fort', () => {
    expect(autoMakeup(-40, 6, 4)).toBeGreaterThan(autoMakeup(-20, 6, 4));
    expect(autoMakeup(-30, 6, 8)).toBeGreaterThan(autoMakeup(-30, 6, 2));
  });
});
