/**
 * Modèle de projet : les types (pistes, clips, notes, projet…) et, réexportées, les fonctions du modèle rangées dans
 * src/model/ par thème. Les autres fichiers importent tout depuis './types', comme avant le découpage.
 */
export * from './model/ids';
export * from './model/comp';
export * from './model/automation';
export * from './model/timing';
export * from './model/music';
export * from './model/presets';
export * from './model/project';
export * from './model/profx';
export * from './model/studiofx';
export * from './model/groups';
export * from './model/loops';
export * from './model/soundtags';
export * from './model/session';
export * from './model/rackfx';
export * from './model/racks';
export * from './model/mods';
export * from './model/chords';
export * from './model/band';
import type { ChordEv } from './model/chords';
import type { BandPart } from './model/band';
import type { Vca } from './model/vca';
import type { StretchAlgo } from './audio/stretch';

export type TrackType = 'drums' | 'synth' | 'audio';
export type Engine = 'sub' | 'fm' | 'pluck' | 'sampler' | 'multi' | 'au' | 'wt' | 'gran' | 'phys' | 'organ' | 'tine' | 'noise';
export type SmpMode = 'classic' | 'oneshot' | 'slice';

/** p = hauteur MIDI, s = début (en pas), l = durée (en pas), v = vélocité 0..1. s et l peuvent être fractionnaires (triolets, triples-croches). */
export interface Note {
  p: number; s: number; l: number; v: number;
  /** Expression par note (V28, MPE) : courbes depuis le début de la note (en pas) ; `pb` en demi-tons, `pr` (pression) et `sl` (glisse, CC74) de 0 à 1. */
  x?: NoteExpr;
  /** Articulation (V39) : façon de jouer cette note sur une piste d'orchestre (indice dans `artsOf`, absent = le son de la piste). */
  art?: number;
}
export interface NoteExpr { pb?: Pt[]; pr?: Pt[]; sl?: Pt[] }
/** Groove (V28) : pour chaque double-croche d'un motif, décalage en pas (`d`, négatif = en avance) et facteur de force (`v`). */
export interface Groove { id: string; name: string; pts: { d: number; v: number }[] }
/** Sortie MIDI d'une piste (V29) : port (par son nom), canal 1..16, son et banque envoyés au départ, son interne en plus ou non. */
export interface ExtOut { port: string; ch: number; prog?: number; msb?: number; lsb?: number; local?: boolean }
/** Entrée MIDI d'une piste (V28) : canal écouté (0 = tous), plage de touches, et armement (plusieurs pistes jouent ensemble). */
export interface MidiIn { ch: number; lo: number; hi: number; arm: boolean }

export interface Clip {
  id: string;
  name: string;
  /** position et durée sur la timeline, en pas (double-croches) */
  start: number;
  len: number;
  /** décalage dans le contenu : en pas pour les motifs, en secondes pour l'audio */
  offset: number;
  /** Audio (V17) : le clip suit le tempo du morceau ; `srcBpm` = tempo auquel le son tombe juste sur la grille. */
  warp?: boolean;
  srcBpm?: number;
  /** Algorithme d'étirement (V27) : batterie, tonal ou complexe (défaut). */
  algo?: StretchAlgo;
  /** Repères de warp (V27), si le clip suit le tempo : instants du son calés sur la grille du clip. */
  marks?: WarpMark[];
  /** Enveloppe de volume du clip (V27), clips audio : positions en pas depuis le début du clip, valeur 0..1 (1 = niveau du clip). */
  env?: Pt[];
  /** Notes de la voix (V27, type Flex Pitch) : son d'origine et retouches note par note ; `bufferId` est alors le son retouché. */
  flex?: Flex;
  patLen?: number;
  /** Batterie : nombre de cases par pas (1 = doubles-croches, 2 = triples-croches, 0,75 = triolets de croches, 1,5 = triolets de doubles). */
  res?: number;
  drums?: number[][];
  notes?: Note[];
  bufferId?: string;
  gain?: number;
  /** fondus d'entrée et de sortie, en pas (clips audio) */
  fadeIn?: number; fadeOut?: number;
  /** Prises multiples (enregistrement en boucle) : décalage de chaque prise dans le son, et prise choisie. */
  takes?: number[]; take?: number;
  /** Comping (V19) : portions d'un clip à prises multiples, chacune lue dans sa prise. `s` = début en pas depuis le début du clip ; triées, la première à 0. */
  comp?: CompSeg[];
  /** Fondu enchaîné (V19) avec le clip audio de la même piste qui se termine exactement là où celui-ci commence : durée en pas. */
  xfade?: number;
  /** Contrôles joués (V19), par clip d'instrument : pitch bend, molette de modulation, aftertouch. Positions en pas, dans le motif, comme les notes. */
  ctl?: Partial<Record<CtlKind, Pt[]>>;
  /** Groove suivi à l'écoute (V28) : identifiant (usine ou projet) et dosage 0..1,3 ; les notes ne bougent pas. */
  groove?: { id: string; amt: number };
  /** Vue Session (V23) : réglages de lancement d'un clip de la grille. */
  launch?: ClipLaunch;
}

