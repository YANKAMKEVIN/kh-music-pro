import { midiAccess } from './audio/midiout';
import { STRIP_MAP, StripField, stripSet } from './chain';
import { engine } from './audio/engine';
import { t } from './i18n';
import { S, commit, emit, findTrack } from './store';
import { barFloor, barIndex, barStep, BAR, CTL_REST, Clip, addScene, clipOn, ensureSession, slotOf, CtlKind, GRIDS, NPADS, Note, NoteExpr, Track, chordOf, newPatternClip, snapTo, stepDur } from './types';
import { CaptureLog } from './model/capture';
import { keyswitch } from './model/articulations';
import { stripById } from './model/racks';

/** Décalage d'octave du clavier d'ordinateur. */
export const kb = { octave: 0, chord: 1, arp: 'off' as 'off' | 'up' | 'down' | 'updown' | 'random', arpRate: 2, repeat: 0, /** Accord mémorisé (V28, chord trigger) : intervalles depuis la touche jouée, utilisés quand `chord` vaut 0. */ mem: [] as number[] };
interface Held { track: Track; midi: number; keys: number[]; notes: Note[]; clip?: Clip; start: number; arp?: boolean; live?: boolean }
/** Notes tenues, par piste et par touche (V28 : une touche peut jouer plusieurs pistes armées). */
const held = new Map<string, Held>();
const hk = (tr: Track, midi: number) => tr.id + ':' + midi;
const heldOf = (midi: number) => [...held.values()].filter(h => h.midi === midi);
/** Ce qui a été joué récemment, pour « Capturer » (V28). */
export const capLog = new CaptureLog();
const capStep = () => (engine.playing && engine.mode !== 'live' ? engine.currentStep() : null);
// CC64 : maintien tout-ou-rien, indépendant par canal MIDI. Les durées
// enregistrées vont jusqu'au relâchement de la pédale, donc l'export les conserve.
const pedals = new Set<number>();
const pedalNotes = new Map<number, Set<number>>();

/** Clip créé par la prise en cours sur chaque piste (`run` : instant de départ du transport, propre à chaque prise). */
const takes = new Map<string, { id: string; run: number }>();
// Plusieurs pistes armées (V28) s'enregistrent ensemble.
const isRec = (tr: Track) => engine.recording === 'midi' && engine.playing && (engine.recTrack === tr.id || !!tr.midiIn?.arm);

// ---------- Mode Live : clips enregistrés à la volée (suite, 21/11/2026) ----------
/** Clip de la prise à la volée en cours sur la piste, et position de ce qu'on joue maintenant. */
function liveSpot(tr: Track): { clip: Clip; local: number } | null {
  const at = engine.liveRecPos(tr.id), clip = at && clipOn(tr, at.clipId);
  return at && clip ? { clip, local: at.local } : null;
}
/** Même chose pour un son programmé à l'instant `t` (arpégiateur, répétition de notes : leur horloge joue un peu en avance). */
function liveSpotAt(tr: Track, t: number): { clip: Clip; local: number } | null {
  const ls = liveSpot(tr); if (!ls) return null;
  const local = ls.local + Math.max(0, t - engine.ctx.currentTime) / stepDur(S.project.bpm);
  return local < ls.clip.patLen! ? { clip: ls.clip, local } : null;
}
const hasContent = (c: Clip) => !!(c.notes?.length || c.drums?.some(r => r.some(Boolean)));
/**
 * Départ : un clip vide de la longueur choisie est ajouté après le dernier clip de la piste (il prend la ligne suivante
 * de la grille du Live). Fin : le projet est enregistré dans l'historique (Annuler retire la prise). Abandon : le clip
 * disparaît. Arrêt pendant la prise : on garde ce qui a été joué.
 */
