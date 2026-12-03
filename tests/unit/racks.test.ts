import { describe, expect, it } from 'vitest';
import { parseProject } from '../../src/persist';
import { detectSlices, equalSlices, wavePeaks } from '../../src/audio/slices';
import { samplerPlay } from '../../src/audio/voices';
import {
  applyMod, blankProject, chainStripId, cloneRack, envAt, lfoShape, macroTargets, macroValue, MACRO_KEYS, modTargets, modValue,
  newChain, newInsert, newMod, newRack, newTrack, noteAt, padIsDefault, padStripId, pruneMacros, pruneMods, RACK_PRESETS, rackChains, stripById,
  type SynthParams,
} from '../../src/types';

describe('racks : chaînes parallèles et macros', () => {
  it('un rack neuf a une chaîne vide et huit macros sans lien', () => {
    const r = newRack();
    expect(r.type).toBe('rack');
    expect(r.chains).toHaveLength(1);
    expect(r.chains![0].inserts).toEqual([]);
    expect(r.macros).toHaveLength(8);
    expect(MACRO_KEYS).toEqual(['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8']);
  });
  it('chaque préréglage d’usine a au moins deux chaînes et des macros reliées à de vrais réglages', () => {
    for (const [k, make] of Object.entries(RACK_PRESETS)) {
      const r = make(), ok = new Set(macroTargets(r).map(x => `${x.chain.id}|${x.ins.id}|${x.k}`));
      expect(r.chains!.length, k).toBeGreaterThanOrEqual(2);
      const maps = r.macros!.flatMap(m => m.maps);
      expect(maps.length, k).toBeGreaterThan(0);
      for (const m of maps) expect(ok.has(`${m.chain}|${m.ins}|${m.k}`), k).toBe(true);
    }
  });
  it('une macro mène le réglage entre ses bornes, même inversées', () => {
    const r = RACK_PRESETS.parallel(), m = r.macros![1].maps[0], ins = r.chains!.flatMap(c => c.inserts).find(i => i.id === m.ins)!;
    expect(macroValue(ins, m, 0)).toBeCloseTo(-10);
    expect(macroValue(ins, m, 1)).toBeCloseTo(-40);
    const mid = macroValue(ins, m, 0.5);
    expect(mid).toBeLessThan(-10); expect(mid).toBeGreaterThan(-40);
    expect(macroValue(ins, m, 5)).toBeCloseTo(-40);   // valeur bornée
  });
  it('rackChains applique les macros sans toucher au projet', () => {
    const r = RACK_PRESETS.parallel(), m = r.macros![0].maps[0], ins = r.chains!.flatMap(c => c.inserts).find(i => i.id === m.ins)!;
    const before = ins.p[m.k];
    const out = rackChains(r, { ...r.p, m1: 1 });
    const got = out.flatMap(c => c.inserts).find(i => i.id === m.ins)!;
    expect(got.p[m.k]).toBeCloseTo(6);
    expect(ins.p[m.k]).toBe(before);
    const plain = newRack(); expect(rackChains(plain)).toBe(plain.chains);
  });
  it('supprimer un effet retire les liens de macros qui le visaient', () => {
    const r = RACK_PRESETS.split();
    r.chains![1].inserts = [];
    pruneMacros(r);
    expect(r.macros![1].maps).toEqual([]);
    expect(r.macros![0].maps).toHaveLength(1);
  });
  it('une copie de rack a de nouveaux identifiants et garde ses liens', () => {
    const r = RACK_PRESETS.space(), c = cloneRack(r);
    expect(c.id).not.toBe(r.id);
    expect(c.chains![0].id).not.toBe(r.chains![0].id);
    const ok = new Set(macroTargets(c).map(x => `${x.chain.id}|${x.ins.id}|${x.k}`));
    for (const m of c.macros!.flatMap(x => x.maps)) expect(ok.has(`${m.chain}|${m.ins}|${m.k}`)).toBe(true);
  });
});

describe('tranches virtuelles : effets d’un pad, d’une chaîne de rack', () => {
  it('la chaîne d’un pad se crée à la demande et se range dans les réglages du pad', () => {
    const p = blankProject(), tr = newTrack('drums', 1); p.tracks.push(tr);
    const v = stripById(p, padStripId(tr.id, 2))!;
    expect(v).toBeTruthy();
    v.inserts.push(newInsert('drive'));
    expect(tr.padFx![2].inserts).toHaveLength(1);
    expect(stripById(p, padStripId('absent', 0))).toBeUndefined();
  });
  it('une chaîne d’un rack posé sur un pad se retrouve par son identifiant', () => {
    const p = blankProject(), tr = newTrack('drums', 1); p.tracks.push(tr);
    const pad = stripById(p, padStripId(tr.id, 0))!, r = newRack(); pad.inserts.push(r);
    const ch = r.chains![0], v = stripById(p, chainStripId(padStripId(tr.id, 0), r.id, ch.id))!;
    v.inserts.push(newInsert('filter'));
    expect(ch.inserts).toHaveLength(1);
  });
  it('un pad sans réglage particulier est reconnu, même avec une chaîne vide', () => {
    expect(padIsDefault({ vol: 1, tune: 0, pan: 0 })).toBe(true);
    expect(padIsDefault({ vol: 1, tune: 0, pan: 0, inserts: [] })).toBe(true);
    expect(padIsDefault({ vol: 1, tune: 0, pan: 0, choke: 1 })).toBe(false);
    expect(padIsDefault({ vol: 1, tune: 0, pan: 0, inserts: [newInsert('drive')] })).toBe(false);
  });
});

