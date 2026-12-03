/**
 * Surfaces de contrôle (V29) : grilles de pads qui lancent les clips de la vue Live (colonnes = pistes, lignes = scènes)
 * et boutons de scène, avec leurs voyants allumés selon l'état (vide, clip, en attente, en lecture).
 * Profils : Novation Launchpad (mode programmeur), Launchkey (pads de session), Akai APC mini, Ableton Push (mode utilisateur).
 * Les numéros de notes et de couleurs viennent des guides de programmation publiés par les fabricants.
 */
import { engine } from './audio/engine';
import { midiAccess, mout } from './audio/midiout';
import { midiTaps } from './input';
import { ensureSession } from './model/session';
import { S } from './store';

export type Cell = { col: number; row: number } | { scene: number };
export type LedState = 'off' | 'clip' | 'queued' | 'playing' | 'scene';
export interface Surface {
  id: 'launchpad' | 'launchkey' | 'apc' | 'push';
  /** Nom des ports reconnus. */
  match: RegExp;
  cols: number; rows: number;
  /** Message reçu → case de la grille ou bouton de scène (null : pas pour la surface). */
  cell(d: ArrayLike<number>): Cell | null;
  /** Messages qui allument un voyant. */
  led(c: Cell, s: LedState): number[][];
  /** Messages envoyés au branchement (mode programmeur, mode session…). */
  hello?: number[][];
}

const on = (d: ArrayLike<number>) => (d[0] & 0xf0) === 0x90 && d[2] > 0;
/** Couleurs de la palette Novation (Launchpad, Launchkey) et de Push en mode utilisateur. */
const NOVA: Record<LedState, number> = { off: 0, clip: 45, queued: 13, playing: 21, scene: 3 };

export const SURFACES: Surface[] = [
  {
    // Launchpad X / Mini MK3 en mode programmeur : pad = 10 × ligne (1 en bas) + colonne (1 à gauche), scènes = CC 89, 79… 19.
    id: 'launchpad', match: /launchpad/i, cols: 8, rows: 8,
    cell(d) {
      const st = d[0] & 0xf0;
      if (on(d)) { const r = Math.floor(d[1] / 10), c = d[1] % 10; if (r >= 1 && r <= 8 && c >= 1 && c <= 8) return { col: c - 1, row: 8 - r }; }
      if (st === 0xb0 && d[2] > 0 && d[1] % 10 === 9) { const r = Math.floor(d[1] / 10); if (r >= 1 && r <= 8) return { scene: 8 - r }; }
      return null;
    },
    led(c, s) { return 'scene' in c ? [[0xb0, (8 - c.scene) * 10 + 9, NOVA[s]]] : [[s === 'queued' ? 0x91 : 0x90, (8 - c.row) * 10 + c.col + 1, NOVA[s]]]; },
    // Mode programmeur : Launchpad X (0C) et Mini MK3 (0D).
    hello: [[0xf0, 0x00, 0x20, 0x29, 0x02, 0x0c, 0x0e, 0x01, 0xf7], [0xf0, 0x00, 0x20, 0x29, 0x02, 0x0d, 0x0e, 0x01, 0xf7]],
  },
  {
    // Launchkey MK3 en mode DAW : pads de session, ligne du haut notes 96 à 103, ligne du bas 112 à 119 ; ▶ de scène = CC 104.
    id: 'launchkey', match: /launchkey/i, cols: 8, rows: 2,
    cell(d) {
      if (on(d) && (d[0] & 0x0f) === 0) { if (d[1] >= 96 && d[1] <= 103) return { col: d[1] - 96, row: 0 }; if (d[1] >= 112 && d[1] <= 119) return { col: d[1] - 112, row: 1 }; }
      if ((d[0] & 0xf0) === 0xb0 && d[1] === 104 && d[2] > 0) return { scene: 0 };
      return null;
    },
    led(c, s) { return 'scene' in c ? [[0xb0, 104, NOVA[s]]] : [[s === 'queued' ? 0x91 : 0x90, (c.row ? 112 : 96) + c.col, NOVA[s]]]; },
    hello: [[0x9f, 0x0c, 0x7f]],
  },
  {
    // APC mini : pads notes 0 à 63 (0 en bas à gauche), scènes notes 82 à 89 (de haut en bas). Voyants : 1 vert, 3 rouge, 5 jaune, 6 jaune clignotant.
    id: 'apc', match: /apc\s*mini/i, cols: 8, rows: 8,
    cell(d) {
      if (!on(d)) return null;
      if (d[1] <= 63) return { col: d[1] % 8, row: 7 - Math.floor(d[1] / 8) };
      if (d[1] >= 82 && d[1] <= 89) return { scene: d[1] - 82 };
      return null;
    },
    led(c, s) { const v = { off: 0, clip: 5, queued: 6, playing: 1, scene: 1 }[s]; return 'scene' in c ? [[0x90, 82 + c.scene, s === 'off' ? 0 : 1]] : [[0x90, (7 - c.row) * 8 + c.col, v]]; },
  },
  {
    // Push 1 et 2 en mode utilisateur : pads notes 36 (en bas à gauche) à 99, rangée par rangée ; boutons de scène CC 36 à 43.
    id: 'push', match: /ableton push|push 2|push2/i, cols: 8, rows: 8,
    cell(d) {
      if (on(d) && d[1] >= 36 && d[1] <= 99) { const i = d[1] - 36; return { col: i % 8, row: 7 - Math.floor(i / 8) }; }
      if ((d[0] & 0xf0) === 0xb0 && d[1] >= 36 && d[1] <= 43 && d[2] > 0) return { scene: 43 - d[1] };
      return null;
    },
    led(c, s) { return 'scene' in c ? [[0xb0, 43 - c.scene, s === 'off' ? 0 : 1]] : [[0x90, 36 + (7 - c.row) * 8 + c.col, NOVA[s]]]; },
  },
];

