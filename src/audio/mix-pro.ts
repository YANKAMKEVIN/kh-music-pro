/**
 * Mixage de pro (V21) : nœuds des effets de studio (égaliseur 8 bandes, compresseurs glue et multibande, porte, limiteur,
 * utilitaire) et processeurs audio (AudioWorklet) de la porte, du limiteur et de la mesure LUFS. Même code à l'écoute et à
 * l'export : les processeurs se chargent une fois par contexte audio (le rendu hors-ligne les attend avant de construire le graphe).
 */
import { autoMakeup, bandStages, crossoverStages, Stage } from './dsp-math';
import { kWeighting } from './loudness';
import { Insert, PEQ_BANDS, lookaheadSamples, peqBand, peqBandActive } from '../types';

type Set = (prm: AudioParam, v: number) => void;
/** Ce que l'effet de studio sait faire en plus d'un effet ordinaire. */
export interface ProNode {
  in: GainNode; out: GainNode;
  set(i: Insert, set: Set, auto?: globalThis.Set<string>): void;
  /** Égaliseur : analyseur branché sur sa sortie (écoute seulement), pour la courbe de la fenêtre Effets. */
  an?: AnalyserNode;
  /** Réduction de gain en dB (≤ 0) : compresseurs (multibande : une par bande), porte et limiteur. */
  gr?: () => number[];
  /** Latence ajoutée (secondes) : anticipation du limiteur, compensée sur tout le mixage. */
  lat?: number;
  /** Filtres du second ordre, pour la courbe d'égaliseur du mixeur. */
  bq?: BiquadFilterNode[];
}
/** Accès aux processeurs : prêts ou non sur ce contexte, et demande de chargement (le graphe est resynchronisé ensuite). */
export interface ProEnv { live: boolean; ready(): boolean; need(): void }

