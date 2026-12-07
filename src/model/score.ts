// V31 — Partition : les pistes d'instrument écrites en MusicXML (lu par MuseScore, Sibelius, Finale, Dorico, Logic…),
// le même texte sert à l'affichage de la partition et à l'export PDF.
// Les notes sont écrites à la double-croche près (les triolets et le placement libre sont arrondis), les notes qui passent
// une barre de mesure ou qui n'ont pas de valeur simple sont liées, les mesures suivent les changements de signature.
import { flatten } from '../files';
import type { Project, Track } from '../types';
import { barIndex, barStep, meters } from './timing';

/** Armure : nombre de dièses (positif) ou de bémols (négatif) de la tonalité majeure de cette tonique. */
const FIFTHS: Record<number, number> = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 5: -1, 10: -2, 3: -3, 8: -4, 1: -5 };
/** Tonique de la gamme majeure qui a la même armure. */
const relMajor = (key: number, scale: string) => (((scale === 'minor' || scale === 'pentaMin' || scale === 'blues' ? key + 3 : scale === 'dorian' ? key + 10 : key) % 12) + 12) % 12;
export const keyFifths = (p: Pick<Project, 'key' | 'scale'>) => FIFTHS[relMajor(p.key, p.scale)] ?? 0;

const SHARP: [string, number][] = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];
const FLAT: [string, number][] = [['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0], ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0]];
/** Nom de note (lettre, altération, octave) : dièses dans les tonalités à dièses, bémols dans les autres. */
export function spell(midi: number, fifths: number): { step: string; alter: number; octave: number } {
  const [step, alter] = (fifths >= 0 ? SHARP : FLAT)[((midi % 12) + 12) % 12];
  return { step, alter, octave: Math.floor(midi / 12) - 1 };
}

/** Valeurs écrites (en doubles-croches) : ronde, blanche pointée, blanche, noire pointée, noire, croche pointée, croche, double. */
const VALUES: [number, string, boolean][] = [[16, 'whole', false], [12, 'half', true], [8, 'half', false], [6, 'quarter', true], [4, 'quarter', false], [3, 'eighth', true], [2, 'eighth', false], [1, '16th', false]];
/** Découpe une durée en valeurs écrites (les morceaux seront liés). */
export function splitDur(d: number): [number, string, boolean][] {
  const out: [number, string, boolean][] = [];
  let left = Math.round(d);
  while (left > 0) { const v = VALUES.find(x => x[0] <= left)!; out.push(v); left -= v[0]; }
  return out;
}

export interface ScoreNote { p: number; s: number; l: number; v: number }
/** Notes d'une piste ramenées à la double-croche (au moins une double-croche de long), doublons retirés. */
export function quantized(tr: Track): ScoreNote[] {
  const seen = new Set<string>(), out: ScoreNote[] = [];
  for (const n of flatten(tr)) {
    const s = Math.max(0, Math.round(n.s)), l = Math.max(1, Math.round(n.s + n.l) - s), k = `${n.p}:${s}`;
    if (seen.has(k)) continue; seen.add(k); out.push({ p: n.p, s, l, v: n.v });
  }
  return out.sort((a, b) => a.s - b.s || a.p - b.p);
}

/** Clé(s) : clé de sol, de fa, ou les deux (piano) selon l'étendue des notes. */
export function staffPlan(notes: ScoreNote[]): 'treble' | 'bass' | 'grand' {
  if (!notes.length) return 'treble';
  const lo = Math.min(...notes.map(n => n.p)), hi = Math.max(...notes.map(n => n.p));
  // Deux portées (piano) quand une part réelle des notes est grave et une autre aiguë, pas pour une seule note isolée.
  const low = notes.filter(n => n.p < 57).length / notes.length, high = notes.filter(n => n.p >= 60).length / notes.length;
  if (lo < 55 && hi >= 62 && low >= 0.15 && high >= 0.15) return 'grand';
  const avg = notes.reduce((a, n) => a + n.p, 0) / notes.length;
  return avg < 57 ? 'bass' : 'treble';
}

const esc = (s: string) => s.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]!));