engine.onLiveRec = (phase, r) => {
  const tr = findTrack(r.trackId);
  if (!tr || (tr.type !== 'synth' && tr.type !== 'drums')) return null;
  // Vue Session (V23) : la prise va dans la première case vide de la colonne (une scène est ajoutée s'il n'y en a plus).
  if (phase === 'start') {
    const clip = newPatternClip(tr.type, 0, t('clip.take'));
    clip.len = clip.patLen = r.bars * BAR;
    if (clip.drums) clip.drums = clip.drums.map(() => new Array(clip.patLen!).fill(0));
    ensureSession(S.project);
    let k = tr.slots!.findIndex(x => !x); if (k < 0) k = addScene(S.project);
    tr.slots![k] = clip; S.selClip = clip.id; emit();
    return clip.id;
  }
  const k = slotOf(tr, r.clipId ?? ''), clip = k >= 0 ? tr.slots![k] : null;
  if (!clip) return null;
  for (const h of held.values()) if (h.clip === clip) { for (const n of h.notes) n.l = Math.max(n.l, clip.patLen! - n.s); h.clip = undefined; }   // notes encore tenues : jusqu'à la fin du clip (le son continue jusqu'au relâchement)
  if (phase === 'cancel' || (phase === 'stop' && !hasContent(clip))) { tr.slots![k] = null; emit(); return null; }
  commit();
  return clip.id;
};

/** Trouve (ou crée) le clip sous la tête de lecture et renvoie la position locale à écrire. */
function recSpot(tr: Track, at?: number): { clip: Clip; local: number } {
  const p = S.project, ls = barStep(p, p.loopStart), le = barStep(p, p.loopStart + p.loopLen);
  let abs = at ?? Math.round(engine.currentStep());
  if (p.loop && abs > le - 1e-6 && abs < le + 1) abs = ls + (abs - le);
  let clip = tr.clips.find(c => abs >= c.start && abs < c.start + c.len);
  // Une prise jouée sur plusieurs mesures reste un seul clip : le clip créé par cette même prise s'allonge
  // jusqu'à la mesure jouée, tant qu'aucun autre clip ne se trouve entre les deux.
  const take = takes.get(tr.id);
  const prev = !clip && take && take.run === engine.runStart ? tr.clips.find(c => c.id === take.id) : undefined;
  if (prev && abs >= prev.start + prev.len && !(p.loop && abs >= ls && abs < le)) {
    const end = barStep(p, barIndex(p, abs) + 1);
    const next = Math.min(...tr.clips.filter(c => c !== prev && c.start >= prev.start + prev.len).map(c => c.start), Infinity);
    if (next >= end && end - prev.start <= 128) {
      prev.len = end - prev.start; prev.patLen = prev.len;
      if (prev.drums) { const n = Math.round(prev.patLen * (prev.res ?? 1)); prev.drums = prev.drums.map(r => Array.from({ length: n }, (_, i) => r[i] ?? 0)); }
      clip = prev;
    }
  }
  if (!clip) {
    let start = barFloor(p, abs), len = barStep(p, barIndex(p, abs) + 1) - start;
    if (p.loop && abs >= ls && abs < le) { start = ls; len = le - ls; }
    const next = Math.min(...tr.clips.filter(c => c.start > abs).map(c => c.start), Infinity);
    len = Math.min(len, next - start);
    clip = newPatternClip(tr.type, start, t('clip.take'));
    clip.len = len; clip.patLen = Math.min(len, 128);
    if (clip.drums) clip.drums = clip.drums.map(() => new Array(clip!.patLen!).fill(0));
    tr.clips.push(clip); S.selClip = clip.id;
    if (isRec(tr)) takes.set(tr.id, { id: clip.id, run: engine.runStart });
  }
  return { clip, local: (abs - clip.start + clip.offset) % clip.patLen! };
}

/** L'écriture est différée : sinon le séquenceur rejouerait aussitôt la note qu'on vient de jouer. */
const later = (fn: () => void) => setTimeout(() => { fn(); emit(); }, 300);

