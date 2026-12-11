/**
 * Lecture sûre des projets enregistrés : sauvegarde automatique du navigateur, versions, fichiers .khm.
 *
 * Chaque projet porte un numéro de schéma (`schema`). À la lecture :
 *  1. le texte est relu (JSON illisible → erreur « corrupt ») ;
 *  2. la forme générale est vérifiée (pas un projet → « invalid » ; schéma plus récent que l'application → « newer ») ;
 *  3. les étapes de migration s'appliquent une à une, du schéma du projet jusqu'au schéma courant ;
 *  4. les éléments abîmés sont écartés sans perdre le reste (une piste sans liste de clips, une note sans hauteur…) ;
 *  5. `migrate` complète les champs ajoutés au fil des versions (valeurs par défaut).
 * Rien ici ne touche au stockage : les fonctions sont pures et testées (tests/unit/persist.test.ts).
 */
import { cleanVcas } from './model/vca';
import { PROJECT_SCHEMA, QUALS, SIGS, migrate, normChords, type ChordEv, type Project } from './types';

/** Schéma courant des projets (défini avec le modèle). 0 = projet enregistré avant la numérotation (jusqu'à la 0.19.4). */
export { PROJECT_SCHEMA };
/** Fichier projet (.khm) : identifiant et version de l'enveloppe (projet + sons). */
export const FILE_FORMAT = 'kh-music-pro';
export const FILE_VERSION = 1;

export type ProjectErrorCode = 'corrupt' | 'invalid' | 'newer';
/** Projet impossible à relire : texte abîmé, pas un projet, ou projet créé par une version plus récente. */
export class ProjectError extends Error {
  constructor(readonly code: ProjectErrorCode) { super(code); this.name = 'ProjectError'; }
}

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const TRACK_TYPES = new Set(['drums', 'synth', 'audio']);

/**
 * Étapes de migration : `STEPS[n]` fait passer un projet du schéma n au schéma n + 1.
 * L'étape 0 → 1 ne change pas la structure : `migrate` (appelé ensuite pour tous) complète déjà les anciens projets.
 * Une évolution future du format ajoute ici son étape et incrémente PROJECT_SCHEMA.
 */
const STEPS: Record<number, (p: Raw) => void> = {
  0: () => { /* numérotation des schémas : rien à transformer */ },
};

/** Écarte ce qui est abîmé dans un clip ; renvoie faux si le clip est inutilisable. */
function cleanClip(c: unknown): boolean {
  if (!isObj(c) || !finite(c.start) || !finite(c.len) || c.len <= 0) return false;
  if (typeof c.id !== 'string') return false;
  if (typeof c.name !== 'string') c.name = '';
  if (!finite(c.offset)) c.offset = 0;
  if (c.notes !== undefined) c.notes = Array.isArray(c.notes) ? c.notes.filter(n => isObj(n) && finite(n.p) && finite(n.s) && finite(n.l) && finite(n.v)) : [];
  // V39 : articulation d'une note, petit entier positif ; sinon le son de la piste.
  for (const n of (c.notes as Raw[] | undefined) ?? []) if (n.art !== undefined && !(Number.isInteger(n.art) && (n.art as number) > 0 && (n.art as number) < 16)) delete n.art;
  if (c.drums !== undefined && !(Array.isArray(c.drums) && c.drums.every(Array.isArray))) delete c.drums;
  // V27 : algorithme connu, repères et enveloppe lisibles (triés), notes de voix complètes ; sinon oubliés.
  if (c.algo !== undefined && !['beats', 'tonal', 'complex'].includes(c.algo as string)) delete c.algo;
  if (c.marks !== undefined) { c.marks = Array.isArray(c.marks) ? (c.marks as unknown[]).filter(m => isObj(m) && finite(m.t) && finite(m.b) && m.t >= 0 && m.b >= 0).sort((a, b) => (a as Raw).t as number - ((b as Raw).t as number)) : []; if (!(c.marks as unknown[]).length) delete c.marks; }
  if (c.env !== undefined) { c.env = Array.isArray(c.env) ? (c.env as unknown[]).filter(m => isObj(m) && finite(m.s) && finite(m.v)).map(m => ({ s: (m as Raw).s as number, v: Math.max(0, Math.min(1, (m as Raw).v as number)) })).sort((a, b) => a.s - b.s) : []; if (!(c.env as unknown[]).length) delete c.env; }
  if (c.flex !== undefined) {
    const f = c.flex, ok = isObj(f) && typeof f.src === 'string' && Array.isArray(f.notes) && (f.notes as unknown[]).every(n => isObj(n) && ['t0', 't1', 'p', 'shift', 'vib', 'len'].every(k => finite(n[k])));
    if (!ok) delete c.flex;
  }
  // V28 : groove suivi (identifiant et dosage lisibles), expression des notes (courbes de points finis).
  if (c.groove !== undefined && !(isObj(c.groove) && typeof c.groove.id === 'string' && finite(c.groove.amt) && c.groove.amt >= 0 && c.groove.amt <= 1.5)) delete c.groove;
  for (const n of (c.notes as Raw[] | undefined) ?? []) if (n.x !== undefined) {
    if (!isObj(n.x)) { delete n.x; continue; }
    const x = n.x;
    for (const k of ['pb', 'pr', 'sl']) if (x[k] !== undefined && !(Array.isArray(x[k]) && (x[k] as unknown[]).every(q => isObj(q) && finite(q.s) && finite(q.v)))) delete x[k];
    if (!x.pb && !x.pr && !x.sl) delete n.x;
  }
  return true;
}

