// V28 — MIDI créatif : grooves, outils MIDI (strum, rythme euclidien, variation, hasard), capture après coup, relecture.
import { describe, expect, it } from 'vitest';
import { GROOVES, clipGroove, commitGroove, commitGrooveDrums, grooveAt, grooveById, grooveFromHits, hitsOfDrums } from '../../src/model/groove';
import { chords, euclid, randomize, rhythm, stepInScale, strum, vary } from '../../src/model/miditools';
import { CAPTURE, CaptureLog, phraseNotes } from '../../src/model/capture';
import { parseProject } from '../../src/persist';
import { blankProject, newPatternClip, type Note } from '../../src/types';

const notes = (...a: [number, number, number?, number?][]): Note[] => a.map(([p, s, l = 1, v = 0.8]) => ({ p, s, l, v }));

describe('grooves', () => {
  it('neuf grooves fournis, chacun de 16 doubles-croches', () => {
    expect(GROOVES.map(g => g.id)).toEqual(['sw54', 'sw58', 'sw62', 'sw66', 'sw8', 'shuffle', 'laid', 'push', 'boombap']);
    for (const g of GROOVES) expect(g.pts).toHaveLength(16);
  });
  it('swing de 66 % : la seconde double-croche tombe au tiers de croche (retard d\'un tiers de pas)', () => {
    const g = grooveById(blankProject(), 'sw66')!;
    expect(grooveAt(g, 0, 1).dt).toBe(0);
    expect(grooveAt(g, 1, 1).dt).toBeCloseTo(0.32, 2);
    expect(grooveAt(g, 1, 0.5).dt).toBeCloseTo(0.16, 2);   // dosage à 50 %
    expect(grooveAt(g, 1, 1).vm).toBeLessThan(1);           // et un peu plus douce
  });
  it('une note entre deux doubles-croches (triolet, placement libre) n\'est pas touchée', () => {
    const g = grooveById(blankProject(), 'sw66')!;
    expect(grooveAt(g, 1.5, 1)).toEqual({ dt: 0, vm: 1 });
    expect(grooveAt(g, 1 / 3, 1)).toEqual({ dt: 0, vm: 1 });
  });
  it('shuffle : la 2e croche de chaque temps est retardée, les doubles-croches paires non', () => {
    const g = grooveById(blankProject(), 'shuffle')!;
    expect(grooveAt(g, 2, 1).dt).toBeGreaterThan(0.5);
    expect(grooveAt(g, 6, 1).dt).toBeGreaterThan(0.5);
    expect(grooveAt(g, 4, 1).dt).toBe(0);
  });
  it('« en avant » anticipe les contretemps, « en arrière » les retarde', () => {
    const P = blankProject();
    expect(grooveAt(grooveById(P, 'push')!, 2, 1).dt).toBeLessThan(0);
    expect(grooveAt(grooveById(P, 'laid')!, 1, 1).dt).toBeGreaterThan(0);
  });
  it('le groove boucle tous les 16 pas (mesure 2 = mesure 1)', () => {
    const g = grooveById(blankProject(), 'boombap')!;
    expect(grooveAt(g, 17, 1)).toEqual(grooveAt(g, 1, 1));
  });
  it('clip sans groove, dosage nul ou groove disparu : rien', () => {
    const P = blankProject(), c = newPatternClip('synth', 0, 'C');
    expect(clipGroove(P, c)).toBeNull();
    c.groove = { id: 'sw58', amt: 0 }; expect(clipGroove(P, c)).toBeNull();
    c.groove = { id: 'zz', amt: 1 }; expect(clipGroove(P, c)).toBeNull();
    c.groove = { id: 'sw58', amt: 0.7 }; expect(clipGroove(P, c)?.amt).toBe(0.7);
  });
  it('appliquer pour de bon déplace les notes paires et garde le reste dans le motif', () => {
    const g = grooveById(blankProject(), 'sw66')!, n = notes([60, 0], [62, 1], [64, 15, 1]);
    commitGroove(n, g, 1, 16);
    expect(n[0].s).toBe(0);
    expect(n[1].s).toBeCloseTo(1.32, 2);
    expect(n[2].s + n[2].l).toBeLessThanOrEqual(16);
    expect(n[1].v).toBeLessThan(0.8);
  });
  it('batterie : seule la force suit le groove', () => {
    const c = newPatternClip('drums', 0, 'C'), g = grooveById(blankProject(), 'boombap')!;
    c.drums![0][0] = 1; c.drums![0][1] = 1;
    commitGrooveDrums(c, g, 1);
    expect(c.drums![0][0]).toBe(1); expect(c.drums![0][1]).toBe(0.6);
  });
  it('groove tiré d\'un jeu : retard et accent moyens par double-croche', () => {
    const hits = [{ s: 0, v: 1 }, { s: 2.2, v: 0.5 }, { s: 4, v: 1 }, { s: 6.2, v: 0.5 }, { s: 18.2, v: 0.5 }];
    const g = grooveFromHits(hits, 'Moi', 'g1')!;
    expect(g.pts[2].d).toBeCloseTo(0.2, 3);
    expect(g.pts[2].v).toBeLessThan(1);
    expect(g.pts[0]).toEqual({ d: 0, v: expect.any(Number) });
    expect(g.pts[0].v).toBeGreaterThan(1);
    expect(g.pts[5]).toEqual({ d: 0, v: 1 });   // jamais jouée
    expect(grooveFromHits([{ s: 0, v: 1 }], 'x', 'y')).toBeNull();
  });
  it('coups d\'une batterie : une case par instant, la plus forte', () => {
    const c = newPatternClip('drums', 0, 'C');
    c.drums![0][0] = 0.5; c.drums![1][0] = 1; c.drums![2][3] = 0.7;
    expect(hitsOfDrums(c)).toEqual([{ s: 0, v: 1 }, { s: 3, v: 0.7 }]);
  });
});

