// V30 — Mises à jour de la version bureau : vérifiées au démarrage (si l'utilisateur le veut) ou à la demande,
// jamais téléchargées sans son accord. Sur un Mac dont l'installateur n'est pas signé, le bouton ouvre la page de la release.
import { t } from '../i18n';
import { h } from './dom';

export type UpdMsg =
  | { t: 'checking' } | { t: 'none'; version: string } | { t: 'available'; version: string; mode: UpdMode }
  | { t: 'progress'; pct: number } | { t: 'ready'; version: string } | { t: 'error'; msg: string };
export type UpdMode = 'auto' | 'link' | 'off';
interface Bridge {
  info(): Promise<{ mode: UpdMode; version: string; last: UpdMsg | null }>;
  check(): Promise<unknown>; download(): Promise<boolean>; install(): Promise<boolean>;
  onEvent(fn: (m: UpdMsg) => void): void;
}
const bridge = () => (window as unknown as { khUpdate?: Bridge }).khUpdate;
export const hasUpdater = () => !!bridge();

const KEY = 'kh-update-auto';
/** État affiché (partagé par la fenêtre et le bandeau). */
export const upd = {
  mode: 'off' as UpdMode, version: '', last: null as UpdMsg | null, available: '', dismissed: '',
  auto: (() => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } })(),
};
export function setAutoCheck(on: boolean) { upd.auto = on; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* stockage indisponible */ } }

let listeners: (() => void)[] = [];
function onMsg(m: UpdMsg) {
  upd.last = m;
  if (m.t === 'available') { upd.available = m.version; upd.mode = m.mode; }
  if (m.t === 'ready') upd.available = m.version;
  if (m.t === 'none') upd.available = '';
  renderBar();
  for (const f of listeners) f();
}

/** Au lancement : branche les messages et vérifie une fois si l'utilisateur l'a laissé faire. */
export async function installUpdates() {
  const b = bridge(); if (!b) return;
  b.onEvent(onMsg);
  try { const i = await b.info(); upd.mode = i.mode; upd.version = i.version; if (i.last) onMsg(i.last); } catch { return; }
  if (upd.auto && upd.mode !== 'off') void b.check();
}
export const checkNow = () => bridge()?.check();

const text = (m: UpdMsg | null): string => {
  if (!m) return '';
  switch (m.t) {
    case 'checking': return t('upd.checking');
    case 'none': return t('upd.none', m.version);
    case 'available': return t('upd.available', m.version);
    case 'progress': return t('upd.progress', m.pct);
    case 'ready': return t('upd.ready', m.version);
    case 'error': return t('upd.error');
  }
};

/** Bouton d'action selon l'état : mettre à jour, télécharger (Mac non signé) ou redémarrer. */
function actionButton(): HTMLElement | null {
  const b = bridge(), m = upd.last; if (!b || !m) return null;
  if (m.t === 'available') return h('button', { class: 'pill accent', data: { act: 'upddl' }, onclick: () => { void b.download(); } }, upd.mode === 'link' ? t('upd.download', m.version) : t('upd.install', m.version));
  if (m.t === 'ready') return h('button', { class: 'pill accent', data: { act: 'updrestart' }, onclick: () => { void b.install(); } }, t('upd.restart'));
  return null;
}

/** Bandeau discret en bas de l'écran quand une version est disponible ou prête. */
function renderBar() {
  let bar = document.getElementById('updbar');
  const m = upd.last, show = !!m && (m.t === 'available' || m.t === 'progress' || m.t === 'ready') && upd.dismissed !== upd.available + ':' + m.t;
  if (!show || document.getElementById('upd')) { bar?.remove(); return; }
  if (!bar) { bar = h('div', { id: 'updbar', role: 'status', 'aria-live': 'polite' }); document.body.append(bar); }
  const pct = m.t === 'progress' ? h('progress', { max: '100', value: String(m.pct), 'aria-label': t('upd.progressLabel') }) : null;
  bar.replaceChildren(h('span', { class: 'updtxt' }, '⬆ ' + text(m)), pct ?? '', actionButton() ?? '',
    h('button', { class: 'pill', data: { act: 'updmore' }, onclick: () => showUpdates() }, t('upd.details')),
    h('button', { class: 'mini', data: { act: 'updclose' }, title: t('upd.later'), 'aria-label': t('upd.later'), onclick: () => { upd.dismissed = upd.available + ':' + m!.t; renderBar(); } }, '✕'));
}

