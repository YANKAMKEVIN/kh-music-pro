import { describe, expect, it } from 'vitest';
import { parseProject } from '../../src/persist';
import {
  addScene, blankProject, cloneClip, demoProject, duplicateScene, ensureSession, followDue, followPick, followTarget, moveSlot,
  newPatternClip, newTrack, pressAction, putInSlot, releaseStops, removeScene, sliceClip, slotToArrangement, SPARE_SCENES,
  writePerformance, type Clip, type Track,
} from '../../src/types';

const grid = (ids: (string | null)[]): Track => ({ ...newTrack('synth', 1), slots: ids.map(id => (id ? { id, name: id, start: 0, len: 16, offset: 0, patLen: 16, notes: [] } : null)) });

describe('vue Session : la grille', () => {
  it('est créée depuis l’arrangement (copies, une scène par rang, deux vides en plus)', () => {
    const p = demoProject(), sc = ensureSession(p), rows = Math.max(...p.tracks.map(t => t.clips.length)) + SPARE_SCENES;
    expect(sc.length).toBe(rows);
    for (const t of p.tracks) {
      expect(t.slots!.length).toBe(rows);
      const sorted = [...t.clips].sort((a, b) => a.start - b.start);
      sorted.forEach((c, i) => { expect(t.slots![i]!.name).toBe(c.name); expect(t.slots![i]!.id).not.toBe(c.id); expect(t.slots![i]!.start).toBe(0); });
    }
    // Une seconde fois : rien ne change ; une piste ajoutée reçoit des cases vides.
    const again = ensureSession(p); expect(again).toBe(sc);
    p.tracks.push(newTrack('synth', 9)); ensureSession(p);
    expect(p.tracks[p.tracks.length - 1].slots).toEqual(new Array(rows).fill(null));
  });
  it('scènes : ajouter, dupliquer avec ses clips, retirer (jamais la dernière)', () => {
    const p = blankProject(); ensureSession(p); const n = p.scenes!.length;
    expect(addScene(p, 0)).toBe(0); expect(p.scenes!.length).toBe(n + 1);
    p.tracks[0].slots![1] = newPatternClip(p.tracks[0].type, 0, 'A');
    const j = duplicateScene(p, 1); expect(j).toBe(2);
    expect(p.tracks[0].slots![2]!.name).toBe('A'); expect(p.tracks[0].slots![2]!.id).not.toBe(p.tracks[0].slots![1]!.id);
    expect(removeScene(p, 2)).toBe(true);
    while (p.scenes!.length > 1) removeScene(p, 0);
    expect(removeScene(p, 0)).toBe(false);
    expect(p.tracks.every(t => t.slots!.length === 1)).toBe(true);
  });
  it('déplacer, copier, refuser entre genres ; copier dans une case et vers l’arrangement', () => {
    const p = blankProject(); p.tracks = [grid(['a', null, 'b']), grid([null, null, null]), { ...newTrack('drums', 1), slots: [null, null, null] }];
    p.scenes = [{ id: '1', name: '' }, { id: '2', name: '' }, { id: '3', name: '' }];
    const [t0, t1, d] = p.tracks;
    expect(moveSlot(p, t0, 0, t0, 1)).toBe(true); expect(t0.slots!.map(c => c?.id ?? null)).toEqual([null, 'a', 'b']);
    expect(moveSlot(p, t0, 1, t1, 0, true)).toBe(true); expect(t1.slots![0]!.name).toBe('a'); expect(t1.slots![0]!.id).not.toBe('a');
    expect(moveSlot(p, t0, 1, d, 0)).toBe(false); expect(moveSlot(p, t0, 0, t1, 1)).toBe(false);
    // Plus de case vide : une scène est ajoutée.
    expect(putInSlot(p, t0, t0.slots![1]!)).toBe(0); expect(putInSlot(p, t0, t0.slots![1]!)).toBe(3); expect(p.scenes!.length).toBe(4);
    const c = slotToArrangement(t0, 1, 48)!; expect(c.start).toBe(48); expect(t0.clips).toContain(c); expect(slotToArrangement(t0, 3 + 10, 0)).toBeNull();
  });
});

