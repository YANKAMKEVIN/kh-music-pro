// V30 — Calcul réparti : chaque rendu hors temps réel (OfflineAudioContext) tourne sur son propre fil du navigateur.
// En lancer plusieurs à la fois occupe plusieurs cœurs ; on en garde un libre pour l'interface et la lecture.

/** Nombre de rendus menés en même temps : cœurs moins un, de 1 à 4 (au-delà, la mémoire compte plus que le calcul). */
export function renderLanes(cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2): number {
  return Math.max(1, Math.min(4, cores - 1));
}

/** Traite `items` avec au plus `lanes` tâches en même temps ; résultats dans l'ordre d'origine. Une erreur arrête tout. */
export async function pool<T, R>(items: readonly T[], lanes: number, fn: (x: T, i: number) => Promise<R>, onDone?: (done: number, total: number) => void): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0, done = 0, failed: unknown = null;
  const lane = async () => {
    while (next < items.length && !failed) {
      const i = next++;
      try { out[i] = await fn(items[i], i); } catch (e) { failed ??= e; return; }
      onDone?.(++done, items.length);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(lanes, items.length)) }, lane));
  if (failed) throw failed;
  return out;
}
