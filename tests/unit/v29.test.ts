// V29 — Connexions : sortie MIDI (instrument externe, horloge), horloge reçue, surfaces de contrôle, temps ↔ pas, relecture.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeAudio } from './fake-audio';
import { parseProject } from '../../src/persist';
import { blankProject, stepOfTime, timeOf } from '../../src/types';

installFakeAudio();
let O: typeof import('../../src/audio/midiout'), SF: typeof import('../../src/surfaces');
const sent: { port: string; d: number[]; ts?: number }[] = [];
const port = (name: string) => ({ id: name, name, send: (d: number[], ts?: number) => { sent.push({ port: name, d: [...d], ts }); } });
const ctx = { currentTime: 10 } as BaseAudioContext;

beforeAll(async () => {
  vi.stubGlobal('fetch', () => Promise.reject(new Error('hors ligne')));
  O = await import('../../src/audio/midiout');
  SF = await import('../../src/surfaces');
});
beforeEach(() => {
  sent.length = 0;
  O.mout.outs = [port('DGX-670'), port('Launchpad X LPX MIDI'), port('APC MINI')];
  O.mout.latency = 0; O.clockOut.send = false; O.clockOut.port = ''; O.clockReset(); O.extAllOff([]); sent.length = 0;
});

describe('instrument externe', () => {
  it('une note programmée part à l’heure du son, puis son relâchement à la fin, sur le bon canal', () => {
    const now = performance.now();
    O.extNote(ctx, { port: 'DGX-670', ch: 3 }, 60, 0.8, 10.5, 0.25);
    expect(sent.map(s => s.d)).toEqual([[0x92, 60, 102], [0x82, 60, 0]]);
    expect(sent[0].ts! - now).toBeGreaterThan(490); expect(sent[0].ts! - now).toBeLessThan(520);
    expect(sent[1].ts! - sent[0].ts!).toBeCloseTo(250, 0);
  });
  it('le décalage (ms) avance ou retarde tout ce qui sort', () => {
    O.mout.latency = -30; const a = performance.now();
    O.extNote(ctx, { port: 'DGX-670', ch: 1 }, 60, 1, 11, 0.1);
    expect(sent[0].ts! - a).toBeGreaterThan(960); expect(sent[0].ts! - a).toBeLessThan(980);
  });
  it('port absent : rien ne part', () => {
    O.extNote(ctx, { port: 'Débranché', ch: 1 }, 60, 1, 11, 0.1); expect(sent).toHaveLength(0);
  });
  it('son et banque : CC0, CC32 puis programme ; rien sans programme', () => {
    O.extProgram({ port: 'DGX-670', ch: 2, prog: 5, msb: 0, lsb: 112 });
    expect(sent.map(s => s.d)).toEqual([[0xb1, 0, 0], [0xb1, 32, 112], [0xc1, 5]]);
    sent.length = 0; O.extProgram({ port: 'DGX-670', ch: 2 }); expect(sent).toHaveLength(0);
  });
  it('jeu en direct, contrôles, et arrêt qui relâche tout (notes, pédale, CC123)', () => {
    const e = { port: 'DGX-670', ch: 1 };
    O.extOn(e, 64, 0.5); O.extCtl(e, 'pb', 1); O.extCtl(e, 'mod', 0.5); O.extCtl(e, 'at', 1);
    expect(sent.map(s => s.d)).toEqual([[0x90, 64, 64], [0xe0, 0x7f, 0x7f], [0xb0, 1, 64], [0xd0, 127]]);
    sent.length = 0; O.extAllOff([e, e]);
    expect(sent.map(s => s.d)).toEqual([[0x80, 64, 0], [0xb0, 64, 0], [0xb0, 123, 0]]);
  });
});

describe('horloge MIDI', () => {
  it('éteinte : rien ; allumée : 6 impulsions par double-croche, réparties', () => {
    O.clockStep(ctx, 10, 0.125); expect(sent).toHaveLength(0);
    O.clockOut.send = true; O.clockOut.port = 'DGX-670';
    // Horloge figée : sur une machine lente, quelques ms passent entre deux envois et l'écart mesuré n'est plus celui du calcul.
    const now = vi.spyOn(performance, 'now').mockReturnValue(5000);
    O.clockStep(ctx, 10.2, 0.12); now.mockRestore();
    expect(sent.length).toBe(6); expect(sent.every(s => s.d[0] === 0xf8 && s.port === 'DGX-670')).toBe(true);
    expect(sent[5].ts! - sent[0].ts!).toBeCloseTo(100, 0);
  });
  it('départ du début = 0xFA ; d’ailleurs = position (SPP) puis « continuer » ; arrêt = 0xFC, vers toutes les sorties', () => {
    O.clockOut.send = true;
    O.clockStart(ctx, 10.1, 0); expect(sent.map(s => s.d)).toEqual([[0xfa], [0xfa], [0xfa]]);
    sent.length = 0; O.clockStart(ctx, 10.1, 200);
    expect(sent.filter(s => s.port === 'DGX-670').map(s => s.d)).toEqual([[0xf2, 200 & 0x7f, 200 >> 7], [0xfb]]);
    sent.length = 0; O.clockStop(); expect(sent.map(s => s.d[0])).toEqual([0xfc, 0xfc, 0xfc]);
  });
  it('horloge reçue : le tempo se déduit de 24 impulsions par noire', () => {
    let bpm = 0; for (let i = 0; i <= 48; i++) bpm = O.clockTick(1000 + i * (60000 / 128 / 24));
    expect(bpm).toBeCloseTo(128, 1);
    O.clockReset(); for (let i = 0; i < 10; i++) expect(O.clockTick(i * 20)).toBe(0);   // pas assez d'impulsions
  });
  it('horloge interrompue (plus d’une demi-seconde) : on repart de zéro', () => {
    for (let i = 0; i <= 30; i++) O.clockTick(i * 20.833);
    expect(O.clockTick(5000)).toBe(0);
  });
});

