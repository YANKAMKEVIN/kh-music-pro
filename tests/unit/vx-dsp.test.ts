import { describe, expect, it } from 'vitest';
import { VX_SR, chroma, keyOf, onsetEnvelope, pitchTrack, resample, runJob, segmentNotes, steadyGrid, tempoOf } from '../../src/analysis/vx-dsp';
import { beatTrack, foldBeats, steadyBeats, tempoPath, tempoSections } from '../../src/analysis/vx-beats';

const SR = VX_SR;
/** Suite de coups de grosse caisse (sinus qui tombe de 120 à 50 Hz) à `bpm`, `sec` secondes. */
function kicks(bpm: number, sec: number, first = 0.25): Float32Array {
  const x = new Float32Array(Math.floor(SR * sec)), per = 60 / bpm;
  for (let t = first; t < sec - 0.2; t += per) {
    const s0 = Math.floor(t * SR);
    for (let i = 0; i < SR * 0.15 && s0 + i < x.length; i++) { const tt = i / SR; x[s0 + i] += Math.sin(2 * Math.PI * (50 * tt + 70 * (1 - Math.exp(-tt * 30)) / 30 * 1)) * Math.exp(-tt * 25); }
  }
  return x;
}
const tone = (hz: number[], sec: number, amp = 0.4) => Float32Array.from({ length: Math.floor(SR * sec) }, (_, i) => hz.reduce((s, f) => s + Math.sin(2 * Math.PI * f * i / SR), 0) * amp / hz.length);

describe('resample', () => {
  it('ne touche pas un son déjà à la bonne fréquence', () => {
    const x = new Float32Array(100);
    expect(resample(x, SR).x).toBe(x);
  });
  it('ramène 44,1 kHz à ~11 kHz en gardant la durée', () => {
    const x = Float32Array.from({ length: 44100 }, (_, i) => Math.sin(2 * Math.PI * 440 * i / 44100));
    const r = resample(x, 44100);
    expect(r.sr).toBeCloseTo(SR, 0);
    expect(r.x.length / r.sr).toBeCloseTo(1, 1);
  });
});

describe('tempo', () => {
  it('trouve 120 BPM et le premier temps sur une suite de coups réguliers', () => {
    const { env, fps, t0 } = onsetEnvelope(kicks(120, 12), SR);
    const t = tempoOf(env, fps, t0);
    expect(t).not.toBeNull();
    expect(Math.abs(t!.bpm - 120)).toBeLessThan(3);
    expect(t!.offset).toBeGreaterThanOrEqual(0);
  });
  it('rend null quand le son est trop court', () => {
    const { env, fps, t0 } = onsetEnvelope(kicks(120, 1), SR);
    expect(tempoOf(env, fps, t0)).toBeNull();
  });
  it('runJob("tempo") rend le tempo, la tonalité et une grille de temps', () => {
    const r = runJob('tempo', kicks(100, 14), SR, () => { }) as { tempo: { bpm: number } | null; beats: number[] };
    expect(r.tempo && Math.abs(r.tempo.bpm - 100)).toBeLessThan(3);
    expect(r.beats.length).toBeGreaterThan(8);
  });
});

describe('tonalité', () => {
  it('reconnaît un accord de la majeur', () => {
    const c = chroma(tone([220, 277.18, 329.63], 3), SR);
    const k = keyOf(c);
    expect(k?.tonic).toBe(9);
    expect(k?.mode).toBe('major');
  });
  it('rend null sans aucune énergie', () => {
    expect(keyOf(new Float64Array(12))).toBeNull();
  });
});

describe('chant vers notes', () => {
  it('suit un la 440 : note 69', () => {
    const tr = pitchTrack(tone([440], 1), SR);
    const ok = Array.from(tr.midi).filter(v => !isNaN(v));
    expect(ok.length).toBeGreaterThan(50);
    expect(Math.abs(ok[ok.length >> 1] - 69)).toBeLessThan(0.2);
  });
  it('découpe deux notes séparées en deux notes', () => {
    const a = tone([440], 0.5), b = tone([523.25], 0.5), gap = new Float32Array(Math.floor(SR * 0.2));
    const x = new Float32Array(a.length + gap.length + b.length); x.set(a); x.set(gap, a.length); x.set(b, a.length + gap.length);
    const { notes } = segmentNotes(pitchTrack(x, SR));
    expect(notes.map(n => Math.round(n.midi))).toEqual([69, 72]);
    expect(notes[1].t).toBeGreaterThan(notes[0].t);
  });
  it('ne trouve aucune note dans le silence', () => {
    expect(segmentNotes(pitchTrack(new Float32Array(SR), SR)).notes).toEqual([]);
  });
});

describe('suite de temps (vx-beats)', () => {
  const grid = (bpm: number, n: number, t0 = 0.5) => Array.from({ length: n }, (_, i) => t0 + i * 60 / bpm);
  it('steadyBeats garde une pulsation régulière et en donne le tempo', () => {
    const r = steadyBeats(grid(120, 32));
    expect(r.beats.length).toBeGreaterThanOrEqual(30);
    expect(r.secs[0].bpm).toBeCloseTo(120, 0);
  });
  it('tempoSections coupe quand le tempo change', () => {
    const b = [...grid(120, 20), ...grid(90, 20, 0.5 + 20 * 0.5)];
    const s = tempoSections(b);
    expect(s.length).toBeGreaterThanOrEqual(2);
    expect(s[0].bpm).toBeCloseTo(120, -1);
  });
  it('steadyGrid et foldBeats rendent une grille cohérente', () => {
    const g = steadyGrid(grid(110, 40), 110);
    expect(g.beats.length).toBeGreaterThan(30);
    const folded = foldBeats(grid(110, 40), g.secs, 0);
    expect(folded === null || folded.length > 0).toBe(true);
  });
  it('tempoPath et beatTrack suivent une courbe d’attaques régulière', () => {
    const { env, fps, t0 } = onsetEnvelope(kicks(120, 14), SR);
    const p = tempoPath(env, fps, 120);
    expect(p.bpm.length).toBeGreaterThan(0);
    const beats = beatTrack(env, fps, t0, p);
    expect(beats.length).toBeGreaterThan(15);
    const d = beats.slice(1).map((t, i) => t - beats[i]).sort((a, b) => a - b)[beats.length >> 1];
    expect(d).toBeCloseTo(0.5, 1);
  });
});
