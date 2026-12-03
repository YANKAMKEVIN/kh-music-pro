/**
 * Effets de studio (V22) : couleurs et espaces, dans la chaîne d'effets comme les autres.
 *  - `amp`       saturation avancée, simulations d'amplis et de pédales (modèle, gain, égaliseur d'ampli, baffle) ;
 *  - `convo`     réverbération à convolution : réponses impulsionnelles intégrées (pièce, studio, salle, plaque, chambre,
 *                cathédrale, ressort) ou chargée depuis un fichier ;
 *  - `tape`      écho à bande : pleurage et scintillement, usure (saturation et aigus perdus à chaque répétition) ;
 *  - `pingpong`  écho ping-pong : les répétitions sautent d'un côté à l'autre ;
 *  - `ensemble`  chorus d'ensemble à trois voix réparties dans l'espace ;
 *  - `flanger`   flanger (retard très court modulé, réinjection positive ou négative).
 * Chaque réglage : [clé, minimum, maximum, pas, valeur par défaut]. Aucun import du reste du modèle (lu par automation.ts).
 */
export type StudioDef = [string, number, number, number, number][];

/** Modèles de saturation, dans l'ordre des valeurs du réglage `model`. */
export const AMP_MODELS = ['tape', 'tube', 'overdrive', 'fuzz', 'clean', 'crunch', 'lead'] as const;
export type AmpModel = typeof AMP_MODELS[number];
/** Les modèles d'ampli ont un baffle allumé par défaut quand on les choisit ; les pédales et les saturations n'en ont pas. */
export const isAmpModel = (m: AmpModel) => m === 'clean' || m === 'crunch' || m === 'lead';
/** Réponses impulsionnelles intégrées, dans l'ordre des valeurs du réglage `ir`. */
export const IR_NAMES = ['room', 'studio', 'hall', 'plate', 'chamber', 'cathedral', 'spring'] as const;
export type IrName = typeof IR_NAMES[number];

export const STUDIO_FX: Record<string, StudioDef> = {
  amp: [['model', 0, AMP_MODELS.length - 1, 1, 1], ['drive', 0, 36, 0.5, 12], ['bass', -12, 12, 0.5, 0], ['mid', -12, 12, 0.5, 0], ['treble', -12, 12, 0.5, 0],
    ['cab', 0, 1, 1, 0], ['out', -24, 12, 0.5, 0], ['mix', 0, 1, 0.01, 1]],
  convo: [['ir', 0, IR_NAMES.length - 1, 1, 2], ['decay', 0.3, 2, 0.01, 1], ['pre', 0, 200, 1, 10], ['lowcut', 20, 1000, 1, 100], ['highcut', 1000, 20000, 10, 12000], ['mix', 0, 1, 0.01, 0.3]],
  tape: [['time', 1, 16, 1, 3], ['fb', 0, 0.95, 0.01, 0.4], ['wow', 0, 1, 0.01, 0.3], ['age', 0, 1, 0.01, 0.4], ['mix', 0, 1, 0.01, 0.3]],
  pingpong: [['time', 1, 16, 1, 3], ['fb', 0, 0.9, 0.01, 0.45], ['width', 0, 1, 0.01, 1], ['tone', 1000, 16000, 10, 6000], ['mix', 0, 1, 0.01, 0.3]],
  ensemble: [['rate', 0.05, 3, 0.01, 0.6], ['depth', 0, 1, 0.01, 0.6], ['spread', 0, 1, 0.01, 1], ['mix', 0, 1, 0.01, 0.5]],
  flanger: [['rate', 0.02, 5, 0.01, 0.25], ['depth', 0, 1, 0.01, 0.7], ['delay', 0.5, 10, 0.1, 2], ['fb', -0.95, 0.95, 0.01, 0.5], ['mix', 0, 1, 0.01, 0.5]],
};
/** Effets de studio V22, dans l'ordre du menu d'ajout. */
export const STUDIO_TYPES = Object.keys(STUDIO_FX);
/** Réglages à choix (liste) : leurs valeurs sont les positions dans ces listes. */
export const STUDIO_CHOICES: Record<string, Record<string, readonly string[]>> = { amp: { model: AMP_MODELS }, convo: { ir: IR_NAMES } };
/** Réglages à valeurs entières (listes, interrupteurs) : ni courbe d'automation, ni curseur continu. */
export const isStudioSwitch = (type: string, k: string) => !!STUDIO_CHOICES[type]?.[k] || (type === 'amp' && k === 'cab');
/** Réglages qui reconstruisent quelque chose à chaque changement (réponse impulsionnelle) : pas d'automation. */
export const isStudioRebuild = (type: string, k: string) => type === 'convo' && k === 'decay';
/** Échos calés sur la grille : leur temps est un nombre entier de doubles-croches. */
export const isStepTime = (type: string, k: string) => k === 'time' && (type === 'delay' || type === 'tape' || type === 'pingpong');