/** Action d'enchaînement automatique (follow action) d'un clip de la grille, à la fin de son temps de jeu. */
export type FollowAct = 'none' | 'stop' | 'again' | 'next' | 'prev' | 'first' | 'last' | 'any' | 'other';
/** Mode de lancement : déclencher (comme avant), tenir (joue tant qu'on appuie), bascule (un appui lance, le suivant arrête), répéter (relance à chaque temps de calage tant qu'on appuie). */
export type LaunchMode = 'trigger' | 'gate' | 'toggle' | 'repeat';
/**
 * Réglages de lancement (V23). `legato` : le clip reprend là où en était celui qu'il remplace ; `follow` / `follow2` : actions
 * enchaînées après `bars` mesures (la longueur du clip si absent), la première avec la probabilité `chance` (0..1, 1 par défaut).
 */
export interface ClipLaunch { mode?: LaunchMode; legato?: boolean; follow?: FollowAct; follow2?: FollowAct; chance?: number; bars?: number }
/** Scène de la vue Session (V23) : une ligne de la grille ; tempo et signature appliqués à son lancement s'ils sont donnés. */
export interface Scene { id: string; name: string; bpm?: number; sig?: number; den?: 4 | 8 }

export interface CompSeg { s: number; take: number }
/** Repère de warp (V27) : `t` = instant du son (secondes), `b` = position voulue sur la grille du clip (pas, au tempo d'origine). */
export interface WarpMark { t: number; b: number }
/**
 * Note trouvée dans une voix (V27) : début et fin (secondes dans le son d'origine), hauteur mesurée (MIDI, avec les centièmes),
 * et retouches : `shift` en demi-tons (avec centièmes), `vib` = ampleur du vibrato et des dérives (1 = telle quelle, 0 = plate),
 * `len` = durée (1 = telle quelle).
 */
export interface FlexNote { t0: number; t1: number; p: number; shift: number; vib: number; len: number }
export interface Flex { src: string; notes: FlexNote[] }

/** pb = pitch bend (-1..1, 0 au repos), mod = molette de modulation CC1 (0..1), at = aftertouch (0..1). */
export type CtlKind = 'pb' | 'mod' | 'at';

/** Point d'automation : s = position (pas), v = valeur (volume 0..1, pan et filtre -1..1). */
export interface Pt { s: number; v: number }
export type AutoParam = 'vol' | 'pan' | 'filter' | 'rev' | 'dly' | 'chorus';