/** Pads maintenus, pour la répétition de notes (roulements). */
const rolls = new Map<number, Track>();
let rollT = 0, clock = 0;
function ensureClock() { if (!clock) clock = window.setInterval(() => { arpFree(); rollFree(); if (!arp.keys.length && !rolls.size) { clearInterval(clock); clock = 0; } }, 25); }
function rollFree() {
  if (!rolls.size || !kb.repeat || engine.grid()) { rollT = 0; return; }
  const now = engine.ctx.currentTime, d = kb.repeat * stepDur(S.project.bpm);
  if (rollT < now) rollT = now + d;
  while (rollT < now + 0.1) {
    for (const [row, tr] of rolls) {
      engine.padAt(tr, row, rollT, 0.85);
      const ls = liveSpotAt(tr, rollT);   // prise à la volée du Live : les coups répétés sont rangés comme les autres
      if (ls) ls.clip.drums![row][cellOf(ls.clip, ls.local)] = 0.85;
    }
    rollT += d;
  }
}

const cellOf = (clip: Clip, local: number) => { const n = clip.drums![0].length; return Math.round(local * (clip.res ?? 1)) % n; };

export function padHit(row: number, vel = 1, track?: Track) {
  const tr = track ?? findTrack(S.selTrack);
  if (!tr || tr.type !== 'drums' || row < 0 || row >= NPADS) return;
  engine.pad(tr, row, vel);
  capLog.on(tr.id, true, row, vel, engine.ctx.currentTime, capStep());
  // La frappe est rangée dans la case la plus proche, selon la résolution du motif.
  if (isRec(tr)) { const { clip, local } = recSpot(tr, engine.currentStep()); const v = Math.round(Math.max(0.01, Math.min(1, vel)) * 100) / 100; later(() => { clip.drums![row][cellOf(clip, local)] = v; }); }
  else { const ls = liveSpot(tr); if (ls) ls.clip.drums![row][cellOf(ls.clip, ls.local)] = Math.round(Math.max(0.01, Math.min(1, vel)) * 100) / 100; }   // prise à la volée du Live : le clip ne joue pas encore, écriture immédiate
  if (kb.repeat) { rolls.set(row, tr); ensureClock(); }
}
export function padRelease(row: number) { rolls.delete(row); }