/** Chaîne d'effets relue : effets abîmés écartés ; racks (V24) : chaînes et macros vérifiées. */
function cleanInserts(v: unknown): Raw[] {
  if (!Array.isArray(v)) return [];
  const list = v.filter(i => isObj(i) && typeof i.id === 'string' && typeof i.type === 'string' && isObj(i.p)) as Raw[];
  for (const i of list) {
    if (i.chains !== undefined) i.chains = Array.isArray(i.chains) ? (i.chains as unknown[]).filter(c => isObj(c) && typeof c.id === 'string').map(c => {
      const ch = c as Raw; ch.inserts = cleanInserts(ch.inserts); if (typeof ch.name !== 'string') ch.name = ''; if (!finite(ch.vol)) ch.vol = 1; if (!finite(ch.pan)) ch.pan = 0; ch.on = ch.on !== false; return ch;
    }) : [];
    if (i.macros !== undefined) i.macros = Array.isArray(i.macros) ? (i.macros as unknown[]).slice(0, 8).map(m => ({
      name: isObj(m) && typeof m.name === 'string' ? m.name : '',
      maps: isObj(m) && Array.isArray(m.maps) ? m.maps.filter(x => isObj(x) && typeof x.chain === 'string' && typeof x.ins === 'string' && typeof x.k === 'string' && finite(x.min) && finite(x.max)) : [],
    })) : [];
  }
  return list;
}

