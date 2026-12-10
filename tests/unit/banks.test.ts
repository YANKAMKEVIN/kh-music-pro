import { describe, expect, it } from 'vitest';
import { EXPRESSIVE } from '../../src/audio/expressive-manifest';
import { BANKS, drumBank, handKit, recordedDynamics, usedBanks } from '../../src/audio/banks';
import { PRESETS, blankProject, makeSynth } from '../../src/types';

/** V36 : nombre d'entrées (note, nuance, variante) des instruments d'orchestre. */
const ORCH: Record<string, number> = { ostrings: 48, ospic: 64, opizz: 64, oviolin: 30, ocellos: 39, obass: 26, obasspizz: 56, otrumpet: 20,
  otrombone: 44, ohorn: 66, otuba: 27, oflute: 20, oclarinet: 33, ooboe: 18, obassoon: 26, oharp: 23,
  otimpani: 40, oglock: 6, oxylo: 8, omarimba: 10, obells: 4, otrem: 32, otrumpetmute: 16, obrassstac: 192, owindstac: 144, opiccolo: 5, oupright: 69,
  abalafon: 18, akalimba: 14, ambira: 24, osaxtenor: 19 };

describe('manifeste des banques expressives', () => {
  it('1 997 entrées : les six banques d’avant, les 27 instruments d’orchestre (V36), balafon, kalimba, mbira et saxophone ténor (V38), djembé et kora (V39)', () => {
    const counts = Object.fromEntries(Object.entries(EXPRESSIVE).map(([k, b]) => [k, b.samples.length]));
    expect(counts).toEqual({ salamander: 120, studio_drums: 115, wurli: 47, fashionbass: 190, percussion: 72, fsbs_guitar: 76, ...ORCH, adjembe: 82, akora: 90 });
  });

  it('chaque fichier est rangé dans le dossier de sa banque ; un même enregistrement ne sert qu’une note et une variante', () => {
    for (const [bank, def] of Object.entries(EXPRESSIVE)) {
      const files = def.samples.map(s => s.file);
      // Orchestre : un enregistrement peut couvrir plusieurs nuances (comme dans la source), jamais deux notes.
      if (bank in ORCH) for (const f of new Set(files)) expect(new Set(def.samples.filter(s => s.file === f).map(s => `${s.key}/${s.rr}`)).size).toBe(1);
      else expect(new Set(files).size).toBe(files.length);
      for (const f of files) expect(f.startsWith(bank + '/')).toBe(true);
    }
  });

  it('orchestre : chaque nuance de chaque instrument couvre tout le clavier, zones jointives autour de chaque note enregistrée', () => {
    for (const bank of [...Object.keys(ORCH), 'akora']) {
      const def = EXPRESSIVE[bank], layers = def.velocityEnds!.length;
      for (let layer = 0; layer < layers; layer++) {
        const zones = [...new Map(def.samples.filter(s => s.layer === layer).map(s => [s.key, s])).values()].sort((a, b) => a.lo! - b.lo!);
        expect(zones.length, `${bank} nuance ${layer}`).toBeGreaterThan(3);
        expect(zones[0].lo, bank).toBe(0); expect(zones.at(-1)!.hi, bank).toBe(127);
        for (const z of zones) expect(z.lo! <= z.key && z.key <= z.hi!, `${bank} ${z.key}`).toBe(true);
        for (let i = 1; i < zones.length; i++) expect(zones[i].lo, `${bank} ${zones[i].key}`).toBe(zones[i - 1].hi! + 1);
      }
    }
  });

  it('les seuils de vélocité sont croissants et finissent à 1', () => {
    for (const def of Object.values(EXPRESSIVE)) if (def.velocityEnds) {
      expect([...def.velocityEnds].sort((a, b) => a - b)).toEqual(def.velocityEnds);
      expect(def.velocityEnds.at(-1)).toBe(1);
    }
  });

  it('les batteries couvrent les 16 pads', () => {
    for (const def of Object.values(EXPRESSIVE)) if (def.kind === 'drums') expect([...new Set(def.samples.map(s => s.key))].sort((a, b) => a - b)).toEqual([...Array(16).keys()]);
  });
});

describe('choix des banques', () => {
  it('chaque préréglage échantillonné pointe vers une banque existante', () => {
    for (const { p } of Object.values(PRESETS)) if (p.engine === 'multi') expect(BANKS[p.bank!] || EXPRESSIVE[p.bank!], p.bank).toBeTruthy();
  });

  it('drumBank : le kit choisit la banque de batterie', () => {
    expect(drumBank('acoustic')).toBe('drums');
    expect(drumBank('studio')).toBe('studio_drums');
    expect(drumBank('percussion')).toBe('percussion');
    expect(drumBank('electro')).toBeUndefined();
    expect(drumBank('djembe')).toBe('adjembe');
  });

  it('V39 : djembé et percussions sont des kits « à la main » (pas de grosse caisse), les autres non', () => {
    expect(handKit('djembe') && handKit('percussion')).toBe(true);
    for (const k of ['electro', 'acoustic', 'studio', undefined]) expect(handKit(k)).toBe(false);
  });

  it('V39 : kora en trois nuances et deux pincements sur 15 notes de Fa2 à Si5 ; djembé de une à deux nuances par pad, quatre variantes au plus', () => {
    const k = EXPRESSIVE.akora;
    expect(k.kind).toBe('instrument'); expect(k.velocityEnds).toEqual([0.45, 0.75, 1]);
    expect([...new Set(k.samples.map(s => s.key))]).toEqual(Array.from({ length: 15 }, (_, i) => 41 + 3 * i));
    for (const s of k.samples) expect(s.rr < 2 && s.layer < 3).toBe(true);
    const d = EXPRESSIVE.adjembe;
    expect(d.kind).toBe('drums');
    for (let pad = 0; pad < 16; pad++) {
      const rows = d.samples.filter(s => s.key === pad), layers = new Set(rows.map(s => s.layer));
      expect(layers.size >= 1 && layers.size <= 2, `pad ${pad}`).toBe(true);
      for (const l of layers) expect(rows.filter(s => s.layer === l).length).toBeLessThanOrEqual(4);
    }
  });

  it('recordedDynamics : vrai seulement pour les instruments expressifs', () => {
    expect(recordedDynamics('salamander')).toBe(true);
    expect(recordedDynamics('studio_drums')).toBe(false);
    expect(recordedDynamics('piano')).toBe(false);
    expect(recordedDynamics(undefined)).toBe(false);
  });

  it('usedBanks liste les banques à charger pour un projet', () => {
    const p = blankProject();
    expect(usedBanks(p)).toEqual([]);
    p.tracks[0].kit = 'studio';
    p.tracks[1].synth = makeSynth('r_piano');
    expect(usedBanks(p).sort()).toEqual(['piano', 'studio_drums']);
  });
});
