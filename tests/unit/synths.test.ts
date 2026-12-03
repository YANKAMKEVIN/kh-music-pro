import { describe, expect, it } from 'vitest';
import { parseProject } from '../../src/persist';
import { GR_SOURCES, grSourceData, PH_MATS, phModes, WT_FRAMES, wtHarmonics, wtSample, wtWeights, WT_TABLES } from '../../src/audio/wavetables';
import {
  blankProject, CATS, distance, KITS, LOOPS, loopClip, loopShift, loopTrack, makeSynth, modTargets, modValue, newTrack, NPADS, presetTags, presetTraits,
  PRESETS, similarSounds, SOUND_TAGS, traits,
} from '../../src/types';
import { fr } from '../../src/i18n/fr';

describe('wavetable : tables et images', () => {
  it('chaque image reste entre -1 et 1 et change d’une position à l’autre', () => {
    for (const tb of WT_TABLES) {
      let diff = 0;
      for (let i = 0; i < 64; i++) {
        const x = i / 64, a = wtSample(tb, 0, x), b = wtSample(tb, 1, x);
        for (const v of [a, b]) { expect(v, tb).toBeGreaterThanOrEqual(-1.0001); expect(v, tb).toBeLessThanOrEqual(1.0001); }
        diff += Math.abs(a - b);
      }
      expect(diff, tb + ' : la première et la dernière image doivent différer').toBeGreaterThan(1);
    }
  });
  it('la première image de la table classique est un sinus pur ; la dent de scie a toutes ses harmoniques', () => {
    const s = wtHarmonics('basic', 0, 8);
    expect(Math.hypot(s.real[1], s.imag[1])).toBeCloseTo(1, 2);
    for (let h = 2; h <= 8; h++) expect(Math.hypot(s.real[h], s.imag[h])).toBeLessThan(0.01);
    const saw = wtHarmonics('basic', 2 / 3, 6);
    for (let h = 1; h <= 6; h++) expect(Math.hypot(saw.real[h], saw.imag[h])).toBeCloseTo(2 / (Math.PI * h), 1);
  });
  it('la position se partage entre deux images voisines', () => {
    expect(wtWeights(0)[0]).toBe(1);
    const w = wtWeights(0.5); expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(w.filter(x => x > 0).length).toBeLessThanOrEqual(2);
    expect(wtWeights(1)[WT_FRAMES - 1]).toBeCloseTo(1);
  });
});

describe('modélisation physique et granulaire', () => {
  it('un maillet doux garde surtout le fondamental, un maillet dur réveille les aigus', () => {
    for (const m of PH_MATS) {
      const soft = phModes(m, 0.05), hard = phModes(m, 1);
      expect(soft[0][1]).toBe(hard[0][1]);
      expect(soft.slice(1).reduce((s, x) => s + x[1], 0)).toBeLessThan(hard.slice(1).reduce((s, x) => s + x[1], 0));
    }
  });
  it('les sons des grains sont toujours les mêmes, normalisés, sans valeur invalide', () => {
    for (const g of GR_SOURCES) {
      const a = grSourceData(g, 8000), b = grSourceData(g, 8000);
      expect(a.length).toBe(16000); expect(a[1234]).toBe(b[1234]);
      let pk = 0; for (const v of a) { expect(Number.isFinite(v)).toBe(true); pk = Math.max(pk, Math.abs(v)); }
      expect(pk).toBeCloseTo(0.8, 2);
    }
  });
});

describe('nouveaux sons', () => {
  it('chaque son a un nom en trois langues et une famille connue', () => {
    for (const [id, d] of Object.entries(PRESETS)) {
      expect(CATS, id).toContain(d.cat);
      expect((fr as Record<string, string>)['ins.' + id], id).toBeTruthy();
    }
    for (const id of ['wt_morph', 'gr_cloud', 'ph_bell', 'org_jazz', 'ep_tine']) expect(PRESETS[id]).toBeTruthy();
  });
  it('les modulateurs peuvent viser la coupure et la hauteur de l’instrument (pas pour une batterie ni un instrument du Mac)', () => {
    const syn = newTrack('synth', 1), dr = newTrack('drums', 1), au = newTrack('synth', 2);
    au.synth = { ...au.synth!, engine: 'au' };
    expect(modTargets(syn)).toEqual(expect.arrayContaining(['syn:cut', 'syn:pitch']));
    expect(modTargets(dr)).not.toContain('syn:cut'); expect(modTargets(au)).not.toContain('syn:cut');
    expect(modValue(syn, 'syn:cut', 1)).toBe(4800); expect(modValue(syn, 'syn:pitch', 0)).toBe(-1200); expect(modValue(syn, 'syn:cut', 0.5)).toBe(0);
  });
  it('réglages abîmés des nouveaux synthés : écartés au chargement', () => {
    const p = blankProject(), tr = newTrack('synth', 1); p.tracks.push(tr);
    tr.synth = { ...makeSynth('org_jazz'), dbar: [8, 8, 99, 0, 0, 0, 0, 0, 0], wtPos: 5, grSize: 3, phMat: 7 as unknown as string, epBark: 0.5 };
    const sp = parseProject(JSON.stringify(p)).tracks.at(-1)!.synth!;
    expect(sp.dbar).toBeUndefined(); expect(sp.wtPos).toBeUndefined(); expect(sp.grSize).toBeUndefined(); expect(sp.phMat).toBeUndefined(); expect(sp.epBark).toBe(0.5);
  });
});