/** Écarte ce qui est abîmé dans une piste ; renvoie faux si la piste est inutilisable. */
function cleanTrack(t: unknown): boolean {
  if (!isObj(t) || typeof t.id !== 'string' || !TRACK_TYPES.has(t.type as string)) return false;
  if (typeof t.name !== 'string') t.name = '';
  t.clips = Array.isArray(t.clips) ? t.clips.filter(cleanClip) : [];
  t.inserts = cleanInserts(t.inserts);
  if (t.art !== undefined && !(Number.isInteger(t.art) && (t.art as number) > 0 && (t.art as number) < 16)) delete t.art;
  if (t.vca !== undefined && typeof t.vca !== 'string') delete t.vca;
  // Alternatives (V31) : liste valide qui contient celle qui joue, sinon on garde seulement le contenu qui joue.
  if (t.alts !== undefined || t.alt !== undefined) {
    const l = Array.isArray(t.alts) ? t.alts.filter(a => isObj(a) && typeof a.id === 'string' && typeof a.name === 'string') as Record<string, unknown>[] : [];
    for (const a of l) { if (a.id === t.alt) delete a.clips; else a.clips = Array.isArray(a.clips) ? a.clips.filter(cleanClip) : []; }
    if (l.length && l.some(a => a.id === t.alt)) t.alts = l; else { delete t.alts; delete t.alt; }
  }
  // V24 : chaînes d'effets des pads, modulateurs.
  if (t.padFx !== undefined) {
    if (!isObj(t.padFx)) delete t.padFx;
    else for (const [k, f] of Object.entries(t.padFx)) {
      if (!isObj(f)) { delete (t.padFx as Raw)[k]; continue; }
      if (f.inserts !== undefined) f.inserts = cleanInserts(f.inserts);
      if (f.choke !== undefined && !(finite(f.choke) && f.choke >= 1 && f.choke <= 8)) delete f.choke;
      if (f.src !== undefined && (f.src !== 'synth' || !isObj(f.synth))) { delete f.src; delete f.synth; }
    }
  }
  if (t.mods !== undefined) {
    t.mods = Array.isArray(t.mods) ? t.mods.filter(m => isObj(m) && typeof m.id === 'string' && typeof m.target === 'string' && (m.kind === 'lfo' || m.kind === 'env') && finite(m.amt)) : [];
    if (!(t.mods as unknown[]).length) delete t.mods;
  }
  if (t.type === 'synth' && !isObj(t.synth)) t.synth = { preset: 'lead' };
  // Sampler (V24) : portion entre 0 et 1, tranches triées dans le son, mode connu, tempo d'origine raisonnable.
  if (isObj(t.synth)) {
    const sp = t.synth, frac = (v: unknown) => finite(v) && v >= 0 && v <= 1;
    if (sp.smpStart !== undefined && !frac(sp.smpStart)) delete sp.smpStart;
    if (sp.smpEnd !== undefined && !frac(sp.smpEnd)) delete sp.smpEnd;
    if (sp.smpMode !== undefined && !['classic', 'oneshot', 'slice'].includes(sp.smpMode as string)) delete sp.smpMode;
    if (sp.slices !== undefined) { sp.slices = Array.isArray(sp.slices) ? (sp.slices as unknown[]).filter(frac).sort((a, b) => (a as number) - (b as number)).slice(0, 64) : []; if (!(sp.slices as unknown[]).length) delete sp.slices; }
    if (sp.smpBpm !== undefined && !(finite(sp.smpBpm) && sp.smpBpm >= 20 && sp.smpBpm <= 400)) delete sp.smpBpm;
    // Synthés de la V25 : réglage hors limites oublié (le moteur reprend sa valeur par défaut), tirettes à neuf crans de 0 à 8.
    const LIM: Record<string, [number, number]> = { wtPos: [0, 1], wtEnv: [-1, 1], uni: [1, 7], spread: [0, 100], grPos: [0, 1], grSize: [10, 500], grDens: [2, 120], grSpray: [0, 1], grJit: [0, 12],
      phDecay: [0.05, 12], phHard: [0, 1], phNoise: [0, 1], orgPerc: [0, 3], orgClick: [0, 1], orgLes: [0, 2], epBark: [0, 1], epBell: [0, 1], epTrem: [0, 1] };
    for (const [k, [a, b]] of Object.entries(LIM)) if (sp[k] !== undefined && !(finite(sp[k]) && (sp[k] as number) >= a && (sp[k] as number) <= b)) delete sp[k];
    for (const k of ['wtTable', 'grSrc', 'phMat']) if (sp[k] !== undefined && typeof sp[k] !== 'string') delete sp[k];
    if (sp.dbar !== undefined && !(Array.isArray(sp.dbar) && sp.dbar.length === 9 && (sp.dbar as unknown[]).every(v => finite(v) && v >= 0 && v <= 8))) delete sp.dbar;
  }
  // Vue Session (V23) : une case abîmée devient vide ; des réglages de lancement illisibles sont oubliés.
  if (t.slots !== undefined) {
    if (!Array.isArray(t.slots)) delete t.slots;
    else t.slots = t.slots.map(c => (c !== null && cleanClip(c) ? c : null));
    for (const c of (t.slots as Raw[] | undefined) ?? []) if (c && c.launch !== undefined && !isObj(c.launch)) delete c.launch;
  }
  // Musicien virtuel (V26) : rôle connu, réglages entre 0 et 1, sinon la piste redevient ordinaire.
  if (t.band !== undefined) {
    const b = t.band, frac = (v: unknown) => finite(v) && v >= 0 && v <= 1;
    if (!isObj(b) || !['drums', 'bass', 'keys'].includes(b.role as string) || typeof b.style !== 'string' || !frac(b.intensity) || !frac(b.complexity) || !finite(b.seed)) delete t.band;
    else if (b.clips !== undefined && !(Array.isArray(b.clips) && b.clips.every(x => typeof x === 'string'))) delete b.clips;
  }
  // Entrée MIDI (V28) : canal 0..16, zone de touches valide, sinon la piste n'écoute que quand elle est choisie.
  if (t.ext !== undefined) {
    const e = t.ext, b7 = (v: unknown) => v === undefined || (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 127);
    if (!isObj(e) || typeof e.port !== 'string' || !(Number.isInteger(e.ch) && (e.ch as number) >= 1 && (e.ch as number) <= 16) || !b7(e.prog) || !b7(e.msb) || !b7(e.lsb) || (e.local !== undefined && typeof e.local !== 'boolean')) delete t.ext;
  }
  if (t.midiIn !== undefined) {
    const m = t.midiIn, key = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 127;
    if (!isObj(m) || !(Number.isInteger(m.ch) && (m.ch as number) >= 0 && (m.ch as number) <= 16) || !key(m.lo) || !key(m.hi) || (m.lo as number) > (m.hi as number)) delete t.midiIn;
    else m.arm = !!m.arm;
  }
  return true;
}

