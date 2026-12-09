// Télécommande 2.1 — icônes dessinées (traits arrondis, 24 × 24), à la place des caractères qui changeaient
// d'allure d'un téléphone à l'autre. Elles prennent la couleur du texte du bouton.
const P: Record<string, string> = {
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2.2" fill="currentColor" stroke="none"/>',
  rec: '<circle cx="12" cy="12" r="6.5" fill="currentColor" stroke="none"/>',
  loop: '<path d="M4 12a6 6 0 0 1 6-6h8"/><path d="M15 3l3 3-3 3"/><path d="M20 12a6 6 0 0 1-6 6H6"/><path d="M9 21l-3-3 3-3"/>',
  metro: '<path d="M9 3h6l4 18H5z"/><path d="M12 15l5-9"/><path d="M7.5 15h9"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/>',
  mixer: '<path d="M6 3v18M12 3v18M18 3v18"/><rect x="3.5" y="13" width="5" height="3.2" rx="1" fill="currentColor"/><rect x="9.5" y="6" width="5" height="3.2" rx="1" fill="currentColor"/><rect x="15.5" y="10" width="5" height="3.2" rx="1" fill="currentColor"/>',
  piano: '<rect x="3" y="4" width="18" height="16" rx="2.2"/><path d="M8 4v16M12 4v16M16 4v16"/><rect x="6.6" y="4" width="2.8" height="8.5" rx=".8" fill="currentColor"/><rect x="14.6" y="4" width="2.8" height="8.5" rx=".8" fill="currentColor"/>',
  drum: '<ellipse cx="12" cy="8" rx="8" ry="3"/><path d="M4 8v8c0 1.7 3.6 3 8 3s8-1.3 8-3V8"/><path d="M4 12.5l3.5 5.5M20 12.5l-3.5 5.5M12 11v8"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h11l-2.5 4L16 12H5" fill="currentColor" fill-opacity=".25"/>',
  home: '<path d="M6 5v14"/><path d="M18 5.5v13L9 12z" fill="currentColor" stroke="none"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  minus: '<path d="M5 12h14"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
};
/** Icône `name` dans un <span aria-hidden> (le bouton porte son nom accessible). */
export function icon(name: string): HTMLElement {
  const s = document.createElement('span');
  s.className = 'ic'; s.setAttribute('aria-hidden', 'true'); s.dataset.icon = name;
  s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[name] ?? ''}</svg>`;
  return s;
}
export const ICONS = Object.keys(P);
