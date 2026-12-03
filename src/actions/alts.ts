// V31 — Alternatives de piste : plusieurs versions du contenu d'une piste (autre ligne de basse, autre prise, autre arrangement),
// on passe de l'une à l'autre d'un clic ; seule celle qui est choisie joue et s'exporte. Réglages, effets et mixage restent communs.
import { t } from '../i18n';
import { commit, findTrack, S } from '../store';
import { uid, type Clip, type Track } from '../types';
import { toast } from '../ui/dom';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** Première lettre libre pour nommer une nouvelle version. */
const nextName = (tr: Track) => LETTERS.split('').find(l => !(tr.alts ?? []).some(a => a.name === l)) ?? String((tr.alts?.length ?? 0) + 1);
/** La piste reçoit sa première version (« A »), qui est son contenu actuel. */
function ensureAlts(tr: Track) { if (!tr.alts?.length || !tr.alt || !tr.alts.some(a => a.id === tr.alt)) { const id = uid(); tr.alts = [{ id, name: 'A' }]; tr.alt = id; } }
const copyClips = (l: Clip[]) => l.map(c => ({ ...JSON.parse(JSON.stringify(c)) as Clip, id: uid() }));

/** Nouvelle version : copie de celle qui joue (pour la modifier) ou vide (pour rejouer autre chose). Elle devient celle qui joue. */
export function newAlt(trackId: string, mode: 'copy' | 'empty' = 'copy') {
  const tr = findTrack(trackId); if (!tr || tr.frozen) return;
  ensureAlts(tr);
  const id = uid(), name = nextName(tr);
  tr.alts!.push({ id, name, clips: mode === 'copy' ? copyClips(tr.clips) : [] });
  swap(tr, id); commit(); toast(t('alt.created', name, tr.name));
}
/** Échange le contenu de la piste avec la version demandée (sans enregistrer). */
function swap(tr: Track, id: string) {
  const cur = tr.alts!.find(a => a.id === tr.alt), next = tr.alts!.find(a => a.id === id);
  if (!cur || !next || cur === next) return;
  cur.clips = tr.clips; tr.clips = next.clips ?? []; delete next.clips; tr.alt = id;
  if (S.selClip && !tr.clips.some(c => c.id === S.selClip) && cur.clips.some(c => c.id === S.selClip)) S.selClip = tr.clips[0]?.id ?? '';
}
export function switchAlt(trackId: string, id: string) {
  const tr = findTrack(trackId); if (!tr?.alts || tr.alt === id) return;
  swap(tr, id); commit();
}
export function renameAlt(trackId: string, id: string, name: string) {
  const a = findTrack(trackId)?.alts?.find(x => x.id === id), n = name.trim().slice(0, 24);
  if (a && n && a.name !== n) { a.name = n; commit(); }
}
/** Supprime une version ; on ne retire pas la dernière. Si c'est celle qui joue, la suivante prend sa place. */
export function deleteAlt(trackId: string, id: string) {
  const tr = findTrack(trackId); if (!tr?.alts || tr.alts.length < 2) return;
  if (tr.alt === id) { const i = tr.alts.findIndex(a => a.id === id); swap(tr, tr.alts[i + 1 < tr.alts.length ? i + 1 : i - 1].id); }
  tr.alts = tr.alts.filter(a => a.id !== id);
  if (tr.alts.length === 1) { delete tr.alts; delete tr.alt; }   // une seule version : plus besoin de la liste
  commit();
}
/** Version qui joue, pour l'en-tête de piste. */
export const altName = (tr: Track) => tr.alts?.find(a => a.id === tr.alt)?.name ?? '';
