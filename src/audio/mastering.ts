/**
 * Assistant de mastering (V22). Il écoute le morceau (rendu sans la chaîne du général), compare son équilibre grave-aigu à une
 * courbe de référence de musique moderne, puis propose une chaîne pour le général : égaliseur 8 bandes (corrections douces),
 * compresseur de bus, limiteur. Le gain du limiteur est réglé en deux rendus pour atteindre le volume perçu visé, crêtes sous
 * -1 dBFS. Rien n'est appliqué sans l'accord de l'utilisateur (« Appliquer », annulable).
 */
import { Insert, Project, masterStrip } from '../types';
import { MasterAnalysis, MasterResult, bandLevels, planChain, planMaster } from './master-plan';
export * from './master-plan';
import { lufs, peakOf } from './loudness';
import { renderOffline } from './render';

const analyse = (b: AudioBuffer): MasterAnalysis => ({ lufs: lufs(b), peak: 20 * Math.log10(peakOf(b) + 1e-9), bands: bandLevels(Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i)), b.sampleRate) });
/** Projet rendu avec une chaîne du général donnée, sans normalisation d'export (on mesure ce que la chaîne fait). */
function withChain(p: Project, chain: Insert[]): Project {
  const m = structuredClone(masterStrip(structuredClone(p))); m.inserts = chain;
  return { ...p, target: 0, mstrip: m };
}
/** Lance l'assistant : écoute, plan, puis réglage fin du limiteur (deux rendus). `step` signale l'avancement (1 à 3). */
export async function runMastering(p: Project, target: number, step: (n: number) => void = () => { }): Promise<MasterResult> {
  step(1);
  const before = analyse(await renderOffline(withChain(p, []), false));
  const plan = planMaster(before, target);
  step(2);
  let chain = planChain(plan);
  const mid = lufs(await renderOffline(withChain(p, chain), false));
  if (Number.isFinite(mid)) plan.drive = Math.round(Math.max(0, Math.min(24, plan.drive + target - mid)) * 10) / 10;
  chain = planChain(plan);
  step(3);
  const out = await renderOffline(withChain(p, chain), false);
  return { before, after: { lufs: lufs(out), peak: 20 * Math.log10(peakOf(out) + 1e-9) }, plan, chain, target };
}
