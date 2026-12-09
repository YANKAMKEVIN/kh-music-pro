// V26 : piste d'accords, reconnaissance des accords et musiciens virtuels.
import { describe, expect, it } from 'vitest';
import {
  BAND_STYLES, BAR, PHRASE, blankProject, chordAtStep, chordLabel, chordPcs, chordSpans, detectChords, genPart, newPatternClip, newTrack,
  parseChord, parseProgression, playBand, setChord, splitPart, voicing, type BandPart, type BandRole, type Project,
} from '../../src/types';
import { parseProject } from '../../src/persist';

const empty = (): Project => { const p = blankProject(); p.tracks = []; return p; };
const withChords = (text: string): Project => { const p = empty(); p.chords = parseProgression(text)!; return p; };
const part = (role: BandRole, style: string, o: Partial<BandPart> = {}): BandPart => ({ role, style, intensity: 0.6, complexity: 0.4, seed: 7, ...o });

describe('lecture des accords', () => {
  it('notation anglaise, solfège, altérations, alias et renversements', () => {
    expect(parseChord('Am')).toEqual({ root: 9, q: 'm' });
    expect(parseChord('Bbmaj7')).toEqual({ root: 10, q: 'maj7' });
    expect(parseChord('F#m7')).toEqual({ root: 6, q: 'm7' });
    expect(parseChord('C/E')).toEqual({ root: 0, q: '', bass: 4 });
    expect(parseChord('Ré7')).toEqual({ root: 2, q: '7' });
    expect(parseChord('La m')).toEqual({ root: 9, q: 'm' });
    expect(parseChord('Solsus4')).toEqual({ root: 7, q: 'sus4' });
    expect(parseChord('Cmin')).toEqual({ root: 0, q: 'm' });
    expect(parseChord('G°')).toEqual({ root: 7, q: 'dim' });
    expect(parseChord('Eadd9')).toEqual({ root: 4, q: 'add9' });
    // « Do » est do (pas ré diminué) ; « Fa# » est fa dièse ; renversement en solfège.
    expect(parseChord('Do')).toEqual({ root: 0, q: '' });
    expect(parseChord('Fa#m')).toEqual({ root: 6, q: 'm' });
    expect(parseChord('Lam/Do')).toEqual({ root: 9, q: 'm', bass: 0 });
    expect(parseChord('Sib')).toEqual({ root: 10, q: '' });
    expect(parseChord('Dbm')).toEqual({ root: 1, q: 'm' });
  });
  it('refuse ce qui n’est pas un accord', () => {
    for (const x of ['', 'H', 'Cxyz', 'C/H', 'C/Em', '7']) expect(parseChord(x), x).toBeNull();
  });
  it('nom affiché : renversement seulement si la basse diffère', () => {
    expect(chordLabel({ root: 9, q: 'm7' })).toBe('Am7');
    expect(chordLabel({ root: 0, q: '', bass: 4 })).toBe('C/E');
    expect(chordLabel({ root: 0, q: '', bass: 0 })).toBe('C');
    expect(chordLabel({ root: 10, q: 'maj7' })).toBe('Bbmaj7');
  });
  it('grille d’un trait : un accord par mesure, « % » et « - » prolongent', () => {
    const l = parseProgression('C | G % Am - F')!;
    expect(l.map(c => [c.s / BAR, chordLabel(c)])).toEqual([[0, 'C'], [1, 'G'], [3, 'Am'], [5, 'F']]);
    expect(parseProgression('% C')).toBeNull();
    expect(parseProgression('C Xyz')).toBeNull();
    expect(parseProgression('   ')).toEqual([]);
  });
  it('solfège avec la qualité écrite à part : « La m Fa Do Sol », « Ré 7 », « Sol m7 » (0.35.1)', () => {
    expect(parseProgression('La m Fa Do Sol')!.map(chordLabel)).toEqual(['Am', 'F', 'C', 'G']);
    expect(parseProgression('Ré 7 | Sol m7 % Do maj7')!.map(c => [c.s / BAR, chordLabel(c)])).toEqual([[0, 'D7'], [1, 'Gm7'], [3, 'Cmaj7']]);
    expect(parseProgression('A m F C G')!.map(chordLabel)).toEqual(['Am', 'F', 'C', 'G']);
    expect(parseProgression('C - F')!.map(c => [c.s / BAR, chordLabel(c)])).toEqual([[0, 'C'], [2, 'F']]);
    expect(parseProgression('m C')).toBeNull();
  });
  it('notes d’un accord, basse en premier pour un renversement étranger', () => {
    expect(chordPcs({ root: 0, q: 'maj7' })).toEqual([0, 4, 7, 11]);
    expect(chordPcs({ root: 9, q: 'm', bass: 7 })).toEqual([7, 9, 0, 4]);
  });
});

