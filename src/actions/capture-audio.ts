/**
 * Capture après coup (V28 pour le MIDI, V39 pour l'audio) : un seul bouton « Capturer » prend ce qui a été joué en dernier,
 * au clavier (notes) ou à l'entrée audio (voix, guitare). L'audio devient un clip sur la piste audio choisie, ou sur une piste
 * audio libre à cet endroit, sinon sur une nouvelle.
 */
import { engine } from '../audio/engine';
import { t } from '../i18n';
import { capLog } from '../input';
import { S } from '../store';
import { stepDur } from '../types';
import { toast } from '../ui/dom';
import { addAudioClip } from './clips';
import { captureMidi } from './midi';

/** Fait un clip audio de la dernière phrase entendue à l'entrée ; faux s'il n'y a rien. */
export function captureAudio(): boolean {
  const ph = engine.ring?.phrase();
  if (!ph) { toast(t('cap.noAudio'), 'error'); return false; }
  const p = S.project, dur = stepDur(p.bpm);
  // Jouée pendant la lecture : la phrase garde sa place (le clip commence au pas entier d'avant, complété de silence).
  const start = ph.step !== null ? Math.floor(ph.step) : Math.round(engine.currentStep());
  const lead = ph.step !== null ? Math.round((ph.step - start) * dur * ph.sr) : 0;
  const buf = new AudioBuffer({ length: ph.ch[0].length + lead, numberOfChannels: ph.ch.length, sampleRate: ph.sr });
  ph.ch.forEach((c, i) => buf.getChannelData(i).set(c, lead));
  const len = Math.max(1, Math.ceil(buf.duration / dur));
  const sel = p.tracks.find(x => x.id === S.selTrack && x.type === 'audio');
  const free = (tr: typeof sel) => !!tr && !tr.clips.some(c => c.start < start + len && c.start + c.len > start);
  const target = free(sel) ? sel! : p.tracks.find(x => x.type === 'audio' && !x.frozen && free(x));
  // Aucune piste audio libre à cet endroit : addAudioClip en crée une (identifiant inconnu = pas de piste imposée).
  addAudioClip(buf, t('cap.audioName'), target?.id ?? '-', start, 0);
  engine.ring!.clear();
  toast(t('cap.audioDone', ph.dur.toFixed(1)));
  return true;
}

/**
 * « Capturer » : les notes jouées, ou le son entendu à l'entrée audio si la phrase entendue a commencé après la dernière note.
 * (Un bruit de fond continu au micro ne vole donc jamais la capture des notes jouées pendant ce temps.)
 */
export function capture(): boolean {
  const ev = capLog.ev, lastNote = ev.length ? Math.max(...ev.map(e => e.t1)) : -1, ph = engine.ring?.phrase();
  if (ph && ph.t0 > lastNote) return captureAudio();
  return captureMidi();
}
