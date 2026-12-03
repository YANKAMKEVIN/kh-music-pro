import { BAR, CTL_KINDS, CTL_REST, Clip, CtlKind, GM_DRUMS, Note, Project, Pt, SIGS, Track, barSteps, meters, emptyDrums, newTrack, uid } from './types';

// ---------- Archive ZIP (sans compression) ----------
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(d: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zip(files: { name: string; data: Uint8Array }[]): Blob {
  const enc = new TextEncoder(), parts: BlobPart[] = [], central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data);
    const head = (sig: number, extra: number) => {
      const b = new DataView(new ArrayBuffer(extra)); let o = 0;
      const u16 = (v: number) => { b.setUint16(o, v, true); o += 2; }, u32 = (v: number) => { b.setUint32(o, v, true); o += 4; };
      u32(sig); if (sig === 0x02014b50) u16(20);
      u16(20); u16(0x0800); u16(0); u16(0); u16(0x21); u32(crc); u32(f.data.length); u32(f.data.length); u16(name.length); u16(0);
      if (sig === 0x02014b50) { u16(0); u16(0); u16(0); u32(0); u32(offset); }
      return new Uint8Array(b.buffer);
    };
    const local = head(0x04034b50, 30);
    parts.push(local as BlobPart, name as BlobPart, f.data as BlobPart);
    const c = new Uint8Array(46 + name.length); c.set(head(0x02014b50, 46)); c.set(name, 46); central.push(c);
    offset += local.length + name.length + f.data.length;
  }
  const size = central.reduce((n, c) => n + c.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...(central as BlobPart[]), end.buffer], { type: 'application/zip' });
}

// ---------- MIDI ----------
const PPQ = 480, TICK = PPQ / 4; // un pas = une double-croche

/** Déroule les clips d'une piste en notes absolues (position et durée en pas). */
export function flatten(tr: Track): Note[] {
  const out: Note[] = [];
  for (const c of tr.clips) for (let s = 0; s < c.len; s++) {
    const local = (s + c.offset) % (c.patLen ?? BAR);
    if (c.drums) {
      const res = c.res ?? 1, i0 = Math.ceil(local * res - 1e-6), i1 = Math.ceil((local + 1) * res - 1e-6);
      c.drums.forEach((row, r) => { for (let i = i0; i < i1 && i < row.length; i++) if (row[i]) out.push({ p: GM_DRUMS[r], s: c.start + s + i / res - local, l: Math.min(1, 1 / res), v: row[i] }); });
    }
    for (const n of c.notes ?? []) { const f = n.s - local; if (f >= 0 && f < 1) out.push({ p: n.p + (tr.synth?.octave ?? 0) * 12, s: c.start + s + f, l: Math.min(n.l, c.len - s - f), v: n.v }); }
  }
  return out;
}

/** Déroule les contrôles joués (pitch bend, modulation, aftertouch) d'une piste en positions absolues ; retour au repos à la fin de chaque clip. */
export function flattenCtl(tr: Track): { k: CtlKind; s: number; v: number }[] {
  const out: { k: CtlKind; s: number; v: number }[] = [];
  for (const c of tr.clips) {
    if (!c.ctl) continue;
    for (const k of CTL_KINDS) {
      const pts = c.ctl[k];
      if (!pts?.length) continue;
      for (let s = 0; s < c.len; s++) {
        const local = (s + c.offset) % (c.patLen ?? BAR);
        for (const p of pts) { const f = p.s - local; if (f >= 0 && f < 1 && s + f < c.len) out.push({ k, s: c.start + s + f, v: p.v }); }
      }
      out.push({ k, s: c.start + c.len, v: CTL_REST[k] });
    }
  }
  return out;
}

function vlq(n: number): number[] {
  const b = [n & 0x7f];
  while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80);
  return b;
}
function chunk(id: string, data: number[]): number[] {
  const n = data.length;
  return [...id].map(c => c.charCodeAt(0)).concat([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255], data);
}
const meta = (type: number, data: number[]) => [0, 0xff, type, ...vlq(data.length), ...data];
const text = (s: string) => [...new TextEncoder().encode(s)];

