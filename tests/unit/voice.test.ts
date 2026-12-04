// V27 : algorithmes d'étirement, repères de warp, notes de la voix, enveloppe de clip, enregistrement.
import { beforeAll, describe, expect, it } from 'vitest';
import { onsets, stretchBuffer } from '../../src/audio/stretch';
import { beatOfTime, cleanMarks, markedBuffer, timeOfBeat } from '../../src/audio/warp';
import { analyzeVoice, pitchCurve, renderFlex } from '../../src/audio/flex';
import { detectPitch } from '../../src/audio/pitch';
import { clipEnvAt, type FlexNote } from '../../src/types';
import { parseProject } from '../../src/persist';
import { blankProject } from '../../src/types';

const SR = 44100;
beforeAll(() => {
  (globalThis as Record<string, unknown>).AudioBuffer = class {
    numberOfChannels: number; length: number; sampleRate: number; data: Float32Array[];
    constructor(o: { numberOfChannels: number; length: number; sampleRate: number }) { this.numberOfChannels = o.numberOfChannels; this.length = o.length; this.sampleRate = o.sampleRate; this.data = Array.from({ length: o.numberOfChannels }, () => new Float32Array(o.length)); }
    get duration() { return this.length / this.sampleRate; }
    getChannelData(c: number) { return this.data[c]; }
  };
});
const make = (sec: number, f: (t: number) => number) => { const b = new AudioBuffer({ numberOfChannels: 1, length: Math.round(sec * SR), sampleRate: SR }), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = f(i / SR); return b; };
/** Coups brefs (bruit qui décroît en 30 ms) aux instants donnés. */
const hits = (sec: number, at: number[]) => { let s = 1; return make(sec, t => { const k = at.find(a => t >= a && t < a + 0.06); if (k === undefined) return 0; s = (s * 16807) % 2147483647; return (s / 1073741823 - 1) * Math.exp(-(t - k) / 0.01) * 0.8; }); };
const pitchAt = (b: AudioBuffer, t: number) => { const c = Math.round(t * SR), fr = b.getChannelData(0).slice(c - 1024, c + 1024); return 69 + 12 * Math.log2(detectPitch(fr, SR) / 440); };
const sec = (b: AudioBuffer) => onsets(b.getChannelData(0), SR).map(x => x / SR);

describe('algorithmes d’étirement', () => {
  it('batterie : chaque coup arrive à sa nouvelle place, intact (aucun étalement)', () => {
    const at = [0.1, 0.35, 0.6, 0.85], src = hits(1.2, at);
    for (const r of [0.75, 1.5]) {
      const out = stretchBuffer(src, r, 0, 'beats');
      expect(out.length).toBe(Math.round(src.length * r));
      const got = sec(out);
      for (const a of at) expect(got.some(x => Math.abs(x - a * r) < 0.006), `coup à ${a} × ${r}`).toBe(true);
      // Le coup garde sa force : crête presque identique à l'original.
      const peak = (b: AudioBuffer) => b.getChannelData(0).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(peak(out)).toBeGreaterThan(peak(src) * 0.95);
    }
  });
  it('tonal et complexe : durée changée, hauteur gardée', () => {
    const src = make(1, t => 0.5 * Math.sin(2 * Math.PI * 220 * t));
    for (const algo of ['tonal', 'complex'] as const) {
      const out = stretchBuffer(src, 1.6, 0, algo);
      expect(Math.abs(out.duration - 1.6)).toBeLessThan(0.01);
      expect(Math.abs(pitchAt(out, 0.8) - 57)).toBeLessThan(0.15);
    }
  });
  it('le mode batterie ne transpose pas ; les autres oui', () => {
    const src = make(1, t => 0.5 * Math.sin(2 * Math.PI * 220 * t));
    expect(Math.abs(pitchAt(stretchBuffer(src, 1, 2, 'tonal'), 0.5) - 59)).toBeLessThan(0.2);
    expect(stretchBuffer(src, 1, 2, 'beats').length).toBe(src.length);
  });
});

describe('repères de warp', () => {
  it('grille ↔ son : sans repère au tempo d’origine, avec repères par morceaux', () => {
    expect(beatOfTime([], 120, 1)).toBe(8);   // 120 BPM : une double-croche = 0,125 s
    const m = [{ t: 0.5, b: 6 }, { t: 1, b: 8 }];
    expect(beatOfTime(m, 120, 0.25)).toBeCloseTo(3); expect(beatOfTime(m, 120, 0.75)).toBeCloseTo(7); expect(beatOfTime(m, 120, 1.5)).toBeCloseTo(12);
    for (const b of [1, 3, 6.5, 9, 14]) expect(beatOfTime(m, 120, timeOfBeat(m, 120, b))).toBeCloseTo(b);
  });
  it('repères incohérents écartés (ordre, doublons, hors du son)', () => {
    expect(cleanMarks([{ t: 1, b: 8 }, { t: 0.5, b: 2 }, { t: 0.6, b: 1 }, { t: 3, b: 30 }, { t: 0.51, b: 2.01 }], 2)).toEqual([{ t: 0.5, b: 2 }, { t: 1, b: 8 }]);
  });
  it('le coup sous un repère arrive exactement sur la grille voulue', () => {
    const src = hits(2, [0.1, 0.52, 1.0, 1.5]);
    const c = { id: 'x', name: '', start: 0, len: 16, offset: 0, srcBpm: 120, warp: true, marks: [{ t: 0.52, b: 6 }], algo: 'beats' as const };
    const out = markedBuffer(src, 'buf', c);
    const got = sec(out);
    expect(got.some(x => Math.abs(x - 0.75) < 0.008), 'coup recalé à 0,75 s : ' + got).toBe(true);
    expect(got.some(x => Math.abs(x - (1.0 - 0.52 + 0.75)) < 0.008), 'la suite garde son tempo').toBe(true);
    expect(markedBuffer(src, 'buf', c)).toBe(out);   // gardé en mémoire
  });
});