/** Processeurs : `kh-dyn` (calcul du gain de la porte ou du limiteur, envoyé sur le gain d'un nœud) et `kh-lufs` (mesure). */
export const PRO_WORKLET = `
class KhDyn extends AudioWorkletProcessor{
static get parameterDescriptors(){return[{name:'thr',defaultValue:-40,automationRate:'k-rate'},{name:'floor',defaultValue:-80,automationRate:'k-rate'},{name:'att',defaultValue:1,automationRate:'k-rate'},{name:'hold',defaultValue:20,automationRate:'k-rate'},{name:'rel',defaultValue:100,automationRate:'k-rate'},{name:'ceil',defaultValue:-0.3,automationRate:'k-rate'}]}
constructor(o){super();const q=o.processorOptions||{};this.mode=q.mode||'gate';this.L=q.la||64;this.rep=!!q.report;this.g=this.mode==='gate'?0:1;this.open=false;this.h=0;
this.t=new Float32Array(this.L+1).fill(1);this.m=new Float32Array(this.L+1).fill(1);this.ti=0;this.sum=this.L+1;this.low=1;this.n=0}
process(i,o,P){const x=i[0]||[],y=o[0][0],N=y.length,db=v=>Math.pow(10,v/20);
if(this.mode==='gate'){const th=db(P.thr[0]),cl=th*0.708,fl=db(P.floor[0]),a=1-Math.exp(-1/(sampleRate*Math.max(1e-4,P.att[0]/1000))),r=1-Math.exp(-1/(sampleRate*Math.max(1e-3,P.rel[0]/1000))),H=Math.round(sampleRate*P.hold[0]/1000);
for(let k=0;k<N;k++){let v=0;for(let c=0;c<x.length;c++){const s=Math.abs(x[c][k]);if(s>v)v=s}
if(v>th){this.open=true;this.h=H}else if(v<cl){if(this.h>0)this.h--;else this.open=false}
const tg=this.open?1:fl;this.g+=(tg-this.g)*(tg>this.g?a:r);y[k]=this.g;if(this.g<this.low)this.low=this.g}}
else{const c=db(P.ceil[0]),r=1-Math.exp(-1/(sampleRate*Math.max(1e-3,P.rel[0]/1000))),L1=this.L+1;
for(let k=0;k<N;k++){let v=0;for(let ch=0;ch<x.length;ch++){const s=Math.abs(x[ch][k]);if(s>v)v=s}
const tg=v>c?c/v:1;this.t[this.ti]=tg;let mn=1;for(let j=0;j<L1;j++)if(this.t[j]<mn)mn=this.t[j];
this.sum+=mn-this.m[this.ti];this.m[this.ti]=mn;this.ti=(this.ti+1)%L1;const av=Math.min(1,this.sum/L1);
this.g=av<this.g?av:this.g+(av-this.g)*r;y[k]=this.g;if(this.g<this.low)this.low=this.g}}
if(this.rep&&(this.n+=N)>=2048){this.port.postMessage(this.low);this.low=1;this.n=0}return true}}
registerProcessor('kh-dyn',KhDyn);
class KhLufs extends AudioWorkletProcessor{
constructor(o){super();this.k=o.processorOptions.k;this.s=[[0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0]];this.e=[0,0];this.n=0;this.B=Math.round(sampleRate*0.1);this.pk=0}
process(i){const x=i[0]||[];if(!x.length)return true;const N=x[0].length,[A,B]=this.k;
for(let c=0;c<2;c++){const d=x[c]||x[0],s=this.s[c];let e=0;
for(let k=0;k<N;k++){const v=d[k],av=Math.abs(v);if(av>this.pk)this.pk=av;
const u=A[0]*v+A[1]*s[0]+A[2]*s[1]-A[3]*s[2]-A[4]*s[3];s[1]=s[0];s[0]=v;s[3]=s[2];s[2]=u;
const w=B[0]*u+B[1]*s[4]+B[2]*s[5]-B[3]*s[6]-B[4]*s[7];s[5]=s[4];s[4]=u;s[7]=s[6];s[6]=w;e+=w*w}this.e[c]+=e}
this.n+=N;if(this.n>=this.B){this.port.postMessage({p:(this.e[0]+this.e[1])/this.n,pk:this.pk});this.e=[0,0];this.n=0;this.pk=0}return true}}
registerProcessor('kh-lufs',KhLufs);
class KhShift extends AudioWorkletProcessor{
static get parameterDescriptors(){return[{name:'ratio',defaultValue:1,minValue:0.25,maxValue:4,automationRate:'k-rate'}]}
constructor(){super();const sr=sampleRate;this.N=32768;this.M=32767;this.b=[new Float32Array(32768),new Float32Array(32768)];this.w=0;
this.C=Math.round(sr*0.03);this.J=Math.round(sr*0.02);this.X=Math.round(sr*0.01);this.S=Math.round(sr*0.0125);this.rp=-this.C;this.op=0;this.f=0;this.K=128}
rd(ch,p){const i=Math.floor(p),a=p-i,b=this.b[ch],M=this.M;return b[i&M]*(1-a)+b[(i+1)&M]*a}
seek(to,r){const b=this.b[0],M=this.M,K=this.K,st=2*r,ref=new Float32Array(K);for(let k=0;k<K;k++)ref[k]=this.rd(0,this.rp+k*st);
let best=to,bv=-1e9;const o=new Int32Array(K);for(let k=0;k<K;k++)o[k]=Math.round(k*st);
for(let d=-this.S;d<=this.S;d++){const base=Math.floor(to)+d;let s=0,e=1e-9;for(let k=0;k<K;k++){const v=b[(base+o[k])&M];s+=v*ref[k];e+=v*v}const q=s/Math.sqrt(e);if(q>bv){bv=q;best=base+(to-Math.floor(to))}}
return best}
process(i,o,P){const x=i[0]||[],y=o[0],N=y[0].length,r=P.ratio[0],M=this.M,nc=x.length>1?2:1;
for(let k=0;k<N;k++){const w=this.w&M;this.b[0][w]=x[0]?x[0][k]:0;this.b[1][w]=x[nc-1]?x[nc-1][k]:0;this.w++;
for(let c=0;c<2;c++){let v=this.rd(c,this.rp);if(this.f>0){const a=1-this.f/this.X;v=v*(1-a)+this.rd(c,this.op)*a}y[c%y.length][k]=v}
this.rp+=r;if(this.f>0){this.op+=r;if(--this.f===0)this.rp=this.op}
else{const lag=this.w-this.rp;if(lag<this.C-this.J/2&&r>1){this.op=this.seek(this.rp-this.J,r);this.f=this.X}else if(lag>this.C+this.J/2&&r<1){this.op=this.seek(this.rp+this.J,r);this.f=this.X}}}
return true}}
registerProcessor('kh-shift',KhShift);
class KhDess extends AudioWorkletProcessor{
static get parameterDescriptors(){return[{name:'thr',defaultValue:-30,automationRate:'k-rate'},{name:'range',defaultValue:10,automationRate:'k-rate'}]}
constructor(){super();this.e=0;this.a=1-Math.exp(-1/(sampleRate*0.0015));this.r=1-Math.exp(-1/(sampleRate*0.06))}
process(i,o,P){const x=i[0]||[],y=o[0][0],N=y.length,th=P.thr[0],rg=P.range[0];
for(let k=0;k<N;k++){let v=0;for(let c=0;c<x.length;c++){const s=x[c][k]*x[c][k];if(s>v)v=s}
this.e+=(v-this.e)*(v>this.e?this.a:this.r);const db=10*Math.log10(this.e+1e-12)+3;const gr=Math.min(rg,Math.max(0,(db-th)*0.75));y[k]=Math.pow(10,-gr/20)}
return true}}
registerProcessor('kh-dess',KhDess);`;

