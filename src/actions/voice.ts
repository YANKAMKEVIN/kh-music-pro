// V27 — voix et audio fin : notes de la voix, repères de warp, algorithme d'étirement, enveloppe de clip, consolidation.
import { renderOffline } from '../audio/render';
import { analyzeVoice, edited, renderFlex } from '../audio/flex';
import { onsets, type StretchAlgo } from '../audio/stretch';
import { beatOfTime, cleanMarks } from '../audio/warp';
import { t } from '../i18n';
import { addBuffer, buffers, commit, findClip, S } from '../store';
import { bpmAt, newTrack, srcStep, timeOf, uid, type Clip, type FlexNote, type Pt, type Track } from '../types';
import { toast } from '../ui/dom';
import { selectedClips } from './clips';

const audioClip = (): { track: Track; clip: Clip; buf: AudioBuffer } | null => {
  const f = findClip(S.selClip), buf = f?.clip.bufferId ? buffers.get(f.clip.bufferId) : undefined;
  return f && buf && f.track.type === 'audio' ? { track: f.track, clip: f.clip, buf } : null;
};

// ---------- Algorithme d'étirement ----------
export function setAlgo(a: StretchAlgo) {
  const f = audioClip(); if (!f) return;
  if (a === 'complex') delete f.clip.algo; else f.clip.algo = a;
  commit();
}

// ---------- Transitoires et repères de warp ----------
/** Transitoires du son (secondes), au plus une toutes les 50 ms. */
export function transients(buf: AudioBuffer): number[] {
  const out: number[] = [];
  for (const s of onsets(buf.getChannelData(0), buf.sampleRate)) { const x = s / buf.sampleRate; if (!out.length || x - out[out.length - 1] > 0.05) out.push(x); }
  return out;
}
/** Le clip suit le tempo (il faut un tempo d'origine pour placer les repères) : activé au besoin. */
function ensureWarp(c: Clip) { if (!c.warp) { c.warp = true; c.srcBpm ??= bpmAt(S.project, c.start); } }
/**
 * Ajoute un repère à l'instant `t` du son (secondes), à sa place actuelle sur la grille : rien ne bouge tant qu'on ne le
 * déplace pas. Calé sur une transitoire à moins de 30 ms. Renvoie l'indice du repère, ou -1.
 */
export function addWarpMark(t0: number): number {
  const f = audioClip(); if (!f) return -1;
  const c = f.clip; ensureWarp(c);
  const tr = transients(f.buf).find(x => Math.abs(x - t0) < 0.03), at = tr ?? t0;
  const marks = cleanMarks(c.marks, f.buf.duration);
  if (marks.some(m => Math.abs(m.t - at) < 0.02) || at <= 0.01 || at >= f.buf.duration - 0.01) return -1;
  const b = Math.round(beatOfTime(marks, c.srcBpm!, at) * 1000) / 1000;
  c.marks = cleanMarks([...marks, { t: at, b }], f.buf.duration);
  commit();
  return c.marks.findIndex(m => m.t === at);
}
/** Déplace le repère `i` sur la grille (pas) : borné entre ses voisins. */
export function moveWarpMark(i: number, b: number, save = true) {
  const f = audioClip(); if (!f?.clip.marks?.[i]) return;
  const m = f.clip.marks, lo = (m[i - 1]?.b ?? 0) + 0.1, hi = (m[i + 1]?.b ?? Infinity) - 0.1;
  m[i].b = Math.round(Math.max(lo, Math.min(hi, b)) * 1000) / 1000;
  if (save) commit();
}
export function removeWarpMark(i: number) {
  const f = audioClip(); if (!f?.clip.marks?.[i]) return;
  f.clip.marks.splice(i, 1); if (!f.clip.marks.length) delete f.clip.marks;
  commit();
}
/** Un repère sur chaque transitoire, chacun recalé sur la double-croche la plus proche (« quantifier » le son). */
export function marksOnTransients(quantize = true): number {
  const f = audioClip(); if (!f) return 0;
  const c = f.clip; ensureWarp(c);
  const old = cleanMarks(c.marks, f.buf.duration), list = transients(f.buf).filter(x => x > 0.02 && x < f.buf.duration - 0.02);
  const marks = list.map(x => { const b = beatOfTime(old, c.srcBpm!, x); return { t: x, b: quantize ? Math.max(0.1, Math.round(b)) : b }; });
  c.marks = cleanMarks(marks, f.buf.duration);
  if (!c.marks.length) delete c.marks;
  commit(); toast(t('wm.placed', c.marks?.length ?? 0));
  return c.marks?.length ?? 0;
}
export function clearWarpMarks() { const f = audioClip(); if (!f?.clip.marks) return; delete f.clip.marks; commit(); }