/** Fichier MIDI standard (format 1) : une piste par piste batterie ou instrument. */
export function exportMidi(p: Project): Uint8Array {
  // Piste 0 : nom, tempo de départ, puis chaque changement de tempo à sa position.
  const tempo = (bpm: number) => { const us = Math.round(60e6 / bpm); return [0xff, 0x51, 3, us >> 16, (us >> 8) & 255, us & 255]; };
  // Signature (FF 58) : numérateur, dénominateur en puissance de 2, clics de métronome par temps (24 = noire, 36 = noire pointée), 8 triples-croches par noire.
  const den = p.den === 8 ? 8 : 4, sigEv = [0xff, 0x58, 4, p.sig || 4, den === 8 ? 3 : 2, den === 8 && (p.sig || 4) % 3 === 0 && p.sig > 3 ? 36 : den === 8 ? 12 : 24, 8];
  const head = [...meta(0x03, text(p.name)), 0, ...sigEv, 0, ...tempo(p.bpm)]; let lastT = 0;
  // Tempo et signatures en cours de morceau (V31), rangés par position.
  const sigEvOf = (n: number, d: 4 | 8) => [0xff, 0x58, 4, n, d === 8 ? 3 : 2, d === 8 && n % 3 === 0 && n > 3 ? 36 : d === 8 ? 12 : 24, 8];
  const evs = [...(p.tempos ?? []).map(m => ({ tk: Math.round(m.s * TICK), d: tempo(m.bpm) })), ...meters(p).slice(1).map(m => ({ tk: Math.round(m.s * TICK), d: sigEvOf(m.sig, m.den) }))].sort((a, b) => a.tk - b.tk);
  for (const e of evs) { head.push(...vlq(e.tk - lastT), ...e.d); lastT = e.tk; }
  const tracks = [chunk('MTrk', [...head, ...meta(0x2f, [])])];
  let ch = 0;
  for (const tr of p.tracks) {
    if (tr.type === 'audio') continue;
    const channel = tr.type === 'drums' ? 9 : (ch === 9 ? ++ch : ch) % 16;
    if (tr.type !== 'drums') ch++;
    const ev: { t: number; d: number[] }[] = [];
    for (const n of flatten(tr)) {
      const pitch = Math.max(0, Math.min(127, n.p));
      const t0 = Math.round(n.s * TICK);
      ev.push({ t: t0, d: [0x90 | channel, pitch, Math.max(1, Math.round(n.v * 127))] });
      ev.push({ t: Math.max(t0 + 1, Math.round((n.s + n.l) * TICK) - 1), d: [0x80 | channel, pitch, 0] });
    }
    // Contrôles joués (V19) : pitch bend sur 14 bits, molette (CC1), aftertouch de canal.
    if (tr.type === 'synth') for (const e of flattenCtl(tr)) {
      const t0 = Math.round(e.s * TICK);
      if (e.k === 'pb') { const x = Math.max(0, Math.min(16383, Math.round(8192 + e.v * (e.v < 0 ? 8192 : 8191)))); ev.push({ t: t0, d: [0xe0 | channel, x & 0x7f, x >> 7] }); }
      else if (e.k === 'mod') ev.push({ t: t0, d: [0xb0 | channel, 1, Math.round(e.v * 127)] });
      else ev.push({ t: t0, d: [0xd0 | channel, Math.round(e.v * 127)] });
    }
    ev.sort((a, b) => a.t - b.t || a.d[0] - b.d[0]);
    const data = meta(0x03, text(tr.name)); let last = 0;
    for (const e of ev) { data.push(...vlq(e.t - last), ...e.d); last = e.t; }
    data.push(...meta(0x2f, []));
    tracks.push(chunk('MTrk', data));
  }
  return new Uint8Array([...chunk('MThd', [0, 1, tracks.length >> 8, tracks.length & 255, PPQ >> 8, PPQ & 255]), ...tracks.flat()]);
}

/**
 * Lit un fichier MIDI : renvoie le tempo, la signature du début (si l'application la connaît : 2/4 à 7/4, 5/8, 6/8, 7/8,
 * 9/8, 12/8) et une piste par couple piste/canal contenant des notes. `useSig` : la signature du fichier sera reprise par le
 * projet (projet vide) ; la longueur des clips se compte alors dans ses mesures, sinon dans celles du projet.
 */