// ---------- Arpégiateur : les notes tenues sont égrenées en rythme ----------
const arp = { keys: [] as number[], track: null as Track | null, vel: 0.8, idx: 0, nextT: 0 };
function arpPick(): number {
  const ks = [...new Set(arp.keys)].sort((a, b) => a - b), n = ks.length, k = arp.idx++;
  if (kb.arp === 'down') return ks[n - 1 - (k % n)];
  if (kb.arp === 'random') return ks[Math.floor(Math.random() * n)];
  if (kb.arp === 'updown') { const per = Math.max(1, 2 * n - 2), j = k % per; return ks[j < n ? j : per - j]; }
  return ks[k % n];
}
/** En lecture : calé sur les pas du séquenceur, et enregistré si l'enregistrement est armé. */
engine.onStep = (s, t) => {
  if (kb.repeat && rolls.size && s % kb.repeat === 0) for (const [row, rt] of rolls) {
    engine.padAt(rt, row, t, 0.85);
    if (isRec(rt)) { const { clip, local } = recSpot(rt, s); later(() => { clip.drums![row][cellOf(clip, local)] = 0.85; }); }
  }
  const tr = arp.track;
  if (!tr || !arp.keys.length || s % kb.arpRate) return;
  const m = arpPick();
  engine.playAt(tr, m, t, kb.arpRate * stepDur(S.project.bpm) * 0.8, arp.vel);
  if (isRec(tr)) {
    const { clip, local } = recSpot(tr, s), note: Note = { p: m, s: local, l: Math.max(1, Math.min(kb.arpRate, clip.patLen! - local)), v: Math.round(arp.vel * 100) / 100 };
    later(() => { clip.notes!.push(note); });
  }
};
/** À l'arrêt : horloge libre au tempo du projet. */
function arpFree() {
  const tr = arp.track;
  if (!tr || !arp.keys.length || engine.grid()) { arp.nextT = 0; return; }
  const now = engine.ctx.currentTime, d = kb.arpRate * stepDur(S.project.bpm);
  if (arp.nextT < now) arp.nextT = now + 0.01;
  while (arp.nextT < now + 0.1) {
    const m = arpPick();
    engine.playAt(tr, m, arp.nextT, d * 0.8, arp.vel);
    // Prise à la volée du Live : chaque note égrenée est rangée dans le clip, calée sur la grille du piano roll
    // (ou sur le pas de l'arpégiateur s'il est plus fin), d'une durée d'un pas d'arpège.
    const ls = liveSpotAt(tr, arp.nextT);
    if (ls) {
      const g = Math.min(GRIDS[S.grid] ?? 1, kb.arpRate), at = Math.min(snapTo(ls.local, g), ls.clip.patLen! - g);
      if (!ls.clip.notes!.some(n => n.p === m && Math.abs(n.s - at) < 1e-6)) ls.clip.notes!.push({ p: m, s: Math.max(0, at), l: Math.max(g, Math.min(kb.arpRate, ls.clip.patLen! - at)), v: Math.round(arp.vel * 100) / 100 });
      emit();
    }
    arp.nextT += d;
  }
}
function arpAdd(tr: Track, keys: number[], vel: number) {
  if (!arp.keys.length) { arp.idx = 0; arp.nextT = 0; }
  arp.track = tr; arp.vel = vel; arp.keys.push(...keys);
  engine.ctx.resume(); engine.sync();
  // Premier coup au prochain battement de l'horloge : les notes d'un accord plaqué ont le temps d'arriver.
  ensureClock();
}
function arpRemove(keys: number[]) {
  for (const k of keys) { const i = arp.keys.indexOf(k); if (i >= 0) arp.keys.splice(i, 1); }
}

/**
 * Pistes qui reçoivent une touche (V28) : les pistes armées dont le canal et la zone de touches conviennent ; sinon la piste
 * choisie (si sa zone le permet). `ch` : canal MIDI 1..16 du message, 0 pour le clavier de l'ordinateur et l'écran.
 */