/** Surfaces actives : profil choisi par port de sortie et d'entrée ayant le même nom de base. `auto` : reconnues au nom. */
export const surf = { on: true, picked: {} as Record<string, Surface['id'] | 'none'>, offset: { col: 0, row: 0 } };
try { const v = JSON.parse(localStorage.getItem('kh-surfaces') || 'null'); if (v) { surf.on = v.on !== false; surf.picked = v.picked ?? {}; } } catch { /* stockage désactivé */ }
export const saveSurf = () => { try { localStorage.setItem('kh-surfaces', JSON.stringify({ on: surf.on, picked: surf.picked })); } catch { /* stockage désactivé */ } };

/** Profil d'un port (choisi à la main, sinon reconnu à son nom). */
export function surfaceFor(port: string): Surface | null {
  if (!surf.on) return null;
  const p = surf.picked[port];
  if (p === 'none') return null;
  return (p ? SURFACES.find(s => s.id === p) : SURFACES.find(s => s.match.test(port))) ?? null;
}

/** Appui reçu d'une surface : lance le clip de la case (ou arrête la piste sur une case vide), ou la scène. */
export function surfaceTap(d: Uint8Array | number[], port: string): boolean {
  const sf = surfaceFor(port); if (!sf) return false;
  const c = sf.cell(d); if (!c) return false;
  const p = S.project, scenes = ensureSession(p);
  if ('scene' in c) { const i = c.scene + surf.offset.row; if (i < scenes.length) void engine.launchScene(i); return true; }
  const tr = p.tracks[c.col + surf.offset.col], row = c.row + surf.offset.row;
  if (!tr || row >= scenes.length) return true;
  const clip = tr.slots?.[row];
  if (clip) void engine.press(tr.id, clip.id); else if (engine.liveActive.has(tr.id)) void engine.launch(tr.id, null);
  return true;
}

/** État d'une case pour son voyant. */
export function ledOf(col: number, row: number): LedState {
  const tr = S.project.tracks[col + surf.offset.col], clip = tr?.slots?.[row + surf.offset.row];
  if (!tr || !clip) return 'off';
  if (engine.liveQueued.get(tr.id) === clip.id) return 'queued';
  if (engine.playing && engine.mode === 'live' && engine.liveActive.get(tr.id)?.clipId === clip.id) return 'playing';
  return 'clip';
}

/** Dernier état envoyé à chaque voyant (on n'envoie que ce qui change). */
const sent = new Map<string, string>();
/** Allume les voyants de toutes les surfaces branchées. `force` : tout renvoyer (surface rebranchée). */
export function refreshSurfaces(force = false) {
  if (!surf.on) return;
  if (force) sent.clear();
  const scenes = S.project.scenes?.length ?? 0;
  for (const o of mout.outs) {
    const sf = surfaceFor(o.name); if (!sf) continue;
    const put = (key: string, msgs: number[][]) => { const v = JSON.stringify(msgs); if (sent.get(o.name + key) === v) return; sent.set(o.name + key, v); for (const m of msgs) try { o.send(m); } catch { /* port fermé */ } };
    for (let r = 0; r < sf.rows; r++) for (let c = 0; c < sf.cols; c++) put(`${c}:${r}`, sf.led({ col: c, row: r }, ledOf(c, r)));
    for (let r = 0; r < sf.rows; r++) put(`s${r}`, sf.led({ scene: r }, r + surf.offset.row < scenes ? 'scene' : 'off'));
  }
}
/** Branchement : messages d'accueil (mode programmeur), puis tous les voyants. */
export async function helloSurfaces() {
  await midiAccess();
  for (const o of mout.outs) { const sf = surfaceFor(o.name); for (const m of sf?.hello ?? []) try { o.send(m); } catch { /* message système refusé */ } }
  refreshSurfaces(true);
}
/** À brancher une fois au démarrage. */
export function installSurfaces() {
  midiTaps.push(surfaceTap);
  const prev = mout.onChange; mout.onChange = () => { prev(); void helloSurfaces(); };
}