// ---------- Enveloppe de clip ----------
/** Ajoute ou remplace un point de l'enveloppe de volume (`s` en pas depuis le début du clip, `v` de 0 à 1). */
export function setEnvPoint(s: number, v: number, save = true): Pt | null {
  const f = findClip(S.selClip); if (!f || f.track.type !== 'audio') return null;
  const c = f.clip, pt = { s: Math.max(0, Math.min(c.len, s)), v: Math.max(0, Math.min(1, v)) };
  c.env = [...(c.env ?? []).filter(x => Math.abs(x.s - pt.s) > 1e-6), pt].sort((a, b) => a.s - b.s);
  if (save) commit();
  return pt;
}
export function removeEnvPoint(s: number) {
  const f = findClip(S.selClip); if (!f?.clip.env) return;
  f.clip.env = f.clip.env.filter(x => Math.abs(x.s - s) > 1e-6); if (!f.clip.env.length) delete f.clip.env;
  commit();
}
export function clearEnv() { const f = findClip(S.selClip); if (!f?.clip.env) return; delete f.clip.env; commit(); }

// ---------- Notes de la voix ----------
/** Trouve les notes de la voix du clip (à partir de son son d'origine, s'il a déjà été retouché). Renvoie le nombre de notes. */
export function analyzeFlex(): number {
  const f = audioClip(); if (!f) return 0;
  const c = f.clip, src = c.flex ? buffers.get(c.flex.src) : f.buf;
  if (!src) return 0;
  const notes = analyzeVoice(src);
  if (!notes.length) { toast(t('flex.none'), 'error'); return 0; }
  // Les retouches déjà faites sont gardées sur les notes retrouvées au même endroit.
  const old = c.flex?.notes ?? [];
  for (const n of notes) { const o = old.find(x => Math.abs(x.t0 - n.t0) < 0.03 && Math.abs(x.t1 - n.t1) < 0.06); if (o) Object.assign(n, { shift: o.shift, vib: o.vib, len: o.len }); }
  c.flex = { src: c.flex?.src ?? c.bufferId!, notes };
  commit(); toast(t('flex.found', notes.length));
  return notes.length;
}
/** Recalcule le son retouché après un changement de notes (le son d'origine ne change jamais). */
export function applyFlex(save = true) {
  const f = findClip(S.selClip), c = f?.clip, src = c?.flex ? buffers.get(c.flex.src) : undefined;
  if (!c?.flex || !src) return;
  if (!c.flex.notes.some(edited)) c.bufferId = c.flex.src;
  else { const id = uid(); addBuffer(id, renderFlex(src, c.flex.notes)); c.bufferId = id; }
  if (save) commit();
}
/** Retouche une note puis recalcule le son. */
export function editFlexNote(i: number, ch: Partial<Pick<FlexNote, 'shift' | 'vib' | 'len'>>, save = true) {
  const f = findClip(S.selClip), n = f?.clip.flex?.notes[i]; if (!n) return;
  if (ch.shift !== undefined) n.shift = Math.round(Math.max(-24, Math.min(24, ch.shift)) * 100) / 100;
  if (ch.vib !== undefined) n.vib = Math.round(Math.max(0, Math.min(2, ch.vib)) * 100) / 100;
  if (ch.len !== undefined) n.len = Math.round(Math.max(0.5, Math.min(2, ch.len)) * 100) / 100;
  applyFlex(save);
}
/** Recale chaque note sur le demi-ton le plus proche (justesse), avec `amount` de 0 à 1. */
export function snapFlex(amount = 1) {
  const f = findClip(S.selClip); if (!f?.clip.flex) return;
  for (const n of f.clip.flex.notes) n.shift = Math.round((Math.round(n.p) - n.p) * amount * 100) / 100;
  applyFlex(); toast(t('flex.snapped'));
}
/** Revient au son enregistré : notes oubliées. */
export function resetFlex() {
  const f = findClip(S.selClip); if (!f?.clip.flex) return;
  f.clip.bufferId = f.clip.flex.src; delete f.clip.flex;
  commit(); toast(t('flex.reset'));
}