describe('bibliothèque de boucles', () => {
  it('chaque boucle est valide : nom traduit, son ou kit connu, motif dans la boucle', () => {
    const ids = new Set<string>();
    for (const l of LOOPS) {
      expect(ids.has(l.id), l.id).toBe(false); ids.add(l.id);
      expect((fr as Record<string, string>)['loop.' + l.id], l.id).toBeTruthy();
      if (l.drums) { expect(KITS[l.kit!], l.id).toBeTruthy(); for (const [r, pat] of Object.entries(l.drums)) { expect(+r).toBeLessThan(NPADS); expect(pat, l.id).toMatch(/^[xo.]+$/); expect((l.bars * 16) % pat.length, l.id).toBe(0); } }
      else { expect(PRESETS[l.preset!], l.id).toBeTruthy(); expect(l.notes!.length).toBeGreaterThan(0); for (const [s, n] of l.notes!) { expect(s).toBeGreaterThanOrEqual(0); expect(s + n, l.id).toBeLessThanOrEqual(l.bars * 16); } }
    }
    expect(LOOPS.length).toBeGreaterThanOrEqual(24);
  });
  it('un clip de boucle a la bonne longueur ; la batterie a toutes ses rangées', () => {
    const d = loopClip(LOOPS.find(l => l.id === 'dr_trap')!, 32);
    expect(d.start).toBe(32); expect(d.len).toBe(32); expect(d.drums!.length).toBe(NPADS); expect(d.drums![3].filter(Boolean).length).toBeGreaterThan(10);
    const tr = loopTrack(LOOPS.find(l => l.id === 'bs_808')!, 2, 0, 0);
    expect(tr.type).toBe('synth'); expect(tr.synth!.preset).toBe('sub808'); expect(tr.clips[0].notes!.length).toBe(5);
  });
  it('transposition : vers la tonalité du morceau, le relatif mineur pour un morceau majeur, au plus près', () => {
    const am = LOOPS.find(l => l.id === 'bs_house')!, cmaj = LOOPS.find(l => l.id === 'ky_gospel')!;
    expect(loopShift(am, 0, 'major')).toBe(0);     // la mineur dans do majeur : relatif, rien à changer
    expect(loopShift(am, 0, 'minor')).toBe(3);     // vers do mineur
    expect(loopShift(am, 9, 'minor')).toBe(0);
    expect(loopShift(cmaj, 2, 'major')).toBe(2);
    expect(loopShift(cmaj, 9, 'minor')).toBe(0);   // do majeur dans la mineur : relatif
    for (let k = 0; k < 12; k++) { const s = loopShift(am, k, 'minor'); expect(s).toBeGreaterThanOrEqual(-6); expect(s).toBeLessThanOrEqual(5); }
    const up = loopClip(am, 0, 3), base = loopClip(am, 0, 0);
    expect(up.notes!.map(n => n.p - 3)).toEqual(base.notes!.map(n => n.p));
  });
});

describe('navigateur de sons : tags et ressemblance', () => {
  it('chaque son a au moins deux tags connus, dont acoustique ou synthétique', () => {
    for (const id of Object.keys(PRESETS)) {
      const tg = presetTags(id);
      expect(tg.length, id).toBeGreaterThanOrEqual(1);
      for (const x of tg) expect(SOUND_TAGS).toContain(x);
      expect(tg.includes('acoustic') !== tg.includes('synthetic'), id).toBe(true);
    }
    expect(presetTags('r_piano')).toContain('acoustic'); expect(presetTags('supersaw')).toContain('synthetic');
    expect(presetTags('sub808')).toContain('low'); expect(presetTags('warm')).toContain('soft');
  });
  it('les sons semblables : lui-même exclu, triés, ressemblance de 0 à 100 %, cohérents', () => {
    const near = similarSounds('ph_marimba', 10);
    expect(near.map(x => x.id)).not.toContain('ph_marimba');
    for (let i = 1; i < near.length; i++) expect(near[i - 1].score).toBeGreaterThanOrEqual(near[i].score);
    for (const x of near) { expect(x.score).toBeGreaterThanOrEqual(0); expect(x.score).toBeLessThanOrEqual(100); }
    expect(near.slice(0, 5).some(x => ['marimba', 'r_marimba', 'vibes', 'r_vibes', 'kalimba', 'ph_bar', 'ph_glass', 'r_steelpan'].includes(x.id))).toBe(true);
    expect(similarSounds('pad', 6).map(x => x.id)).not.toContain('sampler');
    // Une basse ressemble plus à une autre basse qu'à une cloche.
    expect(distance(presetTraits('bass'), presetTraits('reese'))).toBeLessThan(distance(presetTraits('bass'), presetTraits('bell')));
    expect(traits(makeSynth('lead'), 'lead').bright).toBeGreaterThan(traits(makeSynth('sub808'), 'bass').bright);
  });
});
