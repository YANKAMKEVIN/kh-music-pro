// V33 — Barre de menus du système : description dans les trois langues, état du morceau, et revérification côté bureau.
import { describe, expect, it } from 'vitest';
import { createRequire } from 'module';
import { COMMANDS, MenuItem, MenuState, menuSpec, specIds } from '../../src/model/appmenu';
import { fr } from '../../src/i18n/fr';
import { en } from '../../src/i18n/en';
import { es } from '../../src/i18n/es';

const require = createRequire(import.meta.url);
const { toTemplate, ACCEL, ID } = require('../../electron/menu.cjs');

const T = (d: Record<string, string>) => (k: string) => { if (!(k in d)) throw new Error('clé absente : ' + k); return d[k]; };
const base: MenuState = {
  mac: true, desk: true, updater: true, text: false, canUndo: false, canRedo: false, clip: false, copied: false, track: null,
  playing: false, recording: false, loop: false, metro: true, countIn: false, punch: false, tab: 'editor', recent: [],
};
const flat = (xs: MenuItem[]): MenuItem[] => xs.flatMap(x => [x, ...(x.sub ? flat(x.sub) : [])]);
const byId = (st: MenuState, id: string) => flat(menuSpec(st, T(fr)).menus.flatMap(m => m.items)).find(x => x.id === id)!;

describe('description des menus', () => {
  it('Mac : menu de l’application en tête, puis Fichier, Édition, Piste, Transport, Présentation, Outils, Fenêtre, Aide', () => {
    expect(menuSpec(base, T(fr)).menus.map(m => m.label)).toEqual(['KH Music Pro', 'Fichier', 'Édition', 'Piste', 'Transport', 'Présentation', 'Outils', 'Fenêtre', 'Aide']);
    expect(menuSpec(base, T(en)).menus.map(m => m.label).slice(1)).toEqual(['File', 'Edit', 'Track', 'Transport', 'View', 'Tools', 'Window', 'Help']);
    expect(menuSpec(base, T(es)).menus[1].label).toBe('Archivo');
  });
  it('Windows et Linux : pas de menu de l’application ; Réglages et Quitter passent dans Fichier ; pas de menu du Dock', () => {
    const s = menuSpec({ ...base, mac: false }, T(fr));
    expect(s.menus[0].label).toBe('Fichier');
    expect(s.menus[0].items.some(x => x.id === 'app.settings') && s.menus[0].items.some(x => x.role === 'quit')).toBe(true);
    expect(s.dock).toEqual([]);
  });
  it('chaque commande a un texte dans les trois langues, et chaque identifiant est connu', () => {
    for (const d of [fr, en, es]) {
      const s = menuSpec({ ...base, recent: [{ name: 'Mon morceau' }], track: { mute: false, solo: false, frozen: false, canFreeze: true, tracks: 3 } }, T(d));
      for (const x of flat(s.menus.flatMap(m => m.items))) if (x.type !== 'separator') expect(x.label, JSON.stringify(x)).toBeTruthy();
      for (const id of specIds(s)) expect((COMMANDS as readonly string[]).includes(id) || /^recent\.\d+$/.test(id), id).toBe(true);
    }
  });
  it('toutes les commandes de la liste apparaissent dans les menus (Mac, bureau, mises à jour)', () => {
    const ids = new Set(specIds(menuSpec({ ...base, recent: [{ name: 'a' }] }, T(fr))));
    expect(COMMANDS.filter(c => !ids.has(c))).toEqual([]);
  });
  it('raccourcis : valides pour le système et sans doublon', () => {
    const items = flat(menuSpec(base, T(fr)).menus.flatMap(m => m.items)).filter(x => x.accel);
    for (const x of items) expect(ACCEL.test(x.accel), x.accel).toBe(true);
    const keys = items.map(x => x.accel); expect(new Set(keys).size).toBe(keys.length);
    // Les touches seules restent à la page (un espace tapé dans un champ ne doit pas lancer la lecture).
    for (const x of items) if (!/CmdOrCtrl/.test(x.accel!)) expect(x.shown, x.accel).toBe(true);
  });
});

