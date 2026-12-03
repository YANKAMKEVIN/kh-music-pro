import { describe, expect, it } from 'vitest';
import { ancestors, blankProject, canRoute, groupRows, migrate, newBus, newTrack, soloOk, validOut, Project, Track } from '../../src/types';
import { upgradeProject } from '../../src/persist';

/** Projet : quatre pistes, un groupe « Batteries » (pistes 0 et 2) dans un groupe « Rythme » (avec la piste 1), piste 3 libre. */
function proj(): { p: Project; t: Track[]; rythme: Track; batt: Track } {
  const p = blankProject();
  p.tracks = [newTrack('drums', 1), newTrack('synth', 1), newTrack('drums', 2), newTrack('audio', 1)];
  const rythme = newBus(1), batt = newBus(2);
  rythme.grp = true; rythme.name = 'Rythme'; batt.grp = true; batt.name = 'Batteries'; batt.out = rythme.id;
  p.buses = [rythme, batt];
  p.tracks[0].out = batt.id; p.tracks[2].out = batt.id; p.tracks[1].out = rythme.id;
  return { p, t: p.tracks, rythme, batt };
}

describe('groupes de pistes', () => {
  it('lignes : un groupe à la place de sa première piste, ses membres en dessous, décalés', () => {
    const { p, t, rythme, batt } = proj();
    expect(groupRows(p).map(r => [r.t.id, r.depth])).toEqual([[rythme.id, 0], [batt.id, 1], [t[0].id, 2], [t[2].id, 2], [t[1].id, 1], [t[3].id, 0]]);
  });
  it('un groupe replié cache ses membres (sauf si on demande tout)', () => {
    const { p, t, rythme, batt } = proj();
    batt.fold = true;
    expect(groupRows(p).map(r => r.t.id)).toEqual([rythme.id, batt.id, t[1].id, t[3].id]);
    expect(groupRows(p, true)).toHaveLength(6);
  });
  it('un groupe vide s\'affiche après les pistes', () => {
    const { p, t } = proj(); const g = newBus(3); g.grp = true; p.buses.push(g);
    expect(groupRows(p).at(-1)!.t).toBe(g); expect(groupRows(p).at(-2)!.t).toBe(t[3]);
  });
  it('ancêtres et boucles : un groupe ne peut pas sortir dans lui-même ni dans un de ses membres', () => {
    const { p, t, rythme, batt } = proj();
    expect(ancestors(p, t[0].id).map(b => b.id)).toEqual([batt.id, rythme.id]);
    expect(canRoute(p, rythme.id, batt.id)).toBe(false);
    expect(canRoute(p, batt.id, batt.id)).toBe(false);
    expect(canRoute(p, t[3].id, batt.id)).toBe(true);
    rythme.out = batt.id;   // boucle forcée (fichier abîmé) : la sortie n'est pas utilisée
    expect(validOut(p, rythme)).toBe('');
  });
  it('solo d\'un groupe : toutes ses pistes passent, à toute profondeur ; les autres se taisent', () => {
    const { p, t, rythme } = proj();
    rythme.solo = true;
    expect([0, 1, 2, 3].map(i => soloOk(p, t[i]))).toEqual([true, true, true, false]);
    rythme.solo = false; t[3].solo = true;
    expect([0, 1, 2, 3].map(i => soloOk(p, t[i]))).toEqual([false, false, false, true]);
  });
  it('migration : groupes et imbrication gardés ; boucle et sortie inconnue ramenées au général', () => {
    const { p, rythme, batt } = proj();
    const back = migrate(JSON.parse(JSON.stringify(p)));
    expect(back.buses.find(b => b.id === batt.id)!.out).toBe(rythme.id);
    expect(back.buses.every(b => b.grp)).toBe(true);
    const bad = JSON.parse(JSON.stringify(p)); bad.buses[0].out = batt.id; bad.buses[1].out = 'inconnu';
    const m = migrate(bad);
    expect(m.buses.map(b => b.out)).toEqual([batt.id, '']);
  });
  it('un ancien projet (bus sans groupe) s\'ouvre comme avant', () => {
    const p = blankProject(); const b = newBus(1); delete (b as Partial<Track>).out; p.buses = [b]; p.tracks[0].out = b.id;
    const m = upgradeProject(JSON.parse(JSON.stringify(p)));
    expect(m.buses[0].out).toBe(''); expect(m.buses[0].grp).toBeUndefined(); expect(m.tracks[0].out).toBe(b.id);
  });
});
