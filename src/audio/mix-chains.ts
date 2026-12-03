/** Graphe de mixage, deuxième couche : chaînes d'effets des tranches, plugins et compensation de leur latence. */
import { WamInstance, liveWams, wamKey } from './wam';
import { AuInstance, AuInstrument, auBridge, createAuInstrument } from './au';
import { MASTER_ID, Project, Track, allStrips, fxAutomatable, padChains, padStripId, parseInsKey, rackChains, stripById, validOut } from '../types';
import { createPlugin, InsNode, isPlugin, liveInstOf, MixNodes, TrackNodes } from './mix-nodes';

export abstract class MixChains extends MixNodes {
  /** Branche un instrument du Mac prêt sur la tranche (défini par Mix). */
  protected abstract attachInst(n: TrackNodes, au: AuInstrument): void;

  /** Branche un plugin web chargé à la place du passage direct. */
  protected attachWam(node: InsNode, inst: WamInstance) {
    node.wam = inst;
    try { node.in.disconnect(node.out); } catch { /* déjà débranché */ }
    node.in.connect(inst.audioNode); inst.audioNode.connect(node.out);
  }

  /**
   * Rack (V24) : le son entre dans chaque chaîne (ses effets, une compensation de latence, son volume et son panoramique), puis
   * les chaînes s'additionnent. Les macros sont appliquées aux effets des chaînes à chaque réglage (et à chaque pas d'automation :
   * `set` est alors la rampe de la courbe). Les chaînes plus courtes sont retardées pour rester calées sur la plus en retard.
   */
  protected buildInsert(type: string): InsNode {
    return type === 'rack' ? this.buildRack() : super.buildInsert(type);
  }
  protected buildRack(): InsNode {
    const c = this.ctx, inp = c.createGain(), out = c.createGain();
    type Lane = { in: GainNode; pdc: DelayNode; vol: GainNode; pan: StereoPannerNode; ins: Map<string, InsNode> };
    const lanes = new Map<string, Lane>();
    let sig = '';
    const node: InsNode = {
      in: inp, out,
      set: (i, p, set) => {
        const chains = rackChains(i, i.p);
        for (const [id, l] of lanes) if (!chains.some(ch => ch.id === id)) { l.pan.disconnect(); lanes.delete(id); }
        let maxLat = 0;
        const lat = new Map<string, number>();
        for (const ch of chains) {
          let l = lanes.get(ch.id);
          if (!l) { l = { in: c.createGain(), pdc: c.createDelay(1), vol: c.createGain(), pan: c.createStereoPanner(), ins: new Map() }; l.pdc.connect(l.vol).connect(l.pan).connect(out); lanes.set(ch.id, l); }
          for (const [id, x] of l.ins) if (!ch.inserts.some(y => y.id === id)) { x.out.disconnect(); l.ins.delete(id); }
          let sum = 0;
          for (const ins of ch.inserts) {
            let x = l.ins.get(ins.id);
            if (!x) { x = this.buildInsert(ins.type); l.ins.set(ins.id, x); }
            x.set(ins, p, set);
            if (ins.on) sum += x.lat ?? 0;
          }
          lat.set(ch.id, sum); maxLat = Math.max(maxLat, sum);
          set(l.vol.gain, ch.on ? ch.vol : 0); set(l.pan.pan, ch.pan);
        }
        for (const ch of chains) { const l = lanes.get(ch.id)!, d = maxLat - (lat.get(ch.id) ?? 0); if (Math.abs(l.pdc.delayTime.value - d) > 1e-7) l.pdc.delayTime.value = d; }
        node.lat = maxLat;
        const now = chains.map(ch => ch.id + ':' + ch.inserts.filter(x => x.on).map(x => x.id + x.type).join(',')).join('|');
        if (now === sig) return;
        sig = now; inp.disconnect();
        for (const ch of chains) {
          const l = lanes.get(ch.id)!;
          l.in.disconnect(); for (const x of l.ins.values()) x.out.disconnect();
          ch.inserts.filter(x => x.on).reduce<AudioNode>((a, x) => { const n = l.ins.get(x.id)!; a.connect(n.in); return n.out; }, l.in).connect(l.pdc);
          inp.connect(l.in);
        }
      },
    };
    return node;
  }
  /**
   * Chaînes d'effets des pads (V24) : un pad qui en a une y envoie ses coups ; elle sort dans l'entrée de la piste.
   * Clé : identifiant de tranche virtuelle du pad.
   */
  protected pads = new Map<string, TrackNodes>();
  /** Entrée de la chaîne d'effets d'un pad, s'il en a une. */
  padIn(trackId: string, row: number): AudioNode | undefined { return this.pads.get(padStripId(trackId, row))?.insIn; }
  protected syncPads(t: Track, n: TrackNodes, p: Project) {
    const want = new Set(t.type === 'drums' && !t.frozen ? padChains(t).map(x => padStripId(t.id, x.row)) : []);
    for (const [id, pn] of this.pads) if (id.startsWith(`pad~${t.id}~`) && !want.has(id)) { pn.insOut.disconnect(); pn.insIn.disconnect(); for (const x of pn.ins.values()) x.out.disconnect(); this.pads.delete(id); }
    for (const id of want) {
      let pn = this.pads.get(id);
      if (!pn) { pn = { insIn: this.ctx.createGain(), insOut: this.ctx.createGain(), ins: new Map() } as unknown as TrackNodes; pn.insOut.connect(n.input); this.pads.set(id, pn); }
      const v = stripById(p, id); if (v) this.syncInserts(v, pn, p);
    }
  }

