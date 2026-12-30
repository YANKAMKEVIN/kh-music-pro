// Où se trouve, à l'écran, ce dont parle chaque réponse de l'assistant : le bouton « Montrer » y fait un signe.
// Une ou plusieurs cibles (sélecteurs CSS) par sujet, essayées dans l'ordre ; la première visible est montrée.
// Les sujets sans cible simple (conseils généraux, limites, vie privée) n'ont pas de bouton « Montrer ».
export const SHOW: Record<string, string[]> = {
  record: ['#bRec'], export: ['#bExport'], tempo: ['#bpm'], loop: ['#bLoop', '#bMetro'], undo: ['#bUndo'],
  tracks: ['#abar .addtr'], drums: ['#abar .addtr'], instruments: ['#abar .addtr'], audioclips: ['#abar .addtr'], import: ['#menu'],
  loops: ['#bLoops'], video: ['#bVideo'], markers: ['#bMark'], grid: ['#snap'], zoom: ['#bZoomIn'], language: ['#lang'],
  projects: ['#menu'], save: ['#menu'], stems: ['#menu'], sampler: ['#menu'], accompany: ['#bBand', '#menu'], score: ['#bScore', '#menu'],
  mixer: ['#tabs [data-tab=mixer]'], effects: ['#tabs [data-tab=mixer]'], sidechain: ['#tabs [data-tab=mixer]'], buses: ['#tabs [data-tab=mixer]'],
  live: ['#tabs [data-tab=live]'], pianoroll: ['#tabs [data-tab=editor]'], automation: ['#tabs [data-tab=editor]'],
  tuner: ['#bTuner', '#more summary'], bug: ['#bBot'], keys: ['#bHelp', '#more summary'], start: ['#bHelp', '#more summary'],
  midi: ['#more summary'], micfix: ['#bRec'], latency: ['#bRec'], nosound: ['#bPlay'],
};