describe('vue Session : lancement et enchaînements', () => {
  const t = grid(['a', null, 'b', 'c']);
  it('cibles des enchaînements automatiques', () => {
    expect(followTarget(t, 0, 'next', 0)).toBe(2); expect(followTarget(t, 3, 'next', 0)).toBe(0);
    expect(followTarget(t, 2, 'prev', 0)).toBe(0); expect(followTarget(t, 0, 'prev', 0)).toBe(3);
    expect(followTarget(t, 2, 'first', 0)).toBe(0); expect(followTarget(t, 0, 'last', 0)).toBe(3);
    expect(followTarget(t, 2, 'again', 0)).toBe(2); expect(followTarget(t, 2, 'stop', 0)).toBeNull(); expect(followTarget(t, 2, 'none', 0)).toBe('keep');
    expect(followTarget(t, 0, 'any', 0)).toBe(0); expect(followTarget(t, 0, 'any', 0.999)).toBe(3);
    for (const r of [0, 0.4, 0.99]) expect(followTarget(t, 2, 'other', r)).not.toBe(2);
    expect(followTarget(grid(['a']), 0, 'other', 0.5)).toBe(0);
    expect(followTarget(grid([null]), 0, 'next', 0)).toBeNull();
  });
  it('probabilité : la première action sous la chance, la seconde au-delà', () => {
    expect(followPick({ follow: 'next', follow2: 'stop', chance: 0.25 }, 0.1)).toBe('next');
    expect(followPick({ follow: 'next', follow2: 'stop', chance: 0.25 }, 0.5)).toBe('stop');
    expect(followPick({ follow: 'next' }, 0.999)).toBe('next');
    expect(followPick({}, 0)).toBe('none');
  });
  it('échéance : après `bars` mesures, ou la longueur du clip', () => {
    const c: Clip = { id: 'x', name: '', start: 0, len: 32, offset: 0, launch: { follow: 'next' } };
    expect(followDue(c, 0, 16, 16)).toBe(false); expect(followDue(c, 0, 32, 16)).toBe(true); expect(followDue(c, 0, 0, 16)).toBe(false);
    c.launch!.bars = 1; expect(followDue(c, 8, 24, 16)).toBe(true); expect(followDue(c, 8, 16, 16)).toBe(false);
    delete c.launch; expect(followDue(c, 0, 32, 16)).toBe(false);
  });
  it('modes : bascule arrête un clip qui joue ; tenir et répéter s’arrêtent au relâchement', () => {
    expect(pressAction(undefined, true)).toBe('launch'); expect(pressAction({ mode: 'toggle' }, true)).toBe('stop'); expect(pressAction({ mode: 'toggle' }, false)).toBe('launch');
    expect(pressAction({ mode: 'gate' }, true)).toBe('launch');
    expect(releaseStops({ mode: 'gate' })).toBe(true); expect(releaseStops({ mode: 'repeat' })).toBe(true); expect(releaseStops({ mode: 'toggle' })).toBe(false); expect(releaseStops(undefined)).toBe(false);
  });
});

describe('vue Session : performance écrite dans l’arrangement', () => {
  it('motif : un morceau par tour de boucle, décalé là où en était la boucle ; la plage est écrasée', () => {
    const p = blankProject(), t = { ...newTrack('synth', 1) }; p.tracks = [t];
    const loop: Clip = { id: 'L', name: 'L', start: 0, len: 32, offset: 0, patLen: 32, notes: [{ p: 60, s: 0, l: 1, v: 1 }] };
    t.slots = [loop]; t.clips = [{ ...cloneClip(loop, 0), id: 'old', len: 192 }];
    writePerformance(p, [{ trackId: t.id, clipId: 'L', from: 8, to: 72, since: 0 }], 64, 0, 80);
    const got = t.clips.map(c => [c.start, c.len, c.offset]);
    // Avant 64 : l'ancien clip raccourci ; puis 8 → 32 (décalé de 8), 32 → 64, 64 → 72 ; l'ancien clip reprend à 144.
    expect(got).toEqual([[0, 64, 0], [72, 24, 8], [96, 32, 0], [128, 8, 0], [144, 48, 16]]);
    expect(t.clips.every(c => !c.launch)).toBe(true);
  });
  it('audio : le son avance en secondes, prises et fondus suivent', () => {
    const p = blankProject(); p.bpm = 120; const t = newTrack('audio', 1); p.tracks = [t];
    const a: Clip = { id: 'A', name: 'A', start: 0, len: 16, offset: 0.5, bufferId: 'b', gain: 1, takes: [0.5, 3], fadeIn: 1, fadeOut: 2 };
    const s = sliceClip(p, t, a, 4, 8);
    expect(s.offset).toBeCloseTo(0.5 + 4 * 0.125); expect(s.takes![1]).toBeCloseTo(3.5); expect(s.fadeIn).toBe(0); expect(s.fadeOut).toBe(0);
    const e = sliceClip(p, t, a, 8, 8); expect(e.fadeOut).toBe(2);
    const w = sliceClip(p, t, { ...a, warp: true, srcBpm: 60 }, 4, 4); expect(w.offset).toBeCloseTo(0.5 + 4 * 0.25);
  });
});

describe('vue Session : fichier', () => {
  it('grille et scènes relues ; éléments abîmés écartés', () => {
    const p = demoProject(); ensureSession(p);
    p.scenes![0].bpm = 128; p.tracks[1].slots![0]!.launch = { mode: 'gate', follow: 'next' };
    const raw = JSON.parse(JSON.stringify(p));
    raw.tracks[1].slots[1] = { bad: true }; raw.tracks[2].slots = 'x'; raw.scenes[1].bpm = 1000; raw.scenes[1].sig = 40; raw.tracks[1].slots[0].launch.mode = 'gate';
    const q = parseProject(JSON.stringify(raw));
    expect(q.scenes![0].bpm).toBe(128); expect(q.scenes![1].bpm).toBeUndefined(); expect(q.scenes![1].sig).toBeUndefined();
    expect(q.tracks[1].slots![0]!.launch!.mode).toBe('gate'); expect(q.tracks[1].slots![1]).toBeNull(); expect(q.tracks[2].slots).toBeUndefined();
    const bad = JSON.parse(JSON.stringify(p)); bad.scenes = [{ nope: 1 }];
    expect(parseProject(JSON.stringify(bad)).scenes).toBeUndefined();
  });
});
