import { beforeEach, describe, expect, it } from 'vitest';
import { installFakeAudio } from './fake-audio';

// Les actions passent par le moteur audio : un faux Web Audio est installé avant de les charger.
installFakeAudio();
const { S, findClip, resetHistory } = await import('../../src/store');
const { demoProject } = await import('../../src/types');
const { clearZone, copyClip, deleteClip, doublePattern, duplicateClip, hasClipCopy, pasteClip, selectedClips, shiftPattern, splitClipAt, transposeClip } = await import('../../src/actions/clips');
const { addBus, addInsert, addSend, deleteBus, moveInsert, moveInsertTo, removeInsert, removeSend } = await import('../../src/actions/fx');
const { setExt, setMidiIn, splitKeyboard } = await import('../../src/actions/midi');
const { exportRange, jobPct, safeName } = await import('../../src/actions/export');

const pick = (ti: number, ci = 0) => { const t = S.project.tracks[ti], c = t.clips[ci]; S.selTrack = t.id; S.selClip = c.id; S.selMore.clear(); return { t, c }; };
beforeEach(() => { document.body.innerHTML = '<div id="toast"></div>'; S.project = demoProject(); S.selMore.clear(); S.snap = 4; resetHistory(); });

describe('clips : sélection, copie, suppression', () => {
  it('selectedClips suit le clip courant et la sélection multiple', () => {
    pick(1); S.selMore.add(S.project.tracks[2].clips[0].id);
    expect(selectedClips().map(x => x.clip.id).sort()).toEqual([S.project.tracks[1].clips[0].id, S.project.tracks[2].clips[0].id].sort());
  });
  it('deleteClip retire le clip choisi', () => {
    const { t } = pick(3, 1), n = t.clips.length;
    deleteClip();
    expect(t.clips.length).toBe(n - 1);
    expect(S.selClip).toBe('');
  });
  it('duplicateClip place la copie juste après le clip', () => {
    const { t, c } = pick(3, 0); const n = t.clips.length;
    duplicateClip();
    expect(t.clips.length).toBe(n + 1);
    const copy = t.clips.at(-1)!;
    expect(copy.id).not.toBe(c.id);
    expect(copy.start).toBe(c.start + c.len);
    expect(S.selClip).toBe(copy.id);
  });
  it('copyClip puis pasteClip crée un clip sur une piste du même type', () => {
    pick(1);
    expect(copyClip()).toBe(true);
    expect(hasClipCopy()).toBe(true);
    const t = S.project.tracks[1], n = t.clips.length;
    expect(pasteClip()).toBe(true);
    expect(t.clips.length).toBe(n + 1);
  });
  it('copyClip sans clip rend faux', () => {
    S.selClip = '';
    expect(copyClip()).toBe(false);
  });
});

describe('clips : notes et motifs', () => {
  it('transposeClip monte les notes, et refuse de sortir de la tessiture', () => {
    const { c } = pick(1), p0 = c.notes!.map(n => n.p);
    transposeClip(2);
    expect(c.notes!.map(n => n.p)).toEqual(p0.map(p => p + 2));
    transposeClip(100);
    expect(c.notes!.map(n => n.p)).toEqual(p0.map(p => p + 2));
  });
  it('shiftPattern décale la batterie d’un pas en boucle', () => {
    const { c } = pick(0), before = c.drums!.map(r => [...r]);
    shiftPattern(1);
    expect(c.drums![0][1]).toBe(before[0][0]);
    shiftPattern(-1);
    expect(c.drums).toEqual(before);
  });
  it('doublePattern recopie le motif sur deux fois sa longueur', () => {
    const { c } = pick(0), len = c.patLen!;
    doublePattern();
    expect(c.patLen).toBe(len * 2);
    expect(c.drums![0].length).toBe(len * 2);
    expect(c.drums![0].slice(0, len)).toEqual(c.drums![0].slice(len));
  });
  it('splitClipAt coupe un clip en deux qui se suivent', () => {
    const { t, c } = pick(1), len = c.len, n = t.clips.length;
    splitClipAt(16);
    expect(t.clips.length).toBe(n + 1);
    expect(c.len).toBe(16);
    const right = t.clips.at(-1)!;
    expect(right.start).toBe(16);
    expect(right.len).toBe(len - 16);
  });
  it('splitClipAt hors du clip ne coupe rien', () => {
    const { t } = pick(1), n = t.clips.length;
    splitClipAt(500);
    expect(t.clips.length).toBe(n);
  });
  it('clearZone rogne, coupe ou retire les clips de la zone', () => {
    const t = S.project.tracks[3];
    clearZone(t, 32, 96);
    expect(t.clips.map(c => [c.start, c.len])).toEqual([[0, 32], [96, 32]]);
    clearZone(t, 0, 200);
    expect(t.clips).toEqual([]);
  });
  it('findClip retrouve un clip après modification', () => {
    const { c } = pick(2);
    expect(findClip(c.id)?.clip).toBe(c);
  });
});

