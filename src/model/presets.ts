/** Préréglages d'instruments (vrais instruments échantillonnés et synthés) et leurs catégories. */
import type { SynthParams } from '../types';
import { SUSTAIN_BANKS } from '../audio/sustain';

/** Réglages de base de tout instrument ; chaque préréglage n'en change qu'une partie. */
export const SYNTH_BASE: Omit<SynthParams, 'preset'> = {
  engine: 'sub', wave: 'sawtooth', wave2: 'square', detune: 8, mix2: 0.4, octave: 0, cutoff: 2600, reso: 2, envAmt: 0.3,
  a: 0.005, d: 0.2, s: 0.6, r: 0.15, pitchEnv: 0, ratio: 1, fmAmt: 1.5, fmDecay: 0.3, damp: 0.5, root: 60, hold: false, touch: 0,
};
type P = Partial<Omit<SynthParams, 'preset'>>;
/** Nuances des nouveaux instruments enregistrés ; les anciens projets gardent 0 (volume seul). */
export const TOUCH_DEFAULT = 0.7;
/** Instrument échantillonné : l'enveloppe ne fait qu'adoucir l'attaque et la fin de la note. */
const real = (bank: string, a = 0.002, r = 0.3): P => ({ engine: 'multi', bank, hold: SUSTAIN_BANKS.has(bank), touch: TOUCH_DEFAULT, cutoff: 16000, reso: 0.5, envAmt: 0, a, d: 0.2, s: 1, r });
const DEFS: [string, string, P][] = [
  ['r_piano', 'realKeys', real('piano', 0.002, 0.35)], ['r_nylon', 'realGuitar', real('nylon', 0.002, 0.4)], ['r_eguitar', 'realGuitar', real('eguitar', 0.002, 0.3)],
  ['r_ebass', 'realBass', real('ebass', 0.002, 0.15)], ['r_abass', 'realBass', real('abass', 0.002, 0.2)],
  ['r_strings', 'realStrings', real('strings', 0.04, 0.4)], ['r_cello', 'realStrings', real('cello', 0.02, 0.3)], ['r_brass', 'realBrass', real('brass', 0.01, 0.2)],
  ['r_sax', 'realWind', real('sax', 0.01, 0.2)], ['r_flute', 'realWind', real('flute', 0.01, 0.2)], ['r_choir', 'realPad', real('choir', 0.05, 0.5)],
  ['r_honky', 'realKeys', real('honky', 0.002, 0.35)],
  ['r_epiano', 'realKeys', real('epiano', 0.002, 0.4)],
  ['r_clavinet', 'realKeys', real('clavinet', 0.002, 0.15)],
  ['r_drawbar', 'realKeys', real('drawbar', 0.008, 0.12)],
  ['r_church', 'realKeys', real('church', 0.015, 0.5)],
  ['r_steel', 'realGuitar', real('steel', 0.002, 0.3)],
  ['r_overdrive', 'realGuitar', real('overdrive', 0.002, 0.2)],
  ['r_slap', 'realBass', real('slap', 0.002, 0.15)],
  ['r_violin', 'realStrings', real('violin', 0.025, 0.3)],
  ['r_contrabass', 'realStrings', real('contrabass', 0.02, 0.3)],
  ['r_trumpet', 'realBrass', real('trumpet', 0.01, 0.2)],
  ['r_trombone', 'realBrass', real('trombone', 0.01, 0.2)],
  ['r_marimba', 'realMallet', real('marimba', 0.002, 0.3)],
  ['r_vibes', 'realMallet', real('vibes', 0.002, 0.8)],
  ['r_steelpan', 'realMallet', real('steelpan', 0.002, 0.4)],
  ['r_air', 'realPad', real('air', 0.15, 0.7)],
  ['r_cinema', 'realPad', real('cinema', 0.12, 0.7)],
  ['r_synthchoir', 'realPad', real('synthchoir', 0.08, 0.5)],
  ['r_wurli', 'realKeys', { ...real('wurli', 0.002, 0.4), touch: 0 }],
  ['r_fashionbass', 'realBass', { ...real('fashionbass', 0.002, 0.18), touch: 0 }],
  ['r_salamander', 'realKeys', { ...real('salamander', 0.002, 0.45), touch: 0 }],
  ['r_fsbsguitar', 'realGuitar', { ...real('fsbs_guitar', 0.002, 0.3), touch: 0 }],
  // ---- V36 : orchestre enregistré en plusieurs nuances (VSCO 2 CE, domaine public) ----
  ['r_ostrings', 'realStrings', { ...real('ostrings', 0.03, 0.5), touch: 0 }],
  ['r_ospic', 'realStrings', { ...real('ospic', 0.002, 0.15), touch: 0 }],
  ['r_opizz', 'realStrings', { ...real('opizz', 0.002, 0.35), touch: 0 }],
  ['r_oviolin', 'realStrings', { ...real('oviolin', 0.02, 0.35), touch: 0 }],
  ['r_ocellos', 'realStrings', { ...real('ocellos', 0.03, 0.45), touch: 0 }],
  ['r_obass', 'realStrings', { ...real('obass', 0.02, 0.4), touch: 0 }],
  ['r_obasspizz', 'realBass', { ...real('obasspizz', 0.002, 0.25), touch: 0 }],
  ['r_oharp', 'realStrings', { ...real('oharp', 0.002, 0.9), touch: 0 }],
  ['r_otrumpet', 'realBrass', { ...real('otrumpet', 0.01, 0.25), touch: 0 }],
  ['r_otrombone', 'realBrass', { ...real('otrombone', 0.01, 0.3), touch: 0 }],
  ['r_ohorn', 'realBrass', { ...real('ohorn', 0.015, 0.35), touch: 0 }],
  ['r_otuba', 'realBrass', { ...real('otuba', 0.015, 0.3), touch: 0 }],
  ['r_oflute', 'realWind', { ...real('oflute', 0.015, 0.25), touch: 0 }],
  ['r_oclarinet', 'realWind', { ...real('oclarinet', 0.015, 0.25), touch: 0 }],
  ['r_ooboe', 'realWind', { ...real('ooboe', 0.015, 0.25), touch: 0 }],
  ['r_obassoon', 'realWind', { ...real('obassoon', 0.015, 0.25), touch: 0 }],
  ['epiano', 'keys', { engine: 'fm', ratio: 1, fmAmt: 1.6, fmDecay: 0.35, cutoff: 7000, reso: 0.5, envAmt: 0, a: 0.003, d: 1.2, s: 0.25, r: 0.35 }],
  ['keys', 'keys', { wave: 'triangle', wave2: 'sine', detune: 3, mix2: 0.6, cutoff: 3200, reso: 0.5, envAmt: 0.2, a: 0.004, d: 0.5, s: 0.3, r: 0.3 }],
  ['organ', 'keys', { wave: 'sine', wave2: 'sine', detune: 1200, mix2: 0.6, cutoff: 6000, reso: 0.5, envAmt: 0, a: 0.01, d: 0.1, s: 1, r: 0.08 }],
  ['bass', 'bass', { detune: 5, mix2: 0.5, cutoff: 500, reso: 6, envAmt: 0.5, a: 0.003, d: 0.18, s: 0.5, r: 0.08 }],
  ['sub808', 'bass', { wave: 'sine', mix2: 0, cutoff: 900, reso: 0.5, envAmt: 0, a: 0.002, d: 1.4, s: 0.25, r: 0.25, pitchEnv: 14 }],
  ['fmbass', 'bass', { engine: 'fm', ratio: 1, fmAmt: 3, fmDecay: 0.12, cutoff: 2500, reso: 1, envAmt: 0, a: 0.002, d: 0.3, s: 0.45, r: 0.1 }],
  ['reese', 'bass', { wave2: 'sawtooth', detune: 28, mix2: 1, cutoff: 420, reso: 3, envAmt: 0.15, a: 0.01, d: 0.3, s: 0.9, r: 0.15 }],
  ['acid', 'bass', { mix2: 0, cutoff: 380, reso: 14, envAmt: 0.9, a: 0.003, d: 0.25, s: 0.3, r: 0.08 }],
  ['lead', 'lead', { cutoff: 2600, reso: 4, envAmt: 0.4 }],
  ['supersaw', 'lead', { wave2: 'sawtooth', detune: 32, mix2: 1, cutoff: 5200, reso: 1, envAmt: 0.15, a: 0.01, d: 0.3, s: 0.8, r: 0.3 }],
  ['brass', 'lead', { wave2: 'sawtooth', detune: 7, mix2: 0.7, cutoff: 1100, reso: 1.5, envAmt: 0.45, a: 0.05, d: 0.35, s: 0.75, r: 0.18 }],
  ['flute', 'lead', { wave: 'sine', wave2: 'triangle', detune: 4, mix2: 0.35, cutoff: 4200, reso: 0.5, envAmt: 0, a: 0.07, d: 0.2, s: 0.85, r: 0.2 }],
  ['square', 'lead', { wave: 'square', mix2: 0, cutoff: 3500, reso: 2, envAmt: 0.2, a: 0.004, d: 0.15, s: 0.7, r: 0.12 }],
  ['pluck', 'lead', { wave: 'triangle', wave2: 'sawtooth', detune: 6, mix2: 0.5, cutoff: 900, reso: 3, envAmt: 0.8, a: 0.002, d: 0.14, s: 0.05, r: 0.2 }],
  ['pad', 'pad', { wave2: 'sawtooth', detune: 14, mix2: 0.9, cutoff: 1400, reso: 1, envAmt: 0.1, a: 0.5, d: 0.6, s: 0.8, r: 0.9 }],
  ['strings', 'pad', { wave2: 'sawtooth', detune: 18, mix2: 0.8, cutoff: 3400, reso: 0.5, envAmt: 0, a: 0.22, d: 0.4, s: 0.85, r: 0.55 }],
  ['warm', 'pad', { wave: 'triangle', wave2: 'sine', detune: 9, mix2: 0.8, cutoff: 1800, reso: 0.5, envAmt: 0, a: 0.8, d: 0.8, s: 0.9, r: 1.4 }],
  ['guitar', 'plucked', { engine: 'pluck', damp: 0.5, cutoff: 5000, reso: 0.5, envAmt: 0, a: 0.002, d: 2, s: 0.6, r: 0.25 }],
  ['harp', 'plucked', { engine: 'pluck', damp: 0.2, cutoff: 8000, reso: 0.5, envAmt: 0, a: 0.002, d: 3, s: 0.8, r: 0.9 }],
  ['bell', 'bell', { engine: 'fm', ratio: 3.5, fmAmt: 2.5, fmDecay: 1.2, cutoff: 12000, reso: 0.5, envAmt: 0, a: 0.002, d: 2.5, s: 0, r: 1.5 }],
  ['vibes', 'bell', { engine: 'fm', ratio: 4, fmAmt: 0.7, fmDecay: 0.5, cutoff: 9000, reso: 0.5, envAmt: 0, a: 0.002, d: 3, s: 0, r: 1.2 }],
  ['kalimba', 'bell', { engine: 'fm', ratio: 5.5, fmAmt: 1.1, fmDecay: 0.04, cutoff: 7000, reso: 0.5, envAmt: 0, a: 0.002, d: 0.9, s: 0, r: 0.5 }],
  ['marimba', 'bell', { engine: 'fm', ratio: 4, fmAmt: 1.5, fmDecay: 0.08, cutoff: 9000, reso: 0.5, envAmt: 0, a: 0.002, d: 0.5, s: 0, r: 0.3 }],
  ['sampler', 'sampler', { engine: 'sampler', cutoff: 12000, reso: 0.5, envAmt: 0, a: 0.002, d: 0.2, s: 1, r: 0.15 }],
  // ---- V25 : wavetable ----
  ['wt_morph', 'wavetable', { engine: 'wt', wtTable: 'basic', wtPos: 0.35, wtEnv: 0.5, uni: 3, spread: 12, cutoff: 6000, reso: 1, envAmt: 0.1, a: 0.005, d: 0.6, s: 0.7, r: 0.3 }],
  ['wt_sync', 'wavetable', { engine: 'wt', wtTable: 'sync', wtPos: 0.2, wtEnv: 0.7, uni: 1, spread: 0, cutoff: 7000, reso: 2, envAmt: 0.2, a: 0.003, d: 0.4, s: 0.6, r: 0.2 }],
  ['wt_vocal', 'wavetable', { engine: 'wt', wtTable: 'vocal', wtPos: 0, wtEnv: 0.9, uni: 3, spread: 10, cutoff: 9000, reso: 0.5, envAmt: 0, a: 0.06, d: 1.2, s: 0.8, r: 0.5 }],
  ['wt_growl', 'wavetable', { engine: 'wt', wtTable: 'fold', wtPos: 0.6, wtEnv: -0.4, uni: 5, spread: 22, octave: -1, cutoff: 3000, reso: 3, envAmt: 0.3, a: 0.003, d: 0.3, s: 0.8, r: 0.15 }],
  ['wt_pwm', 'wavetable', { engine: 'wt', wtTable: 'pwm', wtPos: 0.5, wtEnv: 0, uni: 5, spread: 18, cutoff: 3500, reso: 0.5, envAmt: 0, a: 0.4, d: 0.6, s: 0.85, r: 0.8 }],
  ['wt_digital', 'wavetable', { engine: 'wt', wtTable: 'digital', wtPos: 0.3, wtEnv: 0.6, uni: 1, spread: 0, cutoff: 9000, reso: 0.5, envAmt: 0, a: 0.002, d: 0.3, s: 0.5, r: 0.15 }],
  // ---- V25 : granulaire ----
  ['gr_cloud', 'granular', { engine: 'gran', grSrc: 'cloud', grPos: 0.4, grSize: 160, grDens: 30, grSpray: 0.4, grJit: 0.1, cutoff: 7000, reso: 0.5, envAmt: 0, a: 0.6, d: 0.5, s: 0.9, r: 1.2 }],
  ['gr_voice', 'granular', { engine: 'gran', grSrc: 'voice', grPos: 0.3, grSize: 90, grDens: 40, grSpray: 0.2, grJit: 0, cutoff: 8000, reso: 0.5, envAmt: 0, a: 0.15, d: 0.4, s: 0.9, r: 0.7 }],
  ['gr_shimmer', 'granular', { engine: 'gran', grSrc: 'glass', grPos: 0.5, grSize: 60, grDens: 60, grSpray: 0.8, grJit: 12, cutoff: 12000, reso: 0.5, envAmt: 0, a: 0.3, d: 0.5, s: 0.8, r: 1.5 }],
  ['gr_breath', 'granular', { engine: 'gran', grSrc: 'breath', grPos: 0.5, grSize: 200, grDens: 20, grSpray: 0.6, grJit: 0, cutoff: 6000, reso: 0.5, envAmt: 0, a: 0.4, d: 0.5, s: 0.9, r: 0.9 }],
  // ---- V25 : modélisation physique ----
  ['ph_marimba', 'physical', { engine: 'phys', phMat: 'wood', phDecay: 1.2, phHard: 0.45, phNoise: 0.25, cutoff: 14000, reso: 0.5, envAmt: 0, a: 0.001, d: 0.1, s: 1, r: 0.35 }],
  ['ph_bar', 'physical', { engine: 'phys', phMat: 'metal', phDecay: 3, phHard: 0.6, phNoise: 0.2, cutoff: 14000, reso: 0.5, envAmt: 0, a: 0.001, d: 0.1, s: 1, r: 1.2 }],
  ['ph_glass', 'physical', { engine: 'phys', phMat: 'glass', phDecay: 2.5, phHard: 0.8, phNoise: 0.15, cutoff: 16000, reso: 0.5, envAmt: 0, a: 0.001, d: 0.1, s: 1, r: 1 }],
  ['ph_bell', 'physical', { engine: 'phys', phMat: 'bell', phDecay: 5, phHard: 0.7, phNoise: 0.1, cutoff: 16000, reso: 0.5, envAmt: 0, a: 0.001, d: 0.1, s: 1, r: 2.5 }],
  ['ph_drum', 'physical', { engine: 'phys', phMat: 'skin', phDecay: 0.6, phHard: 0.5, phNoise: 0.6, octave: -1, cutoff: 9000, reso: 0.5, envAmt: 0, a: 0.001, d: 0.1, s: 1, r: 0.3 }],
  ['ph_string', 'physical', { engine: 'phys', phMat: 'string', phDecay: 2.5, phHard: 0.55, phNoise: 0.2, cutoff: 9000, reso: 0.5, envAmt: 0, a: 0.001, d: 0.1, s: 1, r: 0.5 }],
  // ---- V25 : orgue et piano électrique modélisés ----
  ['org_jazz', 'modelKeys', { engine: 'organ', dbar: [8, 8, 8, 0, 0, 0, 0, 0, 0], orgPerc: 3, orgClick: 0.4, orgLes: 1, cutoff: 9000, reso: 0.5, envAmt: 0, a: 0.004, d: 0.1, s: 1, r: 0.06 }],
  ['org_rock', 'modelKeys', { engine: 'organ', dbar: [8, 8, 8, 8, 0, 0, 0, 0, 8], orgPerc: 0, orgClick: 0.6, orgLes: 2, cutoff: 7000, reso: 0.5, envAmt: 0, a: 0.004, d: 0.1, s: 1, r: 0.06 }],
  ['org_gospel', 'modelKeys', { engine: 'organ', dbar: [8, 8, 8, 8, 8, 8, 8, 8, 8], orgPerc: 0, orgClick: 0.3, orgLes: 2, cutoff: 8000, reso: 0.5, envAmt: 0, a: 0.004, d: 0.1, s: 1, r: 0.08 }],
  ['org_soft', 'modelKeys', { engine: 'organ', dbar: [0, 0, 8, 6, 0, 0, 0, 0, 0], orgPerc: 0, orgClick: 0.1, orgLes: 1, cutoff: 6000, reso: 0.5, envAmt: 0, a: 0.01, d: 0.1, s: 1, r: 0.1 }],
  ['ep_tine', 'modelKeys', { engine: 'tine', epBark: 0.35, epBell: 0.45, epTrem: 0, cutoff: 9000, reso: 0.5, envAmt: 0, a: 0.002, d: 2.2, s: 0.15, r: 0.35 }],
  ['ep_bark', 'modelKeys', { engine: 'tine', epBark: 0.85, epBell: 0.3, epTrem: 0, cutoff: 7000, reso: 0.5, envAmt: 0, a: 0.002, d: 1.8, s: 0.15, r: 0.3 }],
  ['ep_trem', 'modelKeys', { engine: 'tine', epBark: 0.3, epBell: 0.5, epTrem: 0.6, cutoff: 8000, reso: 0.5, envAmt: 0, a: 0.002, d: 2.4, s: 0.15, r: 0.4 }],
];
export const PRESETS: Record<string, { cat: string; p: Omit<SynthParams, 'preset'> }> =
  Object.fromEntries(DEFS.map(([id, cat, p]) => [id, { cat, p: { ...SYNTH_BASE, ...p } }]));
export const CATS = ['realKeys', 'realGuitar', 'realBass', 'realStrings', 'realBrass', 'realWind', 'realMallet', 'realPad', 'modelKeys', 'keys', 'bass', 'lead', 'pad', 'plucked', 'bell', 'wavetable', 'granular', 'physical', 'sampler'];
export const makeSynth = (preset: string): SynthParams => ({ preset, ...(PRESETS[preset] ?? PRESETS.lead).p });
