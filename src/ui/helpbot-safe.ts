// Affichage sûr des réponses de l'assistant d'aide (V40) : sans import, donc testable sans le moteur audio.
const ALLOWED = new Set(['B', 'I', 'KBD', 'A']);
/** Les réponses viennent de la base écrite à la main, mais on ne laisse passer que du texte et quelques balises. */
export function safeHtml(html: string): DocumentFragment {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  for (const el of [...tpl.content.querySelectorAll('*')]) {
    if (!ALLOWED.has(el.tagName)) { el.replaceWith(document.createTextNode(el.textContent ?? '')); continue; }
    for (const a of [...el.attributes]) {
      const ok = el.tagName === 'A' && ((a.name === 'href' && /^https:\/\//.test(a.value)) || a.name === 'target' || a.name === 'rel');
      if (!ok) el.removeAttribute(a.name);
    }
  }
  return tpl.content;
}