const toDb = (g: number) => (g > 1e-6 ? 20 * Math.log10(g) : -120);

/** Construit un effet de studio, ou null si le type n'en est pas un. */
export function buildProFx(c: BaseAudioContext, type: string, input: GainNode, out: GainNode, env: ProEnv): ProNode | null {
  if (type === 'peq') return peq(c, input, out, env);
  if (type === 'glue') {
    const cp = c.createDynamicsCompressor(), mk = c.createGain(), wet = c.createGain(), dry = c.createGain(), dd = c.createDelay(0.05);
    cp.knee.value = 6; dd.delayTime.value = 0.006;   // le compresseur retarde de 6 ms (anticipation) : le son direct aussi, sinon filtre en peigne
    input.connect(dd).connect(dry).connect(out); input.connect(cp).connect(mk).connect(wet).connect(out);
    return { in: input, out, gr: () => [cp.reduction], set: (i, set) => {
      set(cp.threshold, i.p.thr); set(cp.ratio, i.p.ratio); set(cp.attack, i.p.att / 1000); set(cp.release, i.p.rel / 1000);
      set(mk.gain, Math.pow(10, i.p.makeup / 20) / autoMakeup(i.p.thr, 6, i.p.ratio)); set(wet.gain, i.p.mix); set(dry.gain, 1 - i.p.mix);
    } };
  }
  if (type === 'mbcomp') {
    const bands = crossoverStages(200, 3000).map(st => {
      const f = st.map(s => { const b = c.createBiquadFilter(); b.type = s.type; b.Q.value = s.q; return b; });
      const cp = c.createDynamicsCompressor(), g = c.createGain();
      cp.knee.value = 6; cp.attack.value = 0.01; cp.release.value = 0.15;
      f.reduce<AudioNode>((a, b) => a.connect(b), input).connect(cp).connect(g).connect(out);
      return { st, f, cp, g };
    });
    return { in: input, out, gr: () => bands.map(b => b.cp.reduction), set: (i, set) => {
      const st = crossoverStages(i.p.x1, Math.max(i.p.x2, i.p.x1 * 1.5));
      bands.forEach((b, k) => {
        st[k].forEach((s, j) => set(b.f[j].frequency, s.f));
        set(b.cp.threshold, i.p[`t${k + 1}`]); set(b.cp.ratio, i.p[`r${k + 1}`]); set(b.g.gain, Math.pow(10, i.p[`g${k + 1}`] / 20) / autoMakeup(i.p[`t${k + 1}`], 6, i.p[`r${k + 1}`]));
      });
    } };
  }
  if (type === 'util') {
    // Mélange des deux canaux : largeur (milieu/côtés), mono, inversion de phase par canal, balance, gain. Un son mono est d'abord réparti sur les deux côtés.
    input.channelCount = 2; input.channelCountMode = 'explicit'; input.channelInterpretation = 'speakers';
    const sp = c.createChannelSplitter(2), mg = c.createChannelMerger(2), m = [0, 1, 2, 3].map(() => c.createGain());
    input.connect(sp);
    sp.connect(m[0], 0).connect(mg, 0, 0); sp.connect(m[1], 1).connect(mg, 0, 0); sp.connect(m[2], 1).connect(mg, 0, 1); sp.connect(m[3], 0).connect(mg, 0, 1);
    mg.connect(out);
    return { in: input, out, set: (i, set) => {
      const w = i.p.mono >= 0.5 ? 0 : i.p.width, a = (1 + w) / 2, b = (1 - w) / 2, pl = i.p.phl >= 0.5 ? -1 : 1, pr = i.p.phr >= 0.5 ? -1 : 1;
      const g = Math.pow(10, i.p.gain / 20), bl = g * Math.min(1, 1 - i.p.bal), br = g * Math.min(1, 1 + i.p.bal);
      set(m[0].gain, bl * a * pl); set(m[1].gain, bl * b * pr); set(m[2].gain, br * a * pr); set(m[3].gain, br * b * pl);
    } };
  }
  if (type === 'gate' || type === 'limiter') return dyn(c, type, input, out, env);
  return null;
}

