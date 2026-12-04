// V28 — MIDI créatif : grooves, outils MIDI, capture après coup, entrée MIDI des pistes, accord mémorisé.
import { engine } from '../audio/engine';
import { extAllOff, extProgram } from '../audio/midiout';
import { t } from '../i18n';
import { capLog, heldKeys, kb } from '../input';
import { phraseNotes } from '../model/capture';
import { GROOVES, commitGroove, commitGrooveDrums, grooveById, grooveFromHits, hitsOfDrums, hitsOfNotes } from '../model/groove';
import { randomize, rhythm, strum, vary } from '../model/miditools';
import { buffers, commit, findClip, findTrack, S } from '../store';
import { BAR, emptyDrums, newPatternClip, newTrack, NPADS, srcStep, uid, type Clip, type ExtOut, type MidiIn, type Note, type Track } from '../types';
import { toast } from '../ui/dom';
import { transients } from './voice';

const sel = () => findClip(S.selClip);
export const grooveName = (id: string) => { const g = grooveById(S.project, id); return !g ? '' : GROOVES.includes(g) ? t('groove.' + id) : g.name; };

// ---------- Groove ----------
/** Le clip choisi suit ce groove à l'écoute (identifiant vide = plus de groove), avec le dosage `amt` (0 à 1,3). */
export function setGroove(id: string, amt?: number) {
  const f = sel(); if (!f || f.track.type === 'audio') return;
  if (!id) delete f.clip.groove;
  else f.clip.groove = { id, amt: Math.round(Math.max(0, Math.min(1.3, amt ?? f.clip.groove?.amt ?? 1)) * 100) / 100 };
  commit();
}
/** Tire un groove du clip choisi (notes, batterie ou son) ; il rejoint les grooves du projet. Renvoie son identifiant, ou ''. */
export function extractGroove(): string {
  const f = sel(); if (!f) return '';
  const c = f.clip;
  let hits: { s: number; v: number }[] = [];
  if (c.notes) hitsOfNotes(c.notes).forEach(x => hits.push(x));
  else if (c.drums) hits = hitsOfDrums(c);
  else if (c.bufferId && buffers.get(c.bufferId)) hits = audioHits(c, buffers.get(c.bufferId)!);
  const id = 'g' + uid(), g = grooveFromHits(hits, t('groove.from', c.name || t('clip.take')), id);
  if (!g) { toast(t('groove.none'), 'error'); return ''; }
  (S.project.grooves ??= []).push(g);
  commit(); toast(t('groove.made', g.name));
  return id;
}
/** Attaques d'un clip audio, en pas depuis le début du clip, avec leur force (crête des 30 ms qui suivent). */
function audioHits(c: Clip, buf: AudioBuffer) {
  const st = srcStep(S.project, c), d = buf.getChannelData(0), sr = buf.sampleRate;
  return transients(buf).map(x => {
    let pk = 0; for (let i = Math.round(x * sr), e = Math.min(d.length, i + Math.round(0.03 * sr)); i < e; i++) pk = Math.max(pk, Math.abs(d[i]));
    return { s: (x - c.offset) / st, v: pk };
  }).filter(h => h.s >= -0.5 && h.s < c.len);
}
/** « Appliquer pour de bon » : les notes prennent la place et la force du groove ; le clip ne le suit plus. */
export function commitClipGroove() {
  const f = sel(), gr = f?.clip.groove, g = gr && grooveById(S.project, gr.id);
  if (!f || !gr || !g) return;
  if (f.clip.notes) commitGroove(f.clip.notes, g, gr.amt, f.clip.patLen!); else commitGrooveDrums(f.clip, g, gr.amt);
  delete f.clip.groove; commit(); toast(t('groove.committed'));
}
/** Retire un groove du projet (les clips qui le suivaient n'en ont plus). */
export function deleteGroove(id: string) {
  const p = S.project; if (!p.grooves?.some(g => g.id === id)) return;
  p.grooves = p.grooves.filter(g => g.id !== id); if (!p.grooves.length) delete p.grooves;
  for (const tr of p.tracks) for (const c of [...tr.clips, ...(tr.slots ?? [])]) if (c?.groove?.id === id) delete c.groove;
  commit();
}

// ---------- Outils MIDI ----------
/** Applique un outil aux notes visées (sélection, sinon tout le clip), puis enregistre (annulable). */
function onNotes(target: Note[], fn: (c: Clip, notes: Note[]) => void, msg: string) {
  const f = sel(); if (!f?.clip.notes || !target.length) { toast(t('mt.noNotes'), 'error'); return false; }
  fn(f.clip, target); commit(); toast(msg); return true;
}
export const strumNotes = (target: Note[], amt: number, dir: 'up' | 'down') => onNotes(target, (_c, n) => strum(n, amt, dir), t('mt.strummed'));
export const varyNotes = (target: Note[], amount: number, seed: number) => onNotes(target, (_c, n) => vary(n, amount, seed, S.project), t('mt.varied'));
export const randomizeNotes = (target: Note[], o: { pitch: number; vel: number; time: number }, seed: number) => onNotes(target, (c, n) => randomize(n, o, seed, S.project, c.patLen!), t('mt.randomized'));
/** Rythme euclidien : les notes visées sont remplacées par le motif (ce qui sonne à chaque coup). */
export function rhythmNotes(target: Note[], o: { k: number; n: number; div: number; rot?: number; gate?: number }) {
  return onNotes(target, (c, n) => {
    const out = rhythm(n, c.patLen!, o), keep = c.notes!.filter(x => !n.includes(x));
    c.notes = [...keep, ...out];
  }, t('mt.rhythmed', o.k, o.n));
}