describe('grille du morceau', () => {
  it('poser, remplacer, enlever ; l’accord qui sonne à un instant', () => {
    const p = empty();
    setChord(p, 32, { root: 7, q: '' }); setChord(p, 0, { root: 0, q: '' }); setChord(p, 32, { root: 9, q: 'm' });
    expect(p.chords!.map(chordLabel)).toEqual(['C', 'Am']);
    expect(chordAtStep(p, 20)?.root).toBe(0);
    expect(chordAtStep(p, 40)?.q).toBe('m');
    setChord(p, 0, null);
    expect(chordAtStep(p, 5)).toBeNull();
  });
  it('morceaux de grille : le dernier accord dure jusqu’à la fin de sa mesure', () => {
    const p = withChords('C G');
    setChord(p, BAR + 8, { root: 5, q: '' });
    expect(chordSpans(p).map(x => [x.s, x.e])).toEqual([[0, BAR], [BAR, BAR + 8], [BAR + 8, 2 * BAR]]);
  });
});

describe('reconnaissance des accords dans les pistes', () => {
  const play = (p: Project, prog: number[][], bass = true) => {
    const tr = newTrack('synth', 1), c = newPatternClip('synth', 0, ''); c.len = c.patLen = prog.length * BAR;
    c.notes = prog.flatMap((ch, i) => [...ch.map(n => ({ p: n, s: i * BAR, l: BAR, v: 0.8 })), ...(bass ? [{ p: 36 + (ch[0] % 12), s: i * BAR, l: BAR, v: 0.8 }] : [])]);
    tr.clips.push(c); p.tracks.push(tr); return tr;
  };
  it('retrouve C Am F G joués en accords plaqués', () => {
    const p = empty();
    play(p, [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]]);
    expect(detectChords(p).map(c => [c.s / BAR, chordLabel(c)])).toEqual([[0, 'C'], [1, 'Am'], [2, 'F'], [3, 'G']]);
  });
  it('fusionne les mesures identiques et coupe une mesure qui change à mi-chemin', () => {
    const p = empty(), tr = newTrack('synth', 1), c = newPatternClip('synth', 0, '');
    c.len = c.patLen = 3 * BAR;
    const blk = (s: number, l: number, ns: number[]) => ns.map(n => ({ p: n, s, l, v: 0.8 }));
    c.notes = [...blk(0, 2 * BAR, [48, 60, 64, 67]), ...blk(2 * BAR, 8, [45, 57, 60, 64]), ...blk(2 * BAR + 8, 8, [43, 55, 59, 62])];
    tr.clips.push(c); p.tracks.push(tr);
    expect(detectChords(p).map(x => [x.s, chordLabel(x)])).toEqual([[0, 'C'], [2 * BAR, 'Am'], [2 * BAR + 8, 'G']]);
  });
  it('n’écoute ni les pistes coupées ni les musiciens virtuels ; motifs répétés compris', () => {
    const p = empty(), tr = play(p, [[60, 64, 67]]);
    tr.clips[0].len = 3 * BAR;   // le motif d'une mesure est répété trois fois
    expect(detectChords(p)).toHaveLength(1);
    const p2 = withChords('Am'); play(p2, [[57, 60, 64]]);
    expect(detectChords(p2).map(chordLabel)).toEqual(['Am']);
    p2.tracks[0].mute = true; expect(detectChords(p2)).toEqual([]);
    p2.tracks[0].mute = false; p2.tracks[0].band = part('keys', 'pop'); expect(detectChords(p2)).toEqual([]);
  });
});

