// V32 — Écran d'ouverture (style Apple). L'animation elle-même est dans index.html (elle joue sans attendre le script) ; ici on
// décide quand la retirer : à la première ouverture de la session on la laisse finir (2 s en tout), ensuite on ne
// fait plus attendre. Un toucher ou une touche la passe ; si le système demande moins d'animations, pas d'attente.

/** Durée de l'animation complète, comptée depuis l'ouverture de la page. */
export const SPLASH_MS = 2000;
const KEY = 'kh-splash';

/** Attente restante avant de retirer l'écran d'ouverture, l'application étant prête. */
export function splashWait(elapsed: number, seen: boolean, reduced: boolean): number {
  if (seen || reduced) return 0;
  return Math.max(0, Math.min(SPLASH_MS, SPLASH_MS - elapsed));
}

// Un geste fait avant que l'application soit prête compte aussi : elle s'ouvrira dès qu'elle le peut.
let early = false;
const mark = () => { early = true; };
if (typeof addEventListener === 'function' && typeof document !== 'undefined' && document.getElementById('boot')) { addEventListener('pointerdown', mark, true); addEventListener('keydown', mark, true); }

/** L'application est affichée : laisse finir l'animation (première ouverture), puis fondu et retrait.
 *  La promesse se tient quand le fondu commence : c'est le moment d'ouvrir une fenêtre d'accueil (une fenêtre modale
 *  passerait devant l'écran d'ouverture et le cacherait). */
export function endSplash(): Promise<void> {
  const el = document.getElementById('boot'); if (!el) return Promise.resolve();
  let resolve = () => { }; const ended = new Promise<void>(r => { resolve = r; });
  let seen = false; try { seen = !!sessionStorage.getItem(KEY); sessionStorage.setItem(KEY, '1'); } catch { /* stockage indisponible */ }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let done = false;
  const out = () => {
    if (done) return; done = true; clearTimeout(timer);
    removeEventListener('pointerdown', out, true); removeEventListener('keydown', out, true);
    el.classList.add('out'); resolve();
    window.setTimeout(() => el.remove(), reduced ? 220 : 440);
  };
  removeEventListener('pointerdown', mark, true); removeEventListener('keydown', mark, true);
  const timer = window.setTimeout(out, splashWait(performance.now(), seen || early, reduced));
  // Passer : le geste ne fait que fermer l'écran d'ouverture, il n'atteint pas l'application dessous.
  addEventListener('pointerdown', out, true); addEventListener('keydown', out, true);
  return ended;
}