export interface SynthParams {
  preset: string;
  engine: Engine;
  wave: OscillatorType; wave2: OscillatorType;
  detune: number; mix2: number; octave: number;
  cutoff: number; reso: number; envAmt: number;
  a: number; d: number; s: number; r: number;
  pitchEnv: number;                       // chute de hauteur à l'attaque (demi-tons)
  ratio: number; fmAmt: number; fmDecay: number; // FM
  damp: number;                           // corde pincée
  bufferId?: string; sampleName?: string; root: number; // sampler
  hold: boolean;                         // boucle de maintien des instruments échantillonnés
  touch: number;                          // nuances : jouer doucement assombrit le timbre (0 = volume seul)
  bank?: string;                          // instrument échantillonné (moteur « multi »)
  bend?: number;                          // plage du pitch bend en demi-tons (V19, 2 par défaut)
  /**
   * Sampler complet (V24) : portion lue (`smpStart` à `smpEnd`, de 0 à 1), lecture à l'envers, mode de jeu (classique : la note
   * tenue ; one-shot : le son va jusqu'au bout ; découpage : chaque note joue une tranche), tranches (débuts, de 0 à 1, triés),
   * boucle de maintien, et warp (le son suit le tempo du morceau ; `smpBpm` = son tempo d'origine).
   */
  smpStart?: number; smpEnd?: number; smpRev?: boolean; smpMode?: SmpMode; slices?: number[]; smpLoop?: boolean; smpWarp?: boolean; smpBpm?: number;
  /**
   * Synthés de la V25. Wavetable (« wt ») : table, position (0 à 1), balayage de la position à l'attaque (-1 à 1), unisson (1 à 7
   * voix) et écart entre voix (cents). Granulaire (« gran ») : source (son intégré ou « sample »), position, taille des grains (ms),
   * densité (grains/s), dispersion (0 à 1), hauteur au hasard (demi-tons). Physique (« phys ») : matière, durée de résonance (s),
   * dureté du maillet, bruit de frappe. Orgue (« organ ») : neuf tirettes (0 à 8), percussion (0, 2 ou 3), clic, cabine (0, 1 lente,
   * 2 rapide). Piano à lames (« tine ») : grognement, cloche, tremolo.
   */
  wtTable?: string; wtPos?: number; wtEnv?: number; uni?: number; spread?: number;
  grSrc?: string; grPos?: number; grSize?: number; grDens?: number; grSpray?: number; grJit?: number;
  phMat?: string; phDecay?: number; phHard?: number; phNoise?: number;
  dbar?: number[]; orgPerc?: number; orgClick?: number; orgLes?: number;
  epBark?: number; epBell?: number; epTrem?: number;
  /** Source de bruit (V38, bruitages) : couleur (blanc, rose, brun), part du bruit passée dans une bande qui suit la note jouée (0 à 1),
   *  largeur de cette bande (0 étroite, 1 large), balayage de la bande à l'attaque (demi-tons, vers la note) et sa durée (s). */
  nzColor?: 'white' | 'pink' | 'brown'; nzTrack?: number; nzWidth?: number; nzSweep?: number; nzSweepT?: number; nzGain?: number;   // nzGain : niveau du bruit en dB
  /** Instrument du Mac (V19, moteur « au ») : identifiant « aumu:sous-type:fabricant », nom affiché, état complet (base64). */
  auUrl?: string; auName?: string; auState?: string;
}

/** Effet ajouté dans la chaîne d'une tranche. `p` = réglages ; pour un plugin web : `url`, `name` et `state`. */
export interface Insert { id: string; type: string; on: boolean; p: Record<string, number>; url?: string; name?: string; state?: unknown; preset?: number; buf?: string; chains?: RackChain[]; macros?: RackMacro[] }  // preset : préréglage d'usine choisi (plugin du Mac) ; buf : son chargé (réponse impulsionnelle de la réverbération à convolution, V22)

export interface Pad { bufferId: string; name: string }
/** Réglages d'un pad : volume (1 = normal), hauteur en demi-tons, panoramique. */
export interface PadFx {
  vol: number; tune: number; pan: number;
  /** Batterie (V24) : groupe d'étouffement (1 à 8 ; un coup coupe les autres pads du groupe), chaîne d'effets propre au pad. */
  choke?: number; inserts?: Insert[];
  /** Instrument du pad : `synth` = un son d'instrument joué à la note `note`, tenu `gate` secondes (sinon le son du kit ou l'échantillon). */
  src?: 'synth'; synth?: SynthParams; note?: number; gate?: number;
  /** Échantillon du pad : portion lue (0 à 1), à l'envers, attaque et chute (secondes, 0 = sans). */
  start?: number; end?: number; rev?: boolean; atk?: number; dec?: number;
}
/** Rack (V24) : chaînes d'effets en parallèle, mélangées à la sortie ; chacune avec son volume, son panoramique et sa coupure. */
export interface RackChain { id: string; name: string; on: boolean; vol: number; pan: number; inserts: Insert[] }
/** Macro d'un rack : un bouton (valeur dans `p.m1`…`p.m8` de l'effet) qui pilote des réglages des chaînes, chacun entre `min` et `max`. */
export interface RackMacro { name: string; maps: MacroMap[] }
/** Modulateur (V24) : LFO (forme, calé sur le tempo avec `div` pas par cycle, ou libre à `rate` Hz) ou enveloppe (a, d, r en secondes, s de 0 à 1). */
export type ModShape = 'sine' | 'tri' | 'square' | 'saw' | 'rand';
export interface Mod { id: string; kind: 'lfo' | 'env'; target: string; amt: number; on?: boolean; shape?: ModShape; sync?: boolean; div?: number; rate?: number; a?: number; d?: number; s?: number; r?: number }
export interface MacroMap { chain: string; ins: string; k: string; min: number; max: number }

