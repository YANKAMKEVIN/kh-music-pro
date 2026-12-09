// QR code dessiné en SVG (bibliothèque qrcode-generator, sans dépendance) : la télécommande s'ouvre en visant l'écran
// avec l'appareil photo du téléphone. Fond blanc et marge de 4 modules, comme le demande la norme, pour un scan sûr
// même sur le thème sombre de l'application.
import qrcode from 'qrcode-generator';

/** Adresse ouverte par le QR code : la page de la télécommande et le code, pour se connecter sans rien taper
 *  (la page retire ensuite le code de la barre d'adresse et le garde pour la session). */
export const remoteLink = (url: string, pin: string) => `${url.replace(/\/?$/, '/')}remote.html?pin=${pin}`;

const NS = 'http://www.w3.org/2000/svg';

/** Matrice du QR code (vrai = module noir), correction d'erreur moyenne (M), taille choisie selon le texte. */
export function qrMatrix(text: string): boolean[][] {
  const q = qrcode(0, 'M'); q.addData(text, 'Byte'); q.make();
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)));
}

/** QR code en SVG (un seul tracé), à la taille `px`, avec son nom pour les lecteurs d'écran. */
export function qrSvg(text: string, px: number, label: string): SVGSVGElement {
  const m = qrMatrix(text), n = m.length, side = n + 8;
  let d = '';
  m.forEach((row, r) => row.forEach((on, c) => { if (on) d += `M${c + 4} ${r + 4}h1v1h-1z`; }));
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${side} ${side}`); svg.setAttribute('width', String(px)); svg.setAttribute('height', String(px));
  svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label); svg.setAttribute('shape-rendering', 'crispEdges');
  const bg = document.createElementNS(NS, 'rect'); bg.setAttribute('width', String(side)); bg.setAttribute('height', String(side)); bg.setAttribute('fill', '#fff');
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('fill', '#000');
  svg.append(bg, p);
  return svg;
}
