// V29 — Fenêtre « Connexions » : ports MIDI, horloge MIDI (envoyée, suivie), surfaces de contrôle, télécommande.
import { clockIn, clockOut, midiAccess, mout, saveClock, saveLatency } from '../audio/midiout';
import { t } from '../i18n';
import { hasServer, remote, toggleServer } from '../remote';
import { helloSurfaces, saveSurf, surf, surfaceFor, SURFACES, type Surface } from '../surfaces';
import { h } from './dom';
import { qrSvg, remoteLink } from './qr';

/** Fenêtre des connexions ; `back` reprend le focus à la fermeture. */
export function showConnections(back?: HTMLElement | null) {
  if (document.getElementById('conn')) return;
  const dlg = h('dialog', { id: 'conn', 'aria-labelledby': 'conn-title' });
  const sw = (act: string, label: string, on: boolean, fn: () => void, tip = '') => h('button', { class: 'pill switch' + (on ? ' on' : ''), role: 'switch', 'aria-checked': String(on), data: { act }, title: tip || undefined, onclick: () => { fn(); render(); } }, label);
  const render = () => {
    const outs = mout.outs.map(o => o.name);
    const portSel = h('select', { 'aria-label': t('cx.clockPort'), data: { role: 'clockport' }, disabled: !clockOut.send },
      h('option', { value: '' }, t('cx.allPorts')), ...outs.map(n => h('option', { value: n, selected: clockOut.port === n }, n)));
    portSel.onchange = () => { clockOut.port = portSel.value; saveClock(); };
    const lat = h('input', { type: 'number', min: '-200', max: '200', step: '1', 'aria-label': t('mo.latency'), data: { role: 'cxlat' }, value: String(mout.latency) });
    lat.onchange = () => { saveLatency(+lat.value || 0); lat.value = String(mout.latency); };
    const surfRow = (name: string) => {
      const cur = surf.picked[name] ?? '', found = surfaceFor(name);
      const sel = h('select', { 'aria-label': t('cx.profileOf', name), data: { role: 'surf', port: name } },
        h('option', { value: '', selected: !cur }, t('cx.auto') + (found && !cur ? ` (${t('sf.' + found.id)})` : '')),
        h('option', { value: 'none', selected: cur === 'none' }, t('cx.notSurface')),
        ...SURFACES.map(s => h('option', { value: s.id, selected: cur === s.id }, t('sf.' + s.id))));
      sel.onchange = () => { if (sel.value) surf.picked[name] = sel.value as Surface['id'] | 'none'; else delete surf.picked[name]; saveSurf(); void helloSurfaces(); render(); };
      return h('div', { class: 'mirow' }, h('label', { class: 'fld' }, name, sel));
    };
    const srv = remote.server;
    dlg.replaceChildren(
      h('h2', { id: 'conn-title' }, t('cx.title')),
      h('section', { 'aria-labelledby': 'cx-ports' },
        h('h3', { id: 'cx-ports' }, t('cx.ports')),
        h('p', { class: 'tip', role: 'status', data: { role: 'cxports' } }, !mout.access ? t('mo.noAccess') : outs.length ? t('cx.outs', outs.join(', ')) : t('mo.noPorts')),
        h('div', { class: 'mirow' }, h('button', { class: 'pill', data: { act: 'cxscan' }, onclick: async () => { await midiAccess(); void helloSurfaces(); render(); } }, '⟳ ' + t('mo.scan')), h('label', { class: 'fld', title: t('mo.latencyTip') }, t('mo.latency'), lat))),
      h('section', { 'aria-labelledby': 'cx-clock' },
        h('h3', { id: 'cx-clock' }, t('cx.clock')),
        h('p', { class: 'tip' }, t('cx.clockHelp')),
        h('div', { class: 'mirow' }, sw('clocksend', t('cx.clockSend'), clockOut.send, () => { clockOut.send = !clockOut.send; if (clockOut.send) clockIn.follow = false; saveClock(); }), h('label', { class: 'fld' }, t('cx.clockPort'), portSel)),
        h('div', { class: 'mirow' }, sw('clockfollow', t('cx.clockFollow'), clockIn.follow, () => { clockIn.follow = !clockIn.follow; if (clockIn.follow) clockOut.send = false; saveClock(); }),
          h('span', { class: 'tip', role: 'status', data: { role: 'clockin' } }, clockIn.follow ? (clockIn.bpm ? t('cx.clockIn', clockIn.bpm.toFixed(1)) : t('cx.clockWait')) : ''))),
      h('section', { 'aria-labelledby': 'cx-surf' },
        h('h3', { id: 'cx-surf' }, t('cx.surfaces')),
        h('p', { class: 'tip' }, t('cx.surfHelp')),
        sw('surfon', t('cx.surfOn'), surf.on, () => { surf.on = !surf.on; saveSurf(); void helloSurfaces(); }),
        ...(surf.on ? outs.map(surfRow) : [])),
      h('section', { 'aria-labelledby': 'cx-remote' },
        h('h3', { id: 'cx-remote' }, t('cx.remote')),
        h('p', { class: 'tip' }, t(hasServer() ? 'cx.remoteHelpDesk' : 'cx.remoteHelpWeb')),
        hasServer()
          ? h('div', {}, sw('remotesrv', t('cx.remoteOn'), !!srv, () => { void toggleServer().then(render); }),
            srv && h('div', { class: 'remotebox' },
              // Le QR code ouvre la télécommande avec le code déjà donné : viser l'écran avec l'appareil photo suffit.
              srv.urls[0] && h('figure', { class: 'qrbox', data: { role: 'remoteqr', url: remoteLink(srv.urls[0], srv.pin) } }, qrSvg(remoteLink(srv.urls[0], srv.pin), 184, t('cx.qrAlt')), h('figcaption', {}, t('cx.qr'))),
              h('p', { class: 'remoteinfo', role: 'status', data: { role: 'remoteinfo' } }, t('cx.remoteAt', srv.urls[0] ?? `http://…:${srv.port}/`), h('br', {}), t('cx.pin'), ' ', h('strong', { class: 'pincode' }, srv.pin), h('br', {}), t('cx.clients', remote.clients))))
          : h('button', { class: 'pill', data: { act: 'remotewin' }, onclick: () => { window.open('remote.html?bc=1', 'kh-remote', 'width=900,height=700'); } }, '⧉ ' + t('cx.remoteWin'))),
      h('form', { method: 'dialog', class: 'fxfoot' }, h('button', { class: 'pill accent' }, t('lib.close'))));
  };
  const prev = mout.onChange, prevR = remote.onChange;
  mout.onChange = () => { prev(); if (dlg.isConnected) render(); };
  remote.onChange = () => { prevR(); if (dlg.isConnected) render(); };
  dlg.addEventListener('close', () => { mout.onChange = prev; remote.onChange = prevR; dlg.remove(); (back ?? document.getElementById('mSettings')?.querySelector('summary'))?.focus(); });
  document.body.append(dlg); render(); dlg.showModal();
}