/** Vérifie, migre et complète un projet déjà relu depuis le JSON. */
export function upgradeProject(raw: unknown): Project {
  if (!isObj(raw) || !Array.isArray(raw.tracks)) throw new ProjectError('invalid');
  const from = raw.schema === undefined ? 0 : raw.schema;
  if (!finite(from) || from < 0 || !Number.isInteger(from)) throw new ProjectError('invalid');
  if (from > PROJECT_SCHEMA) throw new ProjectError('newer');
  for (let v = from; v < PROJECT_SCHEMA; v++) STEPS[v]?.(raw);
  if (typeof raw.name !== 'string') raw.name = '';
  if (!finite(raw.bpm) || raw.bpm <= 0) raw.bpm = 120;
  raw.tracks = raw.tracks.filter(cleanTrack);
  if (raw.buses !== undefined) raw.buses = Array.isArray(raw.buses) ? raw.buses.filter(cleanTrack) : [];
  // Faders VCA (V39) : VCA lisibles, pistes qui suivent un VCA existant.
  cleanVcas(raw as unknown as Project);
  // Signatures en cours de morceau (V31) : mesure entière > 0, signature de la liste proposée.
  if (raw.sigs !== undefined) { const l = Array.isArray(raw.sigs) ? raw.sigs.filter(m => isObj(m) && Number.isInteger(m.bar) && (m.bar as number) > 0 && SIGS.some(([n, d]) => n === m.sig && d === m.den)) : []; if (l.length) raw.sigs = l.sort((a, b) => (a.bar as number) - (b.bar as number)); else delete raw.sigs; }
  if (raw.tempos !== undefined) raw.tempos = Array.isArray(raw.tempos) ? raw.tempos.filter(m => isObj(m) && finite(m.s) && finite(m.bpm) && m.bpm > 0) : [];
  if (raw.markers !== undefined && !Array.isArray(raw.markers)) raw.markers = [];
  // Scènes (V23) : une liste abîmée est oubliée (la grille sera recréée depuis l'arrangement) ; une scène sans nom en reçoit un vide.
  if (raw.scenes !== undefined) {
    if (!Array.isArray(raw.scenes) || !raw.scenes.every(x => isObj(x) && typeof x.id === 'string')) delete raw.scenes;
    else for (const x of raw.scenes as Raw[]) { if (typeof x.name !== 'string') x.name = ''; if (x.bpm !== undefined && !(finite(x.bpm) && x.bpm >= 20 && x.bpm <= 300)) delete x.bpm; if (x.sig !== undefined && !(finite(x.sig) && x.sig >= 1 && x.sig <= 16)) { delete x.sig; delete x.den; } }
  }
  // Grooves tirés d'un clip (V28) : 1 à 64 doubles-croches, décalages et forces finis.
  if (raw.grooves !== undefined) {
    const l = Array.isArray(raw.grooves) ? (raw.grooves as unknown[]).filter((g): g is Raw => isObj(g) && typeof g.id === 'string' && Array.isArray(g.pts) && g.pts.length > 0 && g.pts.length <= 64 && (g.pts as unknown[]).every(q => isObj(q) && finite(q.d) && finite(q.v))) : [];
    for (const g of l) if (typeof g.name !== 'string') g.name = '';
    if (l.length) raw.grooves = l; else delete raw.grooves;
  }
  // Vidéo (V29) : identifiant, nom, durée et départ lisibles.
  if (raw.video !== undefined) { const v = raw.video; if (!isObj(v) || typeof v.id !== 'string' || !v.id || typeof v.name !== 'string' || !finite(v.dur) || v.dur <= 0 || !finite(v.at)) delete raw.video; }
  // Piste d'accords (V26) : accords lisibles seulement (tonique 0..11, qualité connue), triés, un par position.
  if (raw.chords !== undefined) {
    const pc = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 12;
    const l = Array.isArray(raw.chords) ? (raw.chords as unknown[]).filter((c): c is Raw => isObj(c) && finite(c.s) && c.s >= 0 && pc(c.root) && typeof c.q === 'string' && c.q in QUALS) : [];
    for (const c of l) if (c.bass !== undefined && !pc(c.bass)) delete c.bass;
    if (l.length) raw.chords = normChords(l as unknown as ChordEv[]) as unknown as Raw[]; else delete raw.chords;
  }
  const p = migrate(raw as unknown as Project);
  p.schema = PROJECT_SCHEMA;
  return p;
}