describe('modulateurs : LFO et enveloppes', () => {
  it('les formes d’onde restent entre -1 et 1 et le hasard est le même à chaque écoute', () => {
    for (const s of ['sine', 'tri', 'square', 'saw', 'rand'] as const) for (let i = 0; i < 40; i++) {
      const v = lfoShape(s, i * 0.137);
      expect(v).toBeGreaterThanOrEqual(-1); expect(v).toBeLessThanOrEqual(1);
    }
    expect(lfoShape('rand', 3.2)).toBe(lfoShape('rand', 3.7));
    expect(lfoShape('square', 0.1)).toBe(1); expect(lfoShape('square', 0.6)).toBe(-1);
  });
  it('l’enveloppe monte, redescend au maintien puis s’éteint au relâchement', () => {
    const m = { ...newMod('env', 'vol'), a: 0.1, d: 0.2, s: 0.5, r: 0.4 };
    expect(envAt(m, 0.05, 1)).toBeCloseTo(0.5);
    expect(envAt(m, 0.1, 1)).toBeCloseTo(1);
    expect(envAt(m, 0.6, 1)).toBeCloseTo(0.5);
    expect(envAt(m, 1.2, 1)).toBeCloseTo(0.25);
    expect(envAt(m, 2, 1)).toBe(0);
    expect(envAt(m, -1, 1)).toBe(0);
  });
  it('le volume modulé ne dépasse jamais la valeur réglée (tremolo)', () => {
    const m = { ...newMod('lfo', 'vol'), amt: 1 };
    for (const x of [-1, -0.3, 0, 0.5, 1]) expect(applyMod('vol', 0.8, [{ m, x }])).toBeLessThanOrEqual(0.8 + 1e-9);
    expect(applyMod('vol', 0.8, [{ m, x: 1 }])).toBeCloseTo(0.8);
    expect(applyMod('vol', 0.8, [{ m, x: -1 }])).toBeCloseTo(0);
  });
  it('les autres réglages bougent autour de leur valeur, bornés de 0 à 1', () => {
    const m = { ...newMod('lfo', 'pan'), amt: 0.5 };
    expect(applyMod('pan', 0.5, [{ m, x: 1 }])).toBeCloseTo(0.75);
    expect(applyMod('pan', 0.5, [{ m, x: -1 }])).toBeCloseTo(0.25);
    expect(applyMod('pan', 0.9, [{ m: { ...m, amt: 1 }, x: 1 }])).toBe(1);
  });
  it('cibles : volume, pan, filtre puis réglages des effets ; un effet retiré emporte ses modulateurs', () => {
    const tr = newTrack('synth', 1), d = newInsert('filter'); tr.inserts.push(d);
    const tg = modTargets(tr);
    expect(tg.slice(0, 3)).toEqual(['vol', 'pan', 'filter']);
    expect(tg.some(k => k.includes(d.id))).toBe(true);
    tr.mods = [newMod('lfo', 'pan'), newMod('lfo', tg.find(k => k.includes(d.id))!)];
    tr.inserts = [];
    pruneMods(tr);
    expect(tr.mods!.map(m => m.target)).toEqual(['pan']);
    expect(modValue(tr, 'pan', 0.75)).toBeCloseTo(0.5);
  });
  it('l’enveloppe repart à chaque note du clip', () => {
    const c = { notes: [{ s: 0, l: 2 }, { s: 4, l: 1 }], len: 8, offset: 0 };
    expect(noteAt(c, 1)).toEqual({ s: 0, l: 2 });
    expect(noteAt(c, 5.5)).toEqual({ s: 4, l: 1 });
    expect(noteAt(c, 9)).toEqual({ s: 8, l: 2 });   // le motif se répète
  });
});

