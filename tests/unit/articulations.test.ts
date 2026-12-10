// V39 — Articulations au choix sur une même piste d'orchestre (tenu, staccato, pizzicato, trémolo, sourdine).
import { describe, expect, it } from 'vitest';
import { ART_FAMILIES, KS_LOW, artBanks, artIndex, artKind, artSynth, artsOf, keyswitch, setArt } from '../../src/model/articulations';
import { CaptureLog, phraseNotes } from '../../src/model/capture';
import { EXPRESSIVE } from '../../src/audio/expressive-manifest';
import { usedBanks } from '../../src/audio/banks';
import { PRESETS, blankProject, makeSynth, type Note, type Track } from '../../src/types';

const orch = (preset: string, notes: Note[] = [], art?: number): Track => {
  const p = blankProject(), tr = p.tracks.find(t => t.type === 'synth')!;
  tr.synth = makeSynth(preset); tr.clips = [{ id: 'c', name: 'c', start: 0, len: 16, offset: 0, patLen: 16, notes }];
  if (art) tr.art = art; return tr;
};

describe('familles d’articulations', () => {
  it('chaque famille commence par son propre instrument et ne cite que des sons enregistrés existants', () => {
    for (const [base, fam] of Object.entries(ART_FAMILIES)) {
      expect(fam[0]).toBe(base);
      expect(new Set(fam).size).toBe(fam.length);
      for (const id of fam) {
        expect(PRESETS[id], id).toBeTruthy();
        expect(EXPRESSIVE[PRESETS[id].p.bank!], id).toBeTruthy();
      }
    }
  });
  it('les cordes ont tenu, staccato, pizzicato et trémolo ; la trompette a sa sourdine', () => {
    expect(artsOf(makeSynth('r_ostrings')).map(artKind)).toEqual(['sus', 'stac', 'pizz', 'trem']);
    expect(artsOf(makeSynth('r_otrumpet')).map(artKind)).toEqual(['sus', 'stac', 'mute']);
    expect(artsOf(makeSynth('r_obass')).map(artKind)).toEqual(['sus', 'pizz']);
    expect(artsOf(makeSynth('r_oflute')).map(artKind)).toEqual(['sus', 'stac']);
  });
  it('un instrument sans famille (piano, synthé) n’a pas d’articulations', () => {
    expect(artsOf(makeSynth('r_piano'))).toEqual([]);
    expect(artsOf(makeSynth('lead'))).toEqual([]);
    expect(artsOf(undefined)).toEqual([]);
  });
  it('un indice hors famille revient au son de la piste', () => {
    const sp = makeSynth('r_oflute');
    expect(artIndex(sp, 1)).toBe(1);
    expect(artIndex(sp, 3)).toBe(0);
    expect(artIndex(sp, -1)).toBe(0);
    expect(artIndex(makeSynth('r_piano'), 1)).toBe(0);
  });
});

describe('réglages joués', () => {
  it('le pizzicato prend la banque et l’enveloppe du pizzicato, mais garde volume, filtre et octave de la piste', () => {
    const sp = { ...makeSynth('r_ostrings'), cutoff: 5000, octave: -1, touch: 0.4 };
    const z = artSynth(sp, 2);
    expect(z.bank).toBe('opizz');
    expect(z.r).toBe(PRESETS.r_opizz.p.r);
    expect(z.a).toBe(PRESETS.r_opizz.p.a);
    expect([z.cutoff, z.octave, z.touch, z.preset]).toEqual([5000, -1, 0.4, 'r_ostrings']);
    expect(sp.bank).toBe('ostrings');
  });
  it('sans articulation (ou une articulation inconnue), les réglages de la piste tels quels', () => {
    const sp = makeSynth('r_ostrings');
    expect(artSynth(sp)).toBe(sp);
    expect(artSynth(sp, 0)).toBe(sp);
    expect(artSynth(sp, 9)).toBe(sp);
    const piano = makeSynth('r_piano');
    expect(artSynth(piano, 1)).toBe(piano);
  });
  it('le staccato des cuivres est plus court que le tenu (fin de note)', () => {
    const sp = makeSynth('r_otrombone');
    expect(artSynth(sp, 1).r).toBeLessThan(sp.r);
  });
});

describe('interrupteurs au clavier', () => {
  it('do 0, do♯ 0, ré 0, ré♯ 0 choisissent les quatre articulations des cordes', () => {
    const sp = makeSynth('r_ostrings');
    expect([KS_LOW, KS_LOW + 1, KS_LOW + 2, KS_LOW + 3].map(m => keyswitch(sp, m))).toEqual([0, 1, 2, 3]);
    expect(keyswitch(sp, KS_LOW + 4)).toBe(-1);
    expect(keyswitch(sp, KS_LOW - 1)).toBe(-1);
    expect(keyswitch(sp, 60)).toBe(-1);
  });
  it('les touches d’interrupteur sont sous toutes les notes enregistrées de la famille', () => {
    for (const fam of Object.values(ART_FAMILIES)) for (const id of fam) {
      const lowest = Math.min(...EXPRESSIVE[PRESETS[id].p.bank!].samples.map(s => s.lo ?? s.key));
      expect(KS_LOW + fam.length - 1, id).toBeLessThan(Math.max(lowest, 24));
    }
  });
  it('un piano garde toutes ses touches graves', () => {
    expect(keyswitch(makeSynth('r_piano'), KS_LOW)).toBe(-1);
  });
});

describe('notes et banques', () => {
  it('setArt écrit l’articulation, et l’efface pour le son de la piste', () => {
    const ns: Note[] = [{ p: 60, s: 0, l: 1, v: 0.8 }, { p: 62, s: 1, l: 1, v: 0.8 }];
    setArt(ns, 2); expect(ns.map(n => n.art)).toEqual([2, 2]);
    setArt(ns, 0); expect(ns.every(n => !('art' in n))).toBe(true);
  });
  it('les banques des articulations utilisées sont chargées avec le projet, pas les autres', () => {
    const tr = orch('r_ostrings', [{ p: 60, s: 0, l: 1, v: 0.8, art: 2 }]);
    expect(artBanks(tr)).toEqual(['opizz']);
    tr.art = 3; expect(artBanks(tr).sort()).toEqual(['opizz', 'otrem']);
    const p = blankProject(); p.tracks = [tr];
    expect(usedBanks(p).sort()).toEqual(['opizz', 'ostrings', 'otrem']);
  });
  it('une piste sans articulation ne charge que sa banque', () => {
    expect(artBanks(orch('r_ostrings', [{ p: 60, s: 0, l: 1, v: 0.8 }]))).toEqual([]);
    expect(artBanks(orch('r_piano', [{ p: 60, s: 0, l: 1, v: 0.8, art: 1 }]))).toEqual([]);
  });
  it('les clips de la vue Session comptent aussi', () => {
    const tr = orch('r_otrumpet'); tr.slots = [null, { id: 's', name: 's', start: 0, len: 16, offset: 0, patLen: 16, notes: [{ p: 60, s: 0, l: 1, v: 1, art: 2 }] }];
    expect(artBanks(tr)).toEqual(['otrumpetmute']);
  });
  it('la capture après coup garde l’articulation jouée', () => {
    const log = new CaptureLog();
    log.on('t', false, 60, 0.8, 1, null, 2); log.off('t', 60, 1.5, null);
    log.on('t', false, 62, 0.8, 2, null); log.off('t', 62, 2.5, null);
    const { notes } = phraseNotes(log.phrase(3), 0, 120);
    expect(notes.map(n => n.art)).toEqual([2, undefined]);
  });
});