/** Une version du contenu d'une piste (V31). Pour celle qui joue, `clips` est vide : son contenu est dans `Track.clips`. */
export interface TrackAlt { id: string; name: string; clips?: Clip[] }
export interface Track {
  id: string; name: string; type: TrackType; color: string;
  vol: number; pan: number; mute: boolean; solo: boolean;
  eqLow: number; eqMid: number; eqHigh: number;
  comp: boolean; rev: number; dly: number;
  drive: number;   // saturation 0..1
  filter: number;  // -1..0 passe-bas, 0..1 passe-haut
  duck: number;    // sidechain : atténuation à chaque coup de kick (ou de la piste source), 0..1
  /** Sidechain (V19) : piste dont le son fait baisser celle-ci ; absent = le kick du séquenceur, comme avant. */
  sc?: string;
  /** Envois libres (V19) vers les bus, avant ou après le volume de la piste. */
  sends?: Send[];
  chorus: number; trem: number; crush: number; // modulation : chorus, trémolo (à la croche), lo-fi, 0..1
  eqMidF: number;                    // fréquence de la bande médium (Hz)
  compThr: number; compRatio: number; // compresseur : seuil (dB) et taux
  out: string;                       // sortie : '' = général, sinon identifiant d'un bus (V21 : un bus peut sortir dans un groupe)
  inserts: Insert[];                 // chaîne d'effets ajoutés, dans l'ordre, après l'égaliseur et le compresseur
  /** Chaînes d'effets (21/11/2026) : 'fixe' = tranche fixe puis chaîne (comme avant) ; 'chaine' = la chaîne seule, la tranche fixe est débranchée. */
  strip: 'fixe' | 'chaine';
  /** Courbes d'automation : les six réglages de la piste (AutoParam) et, depuis la V17, les réglages de ses effets (insKey). */
  auto?: Partial<Record<AutoParam, Pt[]>> & Record<string, Pt[] | undefined>;
  autoShow?: string;
  /** Entrée MIDI (V28) : canal, zone de touches, armement ; absent = joue seulement quand la piste est choisie. */
  midiIn?: MidiIn;
  /** Instrument externe (V29) : les notes partent vers un port MIDI (synthé, clavier arrangeur) ; `local` = le son interne joue aussi. */
  ext?: ExtOut;
  /** Gel (V17) : `frozen` = piste transformée en audio (coupée, gardée pour la dégeler) ; `frozenFrom` = la piste audio qui la remplace. */
  frozen?: boolean;
  frozenFrom?: string;
  /** Alternatives de piste (V31) : plusieurs versions du contenu d'une piste ; `alt` = celle qui joue (ses clips sont dans `clips`),
   *  les autres gardent les leurs dans `alts[].clips`. */
  alts?: TrackAlt[];
  alt?: string;
  /** Groupes (V21) : ce bus est un groupe de pistes (ses membres sont les tranches qui y sortent) ; `fold` = membres cachés. */
  grp?: boolean;
  fold?: boolean;
  synth?: SynthParams;
  kit?: string;
  pads?: (Pad | null)[];
  padFx?: Record<number, PadFx>;
  clips: Clip[];
  /** Modulateurs (V24) : LFO et enveloppes branchés sur des réglages de la piste et de ses effets. */
  mods?: Mod[];
  /** Vue Session (V23) : cases de la grille, une par scène (`null` = case vide). Clips indépendants de l'arrangement. */
  slots?: (Clip | null)[];
  /** Musicien virtuel (V26) : piste écrite par le batteur, le bassiste ou le pianiste, avec ses réglages pour la relancer. */
  band?: BandPart;
  /** Articulation choisie (V39) : celle que jouent le clavier et les notes ajoutées sur une piste d'orchestre (absent = la première). */
  art?: number;
  /** Fader VCA (V39) que suit cette piste, ce bus ou ce groupe (identifiant dans `Project.vcas`). */
  vca?: string;
}