describe('effets, bus et envois', () => {
  it('addInsert ajoute un effet, removeInsert l’enlève, moveInsert les range', () => {
    const t = S.project.tracks[1];
    addInsert(t.id, 'reverb'); addInsert(t.id, 'delay');
    const [a, b] = t.inserts.map(i => i.id);
    expect(t.inserts.length).toBeGreaterThanOrEqual(2);
    const first = t.inserts[0].id;
    moveInsert(t.id, first, 1);
    expect(t.inserts[1].id).toBe(first);
    moveInsertTo(t.id, first, 0);
    expect(t.inserts[0].id).toBe(first);
    removeInsert(t.id, first);
    expect(t.inserts.some(i => i.id === first)).toBe(false);
    expect([a, b]).toBeTruthy();
  });
  it('limite à huit effets', () => {
    const t = S.project.tracks[1];
    for (let i = 0; i < 12; i++) addInsert(t.id, 'reverb');
    expect(t.inserts.length).toBeLessThanOrEqual(8);
  });
  it('addBus crée un bus au nom unique ; deleteBus libère les pistes et les envois', () => {
    const b = addBus(), b2 = addBus();
    expect(b2.name).not.toBe(b.name);
    const t = S.project.tracks[1];
    t.out = b.id; addSend(t);
    t.sends![0].bus = b.id;
    deleteBus(b.id);
    expect(S.project.buses.some(x => x.id === b.id)).toBe(false);
    expect(t.out).not.toBe(b.id);
    expect(t.sends?.some(s => s.bus === b.id) ?? false).toBe(false);
  });
  it('addSend crée un bus au besoin, removeSend efface le dernier envoi', () => {
    const t = S.project.tracks[2];
    addSend(t);
    expect(S.project.buses.length).toBeGreaterThan(0);
    expect(t.sends).toHaveLength(1);
    removeSend(t, t.sends![0].id);
    expect(t.sends).toBeUndefined();
  });
});

describe('entrée MIDI et instrument externe', () => {
  it('setMidiIn borne les valeurs et efface une entrée revenue au réglage par défaut', () => {
    const t = S.project.tracks[1];
    setMidiIn(t.id, { ch: 99, lo: 60, hi: 10, arm: true });
    expect(t.midiIn).toEqual({ ch: 16, lo: 60, hi: 60, arm: true });
    setMidiIn(t.id, { ch: 0, lo: 0, hi: 127, arm: false });
    expect(t.midiIn).toBeUndefined();
  });
  it('setMidiIn ignore une piste audio', () => {
    const t = S.project.tracks[4];
    setMidiIn(t.id, { arm: true });
    expect(t.midiIn).toBeUndefined();
  });
  it('splitKeyboard répartit le clavier entre deux pistes', () => {
    const [a, b] = [S.project.tracks[1], S.project.tracks[2]];
    splitKeyboard(a.id, b.id, 60);
    expect(a.midiIn).toMatchObject({ lo: 0, hi: 59, arm: true });
    expect(b.midiIn).toMatchObject({ lo: 60, hi: 127, arm: true });
  });
  it('setExt relie, borne le canal, puis rend la piste à son instrument', () => {
    const t = S.project.tracks[1];
    setExt(t.id, { port: 'DGX', ch: 40, prog: 300 });
    expect(t.ext).toMatchObject({ port: 'DGX', ch: 16, prog: 127 });
    setExt(t.id, null);
    expect(t.ext).toBeUndefined();
  });
});

describe('export : nom, plage, avancement', () => {
  it('safeName enlève accents et signes', () => {
    S.project.name = 'Été « mix » #1';
    expect(safeName()).toBe('Ete_mix_1');
    S.project.name = '';
    expect(safeName()).toBe('project');
  });
  it('exportRange suit la plage choisie', () => {
    const p = S.project;
    p.exp.range = 'all';
    expect(exportRange(p).from).toBeUndefined();
    p.exp.range = 'bars'; p.exp.from = 2; p.exp.to = 3;
    const r = exportRange(p);
    expect(r.from).toBeLessThan(r.to!);
    p.exp.range = 'loop'; p.loopStart = 1; p.loopLen = 2;
    expect(exportRange(p).to! - exportRange(p).from!).toBeGreaterThan(0);
  });
  it('jobPct reste entre 0 et 1', () => {
    expect(jobPct(0, 4, 0.5)).toBeCloseTo(0.125);
    expect(jobPct(3, 4, 5)).toBe(1);
    expect(jobPct(0, 0, -1)).toBe(0);
  });
});