export function targetsFor(midi: number, ch = 0): Track[] {
  const ok = (tr: Track) => !tr.midiIn || ((!tr.midiIn.ch || !ch || tr.midiIn.ch === ch) && midi >= tr.midiIn.lo && midi <= tr.midiIn.hi);
  const armed = S.project.tracks.filter(tr => tr.midiIn?.arm && (tr.type === 'synth' || tr.type === 'drums') && ok(tr));
  if (armed.length || S.project.tracks.some(tr => tr.midiIn?.arm)) return armed;
  const tr = findTrack(S.selTrack);
  return tr && ok(tr) ? [tr] : [];
}
/** Intervalles de l'accord joué par une touche : accord mémorisé, accord de la gamme, ou la note seule. */
function keysOf(midi: number) {
  if (kb.chord === 0 && kb.mem.length) return kb.mem.map(i => midi + i).filter(k => k >= 0 && k <= 127);
  return kb.chord > 1 ? chordOf(S.project, midi, kb.chord) : [midi];
}
export function noteOn(midi: number, vel = 0.8, ch = 0) {
  if (!Number.isFinite(midi)) return;
  for (const tr of targetsFor(midi, ch)) noteOnTrack(tr, midi, vel);
}
function noteOnTrack(tr: Track, midi: number, vel: number) {
  if (tr.type === 'drums') return padHit(midi - 36, vel, tr);
  if (tr.type !== 'synth' || held.has(hk(tr, midi)) || midi < 0 || midi > 127) return;
  // Articulations (V39) : sur une piste d'orchestre, les touches les plus graves changent la façon de jouer, sans son.
  const ks = keyswitch(tr.synth, midi);
  if (ks >= 0) { if (ks) tr.art = ks; else delete tr.art; emit(); return; }
  // Accords à un doigt : une touche joue l'accord construit dans la gamme du projet (ou l'accord mémorisé).
  const keys = keysOf(midi);
  const h: Held = { track: tr, midi, keys, notes: [], start: engine.currentStep(), arp: kb.arp !== 'off' && tr.id === S.selTrack };
  if (h.arp) { arpAdd(tr, keys, vel); held.set(hk(tr, midi), h); return; }
  for (const k of keys) { engine.noteOn(tr, k, vel, mpe.on); capLog.on(tr.id, false, k, vel, engine.ctx.currentTime, capStep(), tr.art); }
  if (isRec(tr)) {
    // Les notes jouées sont calées sur la grille choisie dans le piano roll.
    const g = GRIDS[S.grid] ?? 1, { clip, local } = recSpot(tr, snapTo(engine.currentStep(), g));
    h.notes = keys.map(k => ({ p: k, s: Math.min(snapTo(local, g), clip.patLen! - g), l: g, v: Math.round(vel * 100) / 100, ...(tr.art ? { art: tr.art } : {}) })); h.clip = clip;
    later(() => { clip.notes!.push(...h.notes); });
  } else {
    const ls = liveSpot(tr);
    if (ls) {
      const g = GRIDS[S.grid] ?? 1, s0 = Math.min(snapTo(ls.local, g), ls.clip.patLen! - g);
      h.notes = keys.map(k => ({ p: k, s: Math.max(0, s0), l: g, v: Math.round(vel * 100) / 100, ...(tr.art ? { art: tr.art } : {}) })); h.clip = ls.clip; h.live = true;
      ls.clip.notes!.push(...h.notes); emit();
    }
  }
  held.set(hk(tr, midi), h);
}

/** Notes tenues sur la piste choisie (pour mémoriser un accord). */
export const heldKeys = () => [...held.values()].filter(h => h.track.id === S.selTrack).flatMap(h => h.keys);

export function noteOff(midi: number) {
  const hs = heldOf(midi);
  if (!hs.length) { padRelease(midi - 36); return; }
  for (const h of hs) {
    held.delete(hk(h.track, midi));
    if (h.arp) { arpRemove(h.keys); continue; }
    for (const k of h.keys) { engine.noteOff(h.track, k); capLog.off(h.track.id, k, engine.ctx.currentTime, capStep()); }
    if (h.clip) {
      let d = engine.currentStep() - h.start;
      if (d < 0) d += h.live ? 0 : barStep(S.project, S.project.loopStart + S.project.loopLen) - barStep(S.project, S.project.loopStart);
      const g = GRIDS[S.grid] ?? 1;
      for (const n of h.notes) n.l = Math.max(g, Math.min(snapTo(d, g), h.clip.patLen! - n.s));
    }
  }
}

// ---------- MPE (V28) : chaque note sur son propre canal, avec sa hauteur, sa pression et sa glisse ----------
/** Réglage du clavier MPE : `range` = amplitude du pitch bend par note, en demi-tons (48 pour la plupart des contrôleurs). */
export const mpe = { on: false, range: 48 };
try { const m = JSON.parse(localStorage.getItem('kh-mpe') || 'null'); if (m) Object.assign(mpe, { on: !!m.on, range: Number(m.range) || 48 }); } catch { /* stockage désactivé */ }
export const saveMpe = () => { try { localStorage.setItem('kh-mpe', JSON.stringify(mpe)); } catch { /* stockage désactivé */ } };
/** Note en cours par canal membre (1..15), et dernier point écrit par expression. */
const mpeNote = new Map<number, number>();
const mpeLast = new Map<string, number>();
/** Expression reçue pour la note du canal : jouée sur sa voix et, si on enregistre, écrite dans la note (`x`). */
export function mpeExpr(midi: number, kind: keyof NoteExpr, v: number) {
  for (const h of heldOf(midi)) {
    for (const k of h.keys) engine.noteExpr(h.track, k, kind, v);
    if (!h.notes.length) continue;
    const at = Math.max(0, engine.currentStep() - h.start), key = h.track.id + ':' + midi + ':' + kind, last = mpeLast.get(key);
    if (last !== undefined && at - last < 1 / 32) continue;   // courbe allégée : au plus un point par 1/32 de pas
    mpeLast.set(key, at);
    for (const n of h.notes) { const x = n.x ??= {}; (x[kind] ??= []).push({ s: Math.round(at * 1000) / 1000, v: Math.round(v * 1000) / 1000 }); }
  }
}