describe('outils MIDI', () => {
  it('accords : notes qui commencent ensemble', () => {
    expect(chords(notes([64, 0], [60, 0], [67, 0], [62, 4])).map(c => c.map(n => n.p))).toEqual([[60, 64, 67], [62]]);
  });
  it('strum vers le haut : les notes partent l\'une après l\'autre, la fin de l\'accord reste', () => {
    const n = notes([60, 0, 4], [64, 0, 4], [67, 0, 4]);
    strum(n, 0.5, 'up');
    expect(n.map(x => x.s)).toEqual([0, 0.5, 1]);
    expect(n.every(x => x.s + x.l === 4)).toBe(true);
  });
  it('strum vers le bas : la note la plus haute part la première', () => {
    const n = notes([60, 0, 4], [64, 0, 4], [67, 0, 4]);
    strum(n, 0.25, 'down');
    expect(n.find(x => x.p === 67)!.s).toBe(0);
    expect(n.find(x => x.p === 60)!.s).toBe(0.5);
  });
  it('rythme euclidien : 3 sur 8 = tresillo, 5 sur 8 = cinquillo, rotation', () => {
    expect(euclid(3, 8).map(Number).join('')).toBe('10010010');
    expect(euclid(5, 8).filter(Boolean)).toHaveLength(5);
    expect(euclid(3, 8, 1).map(Number).join('')).toBe('01001001');
    expect(euclid(0, 8).some(Boolean)).toBe(false);
    expect(euclid(12, 8).every(Boolean)).toBe(true);
  });
  it('rythme sur un accord tenu : chaque coup rejoue toutes les notes de l\'accord', () => {
    const out = rhythm(notes([60, 0, 16], [64, 0, 16]), 16, { k: 3, n: 8, div: 2 });
    // 3 coups sur 8 croches = 3 coups par mesure de 16 pas, 2 notes chacun.
    expect(out).toHaveLength(6);
    expect([...new Set(out.map(n => n.s))]).toEqual([0, 6, 12]);
    expect(out.every(n => n.l <= 2)).toBe(true);
  });
  it('rythme : rien ne sonne là où aucune note n\'est tenue', () => {
    expect(rhythm(notes([60, 8, 8]), 16, { k: 8, n: 8, div: 2 }).map(n => n.s)).toEqual([8, 10, 12, 14]);
  });
  it('variation : même graine = même résultat, première note de chaque mesure intacte, dans la gamme', () => {
    const P = blankProject(); P.key = 0; P.scale = 'major';
    const base = () => notes([60, 0], [62, 2], [64, 4], [65, 6], [67, 8], [69, 10], [71, 12], [72, 16], [74, 18]);
    const a = base(), b = base();
    vary(a, 1, 7, P); vary(b, 1, 7, P);
    expect(a).toEqual(b);
    expect(a[0].p).toBe(60); expect(a[7].p).toBe(72);
    expect(a.some((n, i) => n.p !== base()[i].p || n.v !== base()[i].v)).toBe(true);
    const major = [0, 2, 4, 5, 7, 9, 11];
    expect(a.every(n => major.includes(((n.p % 12) + 12) % 12))).toBe(true);
  });
  it('variation à 0 : rien ne change', () => {
    const P = blankProject(), a = notes([60, 0], [62, 2], [64, 4]);
    vary(a, 0, 3, P);
    expect(a).toEqual(notes([60, 0], [62, 2], [64, 4]));
  });
  it('hasard : chaque réglage borné, notes restent dans le motif et dans la gamme', () => {
    const P = blankProject(); P.key = 0; P.scale = 'minor';
    const a = notes(...Array.from({ length: 30 }, (_, i) => [60, i * 0.5, 0.5] as [number, number, number]));
    randomize(a, { pitch: 1, vel: 1, time: 1 }, 11, P, 16);
    expect(a.every(n => n.p >= 48 && n.p <= 72)).toBe(true);
    expect(a.every(n => n.v >= 0.05 && n.v <= 1)).toBe(true);
    expect(a.every(n => n.s >= 0 && n.s + n.l <= 16 + 1e-9)).toBe(true);
    const minor = [0, 2, 3, 5, 7, 8, 10];
    expect(a.every(n => minor.includes(n.p % 12))).toBe(true);
    expect(new Set(a.map(n => n.p)).size).toBeGreaterThan(2);
  });
  it('hasard : réglages à zéro, rien ne bouge', () => {
    const P = blankProject(), a = notes([60, 0], [64, 1]);
    randomize(a, { pitch: 0, vel: 0, time: 0 }, 5, P, 16);
    expect(a).toEqual(notes([60, 0], [64, 1]));
  });
  it('degré suivant dans la gamme (demi-ton sans gamme)', () => {
    const P = blankProject(); P.key = 0; P.scale = 'major';
    expect(stepInScale(P, 64, 1)).toBe(65);
    expect(stepInScale(P, 65, 1)).toBe(67);
    expect(stepInScale(P, 60, -1)).toBe(59);
    P.scale = 'off';
    expect(stepInScale(P, 60, 1)).toBe(61);
  });
});

