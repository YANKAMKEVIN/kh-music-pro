import { describe, expect, it } from 'vitest';
import { installFakeAudio } from './fake-audio';
import type { FoundNote, Part, Result } from '../../src/analysis/types';

// Fonctions de calcul pures du moteur et de l'analyse, testées sur de petits tampons fabriqués ici.
installFakeAudio();
const { sustainSample } = await import('../../src/audio/sustain');
const { NZ_COLORS, noiseData, noiseOffset } = await import('../../src/audio/synths');
const { VOC_BANDS, loopTrim } = await import('../../src/audio/mix-studio');
const { SILENT_DB, capVoices, envelope, levelAt, shapePart, stemDynamics, stemFor } = await import('../../src/analysis/fidelity');

const buf = (sec: number, sr: number, f: (t: number) => number) => {
  const b = new AudioBuffer({ numberOfChannels: 1, length: Math.floor(sec * sr), sampleRate: sr });
  const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = f(i / sr);
  return b;
};
const note = (t: number, d: number, midi = 60, vel = 0.8): FoundNote => ({ t, d, midi, vel });

describe('bruit des synthés', () => {
  it('noiseData est reproductible, borné, et diffère selon la couleur', () => {
    for (const c of NZ_COLORS) {
      const a = noiseData(c, 4096), b = noiseData(c, 4096);
      expect(a).toEqual(b);
      expect(Math.max(...a.map(Math.abs))).toBeLessThanOrEqual(1.0001);
    }
    expect(noiseData('white', 256)).not.toEqual(noiseData('brown', 256));
    expect(noiseData('white', 256, 1)).not.toEqual(noiseData('white', 256, 2));
  });
  it('noiseOffset reste dans la longueur du bruit', () => {
    for (const f of [20, 220, 440, 5000]) { const o = noiseOffset(f); expect(o).toBeGreaterThanOrEqual(0); expect(o).toBeLessThan(3.5); }
  });
});

describe('bandes de voix', () => {
  it('seize bandes croissantes de 120 Hz à 8 kHz', () => {
    expect(VOC_BANDS).toHaveLength(16);
    expect(VOC_BANDS[0]).toBeCloseTo(120);
    expect(VOC_BANDS[15]).toBeCloseTo(8000);
    expect(VOC_BANDS.every((v, i) => !i || v > VOC_BANDS[i - 1])).toBe(true);
  });
  it('loopTrim vaut 128 échantillons', () => {
    expect(loopTrim({ sampleRate: 48000 } as BaseAudioContext)).toBeCloseTo(128 / 48000);
  });
});

describe('notes tenues (boucle)', () => {
  it('prépare une boucle dans un son assez long', () => {
    const sr = 22050, b = buf(4, sr, t => 0.5 * Math.sin(2 * Math.PI * 440 * t) * Math.exp(-t * 0.3));
    const r = sustainSample(b, 69, 0.05);
    expect(r).not.toBeNull();
    expect(r!.loop.end).toBeGreaterThan(r!.loop.start);
    expect(r!.buf.length).toBe(b.length);
    // le tampon d'origine est intact
    expect(b.getChannelData(0)[100]).toBeCloseTo(0.5 * Math.sin(2 * Math.PI * 440 * 100 / sr) * Math.exp(-100 / sr * 0.3), 5);
  });
  it('refuse un son trop court', () => {
    expect(sustainSample(buf(0.5, 22050, () => 0.3), 60, 0)).toBeNull();
  });
});

describe('fidélité des parties analysées', () => {
  const sr = 8000;
  it('envelope mesure l’énergie par tranche de 10 ms, levelAt la convertit en dB', () => {
    const b = buf(1, sr, t => (t < 0.5 ? 0.5 : 0) * Math.sin(2 * Math.PI * 200 * t));
    const e = envelope(b);
    expect(e.length).toBe(100);
    expect(envelope(b)).toBe(e);   // mis en mémoire
    expect(levelAt(e, 0, 0.4)).toBeGreaterThan(levelAt(e, 0.6, 0.9) + 60);
  });
  it('stemDynamics retire les notes posées sur du silence et nuance les autres', () => {
    const b = buf(2, sr, t => (t < 1 ? (t < 0.5 ? 0.5 : 0.1) * Math.sin(2 * Math.PI * 200 * t) : 0));
    const r = stemDynamics([note(0.1, 0.2), note(0.6, 0.2), note(1.5, 0.2)], b);
    expect(r.dropped).toBe(1);
    expect(r.notes).toHaveLength(2);
    expect(r.notes[0].vel).toBeGreaterThan(r.notes[1].vel);
    expect(SILENT_DB).toBe(40);
    expect(stemDynamics([], b)).toEqual({ notes: [], dropped: 0 });
  });
  it('capVoices limite le nombre de notes simultanées', () => {
    const notes = [60, 62, 64, 65].map((m, i) => note(0, 1, m, 0.5 + i * 0.1));
    const r = capVoices(notes, 2);
    expect(r.cut).toBe(2);
    expect(r.notes).toHaveLength(2);
    expect(r.notes.map(n => n.midi).sort()).toEqual([64, 65]);
  });
  it('shapePart applique le nombre de voix de l’instrument', () => {
    const part: Part = { id: 'p', kind: 'guitar', name: 'Guitare', notes: Array.from({ length: 8 }, (_, i) => note(0, 1, 40 + i)) };
    const r = shapePart(part, null);
    expect(r.notes).toHaveLength(6);
    expect(r.cut).toBe(2);
    const mel: Part = { id: 'm', kind: 'melody', name: 'Chant', notes: [note(0, 1), note(0, 1, 62)] };
    expect(shapePart(mel, null).notes).toHaveLength(2);   // une voix : pas de limite sur la mélodie jouée en duo ici
  });
  it('stemFor choisit la bonne piste séparée', () => {
    const stems = { vocals: buf(1, sr, () => 0), bass: buf(1, sr, () => 0), other: buf(1, sr, () => 0) } as unknown as Result['stems'];
    const r = { stems } as Result;
    const part = (kind: Part['kind']): Part => ({ id: kind, kind, name: kind, notes: [] });
    expect(stemFor(part('melody'), r)).toBe('vocals');
    expect(stemFor(part('bass'), r)).toBe('bass');
    expect(stemFor(part('piano'), r)).toBe('other');
    expect(stemFor(part('drums'), r)).toBeNull();
    expect(stemFor(part('melody'), {} as Result)).toBeNull();
  });
});