describe('surfaces de contrôle', () => {
  const sf = (id: string) => SF.SURFACES.find(s => s.id === id)!;
  it('Launchpad : pad 81 = en haut à gauche, 18 = en bas à droite, CC 89 = première scène', () => {
    expect(sf('launchpad').cell([0x90, 81, 127])).toEqual({ col: 0, row: 0 });
    expect(sf('launchpad').cell([0x90, 18, 127])).toEqual({ col: 7, row: 7 });
    expect(sf('launchpad').cell([0xb0, 89, 127])).toEqual({ scene: 0 });
    expect(sf('launchpad').cell([0x90, 81, 0])).toBeNull();   // relâchement
    expect(sf('launchpad').led({ col: 0, row: 0 }, 'playing')).toEqual([[0x90, 81, 21]]);
  });
  it('APC mini : note 56 = en haut à gauche, 0 = en bas à gauche, 82 = première scène', () => {
    expect(sf('apc').cell([0x90, 56, 127])).toEqual({ col: 0, row: 0 });
    expect(sf('apc').cell([0x90, 0, 127])).toEqual({ col: 0, row: 7 });
    expect(sf('apc').cell([0x90, 82, 127])).toEqual({ scene: 0 });
    expect(sf('apc').led({ col: 0, row: 0 }, 'queued')).toEqual([[0x90, 56, 6]]);
  });
  it('Push : note 92 = en haut à gauche, 36 = en bas à gauche', () => {
    expect(sf('push').cell([0x90, 92, 100])).toEqual({ col: 0, row: 0 });
    expect(sf('push').cell([0x90, 36, 100])).toEqual({ col: 0, row: 7 });
  });
  it('Launchkey : deux rangées de pads de session', () => {
    expect(sf('launchkey').cell([0x90, 96, 100])).toEqual({ col: 0, row: 0 });
    expect(sf('launchkey').cell([0x90, 119, 100])).toEqual({ col: 7, row: 1 });
    expect(sf('launchkey').cell([0x90, 60, 100])).toBeNull();   // une touche du clavier reste une note
  });
  it('profil reconnu au nom du port, choisi à la main, ou refusé', () => {
    SF.surf.on = true; SF.surf.picked = {};
    expect(SF.surfaceFor('Launchpad X LPX MIDI')?.id).toBe('launchpad');
    expect(SF.surfaceFor('APC MINI')?.id).toBe('apc');
    expect(SF.surfaceFor('DGX-670')).toBeNull();
    SF.surf.picked['DGX-670'] = 'push'; expect(SF.surfaceFor('DGX-670')?.id).toBe('push');
    SF.surf.picked['APC MINI'] = 'none'; expect(SF.surfaceFor('APC MINI')).toBeNull();
    SF.surf.on = false; expect(SF.surfaceFor('Launchpad X LPX MIDI')).toBeNull();
    SF.surf.on = true; SF.surf.picked = {};
  });
});

describe('temps et relecture', () => {
  it('pas joué à un instant donné, avec des changements de tempo', () => {
    const p = blankProject(); p.bpm = 120; p.tempos = [{ s: 32, bpm: 60 }];
    for (const s of [0, 10, 32, 40, 77.5]) expect(stepOfTime(p, timeOf(p, s))).toBeCloseTo(s, 6);
    expect(stepOfTime(p, 4)).toBeCloseTo(32, 6);   // 32 pas à 120 BPM = 4 s
  });
  it('instrument externe et vidéo relus ; valeurs abîmées retirées', () => {
    const p = blankProject(), tr = p.tracks.find(t => t.type === 'synth')!;
    tr.ext = { port: 'DGX-670', ch: 4, prog: 12, msb: 0, lsb: 112, local: true };
    p.video = { id: 'v1', name: 'Film', dur: 12.5, at: -2 };
    let q = parseProject(JSON.stringify(p));
    expect(q.tracks.find(t => t.id === tr.id)!.ext).toEqual(tr.ext); expect(q.video).toEqual(p.video);
    (tr as never as { ext: unknown }).ext = { port: 'X', ch: 17 };
    (p as never as { video: unknown }).video = { id: 'v', name: 'F', dur: -1, at: 0 };
    q = parseProject(JSON.stringify(p));
    expect(q.tracks.find(t => t.id === tr.id)!.ext).toBeUndefined(); expect(q.video).toBeUndefined();
  });
});