describe('musiciens virtuels', () => {
  const p = withChords('C Am F G C/E Dm7 G7 C');
  it('chaque style de chaque musicien joue sur toute la grille', () => {
    for (const role of ['drums', 'bass', 'keys'] as BandRole[]) for (const st of BAND_STYLES[role]) {
      const c = genPart(p, part(role, st))!;
      expect(c.start, `${role}/${st}`).toBe(0);
      expect(c.len, `${role}/${st}`).toBe(8 * BAR);
      if (role === 'drums') {
        expect(c.drums![0][0], 'grosse caisse au premier temps').toBeGreaterThan(0);
        expect(c.drums!.every(r => r.length === 8 * BAR)).toBe(true);
        for (let b = 0; b < 8; b++) expect(c.drums!.some(r => r.slice(b * BAR, (b + 1) * BAR).some(v => v > 0)), `${st} mesure ${b + 1}`).toBe(true);
      } else {
        for (let b = 0; b < 8; b++) expect(c.notes!.some(n => n.s >= b * BAR && n.s < (b + 1) * BAR), `${role}/${st} mesure ${b + 1}`).toBe(true);
        expect(c.notes!.every(n => n.s >= 0 && n.s + n.l <= 8 * BAR + 1e-6 && n.l > 0 && n.v > 0 && n.v <= 1)).toBe(true);
      }
    }
  });
  it('rien sans grille', () => {
    expect(genPart(empty(), part('bass', 'root'))).toBeNull();
    expect(playBand(empty(), part('drums', 'pop'), 'Batteur', 1)).toBeNull();
  });
  it('même graine = même partie ; autre graine = autre version', () => {
    const a = genPart(p, part('keys', 'comp', { complexity: 0.8 }))!, b = genPart(p, part('keys', 'comp', { complexity: 0.8 }))!;
    expect(a.notes).toEqual(b.notes);
    const others = [11, 12, 13, 14].map(seed => JSON.stringify(genPart(p, part('keys', 'comp', { complexity: 0.8, seed }))!.notes));
    expect(others.some(x => x !== JSON.stringify(a.notes))).toBe(true);
  });
  it('bassiste : registre de basse, fondamentale (ou basse du renversement) au début de chaque accord', () => {
    for (const st of BAND_STYLES.bass) {
      const c = genPart(p, part('bass', st, { complexity: 0 }))!;
      expect(c.notes!.every(n => n.p >= 28 && n.p <= 52), st).toBe(true);
      for (const sp of chordSpans(p)) {
        const first = c.notes!.find(n => Math.abs(n.s - sp.s) < 1e-6);
        expect(first && first.p % 12, `${st} ${chordLabel(sp.c)}`).toBe((sp.c.bass ?? sp.c.root) % 12);
      }
    }
  });
  it('bassiste : jamais hors du registre, quels que soient les réglages', () => {
    for (const st of BAND_STYLES.bass) for (const seed of [1, 2, 3, 4, 5]) for (const complexity of [0, 0.5, 1]) {
      const c = genPart(withChords('E B C#m A F#/A# G#7 Ebm D'), part('bass', st, { seed, complexity, intensity: 1 }))!;
      expect(c.notes!.filter(n => n.p < 28 || n.p > 52).map(n => n.p), `${st} ${seed} ${complexity}`).toEqual([]);
    }
  });
  it('bassiste walking : quatre noires par mesure, approche chromatique avec de la complexité', () => {
    const c = genPart(p, part('bass', 'walking', { complexity: 1 }))!;
    expect(c.notes!.length).toBe(8 * 4);
    const chrom = chordSpans(p).slice(0, -1).filter((sp, i) => {
      const last = c.notes!.filter(n => n.s < sp.e).pop()!, next = chordSpans(p)[i + 1];
      return Math.abs(last.p % 12 - (next.c.bass ?? next.c.root) % 12) % 11 === 1;
    });
    expect(chrom.length).toBeGreaterThan(2);
  });
  it('pianiste : notes de l’accord (neuvième permise), registre médium, voix proches d’un accord à l’autre', () => {
    for (const st of BAND_STYLES.keys) {
      const c = genPart(p, part('keys', st))!;
      for (const n of c.notes!) {
        const sp = chordSpans(p).find(x => n.s >= x.s && n.s < x.e)!, pcs = chordPcs({ root: sp.c.root, q: sp.c.q });
        expect(pcs.includes(n.p % 12) || n.p % 12 === (sp.c.root + 2) % 12, `${st} ${chordLabel(sp.c)} ${n.p}`).toBe(true);
        expect(n.p >= 36 && n.p <= 84, `${st} ${n.p}`).toBe(true);
      }
    }
    // Conduite des voix : de C à Am, au plus 3 demi-tons de mouvement total.
    const c = voicing([0, 4, 7], null, false, 0), am = voicing([9, 0, 4], c, false, 9);
    expect(am.reduce((a, n) => a + Math.min(...c.map(q => Math.abs(q - n))), 0)).toBeLessThanOrEqual(3);
  });
  it('batteur : plus d’intensité = plus fort ; crash en début de phrase ; roulements avec de la complexité', () => {
    const sum = (c: ReturnType<typeof genPart>) => c!.drums!.flat().reduce((a, v) => a + v, 0);
    expect(sum(genPart(p, part('drums', 'rock', { intensity: 1 })))).toBeGreaterThan(sum(genPart(p, part('drums', 'rock', { intensity: 0.1 }))));
    const c = genPart(p, part('drums', 'pop', { intensity: 0.9 }))!;
    expect(c.drums![13][0]).toBeGreaterThan(0);
    const toms = (cx: number) => [10, 11, 5].map(r => genPart(p, part('drums', 'pop', { complexity: cx }))!.drums![r].filter(v => v > 0).length).reduce((a, b) => a + b, 0)
      + genPart(p, part('drums', 'pop', { complexity: cx }))!.drums![1].filter(v => v > 0).length;
    expect(toms(1)).toBeGreaterThan(toms(0));
  });
});