/** Relit un projet enregistré (texte JSON). Lève une ProjectError s'il est illisible. */
export function parseProject(json: string | null | undefined): Project {
  if (typeof json !== 'string' || !json) throw new ProjectError('corrupt');
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { throw new ProjectError('corrupt'); }
  return upgradeProject(raw);
}

/** Son d'un fichier .khm : fréquence et canaux encodés en base64 (Float32). */
export interface FileBuffer { sr: number; ch: string[] }

/** Relit un fichier projet .khm : projet migré et sons encodés (les sons abîmés sont écartés). */
export function parseProjectFile(text: string): { project: Project; buffers: Record<string, FileBuffer> } {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new ProjectError('corrupt'); }
  if (!isObj(data) || data.format !== FILE_FORMAT) throw new ProjectError('invalid');
  if (finite(data.version) && data.version > FILE_VERSION) throw new ProjectError('newer');
  const project = upgradeProject(data.project);
  const buffers: Record<string, FileBuffer> = {};
  if (isObj(data.buffers)) for (const [id, b] of Object.entries(data.buffers)) {
    if (isObj(b) && finite(b.sr) && b.sr > 0 && Array.isArray(b.ch) && b.ch.length && b.ch.every(c => typeof c === 'string')) buffers[id] = { sr: b.sr, ch: b.ch as string[] };
  }
  return { project, buffers };
}

/** Enveloppe d'un fichier .khm (le projet est enregistré avec son numéro de schéma). */
export function fileEnvelope(project: Project, buffers: Record<string, FileBuffer>): string {
  return JSON.stringify({ format: FILE_FORMAT, version: FILE_VERSION, project: { ...project, schema: PROJECT_SCHEMA }, buffers });
}
