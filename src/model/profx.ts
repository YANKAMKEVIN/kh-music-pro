/**
 * Mixage de pro (V21) : effets de studio de la chaîne d'effets.
 *  - `peq`     égaliseur paramétrique 8 bandes (courbe et analyseur dans la fenêtre Effets) ;
 *  - `glue`    compresseur de bus « glue » (attaque, relâchement, gain de compensation, dosage parallèle) ;
 *  - `mbcomp`  compresseur multibande (3 bandes, filtres de Linkwitz-Riley) ;
 *  - `gate`    porte de bruit (seuil, attaque, maintien, relâchement, plancher) ;
 *  - `limiter` limiteur à anticipation (plafond garanti, latence compensée), placé où l'on veut dans la chaîne ;
 *  - `util`    utilitaire : gain, largeur stéréo, mono, inversion de phase par canal, balance.
 * Chaque réglage : [clé, minimum, maximum, pas, valeur par défaut], comme les autres effets (src/model/automation.ts).
 * Aucun import du reste du modèle : ce fichier est lu par automation.ts.
 */
import { isStudioSwitch } from './studiofx';

export type FxDef = [string, number, number, number, number][];

/** Types de bande de l'égaliseur paramétrique, dans l'ordre des valeurs du réglage `t<n>`. */
export const PEQ_TYPES = ['lowcut', 'lowcut48', 'lowshelf', 'bell', 'notch', 'highshelf', 'highcut', 'highcut48'] as const;
export type PeqType = typeof PEQ_TYPES[number];
export const PEQ_BANDS = 8;
/** Réglages d'usine des huit bandes : type, fréquence, allumée (comme les égaliseurs de studio : coupe-bas et coupe-haut éteints aux extrémités). */
const PEQ_INIT: [PeqType, number, 0 | 1][] = [
  ['lowcut', 30, 0], ['lowshelf', 90, 1], ['bell', 250, 1], ['bell', 600, 1], ['bell', 1500, 1], ['bell', 4000, 1], ['highshelf', 9000, 1], ['highcut', 18000, 0],
];
const peqDef = (): FxDef => {
  const d: FxDef = [];
  PEQ_INIT.forEach(([type, f, on], i) => {
    const n = i + 1;
    d.push([`o${n}`, 0, 1, 1, on], [`t${n}`, 0, PEQ_TYPES.length - 1, 1, PEQ_TYPES.indexOf(type)], [`f${n}`, 20, 20000, 1, f], [`g${n}`, -18, 18, 0.1, 0], [`q${n}`, 0.1, 18, 0.01, 0.71]);
  });
  d.push(['out', -18, 18, 0.1, 0]);
  return d;
};

export const PRO_FX: Record<string, FxDef> = {
  peq: peqDef(),
  glue: [['thr', -40, 0, 0.5, -10], ['ratio', 1.5, 10, 0.5, 4], ['att', 0.1, 30, 0.1, 10], ['rel', 50, 1200, 10, 300], ['makeup', 0, 20, 0.5, 0], ['mix', 0, 1, 0.01, 1]],
  mbcomp: [
    ['x1', 40, 1000, 1, 200], ['x2', 800, 16000, 10, 3000],
    ['t1', -60, 0, 0.5, -20], ['r1', 1, 20, 0.5, 3], ['g1', -12, 12, 0.5, 0],
    ['t2', -60, 0, 0.5, -20], ['r2', 1, 20, 0.5, 3], ['g2', -12, 12, 0.5, 0],
    ['t3', -60, 0, 0.5, -20], ['r3', 1, 20, 0.5, 3], ['g3', -12, 12, 0.5, 0],
  ],
  gate: [['thr', -80, 0, 0.5, -40], ['floor', -80, 0, 1, -80], ['att', 0.1, 50, 0.1, 1], ['hold', 0, 500, 1, 20], ['rel', 5, 2000, 1, 120]],
  limiter: [['drive', 0, 24, 0.1, 0], ['ceil', -12, 0, 0.1, -0.3], ['rel', 5, 1000, 1, 80]],
  util: [['gain', -24, 24, 0.5, 0], ['width', 0, 2, 0.01, 1], ['bal', -1, 1, 0.01, 0], ['mono', 0, 1, 1, 0], ['phl', 0, 1, 1, 0], ['phr', 0, 1, 1, 0]],
};
/** Effets de studio, dans l'ordre du menu d'ajout. */
export const PRO_TYPES = Object.keys(PRO_FX);
/** Réglages à valeurs entières (interrupteurs, listes) : ni courbe d'automation, ni curseur continu. */
export const isSwitchParam = (type: string, k: string) =>
  (type === 'peq' && /^[ot]\d$/.test(k)) || (type === 'util' && (k === 'mono' || k === 'phl' || k === 'phr')) || isStudioSwitch(type, k);

/** Anticipation du limiteur (secondes) : le son est retardé d'autant pour que la réduction arrive avant la crête ; latence compensée. */
export const LIMIT_LOOKAHEAD = 0.0015;
/** Nombre d'échantillons d'anticipation à une fréquence donnée (au moins un). */
export const lookaheadSamples = (sr: number) => Math.max(1, Math.round(LIMIT_LOOKAHEAD * sr));

/** Bande `n` (1 à 8) d'un égaliseur paramétrique, lue dans ses réglages. */
export interface PeqBand { on: boolean; type: PeqType; f: number; g: number; q: number }
export function peqBand(p: Record<string, number>, n: number): PeqBand {
  const ti = Math.max(0, Math.min(PEQ_TYPES.length - 1, Math.round(p[`t${n}`] ?? 3)));
  return { on: (p[`o${n}`] ?? 0) >= 0.5, type: PEQ_TYPES[ti], f: p[`f${n}`] ?? 1000, g: p[`g${n}`] ?? 0, q: p[`q${n}`] ?? 0.71 };
}
/** Une bande change-t-elle le son ? Une cloche ou un plateau à 0 dB ne fait rien : la bande est contournée. */
export const peqBandActive = (b: PeqBand) => b.on && (b.type === 'lowcut' || b.type === 'lowcut48' || b.type === 'highcut' || b.type === 'highcut48' || b.type === 'notch' || Math.abs(b.g) > 1e-6);
/** Les bandes à 48 dB par octave (coupe-bas et coupe-haut raides) sont faites de quatre filtres du second ordre, les autres d'un seul. */
export const peqStages = (t: PeqType) => (t === 'lowcut48' || t === 'highcut48' ? 4 : 1);