// ---------- Consolider ----------
/**
 * Consolide les clips sélectionnés d'une piste en un seul son. Piste audio : les clips (gain, fondus, enveloppe, prises, warp)
 * deviennent un clip, à la même place, sans les effets de la piste (ils s'appliquent ensuite comme avant). Piste d'instrument ou
 * de batterie : le son de l'instrument et de ses effets, avant le fader, sur une nouvelle piste audio juste en dessous ; les clips
 * consolidés quittent la piste d'origine. Annulable.
 */
export async function consolidate(): Promise<boolean> {
  const sel = selectedClips(), p = S.project;
  if (!sel.length) { toast(t('cons.none'), 'error'); return false; }
  const tr = sel[0].track;
  if (sel.some(x => x.track !== tr)) { toast(t('cons.oneTrack'), 'error'); return false; }
  const clips = sel.map(x => x.clip), from = Math.min(...clips.map(c => c.start)), to = Math.max(...clips.map(c => c.start + c.len));
  const copy: Track = JSON.parse(JSON.stringify(tr));
  Object.assign(copy, { clips: JSON.parse(JSON.stringify(clips)), vol: 1, pan: 0, rev: 0, dly: 0, out: '', duck: 0, mute: false, solo: false, sends: [] });
  delete copy.sc; delete copy.auto; delete copy.frozen;
  if (tr.type === 'audio') Object.assign(copy, { inserts: [], strip: 'fixe', eqLow: 0, eqMid: 0, eqHigh: 0, comp: false, drive: 0, filter: 0, chorus: 0, trem: 0, crush: 0, mods: undefined });
  toast(t('cons.working'));
  let buf: AudioBuffer;
  try { buf = await renderOffline({ ...p, tracks: [copy], buses: [], loop: false }, false, { stem: true, from, to, tail: false }); }
  catch { toast(t('cons.fail'), 'error'); return false; }
  if (!S.project.tracks.includes(tr)) return false;
  const id = uid(); addBuffer(id, buf);
  const clip: Clip = { id: uid(), name: clips.length > 1 ? t('cons.name') : clips[0].name, start: from, len: to - from, offset: 0, bufferId: id, gain: 1 };
  tr.clips = tr.clips.filter(c => !clips.includes(c));
  let dest = tr;
  if (tr.type === 'audio') tr.clips.push(clip);
  else {
    dest = newTrack('audio', p.tracks.filter(x => x.type === 'audio').length + 1);
    Object.assign(dest, { name: `${tr.name} (audio)`, color: tr.color, vol: tr.vol, pan: tr.pan, rev: tr.rev, dly: tr.dly, out: tr.out, sends: tr.sends ? JSON.parse(JSON.stringify(tr.sends)) : undefined, clips: [clip] });
    p.tracks.splice(p.tracks.indexOf(tr) + 1, 0, dest);
  }
  tr.clips.sort((a, b) => a.start - b.start);
  S.selTrack = dest.id; S.selClip = clip.id; S.selMore.clear();
  commit(); toast(t('cons.done', clips.length));
  return true;
}
/** Durée en secondes d'un clip (pour placer les repères et les points). */
export const clipSeconds = (c: Clip) => c.len * srcStep(S.project, c);
export const stepSeconds = (s: number) => timeOf(S.project, s);
