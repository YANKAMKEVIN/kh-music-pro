// V31 — Fenêtre « Partition » : les pistes d'instrument écrites en notes (une partie par piste, piano sur deux portées),
// mesures et signatures du morceau. Export PDF (page A4) et MusicXML (pour MuseScore, Sibelius, Finale, Dorico, Logic…).
// Le moteur de gravure (OpenSheetMusicDisplay) et le PDF ne sont chargés qu'à l'ouverture.
import { download, safeName } from '../actions/export';
import { t } from '../i18n';
import { scoreTracks, scoreXml } from '../model/score';
import { S } from '../store';
import { h, toast } from './dom';

type Osmd = { load(x: string): Promise<unknown>; render(): void; zoom: number; setOptions(o: Record<string, unknown>): void };
async function engrave(box: HTMLElement, xml: string, page: 'Endless' | 'A4_P', zoom = 1): Promise<Osmd> {
  const { OpenSheetMusicDisplay } = await import('opensheetmusicdisplay');
  const o = new OpenSheetMusicDisplay(box, { autoResize: false, backend: 'svg', drawTitle: true, drawPartNames: true, drawingParameters: 'default', pageFormat: page, pageBackgroundColor: '#FFFFFF' }) as unknown as Osmd;
  await o.load(xml); o.zoom = zoom; o.render();
  return o;
}
/** Dernier rendu (QA) : nombre de mesures et de parties dessinées, pages du PDF. */
export const lastScore = { parts: 0, measures: 0, pages: 0, xml: '' };

/** PDF : une page A4 par page de la partition, dessinée en vectoriel (net à toutes les tailles). */
export async function scorePdf(xml: string): Promise<Blob> {
  const box = h('div', { class: 'scoreprint', 'aria-hidden': 'true' });
  document.body.append(box);
  try {
    await engrave(box, xml, 'A4_P');
    const pages = [...box.querySelectorAll('svg')];
    // Textes : police et couleur données explicitement (sinon le PDF en perd, l'indication de tempo par exemple).
    for (const tx of box.querySelectorAll('text')) { tx.setAttribute('font-family', 'Times New Roman'); if (!tx.getAttribute('fill') || tx.getAttribute('fill') === 'none') tx.setAttribute('fill', '#000000'); tx.removeAttribute('xml:space'); tx.textContent = (tx.textContent ?? '').trim(); const fs = tx.getAttribute('font-size') ?? ''; if (fs.endsWith('pt')) tx.setAttribute('font-size', (parseFloat(fs) * 4 / 3).toFixed(2) + 'px'); }
    const { jsPDF } = await import('jspdf'); await import('svg2pdf.js');
    const pdf = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' });
    for (const [i, svg] of pages.entries()) {
      if (i) pdf.addPage();
      const w = svg.width.baseVal.value || 595, hh = svg.height.baseVal.value || 842, k = Math.min(595 / w, 842 / hh);
      await (pdf as unknown as { svg(e: Element, o: object): Promise<unknown> }).svg(svg, { x: 0, y: 0, width: w * k, height: hh * k });
    }
    lastScore.pages = pages.length;
    pdf.setProperties({ title: S.project.name, creator: 'KH Music Pro' });
    return pdf.output('blob');
  } finally { box.remove(); }
}

export function showScore(trackId?: string, back?: HTMLElement | null) {
  if (document.getElementById('score')) return;
  const all = scoreTracks(S.project);
  if (!all.length) return toast(t('score.none'), 'error');
  const picked = new Set(trackId && all.some(x => x.id === trackId) ? [trackId] : all.map(x => x.id));
  let zoom = 1, seq = 0;
  const dlg = h('dialog', { id: 'score', 'aria-labelledby': 'score-title' });
  const sheet = h('div', { class: 'scoresheet', role: 'img', 'aria-label': t('score.sheet') });
  const state = h('p', { class: 'tip', role: 'status', 'aria-live': 'polite', data: { role: 'scorestate' } });
  const xmlNow = () => scoreXml(S.project, all.filter(x => picked.has(x.id)));
  const draw = async () => {
    const my = ++seq; state.textContent = t('score.drawing');
    try {
      const xml = xmlNow(); lastScore.xml = xml;
      sheet.replaceChildren();
      await engrave(sheet, xml, 'Endless', zoom);
      if (my !== seq) return;
      lastScore.parts = picked.size; lastScore.measures = (xml.match(/<measure /g) || []).length / Math.max(1, picked.size);
      state.textContent = t('score.ready', lastScore.measures);
    } catch { if (my === seq) state.textContent = t('score.fail'); }
  };
  const boxes = all.map(tr => {
    const c = h('input', { type: 'checkbox', checked: picked.has(tr.id), data: { role: 'scorepick', id: tr.id }, 'aria-label': tr.name }) as HTMLInputElement;
    c.onchange = () => { if (c.checked) picked.add(tr.id); else if (picked.size > 1) picked.delete(tr.id); else c.checked = true; void draw(); };
    return h('label', { class: 'scorepick', style: `--c:${tr.color}` }, c, tr.name);
  });
  const name = () => safeName() + (picked.size === 1 ? '_' + (all.find(x => picked.has(x.id))!.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_')) : '');
  dlg.append(
    h('header', { class: 'scorehead' },
      h('h2', { id: 'score-title' }, t('score.title')),
      h('div', { class: 'scoretools' },
        h('button', { class: 'icon', data: { act: 'scorezoomout' }, title: t('top.zoomOut'), 'aria-label': t('top.zoomOut'), onclick: () => { zoom = Math.max(0.5, zoom / 1.2); void draw(); } }, '−'),
        h('button', { class: 'icon', data: { act: 'scorezoomin' }, title: t('top.zoomIn'), 'aria-label': t('top.zoomIn'), onclick: () => { zoom = Math.min(2.5, zoom * 1.2); void draw(); } }, '＋'),
        h('button', { class: 'pill', data: { act: 'scorexml' }, title: t('score.xmlTip'), onclick: () => { download(new Blob([xmlNow()], { type: 'application/vnd.recordare.musicxml+xml' }), name() + '.musicxml'); toast(t('score.xmlDone')); } }, t('score.xml')),
        h('button', { class: 'pill accent', data: { act: 'scorepdf' }, onclick: async (e: Event) => {
          const b = e.currentTarget as HTMLButtonElement; b.disabled = true; state.textContent = t('score.pdfMaking');
          try { download(await scorePdf(xmlNow()), name() + '.pdf'); state.textContent = t('score.pdfDone', lastScore.pages); toast(state.textContent); }
          catch { state.textContent = t('score.fail'); toast(t('score.fail'), 'error'); }
          b.disabled = false;
        } }, t('score.pdf')),
        h('form', { method: 'dialog' }, h('button', { class: 'pill', data: { act: 'scoreclose' } }, t('lib.close'))))),
    h('div', { class: 'scoreparts', role: 'group', 'aria-label': t('score.parts') }, ...boxes),
    h('p', { class: 'tip' }, t('score.help')),
    state, sheet);
  dlg.addEventListener('close', () => { seq++; dlg.remove(); back?.focus(); });
  document.body.append(dlg); dlg.showModal(); void draw();
}
