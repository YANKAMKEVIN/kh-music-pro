// V39 — Faders VCA : niveau de plusieurs pistes à la fois, sans bus.
import { describe, expect, it } from 'vitest';
import { VCA_MAX, addVca, assignVca, cleanVcas, commitVca, deleteVca, vcaGain, vcaMembers } from '../../src/model/vca';
import { upgradeProject } from '../../src/persist';
import { demoProject, type Project } from '../../src/types';

const proj = (): Project => { const p = demoProject(); p.buses = []; delete p.vcas; return p; };

describe('faders VCA', () => {
  it('un VCA multiplie le niveau de ses pistes seulement, et 0 dB ne change rien', () => {
    const p = proj(), [a, b, c] = p.tracks, v = addVca(p, [a, b]);
    expect([vcaGain(p, a), vcaGain(p, b), vcaGain(p, c)]).toEqual([1, 1, 1]);
    v.vol = 0.5;
    expect([vcaGain(p, a), vcaGain(p, b), vcaGain(p, c)]).toEqual([0.5, 0.5, 1]);
    expect(a.vol).not.toBe(0.5);
  });
  it('couper un VCA coupe toutes ses pistes, sans toucher à leur bouton muet', () => {
    const p = proj(), [a, b] = p.tracks, v = addVca(p, [a, b]);
    v.mute = true;
    expect([vcaGain(p, a), vcaGain(p, b)]).toEqual([0, 0]);
    expect([a.mute, b.mute]).toEqual([false, false]);
  });
  it('noms et couleurs successifs, identifiants uniques même après suppression', () => {
    const p = proj(), v1 = addVca(p), v2 = addVca(p);
    expect([v1.name, v2.name]).toEqual(['VCA 1', 'VCA 2']);
    expect(v1.color).not.toBe(v2.color);
    deleteVca(p, v1.id);
    const v3 = addVca(p);
    expect(new Set(p.vcas!.map(v => v.id)).size).toBe(2);
    expect(v3.name).not.toBe(v2.name);
  });
  it('une piste suit au plus un VCA ; « aucun » ou un VCA inconnu la libère', () => {
    const p = proj(), a = p.tracks[0], v1 = addVca(p, [a]), v2 = addVca(p);
    assignVca(p, a, v2.id); expect(a.vca).toBe(v2.id);
    expect(vcaMembers(p, v1.id)).toEqual([]);
    assignVca(p, a, 'inconnu'); expect(a.vca).toBeUndefined();
    assignVca(p, a, v1.id); assignVca(p, a, ''); expect('vca' in a).toBe(false);
  });
  it('un bus ou un groupe peut suivre un VCA', () => {
    const p = proj(), bus = { ...p.tracks[0], id: 'bus1', clips: [] }; p.buses.push(bus);
    const v = addVca(p, [bus]); v.vol = 0.25;
    expect(vcaMembers(p, v.id)).toEqual([bus]);
    expect(vcaGain(p, bus)).toBe(0.25);
  });
  it('supprimer un VCA rend aux pistes le niveau de leur fader', () => {
    const p = proj(), a = p.tracks[0], vol = a.vol, v = addVca(p, [a]); v.vol = 0.2;
    deleteVca(p, v.id);
    expect(vcaGain(p, a)).toBe(1); expect(a.vol).toBe(vol); expect(p.vcas).toBeUndefined(); expect('vca' in a).toBe(false);
  });
  it('« Reporter » écrit le VCA dans les faders : le niveau entendu ne change pas, le VCA revient à 0 dB', () => {
    const p = proj(), [a, b] = p.tracks; a.vol = 0.8; b.vol = 0.6;
    const v = addVca(p, [a, b]); v.vol = 0.5;
    const before = [a.vol * vcaGain(p, a), b.vol * vcaGain(p, b)];
    commitVca(p, v.id);
    expect(v.vol).toBe(1);
    expect([a.vol * vcaGain(p, a), b.vol * vcaGain(p, b)].map(x => +x.toFixed(3))).toEqual(before.map(x => +x.toFixed(3)));
  });
  it('« Reporter » ne pousse jamais un fader au-delà de son maximum', () => {
    const p = proj(), a = p.tracks[0]; a.vol = 1.4;
    const v = addVca(p, [a]); v.vol = VCA_MAX;
    commitVca(p, v.id); expect(a.vol).toBe(1.5);
  });
  it('le niveau d’un VCA reste entre 0 et 1,25', () => {
    const p = proj(), a = p.tracks[0], v = addVca(p, [a]);
    v.vol = 9; expect(vcaGain(p, a)).toBe(VCA_MAX);
    v.vol = -1; expect(vcaGain(p, a)).toBe(0);
  });
});

describe('relecture d’un projet avec des VCA', () => {
  it('les VCA et les pistes qui les suivent sont gardés', () => {
    const p = proj(), v = addVca(p, [p.tracks[0], p.tracks[2]]); v.vol = 0.7; v.mute = true;
    const back = upgradeProject(JSON.parse(JSON.stringify(p)));
    expect(back.vcas).toEqual([{ ...v }]);
    expect(back.tracks.map(t => t.vca ?? null)).toEqual(p.tracks.map(t => t.vca ?? null));
  });
  it('un VCA abîmé est oublié, et les pistes qui le suivaient sont libérées ; un niveau hors bornes est ramené', () => {
    const p = proj() as unknown as Record<string, unknown> & Project;
    (p as unknown as { vcas: unknown }).vcas = [{ id: 'a', name: 'A', color: '#fff', vol: 7 }, { id: 'b', vol: 'x' }, null];
    p.tracks[0].vca = 'a'; p.tracks[1].vca = 'b';
    const back = upgradeProject(JSON.parse(JSON.stringify(p)));
    expect(back.vcas!.map(v => [v.id, v.vol])).toEqual([['a', VCA_MAX]]);
    expect([back.tracks[0].vca, back.tracks[1].vca]).toEqual(['a', undefined]);
  });
  it('un projet ancien sans bus se relit (bug trouvé par la QA P03)', () => {
    const p = proj() as unknown as Record<string, unknown>; delete p.buses; delete p.vcas;
    expect(() => cleanVcas(p as unknown as Project)).not.toThrow();
    expect(() => upgradeProject(JSON.parse(JSON.stringify({ ...p, schema: 0 })))).not.toThrow();
  });
  it('sans VCA valable, la liste disparaît', () => {
    const p = proj(); (p as unknown as { vcas: unknown }).vcas = 'abîmé'; p.tracks[0].vca = 'x';
    cleanVcas(p);
    expect(p.vcas).toBeUndefined(); expect(p.tracks[0].vca).toBeUndefined();
  });
  it('articulations relues : un entier positif est gardé, le reste est oublié', () => {
    const p = proj(), tr = p.tracks.find(t => t.type === 'synth')!, n = tr.clips[0].notes!;
    (n[0] as unknown as { art: unknown }).art = 2; (n[1] as unknown as { art: unknown }).art = 'x'; (tr as unknown as { art: unknown }).art = -3;
    const back = upgradeProject(JSON.parse(JSON.stringify(p))), bt = back.tracks.find(t => t.id === tr.id)!;
    expect(bt.clips[0].notes![0].art).toBe(2); expect('art' in bt.clips[0].notes![1]).toBe(false); expect('art' in bt).toBe(false);
  });
});