// ---------- Contrôles joués (V19) : pitch bend, molette de modulation, aftertouch ----------
/** Dernier point enregistré par contrôle (clip, position dans le motif, valeur) : sert à alléger la courbe et à remplacer l'ancienne. */
const ctlRec = new Map<CtlKind, { clip: string; s: number; v: number }>();
/** Contrôle reçu (MIDI ou molettes à l'écran) : joué sur la piste choisie et, si l'enregistrement est armé, écrit dans le clip. */
export function ctlIn(k: CtlKind, value: number) {
  const tr = findTrack(S.selTrack);
  if (!tr || tr.type !== 'synth' || !Number.isFinite(value)) return;
  const v = Math.round(Math.max(k === 'pb' ? -1 : 0, Math.min(1, value)) * 1000) / 1000;
  engine.ctl(tr, k, v);
  // Prise à la volée du Live : le clip ne joue pas encore, la courbe s'écrit tout de suite.
  const live = isRec(tr) ? null : liveSpot(tr);
  if (!isRec(tr) && !live) return;
  const { clip, local } = live ?? recSpot(tr, engine.currentStep()), s = Math.round(local * 1000) / 1000, last = ctlRec.get(k);
  const same = last && last.clip === clip.id;
  // Courbe allégée : au plus un point par 1/32 de pas, sauf pour le retour au repos (une molette relâchée doit revenir à zéro exactement).
  if (same && last.v === v) return;
  if (same && s >= last.s && s - last.s < 1 / 32 && v !== CTL_REST[k]) return;
  const from = same && s > last.s && s - last.s < 4 ? last.s : s - 1e-6;
  ctlRec.set(k, { clip: clip.id, s, v });
  const write = () => {
    const ctl = clip.ctl ??= {};
    // En repassant sur une zone déjà jouée (boucle), le nouveau geste remplace l'ancien.
    const pts = (ctl[k] ?? []).filter(p => !(p.s > from && p.s <= s));
    pts.push({ s, v }); pts.sort((a, b) => a.s - b.s); ctl[k] = pts;
  };
  if (live) { write(); emit(); } else later(write);
}
const bendOf = (lsb: number, msb: number) => { const x = ((msb << 7) | lsb) - 8192; return x / (x < 0 ? 8192 : 8191); };

export function allNotesOff() { ctlRec.clear(); pedals.clear(); pedalNotes.clear(); mpeNote.clear(); mpeLast.clear(); for (const m of new Set([...held.values()].map(h => h.midi))) noteOff(m); rolls.clear(); }
engine.onStop = allNotesOff;

// ---------- Clavier maître MIDI ----------
export const midi = { inputs: 0, supported: 'requestMIDIAccess' in navigator, onChange: () => { } };