describe('pistes des musiciens', () => {
  it('crée une piste par musicien, découpée en phrases, avec son son', () => {
    const p = withChords('C G Am F C G F C C G Am F');   // 12 mesures
    const d = playBand(p, part('drums', 'house'), 'Batteur', 1)!, b = playBand(p, part('bass', 'root'), 'Bassiste', 2)!, k = playBand(p, part('keys', 'pop'), 'Pianiste', 3)!;
    expect(p.tracks).toHaveLength(3);
    expect(d.type).toBe('drums'); expect(d.kit).toBe('electro');
    expect(b.synth?.preset).toBe('r_ebass'); expect(k.synth?.preset).toBe('r_piano');
    expect(d.clips.map(c => c.len / BAR)).toEqual([4, 4, 4]);
    expect(b.clips.map(c => c.len / BAR)).toEqual([8, 4]);
    expect(d.band?.clips).toEqual(d.clips.map(c => c.id));
    expect(PHRASE.drums).toBe(4);
  });
  it('rejouer remplace seulement les clips du musicien, garde les autres et suit le style', () => {
    const p = withChords('C G Am F');
    const d = playBand(p, part('drums', 'pop'), 'Batteur', 1)!;
    const mine = newPatternClip('drums', 8 * BAR, 'à moi'); d.clips.push(mine);
    const before = d.band!.clips!;
    playBand(p, part('drums', 'hiphop', { seed: 99 }), 'Batteur', 1, d);
    expect(p.tracks).toHaveLength(1);
    expect(d.clips).toContain(mine);
    expect(d.clips.some(c => before.includes(c.id))).toBe(false);
    expect(d.band?.style).toBe('hiphop'); expect(d.kit).toBe('deep');
    d.kit = 'electro';   // kit choisi par l'utilisateur : le batteur n'y touche plus
    playBand(p, part('drums', 'rock'), 'Batteur', 1, d);
    expect(d.kit).toBe('electro');
  });
  it('découpe d’une partie : notes à cheval arrêtées à la limite', () => {
    const c = newPatternClip('synth', 16, 'x'); c.len = c.patLen = 3 * BAR;
    c.notes = [{ p: 60, s: BAR * 2 - 2, l: 6, v: 1 }, { p: 62, s: BAR * 2 + 1, l: 2, v: 1 }];
    const parts = splitPart(c, 2);
    expect(parts.map(x => [x.start, x.len])).toEqual([[16, 2 * BAR], [16 + 2 * BAR, BAR]]);
    expect(parts[0].notes).toEqual([{ p: 60, s: BAR * 2 - 2, l: 2, v: 1 }]);
    expect(parts[1].notes).toEqual([{ p: 62, s: 1, l: 2, v: 1 }]);
  });
});

describe('enregistrement', () => {
  it('la grille et les musiciens sont gardés ; ce qui est abîmé est écarté', () => {
    const p = withChords('C G/B Am F');
    playBand(p, part('keys', 'arp'), 'Pianiste', 1);
    const back = parseProject(JSON.stringify(p));
    expect(back.chords).toEqual(p.chords);
    expect(back.tracks[0].band).toEqual(p.tracks[0].band);
    const raw = JSON.parse(JSON.stringify(p));
    raw.chords = [{ s: 16, root: 7, q: '' }, { s: 0, root: 0, q: '' }, { s: 32, root: 13, q: '' }, { s: 48, root: 2, q: 'zzz' }, { s: 64, root: 5, q: 'm', bass: 'x' }, 'nope'];
    raw.tracks[0].band.intensity = 4;
    const fixed = parseProject(JSON.stringify(raw));
    expect(fixed.chords!.map(chordLabel)).toEqual(['C', 'G', 'Fm']);
    expect(fixed.tracks[0].band).toBeUndefined();
    raw.chords = 'C G';
    expect(parseProject(JSON.stringify(raw)).chords).toBeUndefined();
  });
});