describe('notes de la voix', () => {
  // La 220 Hz (MIDI 57) avec un vibrato de ±0,5 demi-ton, puis mi 329,6 Hz (MIDI 64), puis silence.
  const vib = (t: number) => 0.5 * Math.sin(2 * Math.PI * 5.5 * t);
  const voice = () => { let ph = 0; return make(1.3, t => { const m = t < 0.5 ? 57 + vib(t) : t < 1.0 ? 64 : NaN; if (Number.isNaN(m)) return 0; ph += 2 * Math.PI * 440 * Math.pow(2, (m - 69) / 12) / SR; return 0.4 * Math.sin(ph); }); };
  it('trouve deux notes, à la bonne hauteur et au bon endroit', () => {
    const n = analyzeVoice(voice());
    expect(n).toHaveLength(2);
    expect(Math.abs(n[0].p - 57)).toBeLessThan(0.25); expect(Math.abs(n[1].p - 64)).toBeLessThan(0.15);
    expect(Math.abs(n[0].t0)).toBeLessThan(0.05); expect(Math.abs(n[0].t1 - 0.5)).toBeLessThan(0.05); expect(Math.abs(n[1].t1 - 1.0)).toBeLessThan(0.05);
  });
  it('déplacer une note de 2 demi-tons ne touche pas à l’autre ; la durée ne change pas', () => {
    const src = voice(), n = analyzeVoice(src) as FlexNote[];
    n[1].shift = 2;
    const out = renderFlex(src, n);
    expect(out.length).toBe(src.length);
    expect(Math.abs(pitchAt(out, 0.75) - 66)).toBeLessThan(0.2);
    expect(Math.abs(pitchAt(out, 0.25) - pitchAt(src, 0.25))).toBeLessThan(0.15);
  });
  it('vibrato à 0 : la note devient plate ; à 2 : plus ample', () => {
    const src = voice(), n = analyzeVoice(src) as FlexNote[];
    const spread = (b: AudioBuffer) => { const c = pitchCurve(b).slice(8, 42).filter(x => !Number.isNaN(x)); return Math.max(...c) - Math.min(...c); };
    const s0 = spread(src);
    n[0].vib = 0; const flat = spread(renderFlex(src, n));
    n[0].vib = 2; const wide = spread(renderFlex(src, n));
    expect(flat).toBeLessThan(s0 * 0.4); expect(wide).toBeGreaterThan(s0 * 1.4);
  });
  it('allonger une note décale la suite et garde sa hauteur', () => {
    const src = voice(), n = analyzeVoice(src) as FlexNote[];
    n[0].len = 1.5;
    const out = renderFlex(src, n), d = n[0].t1 - n[0].t0;
    expect(Math.abs(out.duration - (src.duration + d * 0.5))).toBeLessThan(0.02);
    expect(Math.abs(pitchAt(out, 0.6) - 57)).toBeLessThan(0.7);
    expect(Math.abs(pitchAt(out, 0.75 + d * 0.5) - 64)).toBeLessThan(0.2);
  });
  it('aucune retouche = son identique', () => {
    const src = voice(); expect(renderFlex(src, analyzeVoice(src))).toBe(src);
  });
});

describe('enveloppe de clip', () => {
  it('interpolée entre ses points, constante aux bords', () => {
    const e = [{ s: 4, v: 1 }, { s: 8, v: 0 }, { s: 12, v: 0.5 }];
    expect(clipEnvAt(e, 0)).toBe(1); expect(clipEnvAt(e, 6)).toBeCloseTo(0.5); expect(clipEnvAt(e, 10)).toBeCloseTo(0.25); expect(clipEnvAt(e, 20)).toBe(0.5);
    expect(clipEnvAt([], 3)).toBe(1);
  });
});

describe('enregistrement des réglages V27', () => {
  it('gardés quand ils sont lisibles, écartés sinon', () => {
    const p = blankProject(), tr = p.tracks.find(x => x.type === 'audio') ?? p.tracks[0];
    tr.clips = [{ id: 'a', name: '', start: 0, len: 16, offset: 0, bufferId: 'b2', algo: 'beats', marks: [{ t: 0.5, b: 4 }], env: [{ s: 0, v: 1 }, { s: 8, v: 0.2 }], flex: { src: 'b1', notes: [{ t0: 0, t1: 0.5, p: 57, shift: 1, vib: 1, len: 1 }] } }];
    const back = parseProject(JSON.stringify(p)).tracks.find(x => x.id === tr.id)!.clips[0];
    expect(back.algo).toBe('beats'); expect(back.marks).toEqual([{ t: 0.5, b: 4 }]); expect(back.env).toHaveLength(2); expect(back.flex?.notes[0].shift).toBe(1);
    const raw = JSON.parse(JSON.stringify(p)), c = raw.tracks.find((x: { id: string }) => x.id === tr.id).clips[0];
    Object.assign(c, { algo: 'magic', marks: 'x', env: [{ s: 2, v: 9 }, { s: 1 }], flex: { src: 'b1', notes: [{ t0: 0 }] } });
    const bad = parseProject(JSON.stringify(raw)).tracks.find(x => x.id === tr.id)!.clips[0];
    expect(bad.algo).toBeUndefined(); expect(bad.marks).toBeUndefined(); expect(bad.env).toEqual([{ s: 2, v: 1 }]); expect(bad.flex).toBeUndefined();
  });
});
