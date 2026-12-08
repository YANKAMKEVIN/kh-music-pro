// Version bureau : fichiers de projet (.khm) sur le disque, sous window.khFiles (V17).
//
// La page reste isolée (contextIsolation, bac à sable) : elle n'a jamais accès au disque. Elle demande au processus principal
// d'ouvrir la fenêtre « Ouvrir » ou « Enregistrer sous » du système ; le processus principal n'écrit ou ne relit ensuite que
// les fichiers que l'utilisateur a lui-même choisis dans ces fenêtres (ou qui figurent dans ses fichiers récents).
// Ce script n'utilise que le module `electron` : il fonctionne dans le bac à sable, et native-preload.cjs le reprend.
const { contextBridge, ipcRenderer } = require('electron');

const str = v => String(v ?? '');
let onOpen = null;
const queued = [];
// Fichier ouvert depuis le Finder (double-clic sur un .khm, glisser sur l'icône du Dock) : remis à la page dès qu'elle écoute.
ipcRenderer.on('kh:file-opened', (_e, f) => { if (onOpen) onOpen(f); else queued.push(f); });

contextBridge.exposeInMainWorld('khFiles', {
  /** Fenêtre « Ouvrir » : { path, name, text } ou null si annulée. */
  open: () => ipcRenderer.invoke('kh:open'),
  /** Relit un fichier de la liste des récents. */
  openRecent: path => ipcRenderer.invoke('kh:open-recent', str(path)),
  /** Réécrit un fichier déjà choisi par l'utilisateur : { path, name }. */
  save: (path, text) => ipcRenderer.invoke('kh:save', str(path), str(text)),
  /** Fenêtre « Enregistrer sous » : { path, name } ou null si annulée. */
  saveAs: (name, text) => ipcRenderer.invoke('kh:save-as', str(name), str(text)),
  /** Fichiers récents, du plus récent au plus ancien : [{ path, name }]. */
  recent: () => ipcRenderer.invoke('kh:recent'),
  clearRecent: () => ipcRenderer.invoke('kh:recent-clear'),
  /** Fichier ouvert depuis le Finder. */
  onOpen: fn => { onOpen = typeof fn === 'function' ? fn : null; while (onOpen && queued.length) onOpen(queued.shift()); },
  /** Indique au Mac si le document a des changements non enregistrés (point dans le bouton de fermeture). */
  edited: on => ipcRenderer.send('kh:edited', !!on),
});

// Télécommande (V29) : la page allume ou éteint le serveur du réseau local, lui donne son état et reçoit les ordres.
let onCmd = null;
ipcRenderer.on('kh:remote-cmd', (_e, c) => { if (onCmd) onCmd(c); });
let onClients = null;
ipcRenderer.on('kh:remote-clients', (_e, n) => { if (onClients) onClients(Number(n) || 0); });
contextBridge.exposeInMainWorld('khRemote', {
  start: () => ipcRenderer.invoke('kh:remote-start'),
  stop: () => ipcRenderer.invoke('kh:remote-stop'),
  state: json => ipcRenderer.send('kh:remote-state', str(json).slice(0, 200000)),
  onCmd: fn => { onCmd = typeof fn === 'function' ? fn : null; },
  onClients: fn => { onClients = typeof fn === 'function' ? fn : null; },
});

// Mise à jour (V30) : la page demande, le processus principal vérifie et télécharge (rien sans accord de l'utilisateur).
let onUpdate = null;
ipcRenderer.on('kh:update', (_e, m) => { if (onUpdate) onUpdate(m); });
contextBridge.exposeInMainWorld('khUpdate', {
  info: () => ipcRenderer.invoke('kh:update-info'),
  check: () => ipcRenderer.invoke('kh:update-check'),
  download: () => ipcRenderer.invoke('kh:update-download'),
  install: () => ipcRenderer.invoke('kh:update-install'),
  onEvent: fn => { onUpdate = typeof fn === 'function' ? fn : null; },
});

// Barre de menus du système (V33) : la page envoie la description des menus, reçoit la commande choisie.
let onMenu = null;
ipcRenderer.on('kh:menu-cmd', (_e, id, key) => { if (onMenu) onMenu(str(id), !!key); });
// Demucs en natif (V34) : un processus à part sépare les pistes avec ONNX Runtime. La page envoie le son entier (gauche,
// droite, 44,1 kHz), suit l'avancement, puis reprend les six pistes une à une.
const f32 = v => Object.prototype.toString.call(v) === '[object Float32Array]' ? v : new Float32Array(0);   // (autre monde JS : pas d'instanceof)
let onDmProgress = null;
ipcRenderer.on('kh:dm-progress', (_e, f) => { if (onDmProgress) onDmProgress(Number(f) || 0); });
contextBridge.exposeInMainWorld('khDemucs', {
  /** { ok, ep } ou { ok: false, error }. */
  open: () => ipcRenderer.invoke('kh:dm-open'),
  /** Sépare : { sec, names } une fois fini ; `progress(f)` de 0 à 1 pendant le calcul. */
  separate: (l, r, progress) => { onDmProgress = typeof progress === 'function' ? progress : null; return ipcRenderer.invoke('kh:dm-separate', f32(l), f32(r)).finally(() => { onDmProgress = null; }); },
  /** Une piste séparée : [gauche, droite]. */
  take: name => ipcRenderer.invoke('kh:dm-take', String(name)),
  cancel: () => ipcRenderer.send('kh:dm-cancel'),
});

contextBridge.exposeInMainWorld('khMenu', {
  platform: process.platform,
  set: json => ipcRenderer.send('kh:menu-set', str(json).slice(0, 200000)),
  onCommand: fn => { onMenu = typeof fn === 'function' ? fn : null; },
  native: op => ipcRenderer.send('kh:menu-native', str(op)),
});
