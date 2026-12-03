// V31 — Signatures en cours de morceau : barres de mesure, positions, métronome, MIDI.
import { describe, expect, it } from 'vitest';
import { barFloor, barIndex, barPos, barRound, barStep, beatAt, meterAt, meters } from '../../src/model/timing';
import { exportMidi, importMidi, sigsToBars } from '../../src/files';
import { demoProject } from '../../src/types';

const host = (sigs?: { bar: number; sig: number; den: 4 | 8 }[]) => ({ sig: 4, den: 4 as const, sigs });
describe('V31 — signatures', () => {
  it('sans changement : mesures régulières', () => {
    const p = host();
    expect(barStep(p, 3)).toBe(48); expect(barIndex(p, 47.9)).toBe(2); expect(barPos(p, 20)).toEqual({ bar: 2, beat: 2, sub: 1 });
  });
  it('4/4 puis 3/4 à la mesure 3, puis 6/8 à la mesure 5', () => {
    const p = host([{ bar: 2, sig: 3, den: 4 }, { bar: 4, sig: 6, den: 8 }]);
    expect(meters(p).map(m => [m.bar, m.s, m.len, m.beat])).toEqual([[0, 0, 16, 4], [2, 32, 12, 4], [4, 56, 12, 6]]);
    expect([0, 1, 2, 3, 4, 5].map(b => barStep(p, b))).toEqual([0, 16, 32, 44, 56, 68]);
    expect(barIndex(p, 43)).toBe(2); expect(barIndex(p, 44)).toBe(3); expect(barIndex(p, 60)).toBe(4);
    expect(barPos(p, 48)).toEqual({ bar: 4, beat: 2, sub: 1 });
    expect(barPos(p, 62)).toEqual({ bar: 5, beat: 2, sub: 1 });       // 6/8 : temps d'une noire pointée (6 pas)
    expect(barFloor(p, 50)).toBe(44); expect(barRound(p, 51)).toBe(56); expect(barRound(p, 49)).toBe(44);
    expect(meterAt(p, 33).sig).toBe(3);
  });
  it('métronome : temps et premiers temps selon la signature en vigueur', () => {
    const p = host([{ bar: 1, sig: 3, den: 4 }]);
    const clicks = Array.from({ length: 40 }, (_, s) => beatAt(p, s)).map((b, s) => b.bar ? 'B' + s : b.beat ? 'b' + s : '').filter(Boolean);
    expect(clicks).toEqual(['B0', 'b4', 'b8', 'b12', 'B16', 'b20', 'b24', 'B28', 'b32', 'b36']);
  });
  it('fichier MIDI : changements écrits puis relus à la bonne mesure', () => {
    const p = demoProject(); p.sig = 4; p.den = 4; p.sigs = [{ bar: 2, sig: 3, den: 4 }, { bar: 5, sig: 7, den: 8 }];
    const r = importMidi(exportMidi(p).buffer as ArrayBuffer, true);
    expect(r.sig).toEqual({ sig: 4, den: 4 });
    expect(r.sigs).toEqual([{ bar: 2, sig: 3, den: 4 }, { bar: 5, sig: 7, den: 8 }]);
  });
  it('un changement hors d’une barre de mesure est ignoré', () => {
    expect(sigsToBars({ sig: 4, den: 4 }, [{ s: 20, sig: 3, den: 4 }, { s: 32, sig: 3, den: 4 }])).toEqual([{ bar: 2, sig: 3, den: 4 }]);
  });
});

import { keyFifths, scoreXml, spell, splitDur, staffPlan } from '../../src/model/score';
import { newTrack } from '../../src/types';
describe('V31 — partition', () => {
  it('armure et noms de notes', () => {
    expect(keyFifths({ key: 7, scale: 'major' })).toBe(1);       // sol majeur : un dièse
    expect(keyFifths({ key: 2, scale: 'minor' })).toBe(-1);      // ré mineur : un bémol
    expect(spell(61, 2)).toEqual({ step: 'C', alter: 1, octave: 4 });
    expect(spell(61, -3)).toEqual({ step: 'D', alter: -1, octave: 4 });
  });
  it('valeurs écrites et liaisons', () => {
    expect(splitDur(5).map(v => v[0])).toEqual([4, 1]);
    expect(splitDur(14).map(v => v[0])).toEqual([12, 2]);
  });
  it('clé selon l’étendue', () => {
    expect(staffPlan([{ p: 40, s: 0, l: 1, v: 1 }, { p: 72, s: 0, l: 1, v: 1 }])).toBe('grand');
    expect(staffPlan([{ p: 40, s: 0, l: 1, v: 1 }])).toBe('bass');
    expect(staffPlan([{ p: 67, s: 0, l: 1, v: 1 }])).toBe('treble');
  });
  it('MusicXML : mesures selon les signatures, note liée par-dessus la barre, accord, silences', () => {
    const p = demoProject(); p.sig = 4; p.den = 4; p.sigs = [{ bar: 1, sig: 3, den: 4 }]; p.key = 0; p.scale = 'major'; p.tempos = []; p.bpm = 100;
    const tr = newTrack('synth', 1); tr.name = 'Piano & voix';
    tr.clips = [{ id: 'c', name: 'c', start: 0, len: 32, offset: 0, patLen: 32, notes: [{ p: 60, s: 0, l: 4, v: 0.8 }, { p: 64, s: 0, l: 4, v: 0.8 }, { p: 67, s: 12, l: 8, v: 0.8 }] }];
    const x = scoreXml(p, [tr]);
    expect(x).toContain('<work-title>');
    expect(x).toContain('<part-name>Piano &amp; voix</part-name>');
    expect((x.match(/<measure /g) || []).length).toBe(2);                         // 4/4 puis 3/4 : la note finit pas 20, dans la 2e mesure (16-28)
    expect(x).toContain('<time><beats>3</beats><beat-type>4</beat-type></time>');
    expect((x.match(/<chord\/>/g) || []).length).toBe(1);                         // do et mi ensemble
    expect((x.match(/<tie type="start"\/>/g) || []).length).toBe(1);             // sol lié par-dessus la barre
    expect(x).toContain('<per-minute>100</per-minute>');
    expect(new DOMParser().parseFromString(x, 'application/xml').querySelector('parsererror')).toBeNull();
  });
});