/** Envoi vers un bus : niveau 0..1 ; `pre` = pris avant le volume de la piste (indépendant du fader), sinon après. */
export interface Send { id: string; bus: string; amt: number; pre: boolean }

/** Vidéo du projet (V29) : fichier gardé dans l'appareil (`id`), nom, durée (s) et instant du morceau où elle commence (s). */
export interface ProjectVideo { id: string; name: string; dur: number; at: number }
export interface Project {
  /** Numéro de schéma du projet enregistré (voir src/persist.ts) ; absent = projet antérieur à la numérotation. */
  schema?: number;
  name: string; bpm: number; swing: number;
  loop: boolean; loopStart: number; loopLen: number;
  metronome: boolean; countIn: boolean;
  master: number; filter: number;
  revSize: number;                 // durée de la réverb (s)
  dlySteps: number; dlyFb: number; // écho : temps (pas) et répétitions 0..0,85
  key: number; scale: string;      // tonalité (0 = do) et gamme
  markers: { s: number; name: string }[]; // repères de la règle
  mLow: number; mMid: number; mHigh: number; // égaliseur du général (dB)
  width: number;                             // largeur stéréo : 0 mono, 1 normale, 2 élargie
  target: number;                            // niveau d'export en LUFS, 0 = simple protection des crêtes
  notes: string;                             // bloc-notes du projet (paroles, idées)
  punch: boolean;                            // enregistrement audio limité à la zone de boucle (punch-in / punch-out)
  buses: Track[];                            // bus de mixage : des tranches sans clip, où l'on envoie plusieurs pistes
  /** Faders VCA (V39) : chacun règle le niveau des pistes qui le suivent (`Track.vca`), sans faire passer leur son. */
  vcas?: Vca[];
  mstrip?: Track;                            // chaîne d'effets du général (V22) : seuls ses effets servent ; créée à la première ouverture
  tempos: { s: number; bpm: number }[];      // changements de tempo en cours de morceau (triés par position)
  /** Changements de signature (V31) : à partir de la mesure `bar` (0 = la première, jamais 0 ici), triés. Les notes gardent leur place ; ce sont les barres de mesure qui suivent. */
  sigs?: { bar: number; sig: number; den: 4 | 8 }[];
  sig: number;                               // numérateur de la signature : temps (x/4) ou croches (x/8) par mesure
  den: 4 | 8;                                // dénominateur (suite, 21/11/2026) : 4 = noires, 8 = croches (6/8, 9/8, 12/8, 5/8, 7/8)
  liveQ: number;                             // mode Live : calage du lancement des clips, en pas (0 = à la mesure)
  liveLen: number;                           // mode Live (suite) : longueur d'un clip enregistré à la volée, en mesures
  exp: ExportOpts;                           // réglages d'export (V19)
  scenes?: Scene[];                          // vue Session (V23) : scènes de la grille ; absent = grille créée depuis l'arrangement
  grooves?: Groove[];                        // grooves tirés d'un clip (V28), en plus de ceux d'usine
  video?: ProjectVideo;                      // vidéo calée sur le morceau (V29)
  chords?: ChordEv[];                        // piste d'accords (V26) : grille du morceau, triée par position ; absente = pas de grille
  tracks: Track[];
}

/** Export (V19) : plage (tout, zone de boucle, ou mesures `from` à `to` comprises), queue de son après la fin, résolution et fréquence du WAV. */
/** V38 : `range: 'marks'` = un fichier par section entre repères (archive ZIP) ; `fmt` = WAV ou Ogg Vorbis ; `game` = boucle pour jeu vidéo. */
export interface ExportOpts { range: 'all' | 'loop' | 'bars' | 'marks'; from: number; to: number; tail: boolean; bits: 16 | 24; rate: 44100 | 48000; fmt: 'wav' | 'ogg'; game: boolean }
