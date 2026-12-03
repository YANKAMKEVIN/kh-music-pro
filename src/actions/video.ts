// V29 — Vidéo du projet : un film (clip, publicité, court métrage) calé sur le morceau, pour composer à l'image.
import { engine } from '../audio/engine';
import { t } from '../i18n';
import { commit, dropVideoBlob, S, saveVideoBlob } from '../store';
import { newTrack, stepOfTime, uid } from '../types';
import { toast } from '../ui/dom';
import { addAudioClip } from './clips';

/** Durée d'un fichier vidéo (lecture des seules métadonnées), ou 0 s'il n'est pas lisible. */
function durationOf(f: Blob): Promise<number> {
  return new Promise(res => {
    const v = document.createElement('video'), url = URL.createObjectURL(f);
    const done = (d: number) => { URL.revokeObjectURL(url); res(Number.isFinite(d) && d > 0 ? d : 0); };
    v.preload = 'metadata'; v.muted = true;
    v.onloadedmetadata = () => {
      // Certains fichiers (WebM enregistrés) annoncent une durée infinie : on la fait calculer en allant tout au bout.
      if (v.duration === Infinity) { v.ontimeupdate = () => { v.ontimeupdate = null; done(v.duration); }; v.currentTime = 1e9; } else done(v.duration);
    };
    v.onerror = () => done(0);
    v.src = url;
  });
}
export const videoEvents = { onLoad: (_blob: Blob | null) => { } };
/** Importe une vidéo : elle remplace la précédente et commence au début du morceau. */
export async function importVideo(f: File): Promise<boolean> {
  const dur = await durationOf(f);
  if (!dur) { toast(t('vid.bad', f.name), 'error'); return false; }
  const id = uid();
  try { await saveVideoBlob(id, f); } catch { toast(t('vid.saveFail'), 'error'); return false; }
  const old = S.project.video?.id;
  S.project.video = { id, name: f.name.replace(/\.[^.]+$/, ''), dur: Math.round(dur * 1000) / 1000, at: 0 };
  S.videoShow = true; commit();
  if (old) void dropVideoBlob(old);
  videoEvents.onLoad(f);
  toast(t('vid.loaded', f.name));
  return true;
}
export function pickVideo() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'video/*,.mp4,.mov,.webm,.m4v'; inp.id = 'fVideo'; inp.hidden = true;
  inp.onchange = () => { const f = inp.files?.[0]; inp.remove(); if (f) void importVideo(f); };
  document.body.append(inp); inp.click();
}
/** Instant du morceau (s) où la vidéo commence. */
export function setVideoAt(sec: number) {
  const v = S.project.video; if (!v || !Number.isFinite(sec)) return;
  const at = Math.round(Math.max(-v.dur, Math.min(3600, sec)) * 1000) / 1000;
  if (at !== v.at) { v.at = at; commit(); }
}
export function removeVideo() {
  const v = S.project.video; if (!v) return;
  delete S.project.video; commit(); void dropVideoBlob(v.id); videoEvents.onLoad(null);
  toast(t('vid.removed'));
}
/** Son de la vidéo vers une nouvelle piste audio, à sa place dans le morceau. */
export async function extractVideoAudio(blob: Blob | null): Promise<boolean> {
  const v = S.project.video; if (!v || !blob) return false;
  try {
    const buf = await engine.decode(await blob.arrayBuffer());
    const at = Math.max(0, v.at), skip = Math.max(0, -v.at);
    const tr = newTrack('audio', S.project.tracks.filter(x => x.type === 'audio').length + 1);
    tr.name = `${v.name} (${t('vid.sound')})`; S.project.tracks.push(tr);
    addAudioClip(buf, tr.name, tr.id, Math.round(stepOfTime(S.project, at)), skip);
    toast(t('vid.extracted')); return true;
  } catch { toast(t('vid.noSound'), 'error'); return false; }
}