/** Une portée d'une mesure : silences, notes et accords entre `a` et `b`, liaisons comprises. */
function staffMeasure(notes: ScoreNote[], a: number, b: number, fifths: number, staff: number, voice: number, beat: number): string {
  const inside = notes.filter(n => n.s < b && n.s + n.l > a);
  const ln = b - a, st = staff ? `<staff>${staff}</staff>` : '';
  if (!inside.length) return `<note><rest measure="yes"/><duration>${ln}</duration><voice>${voice}</voice>${st}</note>`;
  // Coupes : débuts et fins de notes, et chaque temps (une note ne chevauche pas un temps sans liaison, plus lisible).
  const cuts = new Set<number>([a, b]);
  for (const n of inside) { if (n.s > a) cuts.add(n.s); if (n.s + n.l < b) cuts.add(n.s + n.l); }
  // Une valeur qui part à contretemps est coupée au temps suivant (syncope lisible) ; une note posée sur un temps reste entière.
  const pts0 = [...cuts].sort((x, y) => x - y), pts: number[] = [];
  for (let i = 0; i < pts0.length - 1; i++) {
    pts.push(pts0[i]);
    const off = (pts0[i] - a) % beat;
    if (off) { const next = pts0[i] - off + beat; if (next < pts0[i + 1]) pts.push(next); }
  }
  pts.push(b);
  let xml = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const x0 = pts[i], x1 = pts[i + 1], sounding = inside.filter(n => n.s <= x0 && n.s + n.l >= x1);
    const pieces = splitDur(x1 - x0);
    if (!sounding.length) { for (const [d, type, dot] of pieces) xml += `<note><rest/><duration>${d}</duration><voice>${voice}</voice><type>${type}</type>${dot ? '<dot/>' : ''}${st}</note>`; continue; }
    const chord = [...new Map(sounding.map(n => [n.p, n])).values()].sort((x, y) => x.p - y.p);
    pieces.forEach(([d, type, dot], k) => {
      chord.forEach((n, j) => {
        const sp = spell(n.p, fifths);
        const from = k > 0 || n.s < x0, to = k < pieces.length - 1 || n.s + n.l > x1;
        const ties = (from ? '<tie type="stop"/>' : '') + (to ? '<tie type="start"/>' : '');
        const tied = from || to ? `<notations>${from ? '<tied type="stop"/>' : ''}${to ? '<tied type="start"/>' : ''}</notations>` : '';
        xml += `<note${k === 0 && !from ? ` dynamics="${Math.round(n.v * 127 / 0.9)}"` : ''}>${j ? '<chord/>' : ''}<pitch><step>${sp.step}</step>${sp.alter ? `<alter>${sp.alter}</alter>` : ''}<octave>${sp.octave}</octave></pitch><duration>${d}</duration>${ties}<voice>${voice}</voice><type>${type}</type>${dot ? '<dot/>' : ''}${sp.alter ? `<accidental>${sp.alter > 0 ? 'sharp' : 'flat'}</accidental>` : ''}${st}${tied}</note>`;
      });
    });
  }
  return xml;
}

/** Fin écrite de la partition : la dernière mesure qui contient une note (au moins une mesure). */
export function scoreBars(p: Project, parts: ScoreNote[][]): number {
  const end = Math.max(1, ...parts.flat().map(n => n.s + n.l));
  return barIndex(p, end - 1e-6) + 1;
}

/** MusicXML (partwise 4.0) des pistes données, une partie par piste. */
export function scoreXml(p: Project, tracks: Track[]): string {
  const fifths = keyFifths(p), parts = tracks.map(quantized), nbars = scoreBars(p, parts), ms = meters(p);
  const partList = tracks.map((tr, i) => `<score-part id="P${i + 1}"><part-name>${esc(tr.name)}</part-name></score-part>`).join('');
  const body = tracks.map((tr, i) => {
    const notes = parts[i], plan = staffPlan(notes), grand = plan === 'grand';
    let xml = `<part id="P${i + 1}">`;
    for (let b = 0; b < nbars; b++) {
      const a = barStep(p, b), e = barStep(p, b + 1), m = ms.filter(x => x.bar <= b).pop()!, ln = e - a;
      xml += `<measure number="${b + 1}">`;
      const changed = b === 0 || m.bar === b;
      if (changed) {
        const clefs = grand ? '<clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>' : plan === 'bass' ? '<clef><sign>F</sign><line>4</line></clef>' : '<clef><sign>G</sign><line>2</line></clef>';
        xml += `<attributes>${b === 0 ? `<divisions>4</divisions><key><fifths>${fifths}</fifths></key>` : ''}<time><beats>${m.sig}</beats><beat-type>${m.den}</beat-type></time>${b === 0 ? (grand ? '<staves>2</staves>' : '') + clefs : ''}</attributes>`;
      }
      if (i === 0) {
        const tm = b === 0 ? { bpm: p.bpm } : (p.tempos ?? []).find(x => x.s >= a && x.s < e);
        if (tm) xml += `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${Math.round(tm.bpm)}</per-minute></metronome></direction-type><sound tempo="${tm.bpm}"/></direction>`;
      }
      if (grand) {
        xml += staffMeasure(notes.filter(n => n.p >= 60), a, e, fifths, 1, 1, m.beat);
        xml += `<backup><duration>${ln}</duration></backup>`;
        xml += staffMeasure(notes.filter(n => n.p < 60), a, e, fifths, 2, 2, m.beat);
      } else xml += staffMeasure(notes, a, e, fifths, 0, 1, m.beat);
      xml += '</measure>';
    }
    return xml + '</part>';
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n`
    + `<score-partwise version="4.0"><work><work-title>${esc(p.name)}</work-title></work><identification><encoding><software>KH Music Pro</software></encoding></identification>`
    + `<part-list>${partList}</part-list>${body}</score-partwise>`;
}
/** Pistes qui peuvent s'écrire en partition : instruments avec des notes. */
export const scoreTracks = (p: Project) => p.tracks.filter(tr => tr.type === 'synth' && tr.clips.some(c => c.notes?.length));