// ---------- Capture après coup ----------
/**
 * Fait un clip de la dernière phrase jouée (V28). Sur la piste où elle a été jouée, à sa place si la lecture tournait, sinon
 * à la tête de lecture ; si des clips occupent déjà cet endroit, une nouvelle piste au même son est créée juste en dessous.
 */
export function captureMidi(): boolean {
  const ph = capLog.phrase(engine.ctx.currentTime), p = S.project;
  const tr0 = ph.length ? findTrack(ph[0].track) : undefined;
  if (!tr0 || (tr0.type !== 'synth' && tr0.type !== 'drums')) { toast(t('cap.none'), 'error'); return false; }
  const origin = Math.round(engine.currentStep() / BAR) * BAR, { notes, from, to } = phraseNotes(ph, origin, p.bpm);
  const start = Math.max(0, Math.floor(from / BAR) * BAR), len = Math.min(128, Math.max(BAR, Math.ceil((to - start) / BAR) * BAR));
  let tr: Track = tr0;
  if (tr.clips.some(c => c.start < start + len && c.start + c.len > start)) {
    const copy = newTrack(tr0.type, p.tracks.filter(x => x.type === tr0.type).length + 1);
    Object.assign(copy, { name: `${tr0.name} (${t('cap.short')})`, color: tr0.color, synth: tr0.synth && JSON.parse(JSON.stringify(tr0.synth)), kit: tr0.kit, pads: tr0.pads && JSON.parse(JSON.stringify(tr0.pads)) });
    p.tracks.splice(p.tracks.indexOf(tr0) + 1, 0, copy); tr = copy;
  }
  const clip = newPatternClip(tr.type, start, t('cap.name'));
  clip.len = clip.patLen = len;
  if (tr.type === 'drums') {
    clip.drums = emptyDrums(len);
    for (const n of notes) { const i = Math.round(n.s - start); if (n.p >= 0 && n.p < NPADS && i >= 0 && i < len) clip.drums[n.p][i] = Math.max(clip.drums[n.p][i], n.v); }
  } else clip.notes = notes.map(n => ({ ...n, s: Math.round((n.s - start) * 1000) / 1000, l: Math.min(n.l, len - (n.s - start)) })).filter(n => n.s >= 0 && n.s < len);
  tr.clips.push(clip); tr.clips.sort((a, b) => a.start - b.start);
  S.selTrack = tr.id; S.selClip = clip.id; S.selMore.clear();
  capLog.clear();
  commit(); toast(t('cap.done', ph.length));
  return true;
}

// ---------- Entrée MIDI des pistes, accord mémorisé ----------
/** Règle l'entrée MIDI d'une piste (canal, zone de touches, armement) ; une entrée revenue « tout, partout, non armée » est effacée. */
export function setMidiIn(trackId: string, patch: Partial<MidiIn>) {
  const tr = findTrack(trackId); if (!tr || tr.type === 'audio') return;
  const m: MidiIn = { ch: 0, lo: 0, hi: 127, arm: false, ...tr.midiIn, ...patch };
  m.ch = Math.max(0, Math.min(16, Math.round(m.ch))); m.lo = Math.max(0, Math.min(127, Math.round(m.lo))); m.hi = Math.max(m.lo, Math.min(127, Math.round(m.hi)));
  if (!m.ch && m.lo === 0 && m.hi === 127 && !m.arm) delete tr.midiIn; else tr.midiIn = m;
  commit();
}
/** Partage le clavier en deux zones : la piste `low` joue sous `split`, la piste `high` à partir de `split` ; les deux sont armées. */
export function splitKeyboard(low: string, high: string, split: number) {
  setMidiIn(low, { lo: 0, hi: split - 1, arm: true }); setMidiIn(high, { lo: split, hi: 127, arm: true });
}
/** Mémorise l'accord tenu (sur la piste choisie) : ensuite chaque touche le joue, transposé. */
export function memorizeChord(): boolean {
  const keys = [...new Set(heldKeys())].sort((a, b) => a - b);
  if (keys.length < 2) { toast(t('cm.hold'), 'error'); return false; }
  kb.mem = keys.map(k => k - keys[0]); kb.chord = 0;
  toast(t('cm.saved', keys.length)); return true;
}

// ---------- Instrument externe (V29) ----------
/** Relie la piste à un instrument externe (port et canal), règle son son, ou la rend à son instrument interne (`null`). */
export function setExt(trackId: string, patch: Partial<ExtOut> | null) {
  const tr = findTrack(trackId); if (!tr || tr.type !== 'synth') return;
  if (!patch) { if (tr.ext) { extAllOff([tr.ext]); delete tr.ext; commit(); } return; }
  const e: ExtOut = { port: '', ch: 1, ...tr.ext, ...patch };
  e.ch = Math.max(1, Math.min(16, Math.round(e.ch)));
  for (const k of ['prog', 'msb', 'lsb'] as const) { const v = e[k]; if (v === undefined || !Number.isFinite(v)) delete e[k]; else e[k] = Math.max(0, Math.min(127, Math.round(v))); }
  if (!e.local) delete e.local;
  if (tr.ext && (tr.ext.port !== e.port || tr.ext.ch !== e.ch)) extAllOff([tr.ext]);
  tr.ext = e; commit();
  if (patch.prog !== undefined || patch.msb !== undefined || patch.lsb !== undefined || patch.port !== undefined) extProgram(e);
}