describe('sampler : portion, tranches, envers, warp', () => {
  const base = { root: 60, octave: 0 } as SynthParams;
  it('classique : la portion choisie, transposée selon la note', () => {
    const z = samplerPlay({ ...base, smpStart: 0.2, smpEnd: 0.6 }, { duration: 2 }, 72, 120)!;
    expect(z.a).toBeCloseTo(0.2); expect(z.b).toBeCloseTo(0.6); expect(z.rate).toBeCloseTo(2); expect(z.warp).toBe(1);
  });
  it('tranches : une tranche par touche à partir de la note d’origine, sans transposer', () => {
    const p = { ...base, smpMode: 'slice' as const, slices: [0, 0.25, 0.5, 0.75] };
    expect(samplerPlay(p, { duration: 1 }, 61, 120)).toMatchObject({ a: 0.25, b: 0.5, rate: 1 });
    expect(samplerPlay(p, { duration: 1 }, 63, 120)).toMatchObject({ a: 0.75, b: 1 });
    expect(samplerPlay(p, { duration: 1 }, 64, 120)).toBeNull();
    expect(samplerPlay(p, { duration: 1 }, 59, 120)).toBeNull();
  });
  it('à l’envers : la même portion, lue depuis l’autre bout', () => {
    const z = samplerPlay({ ...base, smpStart: 0.1, smpEnd: 0.4, smpRev: true }, { duration: 1 }, 60, 120)!;
    expect(z.a).toBeCloseTo(0.6); expect(z.b).toBeCloseTo(0.9);
  });
  it('warp : un son à 100 BPM joué à 120 BPM est resserré', () => {
    expect(samplerPlay({ ...base, smpWarp: true, smpBpm: 100 }, { duration: 1 }, 60, 120)!.warp).toBeCloseTo(100 / 120);
  });
  it('découpage en parts égales et aux attaques', () => {
    expect(equalSlices(4)).toEqual([0, 0.25, 0.5, 0.75]);
    expect(equalSlices(2, 0.5, 1)).toEqual([0.5, 0.75]);
    const sr = 8000, x = new Float32Array(sr * 2);
    for (const at of [0.25, 0.75, 1.25]) for (let i = 0; i < 800; i++) x[Math.floor(at * sr) + i] = Math.sin(i * 0.3) * Math.exp(-i / 200);
    const s = detectSlices(x, sr, 16);
    expect(s[0]).toBe(0);
    for (const at of [0.25, 0.75, 1.25]) expect(s.some(v => Math.abs(v * 2 - at) < 0.03)).toBe(true);
    expect(detectSlices(new Float32Array(100), sr)).toEqual([0]);
    expect(wavePeaks(x, 10)).toHaveLength(10);
  });
});

describe('sauvegarde V24', () => {
  it('racks, pads et modulateurs survivent au fichier ; les données abîmées sont écartées', () => {
    const p = blankProject(), tr = newTrack('drums', 1), syn = newTrack('synth', 1);
    const r = RACK_PRESETS.space(); tr.inserts.push(r);
    tr.padFx = { 0: { vol: 1, tune: 0, pan: 0, choke: 2, inserts: [newInsert('drive')], src: 'synth', synth: structuredClone(newTrack('synth', 1).synth!), note: 64 } };
    syn.mods = [newMod('lfo', 'filter')];
    p.tracks.push(tr, syn);
    const back = parseProject(JSON.stringify(p));
    expect(back).toEqual(JSON.parse(JSON.stringify(p)));
    const bad = JSON.parse(JSON.stringify(p)), d = p.tracks.indexOf(tr), y = p.tracks.indexOf(syn);
    bad.tracks[d].inserts[0].chains.push({ nope: 1 });
    bad.tracks[d].padFx[0].choke = 99;
    bad.tracks[y].mods.push({ id: 'x', kind: 'boom', target: 'vol', amt: 1 });
    const fixed = parseProject(JSON.stringify(bad));
    expect(fixed.tracks[d].inserts[0].chains).toHaveLength(r.chains!.length);
    expect(fixed.tracks[d].padFx![0].choke ?? 0).toBeLessThanOrEqual(8);
    expect(fixed.tracks[y].mods).toHaveLength(1);
  });
  it('réglages du sampler abîmés : écartés, les tranches triées et gardées dans le son', () => {
    const p = blankProject(), tr = newTrack('synth', 1); p.tracks.push(tr);
    Object.assign(tr.synth!, { smpStart: -2, smpEnd: 0.5, smpMode: 'boom', slices: [0.5, 2, 0.25, 'x'], smpBpm: 9999 });
    const sp = parseProject(JSON.stringify(p)).tracks.at(-1)!.synth!;
    expect(sp.smpStart).toBeUndefined(); expect(sp.smpEnd).toBe(0.5); expect(sp.smpMode).toBeUndefined();
    expect(sp.slices).toEqual([0.25, 0.5]); expect(sp.smpBpm).toBeUndefined();
  });
  it('une chaîne vide reste valide', () => {
    expect(newChain().inserts).toEqual([]);
  });
});