  /** Met la chaîne d'effets d'une tranche en accord avec le projet : ordre, effets actifs, réglages. */
  protected syncInserts(t: Track, n: TrackNodes, p: Project) {
    // Piste gelée : sa chaîne d'effets est débranchée (rien n'y passe, et un phaser ou un plugin y calculerait pour rien).
    const list = t.inserts ?? [], active = t.frozen ? [] : list.filter(i => i.on), sig = active.map(i => i.id + i.type).join('|');
    for (const [id, node] of n.ins) if (!list.some(i => i.id === id)) { node.out.disconnect(); node.wam?.audioNode.destroy?.(); n.ins.delete(id); liveWams.delete(wamKey(t.id, id)); }
    for (const i of list) {
      let node = n.ins.get(i.id);
      if (!node) { node = this.buildInsert(i.type); n.ins.set(i.id, node); }
      // Plugin du Mac hors de la version bureau macOS : le son passe tel quel, sans essayer de le charger.
      if (isPlugin(i) && !t.frozen && !node.wam && !node.loading && this.live && (i.type !== 'au' || auBridge())) {
        node.loading = true;
        const made = node;
        // L'effet a pu être retiré (ou la piste supprimée) pendant le chargement : on libère alors le plugin, sans rien signaler.
        const gone = () => this.tracks.get(t.id)?.ins.get(i.id) !== made;
        createPlugin(this.ctx, i, i.state).then(inst => {
          if (gone()) { inst.audioNode.destroy?.(); return; }
          this.attachWam(made, inst); liveWams.set(wamKey(t.id, i.id), inst);
          if (this.lastProject) this.compensate(this.lastProject);
          this.onWam?.(t.id, i.id, true);
        }, () => { if (!gone()) this.onWam?.(t.id, i.id, false); }).finally(() => { made.loading = false; });
      }
      // Pendant la lecture, les réglages automatisés sont pilotés par leur courbe (applyAuto), pas par la valeur fixe.
      // Modulateurs (V24) : pendant la lecture, les réglages modulés sont pilotés par eux.
      const mk = this.modsOn ? (t.mods ?? []).filter(m => m.on !== false && m.target.startsWith(`ins:${i.id}:`)).map(m => m.target.split(':')[2]) : [];
      const keys = autoKeysOf(t, i.id), auto = this.autoOn || mk.length ? new Set([...(this.autoOn ? keys : []), ...mk]) : null;
      if (!auto?.size) node.set(i, p, (prm, v) => this.set(prm, v), keys);
      if (i.type === 'au' && node.wam) (node.wam as AuInstance).apply(auto?.size ? Object.fromEntries(Object.entries(i.p).filter(([k]) => !auto.has(k))) : i.p);
    }
    if (n.insSig === sig) return;
    n.insIn.disconnect(); for (const node of n.ins.values()) node.out.disconnect();
    active.reduce<AudioNode>((a, i) => { const node = n.ins.get(i.id)!; a.connect(node.in); return node.out; }, n.insIn).connect(n.insOut);
    n.insSig = sig;
  }
  protected lastProject?: Project;
  /** Vrai pendant la lecture : les modulateurs pilotent leurs réglages (V24). */
  modsOn = false;
  /** Retard ajouté à tout le mixage par la compensation (latence du chemin le plus long), en secondes. */
  pdcMax = 0;
  /** Latence déclarée par les plugins actifs d'une tranche (plugins du Mac ; les plugins web n'en déclarent pas). */
  protected stripLatency(t: Track, n: TrackNodes): number {
    let l = 0;
    for (const i of t.inserts ?? []) if (i.on && i.type === 'au') l += (n.ins.get(i.id)?.wam as AuInstance | undefined)?.info.latency ?? 0;
      else if (i.on && !t.frozen) l += n.ins.get(i.id)?.lat ?? 0;   // limiteur (V21) : son anticipation
    return l + (n.inst?.au?.info.latency ?? 0);
  }
  /**
   * Compensation de la latence des plugins (comme dans les logiciels de studio) : un plugin qui déclare une latence
   * (AUPeakLimiter : 2 ms) retarde sa tranche ; les autres tranches sont retardées d'autant pour que tout reste calé.
   * Pistes envoyées vers un bus : calées entre elles à l'entrée du bus, puis le bus est calé avec le reste.
   * Une piste coupée (muet) compte toujours : couper une piste ne décale pas les autres. Écoute et export identiques.
   */
  protected compensate(p: Project) {
    // Groupes imbriqués (V21) : chaque bus aligne ce qui y entre sur le plus en retard de ses membres (`inLat`) ; le général fait
    // de même avec ce qui y sort. Le retard d'une tranche = arrivée attendue à sa sortie - (son entrée + sa propre latence).
    // Envois vers un bus (V22) : le son envoyé part après la compensation de la piste, au moment où elle sort ; le bus attend
    // aussi ces envois. Comme cela peut retarder tout le mixage, le calcul est repris jusqu'à ce qu'il ne bouge plus.
    const all = [...p.buses, ...p.tracks], lat = new Map<string, number>(), outOf = new Map<string, string>(), inLat = new Map<string, number>();
    const busIds = new Set(p.buses.map(b => b.id)), senders = new Map<string, string[]>();
    for (const t of all) { const n = this.tracks.get(t.id); lat.set(t.id, n ? this.stripLatency(t, n) : 0); outOf.set(t.id, validOut(p, t)); }
    for (const t of p.tracks) for (const sd of t.sends ?? []) if (busIds.has(sd.bus) && sd.bus !== outOf.get(t.id)) senders.set(sd.bus, [...senders.get(sd.bus) ?? [], t.id]);
    let max = 0;
    const leave = (id: string, seen: Set<string>): number => { const o = outOf.get(id)!; return o ? arrive(o, seen) : max; };
    const arrive = (id: string, seen = new Set<string>()): number => {
      if (inLat.has(id)) return inLat.get(id)!;
      if (seen.has(id)) return 0;
      seen.add(id);
      let m = 0;
      for (const t of all) if (outOf.get(t.id) === id) m = Math.max(m, arrive(t.id, seen) + (lat.get(t.id) ?? 0));
      for (const s of senders.get(id) ?? []) m = Math.max(m, leave(s, seen));
      inLat.set(id, m); return m;
    };
    for (let pass = 0; pass < 6; pass++) {
      inLat.clear();
      let m = 0;
      for (const t of all) if (!outOf.get(t.id)) m = Math.max(m, arrive(t.id) + (lat.get(t.id) ?? 0));
      if (Math.abs(m - max) < 1e-9) break;
      max = m;
    }
    inLat.clear();
    const put = (id: string, d: number) => { const n = this.tracks.get(id); if (n && Math.abs(n.pdc.delayTime.value - d) > 1e-7) n.pdc.delayTime.value = Math.max(0, Math.min(1, d)); };
    for (const t of all) { const o = outOf.get(t.id)!; put(t.id, (o ? arrive(o) : max) - arrive(t.id) - (lat.get(t.id) ?? 0)); }
    // Chaîne du général (V22) : sa latence retarde tout le mixage d'autant ; l'export la retire comme le reste.
    const mn = this.tracks.get(MASTER_ID);
    this.pdcMax = max + (p.mstrip && mn ? this.stripLatency(p.mstrip, mn) : 0);
  }

