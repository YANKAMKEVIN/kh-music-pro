// Noms des notes (solfège selon la langue), étiquettes des touches du clavier d'ordinateur et des pads.
import { drumBank } from '../../audio/banks';
import { hasKey, lang, t } from '../../i18n';
import { Track } from '../../types';

export { SOLF, isBlack, noteName } from '../../model/solfege';
/** Disposition réelle du clavier, quand le navigateur la donne (Chromium, version bureau) : code physique → lettre imprimée. */
let layout: Map<string, string> | null = null;
export function readKeyboardLayout(done: () => void) {
  const kbd = (navigator as unknown as { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
  kbd?.getLayoutMap?.().then(m => { const before = layout && [...layout].join(); layout = m; if (before !== [...m].join()) done(); }).catch(() => { });
}
export const setKeyboardLayout = (m: Map<string, string> | null) => { layout = m; };
/** Étiquette d'une touche physique (code « KeyA », écrit ici « A ») : la lettre réellement imprimée sur le clavier quand on la connaît,
 *  sinon la disposition la plus probable selon la langue (AZERTY en français). */
export const keyLabel = (k: string) => {
  const real = /^[A-Z]$/.test(k) ? layout?.get('Key' + k) : undefined;
  if (real && /^\p{L}$/u.test(real)) return real.toUpperCase();
  return lang() === 'fr' ? ({ A: 'Q', Q: 'A', W: 'Z', Z: 'W' } as Record<string, string>)[k] ?? k : k;
};
export const PAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K'];
export const padName = (tr: Track, r: number) => tr.pads?.[r]?.name ?? t(tr.kit === 'percussion' ? 'perc.' + r : tr.kit === 'djembe' ? 'djb.' + r : drumBank(tr.kit) && hasKey('da' + r) ? 'da' + r : 'd' + r);
