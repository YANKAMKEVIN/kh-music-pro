// Version bureau de KH Music Pro : une fenêtre qui charge l'application construite (dossier dist/).
const { app, BrowserWindow, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const files = require('./files.cjs');
const remote = require('./remote.cjs');
const updater = require('./updater.cjs');
const menu = require('./menu.cjs');
const demucs = require('./demucs.cjs');

// Double-clic sur un .khm dans le Finder (ou glisser sur l'icône du Dock), y compris pour lancer l'application.
app.on('open-file', (e, p) => { e.preventDefault(); files.openFromSystem(p); });

// Module natif (macOS) : plugins Audio Unit du Mac et carte son par Core Audio (V14b). Dans l'installateur, il est rangé
// hors de l'archive de l'application (Resources/native) ; en développement, c'est le résultat de la construction.
// KH_NATIVE=0 fait comme s'il était absent. S'il est là, la page peut s'en servir (plugins du Mac, moteur audio natif activé par défaut)
// par un pont limité : l'isolation de contexte reste active et la page n'a jamais accès à Node (voir native-preload.cjs).
const MODULE = process.platform === 'darwin' && process.env.KH_NATIVE !== '0'
  ? [path.join(process.resourcesPath || '', 'native', 'kh_au_bridge.node'), path.join(__dirname, '..', 'native', 'kh-au-bridge', 'build', 'Release', 'kh_au_bridge.node')].find(f => fs.existsSync(f))
  : undefined;
const NATIVE = !!MODULE;
// KH_RT=1 : calcul audio de Chromium en priorité temps réel (option d'essai, effet non démontré).
if (NATIVE) app.commandLine.appendSwitch('enable-features', process.env.KH_RT === '1' ? 'SharedArrayBuffer,AudioWorkletRealtimeThread' : 'SharedArrayBuffer');

// Icônes arrondies fabriquées par scripts/make-icons.py (jamais le carré plein du site).
const ICON = path.join(__dirname, 'icon.png');
const MAC_ICON = path.join(__dirname, 'icon-mac.png');

function createWindow() {
  const win = new BrowserWindow({
    icon: ICON, width: 1500, height: 920, minWidth: 900, minHeight: 600, backgroundColor: '#060914', title: 'KH Music Pro', autoHideMenuBar: false,
    // Mac : le premier clic dans la fenêtre quand l'application n'est pas au premier plan agit aussi (sinon il ne fait que l'activer,
    // et « Choisir un son… » semblait ne rien faire).
    acceptFirstMouse: true,
    webPreferences: NATIVE
      ? { contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: false, preload: path.join(__dirname, 'native-preload.cjs'), additionalArguments: ['--kh-native=' + MODULE] }
      : { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'preload.cjs') },
  });
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.webContents.on('did-finish-load', () => files.flush(win.webContents));
  // Les liens externes s'ouvrent dans le navigateur, jamais dans l'application.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
}

// Une seule application ouverte à la fois : un second lancement ramène la fenêtre existante au premier plan
// (deux instances sur le même profil se disputaient la sauvegarde).
if (!app.requestSingleInstanceLock()) app.quit();
else app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });

app.whenReady().then(() => {
  // Paquet Mac : le Dock prend icon.icns (gabarit Apple). On ne le remplace qu'en développement.
  if (process.platform === 'darwin' && !app.isPackaged) app.dock?.setIcon(MAC_ICON);
  // L'application n'a besoin que du micro et du MIDI ; tout le reste est refusé.
  const allowed = new Set(['media', 'midi', 'midiSysex']);
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(allowed.has(permission)));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));
  files.setup();
  // Télécommande (V29) : serveur éteint tant que l'utilisateur ne l'allume pas dans « Connexions ».
  remote.setup(require('electron').ipcMain, () => BrowserWindow.getAllWindows()[0], path.join(__dirname, '..', 'dist'));
  // Mise à jour (V30) : vérifiée par la page (au démarrage si l'utilisateur le veut), jamais téléchargée sans son accord.
  updater.setup(require('electron').ipcMain, () => BrowserWindow.getAllWindows()[0]);
  // Barre de menus (V33) : construite par la page dans sa langue, dès son chargement.
  menu.setup(require('electron').ipcMain, () => BrowserWindow.getAllWindows()[0]);
  // Séparation Demucs en natif (V34)
  demucs.setup(require('electron').ipcMain);
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('will-quit', () => demucs.stop());