export async function connectMidi(): Promise<number> {
  const acc = await midiAccess();
  if (!acc) throw new Error('midi');
  const hook = () => {
    allNotesOff(); // un débranchement ne doit jamais laisser une note tenue
    midi.inputs = acc.inputs.size;
    acc.inputs.forEach(i => { i.onmidimessage = e => { if (e.data) onMidi(e.data, i.name ?? ''); }; });
    midi.onChange();
  };
  acc.addEventListener('statechange', hook); hook();
  return midi.inputs;
}
/** Messages reçus avant tout traitement (V29 : horloge reçue, surfaces de contrôle). Renvoie vrai si le message est consommé. */
export const midiTaps: ((d: Uint8Array | number[], port: string) => boolean)[] = [];

// ---------- Assignation des boutons d'un contrôleur (messages CC) ----------
/** cible = « index de piste:paramètre » ou « m:paramètre » pour le général. */
export const RANGES: Record<string, [number, number]> = { vol: [0, 1.25], pan: [-1, 1], filter: [-1, 1], drive: [0, 1], rev: [0, 1], dly: [0, 1], duck: [0, 1], chorus: [0, 1], trem: [0, 1], crush: [0, 1], master: [0, 1.25] };
export const learn = { on: false, target: '', map: {} as Record<string, string>, onChange: () => { } };
try { learn.map = JSON.parse(localStorage.getItem('kh-midimap') || '{}'); } catch { /* stockage désactivé */ }
const saveMap = () => { try { localStorage.setItem('kh-midimap', JSON.stringify(learn.map)); } catch { /* stockage désactivé */ } };
export function clearMidiMap() { learn.map = {}; learn.target = ''; saveMap(); learn.onChange(); }
export const ccOf = (target: string) => Object.keys(learn.map).find(cc => learn.map[cc] === target);

let ccTimer = 0;
/**
 * Cible d'un réglage quelconque (V28) : `fx:<tranche>:<effet>:<réglage>:<min>:<max>:<pas>` (effet d'une tranche, général compris)
 * ou `syn:<piste>:<réglage>:<min>:<max>:<pas>` (instrument). La plage voyage avec la cible : le bouton marche même fenêtre fermée.
 */
export const fxTarget = (stripId: string, insId: string, k: string, min: number, max: number, step: number) => `fx:${stripId}:${insId}:${k}:${min}:${max}:${step}`;
export const synTarget = (trackId: string, k: string, min: number, max: number, step: number) => `syn:${trackId}:${k}:${min}:${max}:${step}`;
function applyAny(target: string, v: number): boolean {
  const f = target.split(':');
  if (f[0] !== 'fx' && f[0] !== 'syn') return false;
  const [min, max, step] = f.slice(-3).map(Number), raw = min + (max - min) * v, val = step > 0 ? Math.round(raw / step) * step : raw;
  const num = Math.round(Math.max(min, Math.min(max, val)) * 1e6) / 1e6;
  if (f[0] === 'fx') { const ins = stripById(S.project, f[1])?.inserts.find(i => i.id === f[2]); if (!ins) return true; ins.p[f[3]] = num; }
  else { const tr = findTrack(f[1]); if (!tr?.synth) return true; (tr.synth as unknown as Record<string, number>)[f[2]] = num; }
  engine.sync();
  // Les fenêtres (effets) ne sont pas redessinées : le curseur relié suit ici, valeur affichée comprise.
  if (typeof document !== 'undefined') document.querySelectorAll<HTMLInputElement>(`input[data-map="${target.replace(/["\\]/g, '')}"]`).forEach(el => { el.value = String(num); el.dispatchEvent(new Event('input')); });
  clearTimeout(ccTimer); ccTimer = window.setTimeout(emit, 120);
  return true;
}
function applyCC(target: string, v: number) {
  if (applyAny(target, v)) return;
  const [who, prm] = target.split(':'), [lo, hi] = RANGES[prm] ?? [0, 1], val = Math.round((lo + (hi - lo) * v) * 100) / 100, p = S.project;
  if (who === 'm') { if (prm === 'master') p.master = val; else p.filter = Math.abs(val) < 0.04 ? 0 : val; }
  else {
    const tr = p.tracks[+who]; if (!tr) return;
    const v = (prm === 'pan' || prm === 'filter') && Math.abs(val) < 0.04 ? 0 : val;
    // Tranche en chaîne d'effets : un réglage de tranche pilote l'effet correspondant de la chaîne (rien s'il n'y en a pas).
    if (prm in STRIP_MAP) stripSet(tr, prm as StripField, v); else (tr as unknown as Record<string, number>)[prm] = v;
  }
  engine.sync();
  clearTimeout(ccTimer); ccTimer = window.setTimeout(emit, 120); // l'affichage suit, sans ralentir le geste
}