describe('capture après coup', () => {
  it('garde la dernière phrase : ce qui suit un silence de plus de 3 s', () => {
    const log = new CaptureLog();
    log.on('t', false, 60, 0.8, 0, null); log.off('t', 60, 0.5, null);
    log.on('t', false, 62, 0.8, 10, null); log.off('t', 62, 10.5, null);
    log.on('t', false, 64, 0.8, 11, null); log.off('t', 64, 11.5, null);
    expect(log.phrase(12).map(e => e.p)).toEqual([62, 64]);
  });
  it('la phrase est celle de la dernière piste jouée', () => {
    const log = new CaptureLog();
    log.on('a', false, 60, 0.8, 0, null); log.off('a', 60, 0.5, null);
    log.on('b', false, 40, 0.8, 1, null); log.off('b', 40, 1.5, null);
    expect(log.phrase(2).map(e => e.track)).toEqual(['b']);
  });
  it('une note encore tenue est fermée à l\'instant de la capture', () => {
    const log = new CaptureLog();
    log.on('t', false, 60, 0.8, 1, null);
    expect(log.phrase(3)[0].t1).toBe(3);
  });
  it('jouée à l\'arrêt : placée à la tête de lecture, au tempo', () => {
    const log = new CaptureLog();
    log.on('t', false, 60, 0.8, 5, null); log.off('t', 60, 5.5, null);   // 120 BPM : une double-croche = 0,125 s
    log.on('t', false, 64, 0.6, 6, null); log.off('t', 64, 6.25, null);
    const { notes: n, from, to } = phraseNotes(log.phrase(7), 32, 120);
    expect(n).toEqual([{ p: 60, s: 32, l: 4, v: 0.8 }, { p: 64, s: 40, l: 2, v: 0.6 }]);
    expect(from).toBe(32); expect(to).toBe(42);
  });
  it('jouée pendant la lecture : chaque note garde sa place dans le morceau', () => {
    const log = new CaptureLog();
    log.on('t', false, 60, 0.8, 5, 17.1); log.off('t', 60, 5.5, 19);
    const { notes: n } = phraseNotes(log.phrase(6), 0, 120);
    expect(n[0].s).toBeCloseTo(17.1); expect(n[0].l).toBeCloseTo(1.9);
  });
  it('mémoire bornée (2 minutes, 2000 coups)', () => {
    const log = new CaptureLog();
    for (let i = 0; i < CAPTURE.max + 50; i++) log.on('t', true, 0, 1, i * 0.01, null);
    expect(log.ev.length).toBeLessThanOrEqual(CAPTURE.max);
    log.on('t', true, 0, 1, 1000, null);
    expect(log.ev).toHaveLength(1);
  });
});