  /** Prévenu quand un plugin web a fini de se charger (ou a échoué). */
  onWam?: (trackId: string, insertId: string, ok: boolean) => void;

  /** Rendu hors-ligne : crée les plugins web sur ce contexte, avec l'état de ceux en service. Renvoie le nombre d'échecs. */
  /** Après un rendu hors-ligne : libère les plugins créés pour lui (les Audio Units ont un fil natif à arrêter). */
  disposePlugins() {
    for (const n of this.tracks.values()) { for (const node of n.ins.values()) node.wam?.audioNode.destroy?.(); n.inst?.au?.audioNode.destroy?.(); }
  }
  /** Rendu hors-ligne : tous les évènements des instruments du Mac sont arrivés avant le calcul. */
  async flushInsts() { await Promise.all([...this.tracks.values()].map(n => n.inst?.au?.flush())); }

  async loadWams(p: Project): Promise<number> {
    let failed = 0;
    for (const t of allStrips(p)) for (const i of t.inserts ?? []) {
      const node = this.tracks.get(t.id)?.ins.get(i.id);
      if (!isPlugin(i) || !i.on || !node) continue;
      try {
        const live = liveWams.get(wamKey(t.id, i.id)), state = live?.audioNode.getState ? await live.audioNode.getState() : i.state;
        this.attachWam(node, await createPlugin(this.ctx, i, state));
      } catch { failed++; }
    }
    // Instruments du Mac (V19) : recréés pour ce rendu, avec l'état de celui qui joue à l'écoute (sinon celui du projet).
    for (const t of p.tracks) {
      const n = this.tracks.get(t.id), sp = t.synth;
      if (!n || t.frozen || sp?.engine !== 'au' || !sp.auUrl) continue;
      try {
        const live = liveInstOf?.(t.id), state = live?.getState() || sp.auState || '';
        this.attachInst(n, await createAuInstrument(this.ctx, sp.auUrl, state, sp.bend ?? 2)); n.inst!.url = sp.auUrl;
      } catch { failed++; }
    }
    this.compensate(p);   // les plugins du rendu sont chargés : leurs latences sont connues
    return failed;
  }
}

/** Réglages automatisés d'un effet de la piste (clés de réglage, ou adresses d'Audio Unit). */
export function autoKeysOf(tr: Track, insId: string): Set<string> {
  const out = new Set<string>(), ins = tr.inserts?.find(i => i.id === insId);
  for (const [key, pts] of Object.entries(tr.auto ?? {})) {
    const k = parseInsKey(key);
    if (k && k.id === insId && pts?.length && ins && (ins.type === 'au' || fxAutomatable(ins.type, k.k))) out.add(k.k);
  }
  return out;
}
