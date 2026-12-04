/**
 * Repères de warp (V27) : chaque repère cale un instant du son (`t`, secondes) sur une position de la grille du clip (`b`, pas
 * au tempo d'origine `srcBpm`). Le son est étiré morceau par morceau entre les repères, avec l'algorithme du clip, puis la
 * version obtenue suit le tempo du morceau comme avant. Les versions calculées sont gardées en mémoire.
 */
import type { Clip, WarpMark } from '../types';
import { stretchBuffer, type StretchAlgo } from './stretch';

/** Repères utilisables : triés, chacun après le précédent dans le son ET sur la grille, dans le son. */
export function cleanMarks(marks: WarpMark[] | undefined, dur: number): WarpMark[] {
  const out: WarpMark[] = [];
  for (const m of [...(marks ?? [])].sort((a, b) => a.t - b.t)) {
    const last = out[out.length - 1] ?? { t: 0, b: 0 };
    if (m.t > last.t + 0.01 && m.t < dur - 0.01 && m.b > last.b + 0.05) out.push(m);
  }
  return out;
}
/** Position sur la grille (pas) d'un instant du son, et l'inverse, d'après les repères (au-delà du dernier : tempo d'origine). */
export function beatOfTime(marks: WarpMark[], srcBpm: number, t: number): number {
  const k = srcBpm / 15; let a = { t: 0, b: 0 };
  for (const m of marks) { if (t <= m.t) return a.b + (t - a.t) * (m.b - a.b) / (m.t - a.t); a = m; }
  return a.b + (t - a.t) * k;
}
export function timeOfBeat(marks: WarpMark[], srcBpm: number, b: number): number {
  const k = srcBpm / 15; let a = { t: 0, b: 0 };
  for (const m of marks) { if (b <= m.b) return a.t + (b - a.b) * (m.t - a.t) / (m.b - a.b); a = m; }
  return a.t + (b - a.b) / k;
}

const cache = new Map<string, AudioBuffer>();
const keep = (key: string, b: AudioBuffer) => { cache.set(key, b); if (cache.size > 24) cache.delete(cache.keys().next().value!); return b; };
export const markKey = (c: Clip) => (c.algo ?? 'complex') + (c.marks?.length ? '|' + c.marks.map(m => m.t.toFixed(4) + ':' + m.b.toFixed(3)).join(',') + '|' + c.srcBpm : '');

/** Son du clip recalé sur ses repères (au tempo d'origine), ou le son tel quel sans repère. */
export function markedBuffer(buf: AudioBuffer, id: string, c: Clip): AudioBuffer {
  const marks = cleanMarks(c.marks, buf.duration);
  if (!marks.length || !c.srcBpm) return buf;
  const key = 'm|' + id + '|' + buf.length + '|' + markKey(c), hit = cache.get(key);
  if (hit) return hit;
  const sr = buf.sampleRate, k = c.srcBpm / 15, algo = c.algo ?? 'complex', X = Math.round(sr * 0.005);
  const pts = [{ t: 0, b: 0 }, ...marks, { t: buf.duration, b: marks[marks.length - 1].b + (buf.duration - marks[marks.length - 1].t) * k }];
  const parts: AudioBuffer[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], z = pts[i + 1], s0 = Math.round(a.t * sr), s1 = Math.round(z.t * sr);
    // Un peu de son en plus à droite du morceau : il sert au fondu enchaîné avec le suivant.
    const seg = new AudioBuffer({ length: Math.max(1, Math.min(buf.length, s1 + X) - s0), numberOfChannels: buf.numberOfChannels, sampleRate: sr });
    for (let ch = 0; ch < buf.numberOfChannels; ch++) seg.getChannelData(ch).set(buf.getChannelData(ch).subarray(s0, Math.min(buf.length, s1 + X)));
    const want = (z.b - a.b) / k, ratio = want / Math.max(1e-6, z.t - a.t);
    parts.push(stretchBuffer(seg, ratio, 0, algo));
  }
  const total = Math.round(pts[pts.length - 1].b / k * sr) + X;
  const out = new AudioBuffer({ length: total, numberOfChannels: buf.numberOfChannels, sampleRate: sr });
  let at = 0;
  parts.forEach((pb, i) => {
    const want = Math.round((pts[i + 1].b - pts[i].b) / k * sr);
    for (let ch = 0; ch < pb.numberOfChannels; ch++) {
      const d = out.getChannelData(ch), s = pb.getChannelData(ch);
      for (let j = 0; j < s.length && at + j < total; j++) {
        // Fondu enchaîné de 5 ms à chaque jonction : le morceau de gauche s'efface pendant que celui de droite monte.
        const fin = i > 0 && j < X ? j / X : 1, fout = i + 1 < parts.length && j >= want ? Math.max(0, 1 - (j - want) / X) : 1;
        d[at + j] += s[j] * fin * fout;
      }
    }
    at += want;
  });
  return keep(key, out);
}

/** Version étirée d'un son dans un rapport donné (tempo d'origine / tempo joué), avec l'algorithme choisi. */
export function warpedBy(buf: AudioBuffer, key: string, ratio: number, algo: StretchAlgo = 'complex'): AudioBuffer {
  if (Math.abs(ratio - 1) < 1e-4) return buf;
  const k = `w|${key}|${ratio.toFixed(5)}|${buf.length}|${algo}`;
  return cache.get(k) ?? keep(k, stretchBuffer(buf, ratio, 0, algo));
}
export const warpCacheSize = () => cache.size;
