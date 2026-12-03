/**
 * Racks (V24) : un effet « rack » contient des chaînes d'effets en parallèle (le son entre dans chacune, les sorties s'additionnent),
 * et huit macros. Une macro est un bouton (valeur 0 à 1 dans `p.m1`…`p.m8` de l'effet, donc automatisable et modulable comme tout
 * réglage d'effet) qui pilote des réglages des effets des chaînes, chacun entre deux bornes.
 *
 * Tranches « virtuelles » : la chaîne d'effets d'un pad de batterie et chaque chaîne d'un rack se règlent dans la même fenêtre que
 * la chaîne d'une piste. `stripById` les présente comme des pistes (mêmes champs `id`, `name`, `inserts`) : les actions de la
 * fenêtre (ajouter, déplacer, retirer un effet) n'ont pas à les distinguer.
 */
import type { Insert, MacroMap, PadFx, Project, RackChain, RackMacro, Track } from '../types';
import { FX, fxAutomatable, fxFromNorm, fxToNorm, newInsert } from './automation';
import { uid } from './ids';
import { MACRO_KEYS } from './rackfx';
import { allStrips } from './project';

/** Chaînes d'un rack, au plus. */
export const MAX_CHAINS = 6;

export const newChain = (name = ''): RackChain => ({ id: uid(), name, on: true, vol: 1, pan: 0, inserts: [] });
export const newMacros = (): RackMacro[] => MACRO_KEYS.map(() => ({ name: '', maps: [] }));
/** Rack vide : une chaîne sans effet (le son passe tel quel), huit macros sans lien. */
export function newRack(): Insert {
  const r = newInsert('rack'); r.chains = [newChain()]; r.macros = newMacros();
  return r;
}
export const isRack = (i: Insert) => i.type === 'rack';

/** Réglages qu'une macro peut piloter : ceux, automatisables, des effets des chaînes. */
export function macroTargets(rack: Insert): { chain: RackChain; ins: Insert; k: string }[] {
  const out: { chain: RackChain; ins: Insert; k: string }[] = [];
  for (const chain of rack.chains ?? []) for (const ins of chain.inserts) for (const [k] of FX[ins.type] ?? []) if (fxAutomatable(ins.type, k)) out.push({ chain, ins, k });
  return out;
}
/** Valeur d'un réglage piloté par une macro à `v` (0 à 1) : entre ses bornes, sur l'échelle du réglage (logarithmique pour une fréquence). */
export function macroValue(ins: Insert, m: MacroMap, v: number): number {
  const a = fxToNorm(ins.type, m.k, m.min), b = fxToNorm(ins.type, m.k, m.max);
  return fxFromNorm(ins.type, m.k, a + Math.max(0, Math.min(1, v)) * (b - a));
}
/**
 * Chaînes du rack avec les macros appliquées : copies des effets dont un réglage est piloté (les autres sont rendus tels quels).
 * `vals` = valeurs des macros (celles du rack par défaut ; une courbe d'automation en donne d'autres pendant la lecture).
 */
export function rackChains(rack: Insert, vals: Record<string, number> = rack.p): RackChain[] {
  const maps = (rack.macros ?? []).flatMap((m, i) => m.maps.map(x => ({ ...x, v: vals[MACRO_KEYS[i]] ?? 0 })));
  if (!maps.length) return rack.chains ?? [];
  return (rack.chains ?? []).map(ch => ({
    ...ch,
    inserts: ch.inserts.map(ins => {
      const mine = maps.filter(x => x.chain === ch.id && x.ins === ins.id && ins.p[x.k] !== undefined);
      if (!mine.length) return ins;
      const p = { ...ins.p }; for (const x of mine) p[x.k] = macroValue(ins, x, x.v);
      return { ...ins, p };
    }),
  }));
}
/** Retire les liens de macros vers un effet ou une chaîne qui n'existent plus. */
export function pruneMacros(rack: Insert) {
  const ok = new Set(macroTargets(rack).map(x => `${x.chain.id}|${x.ins.id}|${x.k}`));
  for (const m of rack.macros ?? []) m.maps = m.maps.filter(x => ok.has(`${x.chain}|${x.ins}|${x.k}`));
}
/** Copie d'un rack avec de nouveaux identifiants (chaînes et effets), liens des macros suivis. */
export function cloneRack(r: Insert): Insert {
  const x: Insert = structuredClone(r); x.id = uid();
  const ids = new Map<string, string>();
  for (const ch of x.chains ?? []) { const c = uid(); ids.set(ch.id, c); ch.id = c; for (const i of ch.inserts) { const n = uid(); ids.set(i.id, n); i.id = n; } }
  for (const m of x.macros ?? []) for (const l of m.maps) { l.chain = ids.get(l.chain) ?? l.chain; l.ins = ids.get(l.ins) ?? l.ins; }
  return x;
}

