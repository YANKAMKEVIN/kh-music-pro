// Barre de menus du système (V33) : la page décrit les menus dans sa langue (src/model/appmenu.ts), ce module les construit.
// Un choix renvoie seulement l'identifiant de la commande à la page, qui l'exécute. La description reçue est revérifiée ici :
// identifiants, rôles du système et raccourcis viennent d'une liste fermée, tailles bornées, rien d'autre n'est transmis.

const ROLES = new Set(['about', 'services', 'hide', 'hideOthers', 'unhide', 'quit', 'minimize', 'zoom', 'front', 'togglefullscreen', 'close']);
const TYPES = new Set(['separator', 'checkbox', 'radio']);
const ID = /^(?:[a-z]+\.[A-Za-z0-9]+|recent\.\d{1,2})$/;
const ACCEL = /^(?:(?:CmdOrCtrl|Shift|Alt)\+){0,3}(?:[A-Z0-9]|Space|Enter|Backspace|[=,\-])$/;
const NATIVE = new Set(['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll']);
const str = (v, n) => String(v ?? '').slice(0, n);

/**
 * Description de la page → modèle de menu d'Electron. `send(id, key)` est appelé au choix d'une commande
 * (`key` : par un raccourci du clavier). Renvoie null si la description est illisible.
 */
function toTemplate(spec, send, platform = process.platform) {
  if (!spec || !Array.isArray(spec.menus)) return null;
  const item = (x, depth) => {
    if (!x || typeof x !== 'object') return null;
    if (x.type === 'separator') return { type: 'separator' };
    const o = {};
    if (typeof x.label === 'string') o.label = str(x.label, 80);
    if (ROLES.has(x.role)) {
      // « Services » et « Ramener au premier plan » n'existent que sur Mac.
      if ((x.role === 'services' || x.role === 'front') && platform !== 'darwin') return null;
      o.role = x.role; if (x.role === 'services') o.submenu = [];
      return o;
    }
    if (Array.isArray(x.sub)) {
      if (depth > 1) return null;
      o.submenu = x.sub.slice(0, 40).map(y => item(y, depth + 1)).filter(Boolean);
    } else if (typeof x.id === 'string' && ID.test(x.id)) {
      const id = x.id;
      o.id = id;
      o.click = (_mi, _win, ev) => send(id, !!(ev && ev.triggeredByAccelerator));
    } else if (x.enabled !== false) return null;   // ni commande, ni sous-menu, ni ligne grisée : refusé
    if (TYPES.has(x.type)) o.type = x.type;
    if (typeof x.accel === 'string' && ACCEL.test(x.accel)) {
      o.accelerator = x.accel;
      // Touche seule (Espace, R…) : la page la gère ; le menu ne fait que l'afficher, pour qu'elle reste libre dans un champ de texte.
      if (x.shown) o.registerAccelerator = false;
    }
    if (x.enabled === false) o.enabled = false;
    if (o.type === 'checkbox' || o.type === 'radio') o.checked = !!x.checked;
    return o;
  };
  const menus = spec.menus.slice(0, 12).map(m => {
    if (!m || !Array.isArray(m.items)) return null;
    const o = { label: str(m.label, 40), submenu: m.items.slice(0, 60).map(x => item(x, 1)).filter(Boolean) };
    // Fenêtre et Aide : menus reconnus par le Mac (liste des fenêtres ouvertes, recherche dans l'aide). Le menu de l'application
    // n'a pas de rôle : le Mac affiche de toute façon le premier menu sous le nom de l'application.
    if (m.role === 'windowMenu') o.role = 'window'; else if (m.role === 'help') o.role = 'help';
    return o;
  }).filter(Boolean);
  const dock = Array.isArray(spec.dock) ? spec.dock.slice(0, 20).map(x => item(x, 2)).filter(Boolean) : [];
  return { menus, dock };
}

/**
 * Remet la commande à la page comme un geste de l'utilisateur (`userGesture`) : sans cela, Chromium refuse d'ouvrir le choix
 * d'un fichier (Importer un son, un fichier MIDI, une vidéo) depuis un choix de la barre de menus native, vu sur un vrai Mac
 * (« File chooser dialog can only be shown with a user activation »). L'identifiant a déjà passé la liste fermée (ID).
 */
function deliver(wc, id, key) {
  if (!ID.test(id)) return;
  wc.executeJavaScript(`window.__khMenu && window.__khMenu(${JSON.stringify(id)}, ${key ? 'true' : 'false'})`, true)
    .catch(() => wc.send('kh:menu-cmd', id, key));
}

/** Branche la barre de menus : la page l'envoie (kh:menu-set) à chaque changement ; un choix revient par kh:menu-cmd. */
function setup(ipcMain, getWin) {
  const { app, Menu } = require('electron');
  ipcMain.on('kh:menu-set', (e, json) => {
    const win = getWin(); if (!win || e.sender !== win.webContents) return;
    let spec; try { spec = JSON.parse(str(json, 200000)); } catch { return; }
    const tpl = toTemplate(spec, (id, key) => { const w = getWin(); if (w && !w.isDestroyed()) deliver(w.webContents, id, key); });
    if (!tpl) return;
    try {
      Menu.setApplicationMenu(Menu.buildFromTemplate(tpl.menus));
      if (process.platform === 'darwin' && app.dock) app.dock.setMenu(Menu.buildFromTemplate(tpl.dock));
    } catch (err) { console.warn('Barre de menus refusée :', err.message); }
  });
  // Annuler, Copier, Coller… sur le texte d'un champ : le système s'en charge.
  ipcMain.on('kh:menu-native', (e, op) => { if (NATIVE.has(op)) e.sender[op](); });
}

module.exports = { setup, toTemplate, deliver, ACCEL, ID };
