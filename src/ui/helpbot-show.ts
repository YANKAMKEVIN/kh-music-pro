// Bouton « Montrer » de l'assistant : fait un signe (halo qui bat) sur le bouton dont parle la réponse, quelques secondes.
import { addTexts, t } from '../i18n';
import { SHOW } from '../model/helpbot-show';

addTexts({
  'bot.show': ['👆 Me le montrer à l’écran', '👆 Show me on screen', '👆 Mostrármelo en pantalla'],
  'bot.shown': ['C’est entouré à l’écran.', 'It is highlighted on screen.', 'Está resaltado en pantalla.'],
  'bot.showMenu': ['C’est dans le menu ☰, entouré à l’écran.', 'It is in the ☰ menu, highlighted on screen.', 'Está en el menú ☰, resaltado en pantalla.'],
});

const visible = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
let timer = 0;

/** Entoure la première cible visible du sujet ; renvoie le texte à annoncer, ou null s'il n'y a rien à montrer. */
export function showTopic(id: string): string | null {
  const list = SHOW[id];
  if (!list) return null;
  document.querySelectorAll('.bot-spot').forEach(e => e.classList.remove('bot-spot'));
  clearTimeout(timer);
  let el: Element | undefined;
  for (const sel of list) { el = [...document.querySelectorAll(sel)].find(visible); if (el) break; }
  let viaMenu = false;
  if (!el) { el = [...document.querySelectorAll('#more > summary')].find(visible); viaMenu = true; }
  if (!el) return null;
  el.classList.add('bot-spot');
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  timer = window.setTimeout(() => el!.classList.remove('bot-spot'), 6000);
  return t(viaMenu ? 'bot.showMenu' : 'bot.shown');
}
export const canShow = (id: string) => id in SHOW;
