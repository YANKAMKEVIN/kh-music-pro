/** Instruments dont une portion tenue peut être prolongée, sans répéter l'attaque (données du modèle). */
export const SUSTAIN_BANKS = new Set(['drawbar', 'church', 'strings', 'cello', 'violin', 'contrabass', 'choir', 'air', 'cinema', 'synthchoir',
  // V36 : orchestre enregistré (VSCO 2), notes tenues
  'ostrings', 'oviolin', 'ocellos', 'obass', 'otrumpet', 'otrombone', 'ohorn', 'otuba', 'oflute', 'oclarinet', 'ooboe', 'obassoon',
  'otrem', 'otrumpetmute', 'opiccolo',
  // V38 : saxophone ténor (VCSL)
  'osaxtenor']);