// ---------- Préréglages de rack ----------
const fx = (type: string, p: Record<string, number> = {}): Insert => { const i = newInsert(type); Object.assign(i.p, p); return i; };
const link = (r: Insert, m: number, name: string, chain: RackChain, ins: Insert, k: string, min: number, max: number, v: number) => {
  r.macros![m].name = name; r.macros![m].maps.push({ chain: chain.id, ins: ins.id, k, min, max }); r.p[MACRO_KEYS[m]] = v;
};
/** Préréglages d'usine : nom (clé de traduction) et fabrication. */
export const RACK_PRESETS: Record<string, () => Insert> = {
  parallel: () => {
    const r = newRack(), dry = r.chains![0], wet = newChain('Écrasé'), c = fx('glue', { thr: -32, ratio: 10, att: 3, rel: 120, makeup: 12 }), g = fx('gain', { gain: -12 });
    dry.name = 'Direct'; wet.inserts.push(c, g); r.chains!.push(wet);
    link(r, 0, 'Mélange', wet, g, 'gain', -30, 6, 0.6); link(r, 1, 'Écrasement', wet, c, 'thr', -10, -40, 0.75);
    return r;
  },
  wide: () => {
    const r = newRack(), dry = r.chains![0], l = newChain('Gauche'), rr = newChain('Droite');
    const dl = fx('delay', { time: 1, fb: 0.1, mix: 1 }), dr = fx('delay', { time: 2, fb: 0.1, mix: 1 });
    dry.name = 'Direct'; l.pan = -1; l.vol = 0.5; rr.pan = 1; rr.vol = 0.5; l.inserts.push(dl, fx('gain', { gain: 0 })); rr.inserts.push(dr);
    r.chains!.push(l, rr);
    link(r, 0, 'Largeur', l, l.inserts[1], 'gain', -24, 0, 0.7);
    return r;
  },
  split: () => {
    const r = newRack(), lo = r.chains![0], hi = newChain('Aigus'), fl = fx('filter', { v: -0.45 }), fh = fx('filter', { v: 0.45 }), ens = fx('ensemble', { mix: 0.6 });
    lo.name = 'Graves'; lo.inserts.push(fl, fx('drive', { amt: 0.25 })); hi.inserts.push(fh, ens); r.chains!.push(hi);
    link(r, 0, 'Coupure', lo, fl, 'v', -0.2, -0.8, 0.4); link(r, 1, 'Ampleur', hi, ens, 'mix', 0, 1, 0.6);
    return r;
  },
  space: () => {
    const r = newRack(), dry = r.chains![0], rv = newChain('Salle'), ec = newChain('Écho'), cv = fx('convo', { ir: 2, mix: 1 }), tp = fx('tape', { time: 3, mix: 1, fb: 0.45 });
    dry.name = 'Direct'; rv.vol = 0.5; ec.vol = 0.4; rv.inserts.push(cv); ec.inserts.push(tp); r.chains!.push(rv, ec);
    link(r, 0, 'Espace', rv, cv, 'mix', 0, 1, 0.6); link(r, 1, 'Écho', ec, tp, 'mix', 0, 1, 0.5); link(r, 2, 'Répétitions', ec, tp, 'fb', 0.1, 0.85, 0.4);
    return r;
  },
};

// ---------- Tranches virtuelles : chaîne d'un pad, chaîne d'un rack ----------
export const padStripId = (trackId: string, row: number) => `pad~${trackId}~${row}`;
export const chainStripId = (stripId: string, insId: string, chainId: string) => `chain~${stripId}~${insId}~${chainId}`;
export const isVirtualStrip = (id: string) => id.startsWith('pad~') || id.startsWith('chain~');
/** Tranche par son identifiant : piste, bus, général, ou chaîne d'un pad ou d'un rack (vue comme une piste dont seuls les effets comptent). */
export function stripById(p: Project, id: string): Track | undefined {
  const real = allStrips(p).find(x => x.id === id);
  if (real || !isVirtualStrip(id)) return real;
  const parts = id.split('~');
  if (parts[0] === 'pad') {
    const tr = p.tracks.find(x => x.id === parts[1]), row = +parts[2];
    if (!tr || tr.type !== 'drums' || !(row >= 0)) return undefined;
    const pf = () => { tr.padFx ??= {}; return (tr.padFx[row] ??= { vol: 1, tune: 0, pan: 0 }); };
    return virtual(id, tr, () => (pf().inserts ??= []), v => { pf().inserts = v; });
  }
  // Chaîne d'un rack : identifiant de la tranche qui porte le rack (qui peut contenir « ~ » : chaîne d'un pad), effet, chaîne.
  const chainId = parts.pop()!, insId = parts.pop()!, owner = stripById(p, parts.slice(1).join('~'));
  const ch = owner?.inserts.find(i => i.id === insId)?.chains?.find(c => c.id === chainId);
  if (!owner || !ch) return undefined;
  return virtual(id, owner, () => ch.inserts, v => { ch.inserts = v; }, ch.name);
}
function virtual(id: string, owner: Track, get: () => Insert[], set: (v: Insert[]) => void, name?: string): Track {
  const v = { id, name: name || owner.name, type: owner.type, color: owner.color, strip: 'chaine', virtual: true } as unknown as Track;
  Object.defineProperty(v, 'inserts', { get, set, enumerable: true });
  return v;
}
/** Chaîne d'effets de chaque pad qui en a une : identifiant de tranche virtuelle et effets. */
export const padChains = (tr: Track) => Object.entries(tr.padFx ?? {}).filter(([, f]) => f.inserts?.length).map(([r, f]) => ({ row: +r, inserts: f.inserts! }));
/** Pad sans réglage particulier (volume, hauteur et panoramique de départ, rien d'autre) : ses réglages peuvent être oubliés. */
export const padIsDefault = (f: PadFx) =>
  f.vol === 1 && !f.tune && !f.pan && (Object.keys(f) as (keyof PadFx)[]).every(k => k === 'vol' || k === 'tune' || k === 'pan' || f[k] === undefined || (k === 'inserts' && !f.inserts!.length));