describe('état du morceau', () => {
  it('rien à annuler, aucun clip : Annuler, Rétablir, Dupliquer, Scinder, Supprimer grisés', () => {
    for (const id of ['edit.undo', 'edit.redo', 'edit.duplicate', 'edit.split', 'edit.delete', 'edit.paste', 'track.mute']) expect(byId(base, id).enabled, id).toBe(false);
    expect(byId({ ...base, canUndo: true, clip: true }, 'edit.undo').enabled).toBe(true);
    expect(byId({ ...base, clip: true }, 'edit.split').enabled).toBe(true);
  });
  it('dans un champ de texte : Annuler, Copier, Coller et Tout sélectionner restent utilisables', () => {
    for (const id of ['edit.undo', 'edit.redo', 'edit.cut', 'edit.copy', 'edit.paste', 'edit.selectAll']) expect(byId({ ...base, text: true }, id).enabled, id).toBe(true);
    expect(byId(base, 'edit.selectAll').enabled).toBe(false);
  });
  it('cases cochées et textes qui suivent : boucle, métronome, lecture/pause, muet, geler/dégeler, onglet', () => {
    const tr = { mute: true, solo: false, frozen: true, canFreeze: false, tracks: 2 };
    const st = { ...base, loop: true, metro: false, playing: true, track: tr, tab: 'live' as const };
    expect(byId(st, 'tr.loop').checked).toBe(true); expect(byId(st, 'tr.metro').checked).toBe(false);
    expect(byId(st, 'tr.play').label).toBe('Pause'); expect(byId(base, 'tr.play').label).toBe('Lecture');
    expect(byId(st, 'track.mute').checked).toBe(true); expect(byId(st, 'track.freeze').label).toBe('Dégeler la piste');
    expect(byId(st, 'view.live').checked).toBe(true); expect(byId(st, 'view.editor').checked).toBe(false);
  });
  it('projets récents : dix au plus, avec « Effacer la liste » ; liste vide : une ligne grisée', () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ name: 'P' + i }));
    const sub = flat(menuSpec({ ...base, recent: many }, T(fr)).menus[1].items).find(x => x.label === 'Projets récents')!.sub!;
    expect(sub.filter(x => x.id?.startsWith('recent.')).length).toBe(10); expect(sub.at(-1)!.id).toBe('file.recentClear');
    const none = flat(menuSpec(base, T(fr)).menus[1].items).find(x => x.label === 'Projets récents')!.sub!;
    expect(none).toEqual([{ label: 'Aucun projet récent', enabled: false }]);
    expect(flat(menuSpec({ ...base, desk: false }, T(fr)).menus[1].items).some(x => x.label === 'Projets récents')).toBe(false);
  });
  it('menu du Dock : nouveau, ouvrir, cinq projets récents, lecture et enregistrement', () => {
    const d = menuSpec({ ...base, recent: Array.from({ length: 8 }, (_, i) => ({ name: 'P' + i })) }, T(fr)).dock;
    expect(d.filter(x => x.id?.startsWith('recent.')).length).toBe(5);
    expect(d.map(x => x.id).filter(Boolean)).toEqual(expect.arrayContaining(['file.new', 'file.open', 'tr.play', 'tr.rec']));
  });
});

describe('revérification par la version bureau', () => {
  const sent: [string, boolean][] = [];
  const send = (id: string, key: boolean) => sent.push([id, key]);
  it('construit les menus de la page et renvoie l’identifiant choisi', () => {
    const tpl = toTemplate(menuSpec({ ...base, recent: [{ name: 'Démo' }] }, T(fr)), send, 'darwin');
    expect(tpl.menus.map((m: { label: string }) => m.label)[1]).toBe('Fichier');
    const save = tpl.menus[1].submenu.find((x: { label?: string }) => x.label === 'Enregistrer');
    expect(save.accelerator).toBe('CmdOrCtrl+S'); save.click(null, null, { triggeredByAccelerator: true });
    expect(sent.at(-1)).toEqual(['file.save', true]);
    const play = tpl.menus[4].submenu.find((x: { label?: string }) => x.label === 'Lecture');
    expect(play.registerAccelerator).toBe(false);
    expect(tpl.menus.find((m: { label: string }) => m.label === 'Fenêtre').role).toBe('window');
    expect(tpl.dock.length).toBeGreaterThan(3);
  });
  it('chaque commande de la page passe la revérification (exp.mp3 était refusée à cause de son chiffre)', () => {
    for (const id of COMMANDS) expect(ID.test(id), id).toBe(true);
    const tpl = toTemplate(menuSpec(base, T(fr)), send, 'darwin');
    const ids: string[] = []; const walk = (xs: { id?: string; submenu?: unknown[] }[]) => { for (const x of xs) { if (x.id) ids.push(x.id); if (Array.isArray(x.submenu)) walk(x.submenu as never); } };
    walk(tpl.menus);
    expect(COMMANDS.filter(c => !ids.includes(c) && c !== 'file.recentClear')).toEqual([]);
  });
  it('refuse ce qui sort de la liste : rôle inconnu, identifiant bizarre, raccourci exotique, trop de niveaux', () => {
    const tpl = toTemplate({ menus: [{ label: 'X'.repeat(200), items: [
      { role: 'toggleDevTools', label: 'outils' }, { id: '../../etc', label: 'a' }, { id: 'file.save', label: 'b', accel: 'Cmd+Alt+Shift+Ctrl+F12' },
      { label: 'c', sub: [{ label: 'd', sub: [{ id: 'file.new', label: 'e' }] }] }, { label: 'sans rien' }] }], dock: [] }, send, 'linux');
    const items = tpl.menus[0].submenu;
    expect(tpl.menus[0].label.length).toBe(40);
    expect(items.map((x: { label?: string }) => x.label)).toEqual(['b', 'c']);
    expect(items[0].accelerator).toBeUndefined();
    expect(items[1].submenu).toEqual([]);
    expect(toTemplate({ nope: 1 }, send)).toBeNull();
  });
  it('rôles propres au Mac retirés ailleurs', () => {
    const tpl = toTemplate(menuSpec({ ...base, mac: false }, T(fr)), send, 'win32');
    const roles = tpl.menus.flatMap((m: { submenu: { role?: string }[] }) => m.submenu.map(x => x.role)).filter(Boolean);
    expect(roles).not.toContain('front'); expect(roles).not.toContain('services'); expect(roles).toContain('quit');
  });
});