/** Fenêtre « Mises à jour » (menu Réglages de la version bureau). */
/** Ligne Terminal qui retire la « quarantaine » posée par macOS sur une application téléchargée par le navigateur. */
export const UNBLOCK_CMD = 'cd /Applications && xattr -dr com.apple.quarantine "KH Music Pro.app" && open "KH Music Pro.app"';
/**
 * Mac sans signature Apple (0.35.1) : une application téléchargée par le navigateur est annoncée « endommagée ». La fenêtre donne
 * la ligne à coller dans Terminal, avec un bouton Copier (essai du propriétaire, 09/12/2026).
 */
function unblockBox(): HTMLElement {
  const done = h('p', { class: 'tip', role: 'status', data: { role: 'updcopied' } });
  return h('div', { class: 'upd-unblock', data: { role: 'updunblock' } },
    h('p', { class: 'tip' }, t('upd.unblock')),
    h('div', { class: 'mirow' },
      h('code', { style: 'user-select:all;font-size:12px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;overflow-wrap:anywhere;flex:1' }, UNBLOCK_CMD),
      h('button', { class: 'pill', style: 'min-height:44px;min-width:44px', data: { act: 'updcopy' }, onclick: () => {
        void navigator.clipboard?.writeText(UNBLOCK_CMD).then(() => { done.textContent = t('upd.copied'); }, () => { done.textContent = UNBLOCK_CMD; });
      } }, t('upd.copy'))),
    done);
}

export function showUpdates(back?: HTMLElement | null) {
  if (document.getElementById('upd')) return;
  const dlg = h('dialog', { id: 'upd', 'aria-labelledby': 'upd-title' });
  const render = () => {
    const m = upd.last;
    dlg.replaceChildren(
      h('h2', { id: 'upd-title' }, t('upd.title')),
      h('p', {}, t('upd.current', upd.version || '—')),
      h('p', { class: 'tip' }, upd.mode === 'link' ? t('upd.linkHelp') : upd.mode === 'off' ? t('upd.offHelp') : t('upd.autoHelp')),
      upd.mode === 'link' ? unblockBox() : '',
      h('div', { class: 'mirow' },
        h('button', { class: 'pill switch' + (upd.auto ? ' on' : ''), role: 'switch', 'aria-checked': String(upd.auto), data: { act: 'updauto' }, onclick: () => { setAutoCheck(!upd.auto); render(); } }, t('upd.auto')),
        h('button', { class: 'pill', data: { act: 'updcheck' }, disabled: upd.mode === 'off' || m?.t === 'checking' || m?.t === 'progress', onclick: () => { void checkNow(); } }, '⟳ ' + t('upd.check'))),
      h('p', { class: 'tip', role: 'status', data: { role: 'updstate' } }, text(m)),
      m?.t === 'progress' ? h('progress', { max: '100', value: String(m.pct), 'aria-label': t('upd.progressLabel') }) : '',
      h('div', { class: 'mirow' }, actionButton() ?? ''),
      h('form', { method: 'dialog', class: 'fxfoot' }, h('button', { class: 'pill accent' }, t('lib.close'))));
  };
  listeners.push(render);
  dlg.addEventListener('close', () => { listeners = listeners.filter(f => f !== render); dlg.remove(); renderBar(); back?.focus(); });
  document.body.append(dlg); render(); dlg.showModal(); renderBar();
}