describe('relecture des réglages V28', () => {
  it('groove, entrée MIDI, expression des notes et grooves du projet survivent à l\'aller-retour', () => {
    const p = blankProject(), tr = p.tracks.find(t => t.type === 'synth')!, c = newPatternClip('synth', 0, 'C');
    c.notes = [{ p: 60, s: 0, l: 4, v: 0.8, x: { pb: [{ s: 0, v: 0 }, { s: 2, v: 1 }] } }];
    c.groove = { id: 'sw58', amt: 0.6 }; tr.clips.push(c);
    tr.midiIn = { ch: 2, lo: 0, hi: 59, arm: true };
    p.grooves = [{ id: 'g1', name: 'Moi', pts: Array.from({ length: 16 }, () => ({ d: 0.1, v: 1 })) }];
    const q = parseProject(JSON.stringify(p));
    const tq = q.tracks.find(t => t.id === tr.id)!;
    expect(tq.midiIn).toEqual(tr.midiIn);
    expect(tq.clips[0].groove).toEqual(c.groove);
    expect(tq.clips[0].notes![0].x).toEqual(c.notes[0].x);
    expect(q.grooves).toEqual(p.grooves);
  });
  it('réglages abîmés : retirés sans casser le projet', () => {
    const p = blankProject(), tr = p.tracks.find(t => t.type === 'synth')!, c = newPatternClip('synth', 0, 'C');
    (c as never as { groove: unknown }).groove = { id: 'sw58', amt: 9 }; tr.clips.push(c);
    (tr as never as { midiIn: unknown }).midiIn = { ch: 3, lo: 80, hi: 20, arm: true };
    const q = parseProject(JSON.stringify(p)), tq = q.tracks.find(t => t.id === tr.id)!;
    expect(tq.clips[0].groove).toBeUndefined();
    expect(tq.midiIn).toBeUndefined();
  });
});