/** Porte et limiteur : le processeur calcule le gain à partir du son (avant l'anticipation pour le limiteur) et le pose sur `vca`. */
function dyn(c: BaseAudioContext, type: 'gate' | 'limiter', input: GainNode, out: GainNode, env: ProEnv): ProNode {
  const vca = c.createGain(), limit = type === 'limiter', L = lookaheadSamples(c.sampleRate), pre = c.createGain();
  let node: AudioWorkletNode | undefined, low = 1, primed = false;
  input.connect(pre);
  if (limit) { const d = c.createDelay(0.05); d.delayTime.value = L / c.sampleRate; pre.connect(d).connect(vca); } else pre.connect(vca);
  vca.connect(out);
  const attach = () => {
    node = new AudioWorkletNode(c, 'kh-dyn', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { mode: limit ? 'limit' : 'gate', la: L, report: env.live } });
    node.port.onmessage = e => { low = e.data; };
    vca.gain.value = 0; pre.connect(node); node.connect(vca.gain);
  };
  return { in: input, out, lat: limit ? L / c.sampleRate : 0, gr: () => (node ? [toDb(low)] : [0]), set: (i, set) => {
    if (!node) { if (env.ready()) attach(); else env.need(); }
    set(pre.gain, limit ? Math.pow(10, i.p.drive / 20) : 1);
    if (!node) return;
    // Premier réglage après la création du processeur : valeurs posées tout de suite. Avec le glissement habituel, le plafond
    // partait de sa valeur par défaut (−0,3 dB) et laissait passer des crêtes au début de la lecture ou de l'export (0.35.1).
    const now = !primed; primed = true;
    const prm = (k: string) => node!.parameters.get(k)!, put = (k: string, v: number) => { if (now) prm(k).setValueAtTime(v, 0); else set(prm(k), v); };
    if (limit) { put('ceil', i.p.ceil); put('rel', i.p.rel); }
    else { put('thr', i.p.thr); put('floor', i.p.floor); put('att', i.p.att); put('hold', i.p.hold); put('rel', i.p.rel); }
  } };
}

/** Égaliseur paramétrique : quatre filtres par bande (une coupe raide en utilise quatre, les autres un seul), branchés selon les réglages. */
function peq(c: BaseAudioContext, input: GainNode, out: GainNode, env: ProEnv): ProNode {
  const bands = Array.from({ length: PEQ_BANDS }, () => Array.from({ length: 4 }, () => c.createBiquadFilter()));
  const gain = c.createGain(); let sig = '';
  gain.connect(out);
  const an = env.live ? c.createAnalyser() : undefined;
  if (an) { an.fftSize = 4096; an.smoothingTimeConstant = 0.8; gain.connect(an); }   // depuis le gain interne : la chaîne débranche `out` quand elle se recâble
  const used: BiquadFilterNode[] = [];
  const node: ProNode = { in: input, out, an, bq: used, set: (i, set, auto) => {
    const st: Stage[][] = [];
    for (let n = 1; n <= PEQ_BANDS; n++) {
      const b = peqBand(i.p, n), swept = !!auto && ['g', 'f', 'q'].some(k => auto.has(k + n));
      st.push(b.on && (peqBandActive(b) || swept) ? bandStages(b) : []);
    }
    const s = st.map((x, n) => x.map(y => y.type).join('+') || '-' + n).join('|');
    if (s !== sig) {
      input.disconnect(); for (const fs of bands) for (const f of fs) f.disconnect();
      used.length = 0;
      let at: AudioNode = input;
      st.forEach((list, n) => list.forEach((x, j) => { const f = bands[n][j]; f.type = x.type; at.connect(f); at = f; used.push(f); }));
      at.connect(gain); sig = s;
    }
    st.forEach((list, n) => list.forEach((x, j) => { const f = bands[n][j]; set(f.frequency, x.f); set(f.Q, x.q); set(f.gain, x.gain); }));
    set(gain.gain, Math.pow(10, (i.p.out ?? 0) / 20));
  } };
  return node;
}

/** Mesure LUFS du général (écoute seulement) : un bloc de 100 ms à la fois, envoyé à `onBlock`. */
export function lufsTap(c: BaseAudioContext, src: AudioNode, onBlock: (p: number, pk: number) => void): AudioWorkletNode {
  const node = new AudioWorkletNode(c, 'kh-lufs', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 2, channelCountMode: 'explicit', processorOptions: { k: kWeighting(c.sampleRate) } });
  node.port.onmessage = e => onBlock(e.data.p, e.data.pk);
  const mute = c.createGain(); mute.gain.value = 0;
  src.connect(node); node.connect(mute).connect(c.destination);
  return node;
}