/** Changements de signature lus au pas près ramenés à des numéros de mesure ; ceux qui ne tombent pas sur une barre sont ignorés. */
export function sigsToBars(start: { sig: number; den: 4 | 8 }, at: { s: number; sig: number; den: 4 | 8 }[]): { bar: number; sig: number; den: 4 | 8 }[] {
  const out: { bar: number; sig: number; den: 4 | 8 }[] = [];
  for (const m of [...at].sort((a, b) => a.s - b.s)) {
    const host = { sig: start.sig, den: start.den, sigs: out }, ms = meters(host), last = ms[ms.length - 1];
    const rel = (m.s - last.s) / last.len, bar = last.bar + Math.round(rel);
    if (Math.abs(rel - Math.round(rel)) > 0.01 || bar <= 0) continue;
    const ex = out.findIndex(x => x.bar === bar); if (ex >= 0) out.splice(ex, 1);
    out.push({ bar, sig: m.sig, den: m.den });
  }
  return out;
}
export function importMidi(buf: ArrayBuffer, useSig = false): { bpm: number | null; tempos: { s: number; bpm: number }[]; sig: { sig: number; den: 4 | 8 } | null; sigs: { bar: number; sig: number; den: 4 | 8 }[]; tracks: Track[] } {
  const d = new DataView(buf), u = new Uint8Array(buf);
  const tag = (o: number) => String.fromCharCode(...u.subarray(o, o + 4));
  if (tag(0) !== 'MThd') throw new Error('invalid');
  const div = d.getUint16(12);
  if (div & 0x8000) throw new Error('invalid');
  // Positions gardées au 1/24 de pas : triolets et triples-croches survivent à l'import.
  const toStep = (tick: number) => Math.round(tick / (div / 4) * 24) / 24;
  let o = 8 + d.getUint32(4), bpm: number | null = null, sig: { sig: number; den: 4 | 8 } | null = null, sigSeen = false;
  const sigAt: { s: number; sig: number; den: 4 | 8 }[] = [];
  const tempos: { s: number; bpm: number }[] = [];
  const out: Track[] = [];
  while (o + 8 <= u.length) {
    const id = tag(o), len = d.getUint32(o + 4), end = o + 8 + len; o += 8;
    if (id !== 'MTrk') { o = end; continue; }
    let tick = 0, status = 0, name = '';
    const open = new Map<number, { t: number; v: number }>(), notes = new Map<number, Note[]>(), ctls = new Map<number, Partial<Record<CtlKind, Pt[]>>>();
    const addCtl = (chn: number, k: CtlKind, v: number) => { const m = ctls.get(chn) ?? {}; (m[k] ??= []).push({ s: toStep(tick), v: Math.round(v * 1000) / 1000 }); ctls.set(chn, m); };
    const rv = () => { let v = 0, b; do { b = u[o++]; v = (v << 7) | (b & 0x7f); } while (b & 0x80 && o < end); return v; };
    while (o < end) {
      tick += rv();
      let st = u[o];
      if (st & 0x80) o++; else st = status;
      if (st === 0xff) {
        const type = u[o++], l = rv();
        if (type === 0x51) {
          const v = Math.round(60e6 / ((u[o] << 16) | (u[o + 1] << 8) | u[o + 2]) * 100) / 100;
          if (bpm === null && tick === 0) bpm = v; else if (v >= 40 && v <= 240) tempos.push({ s: Math.round(toStep(tick)), bpm: v });
          if (bpm === null) bpm = v;
        }
        if (type === 0x03) name = new TextDecoder().decode(u.subarray(o, o + l));
        // Signature (FF 58 : numérateur, puissance de 2 du dénominateur) : celle du début, puis les changements (V31).
        if (type === 0x58 && l >= 2) {
          const n = u[o], dd = 2 ** u[o + 1], known = SIGS.find(([a, b]) => a === n && b === dd);
          if (tick === 0 && !sigSeen) { sigSeen = true; if (known) sig = { sig: known[0], den: known[1] }; }
          else if (known && tick > 0) sigAt.push({ s: toStep(tick), sig: known[0], den: known[1] });
        }
        o += l; continue;
      }
      if (st === 0xf0 || st === 0xf7) { o += rv(); continue; }
      status = st;
      const cmd = st & 0xf0, chn = st & 0x0f, a = u[o++], b = cmd === 0xc0 || cmd === 0xd0 ? 0 : u[o++];
      const key = chn * 128 + a;
      if (cmd === 0xe0) { const x = ((b << 7) | a) - 8192; addCtl(chn, 'pb', x / (x < 0 ? 8192 : 8191)); continue; }
      if (cmd === 0xb0 && a === 1) { addCtl(chn, 'mod', b / 127); continue; }
      if (cmd === 0xd0) { addCtl(chn, 'at', a / 127); continue; }
      if (cmd === 0x90 && b > 0) open.set(key, { t: tick, v: b / 127 });
      else if (cmd === 0x80 || cmd === 0x90) {
        const on = open.get(key);
        if (on) {
          open.delete(key);
          const s = toStep(on.t), list = notes.get(chn) ?? [];
          list.push({ p: a, s, l: Math.max(1 / 6, toStep(tick + 1) - s), v: Math.round(on.v * 100) / 100 }); notes.set(chn, list);
        }
      }
    }
    o = end;
    const bar = useSig && sig ? barSteps(sig.sig, sig.den) : BAR;
    for (const [chn, list] of notes) {
      const drums = chn === 9, tr = newTrack(drums ? 'drums' : 'synth', out.length + 1, 'keys');
      if (name) tr.name = name.slice(0, 40);
      const len = Math.max(bar, Math.ceil((Math.max(...list.map(n => n.s + n.l)) - 0.01) / bar) * bar);
      const clip: Clip = { id: uid(), name: tr.name, start: 0, len, offset: 0, patLen: len };
      if (drums) {
        clip.drums = emptyDrums(len);
        for (const n of list) { const r = GM_DRUMS.indexOf(n.p); clip.drums[r >= 0 ? r : n.p % 16][Math.min(len - 1, Math.round(n.s))] = n.v; }
      } else {
        clip.notes = list;
        // Contrôles joués : gardés dans le clip, sans les retours au repos superflus au-delà de sa fin.
        const ctl = ctls.get(chn);
        if (ctl) for (const k of CTL_KINDS) { const pts = ctl[k]?.filter(p => p.s < len); if (pts?.some(p => p.v !== CTL_REST[k])) (clip.ctl ??= {})[k] = pts; }
      }
      tr.clips.push(clip); out.push(tr);
    }
  }
  if (!out.length) throw new Error('empty');
  return { bpm: bpm && bpm >= 40 && bpm <= 240 ? bpm : null, tempos: tempos.filter(m => m.s > 0).sort((a, b) => a.s - b.s), sig, sigs: sigsToBars(sig ?? { sig: 4, den: 4 }, sigAt), tracks: out };
}
