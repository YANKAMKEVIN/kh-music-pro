// Vue Session (V23) : grille de clips, scènes, réglages de lancement, passages entre la grille et l'arrangement,
// enregistrement d'une performance dans l'arrangement.
import { engine } from '../audio/engine';
import { t } from '../i18n';
import { addBuffer, commit, emit, findTrack, S } from '../store';
import {
  addScene, BAR, bpmAt, Clip, ClipLaunch, duplicateScene, ensureSession, moveSlot, newPatternClip, putInSlot, removeScene, Scene,
  slotToArrangement, stepDur, Track, uid, writePerformance, type PlayedSeg,
} from '../types';
import { toast } from '../ui/dom';
import { pickFiles } from './clips';

export function newScene(at?: number) { const i = addScene(S.project, at); commit(); return i; }
export function copyScene(i: number) { const j = duplicateScene(S.project, i); if (j >= 0) commit(); return j; }
export function deleteScene(i: number) { if (removeScene(S.project, i)) commit(); else toast(t('ses.lastScene')); }
/** Nom, tempo et signature d'une scène (une valeur absente retire le réglage). */
export function editScene(i: number, patch: Partial<Scene>) {
  const sc = ensureSession(S.project)[i]; if (!sc) return;
  Object.assign(sc, patch);
  for (const k of ['bpm', 'sig', 'den'] as const) if (sc[k] === undefined || sc[k] === 0) delete sc[k];
  if (!sc.sig) delete sc.den;
  commit();
}
/** Réglages de lancement d'un clip de la grille. */
export function setLaunch(c: Clip, patch: Partial<ClipLaunch>) {
  const l: ClipLaunch = { ...c.launch, ...patch };
  for (const k of Object.keys(l) as (keyof ClipLaunch)[]) if (l[k] === undefined) delete l[k];
  if (l.mode === 'trigger') delete l.mode;
  if (!l.legato) delete l.legato;
  if (l.follow === 'none') delete l.follow;
  if (l.follow2 === 'none') delete l.follow2;
  if (l.chance === undefined || l.chance >= 1) delete l.chance;
  if (!l.bars) delete l.bars;
  if (Object.keys(l).length) c.launch = l; else delete c.launch;
  commit();
}
/** Nouveau clip vide dans une case (instrument et batterie : un motif de la longueur des prises ; audio : un fichier à choisir). */
export function newSlotClip(tr: Track, i: number) {
  ensureSession(S.project);
  if (tr.type === 'audio') {
    pickFiles(async fs => {
      const f = fs[0];
      if (!f) return;
      try {
        const buf = await engine.decode(await f.arrayBuffer()), id = uid(); addBuffer(id, buf);
        const len = Math.max(1, Math.ceil(buf.duration / stepDur(S.project.bpm)));
        tr.slots![i] = { id: uid(), name: f.name.replace(/\.[^.]+$/, ''), start: 0, len, offset: 0, bufferId: id, gain: 1 };
        commit();
      } catch { toast(t('toast.badAudio', f.name), 'error'); }
    });
    return;
  }
  const c = newPatternClip(tr.type, 0, t('clip.new'));
  c.len = c.patLen = Math.max(1, S.project.liveLen) * BAR;
  if (c.drums) c.drums = c.drums.map(() => new Array(c.patLen!).fill(0));
  tr.slots![i] = c; S.selTrack = tr.id; S.selClip = c.id; commit();
}
export function deleteSlot(tr: Track, i: number) {
  if (!tr.slots?.[i]) return;
  if (S.selClip === tr.slots[i]!.id) S.selClip = '';
  tr.slots[i] = null; commit();
}
export function duplicateSlot(tr: Track, i: number) {
  const c = tr.slots?.[i]; if (!c) return;
  const k = putInSlot(S.project, tr, c); S.selClip = tr.slots![k]!.id; commit();
}
/** Déplace (ou copie, `copy`) le clip d'une case vers une autre case. */
export function moveSlotTo(from: Track, i: number, to: Track, j: number, copy = false) {
  if (from.type !== to.type) return toast(t('ses.wrongType'));
  if (moveSlot(S.project, from, i, to, j, copy)) commit();
}
/** Copie un clip de la grille dans l'arrangement, au pas `at` (par défaut : la tête de lecture, calée sur la mesure). */
export function slotToArr(tr: Track, i: number, at?: number, dst: Track = tr) {
  if (dst.type !== tr.type) return toast(t('ses.wrongType'));
  const c = slotToArrangement(tr, i, at ?? Math.round(engine.pos / BAR) * BAR);
  if (!c) return;
  if (dst !== tr) { tr.clips.splice(tr.clips.indexOf(c), 1); dst.clips.push(c); }
  S.selTrack = dst.id; S.selClip = c.id; commit(); toast(t('ses.toArr', c.name));
}
/** Copie un clip de l'arrangement dans une case de la grille (la première vide si `j` est absent). */
export function arrToSlot(trackId: string, clipId: string, toTrack?: string, j?: number) {
  const tr = findTrack(trackId), c = tr?.clips.find(x => x.id === clipId), dst = toTrack ? findTrack(toTrack) : tr;
  if (!tr || !c || !dst) return;
  if (dst.type !== tr.type) return toast(t('ses.wrongType'));
  const k = putInSlot(S.project, dst, c, j);
  commit(); toast(t('ses.toSlot', c.name, k + 1));
}
/** Arme (ou désarme) l'enregistrement de la performance dans l'arrangement. */
export function togglePerfRec() { engine.armPerf(!engine.perfArm); emit(); }

/**
 * Fin d'une performance enregistrée : chaque clip joué devient des clips de l'arrangement, à partir de la mesure où était la tête
 * de lecture ; les tempos des scènes deviennent des changements de tempo, et le morceau garde son tempo de départ.
 */
export function savePerformance(r: { segs: PlayedSeg[]; tempos: { s: number; bpm: number }[]; bpm0: number; base: number; start: number; end: number }) {
  const p = S.project, { base, start } = r, end = r.end - start;
  if (r.tempos.length) {
    const before = bpmAt({ ...p, bpm: r.bpm0 }, base), after = bpmAt({ ...p, bpm: r.bpm0 }, base + end);
    p.bpm = r.bpm0;
    const marks = p.tempos.filter(m => m.s < base || m.s > base + end);
    if (Math.abs(before - r.bpm0) > 1e-9) marks.push({ s: base, bpm: r.bpm0 });
    for (const m of r.tempos) marks.push({ s: base + Math.max(0, m.s - start), bpm: m.bpm });
    if (!marks.some(m => m.s === base + end)) marks.push({ s: base + end, bpm: after });
    p.tempos = marks.sort((a, b) => a.s - b.s).filter((m, k, a) => k === a.length - 1 || a[k + 1].s !== m.s);
    // Un premier changement au tout début vaut le tempo du morceau.
    if (p.tempos[0]?.s === 0) { p.bpm = p.tempos[0].bpm; p.tempos.shift(); }
  }
  writePerformance(p, r.segs, base, start, r.end);
  commit(); toast(t('ses.perfSaved', Math.max(1, Math.round(end / BAR))));
}
engine.onPerformance = savePerformance;
engine.onScene = () => emit();