export function onMidi(d: Uint8Array | number[], port = '') {
  for (const tap of midiTaps) if (tap(d, port)) return;
  if (d.length < 2 || !d.every(x => Number.isInteger(x) && x >= 0 && x <= 255)) return;
  const cmd = d[0] & 0xf0;
  const channel = d[0] & 0x0f;
  // MPE (V28) : sur les canaux membres (2 à 16), pitch bend, pression et glisse (CC74) ne touchent que la note du canal.
  if (mpe.on && channel > 0) {
    const m = mpeNote.get(channel);
    if (cmd === 0xd0) { if (m !== undefined) mpeExpr(m, 'pr', d[1] / 127); return; }
    if (cmd === 0xe0 && d.length >= 3) { if (m !== undefined) mpeExpr(m, 'pb', bendOf(d[1], d[2]) * mpe.range); return; }
    if (cmd === 0xb0 && d.length >= 3 && d[1] === 74) { if (m !== undefined) mpeExpr(m, 'sl', d[2] / 127); return; }
    if (cmd === 0x90 && d.length >= 3 && d[2] > 0) { mpeNote.set(channel, d[1]); }
    else if ((cmd === 0x80 || cmd === 0x90) && mpeNote.get(channel) === d[1]) mpeNote.delete(channel);
  }
  // Aftertouch de canal : un seul octet de données.
  if (cmd === 0xd0) { ctlIn('at', d[1] / 127); return; }
  if (d.length < 3) return;
  if (cmd === 0xe0) { ctlIn('pb', bendOf(d[1], d[2])); return; }
  // Aftertouch polyphonique (par touche) : ramené à une pression commune à la piste.
  if (cmd === 0xa0) { ctlIn('at', d[2] / 127); return; }
  if (cmd === 0xb0) {
    // Molette de modulation, sauf si elle a été assignée à un réglage du mixeur (ou pendant l'assignation).
    if (d[1] === 1 && !learn.on && !learn.map['1']) { ctlIn('mod', d[2] / 127); return; }
    if (d[1] === 64) {
      if (d[2] >= 64) pedals.add(channel);
      else { pedals.delete(channel); for (const n of pedalNotes.get(channel) ?? []) noteOff(n); pedalNotes.delete(channel); }
      return;
    }
    if (d[1] === 120 || d[1] === 123) { allNotesOff(); return; }
    const cc = String(d[1]);
    if (learn.on && learn.target) {
      for (const k of Object.keys(learn.map)) if (learn.map[k] === learn.target) delete learn.map[k];
      learn.map[cc] = learn.target; learn.target = ''; saveMap(); learn.onChange();
    } else if (learn.map[cc]) applyCC(learn.map[cc], d[2] / 127);
    return;
  }
  if (cmd === 0x90 && d[2] > 0) {
    if (pedalNotes.get(channel)?.delete(d[1])) noteOff(d[1]); // une répétition réattaque la note
    noteOn(d[1], d[2] / 127, channel + 1);
  } else if (cmd === 0x80 || cmd === 0x90) {
    if (pedals.has(channel) && heldOf(d[1]).some(h => !h.arp)) {
      const notes = pedalNotes.get(channel) ?? new Set<number>(); notes.add(d[1]); pedalNotes.set(channel, notes);
    } else noteOff(d[1]);
  }
}
