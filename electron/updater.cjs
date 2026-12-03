// Mise à jour automatique (V30). Les nouvelles versions sont les releases GitHub du dépôt (fichiers latest*.yml publiés
// avec les installateurs). Rien ne se télécharge sans l'accord de l'utilisateur : l'application signale la version,
// l'utilisateur choisit « Mettre à jour », puis « Redémarrer » quand le téléchargement est fini.
//
// Windows (installateur NSIS) et Linux (AppImage) se mettent à jour seuls. Sur Mac, macOS refuse d'installer une mise à jour
// d'une application qui n'est pas signée par un développeur Apple : tant que l'installateur n'est pas signé, la page reçoit
// le mode « link » et propose de télécharger la nouvelle version depuis la page des releases.
const RELEASES = 'https://github.com/YANKAMKEVIN/kh-music-pro/releases/latest';

/** Mode de mise à jour selon le système et la signature. */
function modeFor(platform, signedMac, packaged, appImage) {
  if (!packaged) return 'off';                               // en développement, jamais
  if (platform === 'darwin') return signedMac ? 'auto' : 'link';
  if (platform === 'linux') return appImage ? 'auto' : 'link'; // un paquet sans AppImage ne sait pas se remplacer
  return 'auto';
}

/** Compare deux numéros « 1.2.3 » : > 0 si a est plus récent. */
function newer(a, b) {
  const pa = String(a).replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0), pb = String(b).replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

/**
 * Branche la mise à jour. `deps` permet aux tests de remplacer Electron et electron-updater.
 * Messages vers la page (canal kh:update) : { t: 'checking' | 'none' | 'available' | 'progress' | 'ready' | 'error', ... }.
 */
function setup(ipcMain, getWindow, deps = {}) {
  const electron = deps.electron || require('electron');
  const { app, shell } = electron;
  const platform = deps.platform || process.platform;
  // electron/signed.json n'existe que dans un installateur Mac signé et notarisé (écrit par la construction sur GitHub).
  const signedMac = deps.signedMac ?? (() => { try { return !!require('./signed.json').mac; } catch { return false; } })();
  const appImage = deps.appImage ?? !!process.env.APPIMAGE;
  const mode = modeFor(platform, signedMac, deps.packaged ?? app.isPackaged, appImage);
  let up = null, last = null;
  const send = m => { last = m; const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send('kh:update', m); };
  const updater = () => {
    if (up) return up;
    up = deps.autoUpdater || require('electron-updater').autoUpdater;
    up.autoDownload = false;                 // jamais sans accord
    up.autoInstallOnAppQuit = true;          // téléchargée mais pas redémarrée : installée à la fermeture
    up.allowPrerelease = false;
    up.on('checking-for-update', () => send({ t: 'checking' }));
    up.on('update-not-available', () => send({ t: 'none', version: app.getVersion() }));
    up.on('update-available', i => send({ t: 'available', version: String(i?.version || ''), mode }));
    up.on('download-progress', p => send({ t: 'progress', pct: Math.max(0, Math.min(100, Math.round(Number(p?.percent) || 0))) }));
    up.on('update-downloaded', i => send({ t: 'ready', version: String(i?.version || '') }));
    up.on('error', e => send({ t: 'error', msg: String(e?.message || e).slice(0, 300) }));
    return up;
  };
  /** Mode « link » : la version la plus récente est lue sur GitHub (sans rien télécharger d'autre). */
  const checkLink = async () => {
    send({ t: 'checking' });
    try {
      const fetcher = deps.fetch || globalThis.fetch;
      const r = await fetcher('https://api.github.com/repos/YANKAMKEVIN/kh-music-pro/releases/latest', { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(), v = String(j.tag_name || '').replace(/^v/, '');
      if (v && newer(v, app.getVersion()) > 0) send({ t: 'available', version: v, mode });
      else send({ t: 'none', version: app.getVersion() });
    } catch (e) { send({ t: 'error', msg: String(e?.message || e).slice(0, 300) }); }
  };
  ipcMain.handle('kh:update-info', () => ({ mode, version: app.getVersion(), last }));
  ipcMain.handle('kh:update-check', async () => {
    if (mode === 'off') return { mode };
    if (mode === 'link') { await checkLink(); return { mode }; }
    try { await updater().checkForUpdates(); } catch (e) { send({ t: 'error', msg: String(e?.message || e).slice(0, 300) }); }
    return { mode };
  });
  ipcMain.handle('kh:update-download', async () => {
    if (mode === 'link') { await shell.openExternal(RELEASES); return true; }
    if (mode !== 'auto') return false;
    try { await updater().downloadUpdate(); return true; } catch (e) { send({ t: 'error', msg: String(e?.message || e).slice(0, 300) }); return false; }
  });
  ipcMain.handle('kh:update-install', () => { if (mode === 'auto' && last?.t === 'ready') { updater().quitAndInstall(false, true); return true; } return false; });
  return { mode, send };
}

module.exports = { setup, modeFor, newer, RELEASES };
