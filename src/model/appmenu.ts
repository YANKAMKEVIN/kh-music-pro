// Barre de menus du système (V33) : sur Mac, les menus en haut de l'écran (KH Music Pro, Fichier, Édition…) ; sous Windows
// et Linux, la barre de la fenêtre. La page décrit les menus dans sa langue et selon l'état du morceau ; la version bureau
// les construit (electron/menu.cjs) et renvoie l'identifiant de la commande choisie. Ce module ne fait que la description.

/** Toutes les commandes que la barre de menus peut envoyer à la page. */
export const COMMANDS = [
  'app.settings', 'app.updates',
  'file.new', 'file.open', 'file.save', 'file.saveAs', 'file.rename', 'file.versions', 'file.import', 'file.importMidi', 'file.analyze', 'file.video', 'file.recentClear',
  'exp.wav', 'exp.mp3', 'exp.stems', 'exp.midi', 'exp.score', 'exp.options',
  'edit.undo', 'edit.redo', 'edit.cut', 'edit.copy', 'edit.paste', 'edit.duplicate', 'edit.split', 'edit.delete', 'edit.selectAll',
  'track.drums', 'track.synth', 'track.audio', 'track.duplicate', 'track.delete', 'track.group', 'track.mute', 'track.solo', 'track.freeze', 'track.alts', 'track.lighten',
  'tr.play', 'tr.stop', 'tr.start', 'tr.rec', 'tr.capture', 'tr.loop', 'tr.metro', 'tr.countIn', 'tr.punch', 'tr.tap', 'tr.tempo', 'tr.sig', 'tr.marker',
  'view.editor', 'view.mixer', 'view.live', 'view.zoomIn', 'view.zoomOut', 'view.notes',
  'tools.band', 'tools.loops', 'tools.analyze', 'tools.score', 'tools.video', 'tools.connections', 'tools.midi', 'tools.audio', 'tools.lighten',
  'help.shortcuts', 'help.tour', 'help.report',
] as const;
export type Command = typeof COMMANDS[number];
/** Fichier récent : `recent.0`, `recent.1`… (rang dans la liste envoyée). */
export type MenuId = Command | `recent.${number}`;

/** Rôles du système : textes, presse-papiers et fenêtres gérés par le Mac lui-même (liste fermée, revérifiée par la version bureau). */
export const ROLES = ['about', 'services', 'hide', 'hideOthers', 'unhide', 'quit', 'minimize', 'zoom', 'front', 'togglefullscreen', 'close'] as const;
export type Role = typeof ROLES[number];

export interface MenuItem {
  id?: MenuId; role?: Role; label?: string; type?: 'separator' | 'checkbox' | 'radio';
  /** Raccourci affiché (syntaxe d'Electron : CmdOrCtrl+S, Shift+R, Space…). */
  accel?: string;
  /** Raccourci seulement affiché : la page le gère déjà elle-même (touche seule comme Espace, qui doit rester libre dans un champ). */
  shown?: boolean;
  enabled?: boolean; checked?: boolean; sub?: MenuItem[];
}
export interface Menu { label: string; role?: 'appMenu' | 'windowMenu' | 'help'; items: MenuItem[] }
export interface MenuSpec { menus: Menu[]; dock: MenuItem[] }

export interface MenuState {
  mac: boolean; desk: boolean; updater: boolean;
  /** Le curseur est dans un champ de texte : Annuler, Copier, Coller… agissent sur le texte. */
  text: boolean;
  canUndo: boolean; canRedo: boolean; clip: boolean; copied: boolean;
  track: null | { mute: boolean; solo: boolean; frozen: boolean; canFreeze: boolean; tracks: number };
  playing: boolean; recording: boolean; loop: boolean; metro: boolean; countIn: boolean; punch: boolean;
  tab: 'editor' | 'mixer' | 'live';
  recent: { name: string }[];
}

const SEP: MenuItem = { type: 'separator' };

/** Description complète des menus, dans la langue de `t`. */
export function menuSpec(s: MenuState, t: (k: string, ...a: (string | number)[]) => string): MenuSpec {
  const c = (id: Command, key: string, o: Partial<MenuItem> = {}): MenuItem => ({ id, label: t(key), ...o });
  const tr = s.track, hasTr = !!tr;
  const recent: MenuItem[] = s.recent.length
    ? [...s.recent.slice(0, 10).map((f, i): MenuItem => ({ id: `recent.${i}`, label: f.name })), SEP, c('file.recentClear', 'mn.recentClear')]
    : [{ label: t('mn.recentNone'), enabled: false }];
  const settings = c('app.settings', 'mn.settings', { accel: 'CmdOrCtrl+,' });
  const updates = s.updater ? [c('app.updates', 'mn.updates')] : [];

  const app: Menu = {
    label: 'KH Music Pro', role: 'appMenu', items: [
      { role: 'about', label: t('mn.about') }, ...updates, SEP, settings, SEP,
      { role: 'services', label: t('mn.services') }, SEP,
      { role: 'hide', label: t('mn.hide') }, { role: 'hideOthers', label: t('mn.hideOthers') }, { role: 'unhide', label: t('mn.unhide') }, SEP,
      { role: 'quit', label: t('mn.quit') }],
  };
  const file: Menu = {
    label: t('mn.file'), items: [
      c('file.new', 'mn.new', { accel: 'CmdOrCtrl+N' }), c('file.open', 'mn.open', { accel: 'CmdOrCtrl+O' }),
      ...(s.desk ? [{ label: t('mn.recent'), sub: recent }] : []), SEP,
      c('file.save', 'mn.save', { accel: 'CmdOrCtrl+S' }), ...(s.desk ? [c('file.saveAs', 'mn.saveAs', { accel: 'Shift+CmdOrCtrl+S' })] : []),
      c('file.rename', 'mn.rename'), c('file.versions', 'mn.versions'), SEP,
      c('file.import', 'mn.import'), c('file.importMidi', 'mn.importMidi'), c('file.analyze', 'mn.analyze'), c('file.video', 'mn.video'), SEP,
      { label: t('mn.export'), sub: [c('exp.wav', 'mn.expWav'), c('exp.mp3', 'mn.expMp3'), c('exp.stems', 'mn.expStems'), c('exp.midi', 'mn.expMidi'), c('exp.score', 'mn.expScore'), SEP, c('exp.options', 'mn.expOptions')] },
      // Windows et Linux : pas de menu « KH Music Pro », les réglages et Quitter vont dans Fichier, comme d'habitude là-bas.
      ...(s.mac ? [] : [SEP, ...updates, settings, SEP, { role: 'quit' as Role, label: t('mn.quit') }])],
  };
  // Annuler, Copier… : sur le texte quand on écrit dans un champ, sinon sur le morceau (clip choisi).
  const edit: Menu = {
    label: t('mn.edit'), items: [
      c('edit.undo', 'mn.undo', { accel: 'CmdOrCtrl+Z', enabled: s.text || s.canUndo }), c('edit.redo', 'mn.redo', { accel: 'Shift+CmdOrCtrl+Z', enabled: s.text || s.canRedo }), SEP,
      c('edit.cut', 'mn.cut', { accel: 'CmdOrCtrl+X', enabled: s.text || s.clip }), c('edit.copy', 'mn.copy', { accel: 'CmdOrCtrl+C', enabled: s.text || s.clip }),
      c('edit.paste', 'mn.paste', { accel: 'CmdOrCtrl+V', enabled: s.text || s.copied }),
      c('edit.duplicate', 'mn.duplicate', { accel: 'CmdOrCtrl+D', enabled: s.clip }), c('edit.split', 'mn.split', { accel: 'CmdOrCtrl+E', enabled: s.clip }),
      c('edit.delete', 'mn.delete', { accel: 'Backspace', shown: true, enabled: s.clip }), SEP,
      c('edit.selectAll', 'mn.selectAll', { accel: 'CmdOrCtrl+A', enabled: s.text })],
  };
  const track: Menu = {
    label: t('mn.track'), items: [
      c('track.drums', 'mn.newDrums'), c('track.synth', 'mn.newSynth'), c('track.audio', 'mn.newAudio'), SEP,
      c('track.duplicate', 'mn.trDuplicate', { enabled: hasTr }), c('track.delete', 'mn.trDelete', { enabled: hasTr }),
      c('track.group', 'mn.group', { accel: 'CmdOrCtrl+G', enabled: hasTr }), SEP,
      c('track.mute', 'mn.mute', { type: 'checkbox', checked: !!tr?.mute, enabled: hasTr }), c('track.solo', 'mn.solo', { type: 'checkbox', checked: !!tr?.solo, enabled: hasTr }), SEP,
      c('track.freeze', tr?.frozen ? 'mn.unfreeze' : 'mn.freeze', { enabled: !!tr && (tr.frozen || tr.canFreeze) }), c('track.alts', 'mn.alts', { enabled: hasTr }),
      c('track.lighten', 'mn.lighten', { enabled: (tr?.tracks ?? 0) > 0 })],
  };
  const transport: Menu = {
    label: t('mn.transport'), items: [
      c('tr.play', s.playing ? 'mn.pause' : 'mn.play', { accel: 'Space', shown: true }), c('tr.stop', 'mn.stop'), c('tr.start', 'mn.toStart', { accel: 'Enter', shown: true }), SEP,
      c('tr.rec', s.recording ? 'mn.recStop' : 'mn.rec', { accel: 'R', shown: true }), c('tr.capture', 'mn.capture', { accel: 'Shift+R', shown: true }), SEP,
      c('tr.loop', 'mn.loop', { type: 'checkbox', checked: s.loop, accel: 'L', shown: true }), c('tr.metro', 'mn.metro', { type: 'checkbox', checked: s.metro, accel: 'M', shown: true }),
      c('tr.countIn', 'mn.countIn', { type: 'checkbox', checked: s.countIn }), c('tr.punch', 'mn.punch', { type: 'checkbox', checked: s.punch }), SEP,
      c('tr.tap', 'mn.tap'), c('tr.tempo', 'mn.tempo'), c('tr.sig', 'mn.sig'), c('tr.marker', 'mn.marker')],
  };
  const view: Menu = {
    label: t('mn.view'), items: [
      c('view.editor', 'mn.editor', { type: 'radio', checked: s.tab === 'editor', accel: 'CmdOrCtrl+1' }),
      c('view.mixer', 'mn.mixer', { type: 'radio', checked: s.tab === 'mixer', accel: 'CmdOrCtrl+2' }),
      c('view.live', 'mn.live', { type: 'radio', checked: s.tab === 'live', accel: 'CmdOrCtrl+3' }), SEP,
      c('view.zoomIn', 'mn.zoomIn', { accel: 'CmdOrCtrl+=' }), c('view.zoomOut', 'mn.zoomOut', { accel: 'CmdOrCtrl+-' }), SEP,
      c('view.notes', 'mn.notes'), SEP, { role: 'togglefullscreen', label: t('mn.fullscreen') }],
  };
  const tools: Menu = {
    label: t('mn.tools'), items: [
      c('tools.band', 'mn.band'), c('tools.loops', 'mn.loops'), c('tools.analyze', 'mn.analyze'), c('tools.score', 'mn.expScore'), c('tools.video', 'mn.video'), SEP,
      c('tools.connections', 'mn.connections'), c('tools.midi', 'mn.midi'), c('tools.audio', 'mn.audio'), c('tools.lighten', 'mn.lighten')],
  };
  const win: Menu = {
    label: t('mn.window'), role: 'windowMenu', items: [
      { role: 'minimize', label: t('mn.minimize') }, { role: 'zoom', label: t('mn.zoom') },
      ...(s.mac ? [SEP, { role: 'front' as Role, label: t('mn.front') }] : [{ role: 'close' as Role, label: t('mn.close') }])],
  };
  const help: Menu = { label: t('mn.help'), role: 'help', items: [c('help.shortcuts', 'mn.shortcuts'), c('help.tour', 'mn.tour'), SEP, c('help.report', 'mn.report')] };

  // Clic droit sur l'icône du Dock (Mac) : l'essentiel, sans ouvrir la fenêtre d'abord.
  const dock: MenuItem[] = [c('file.new', 'mn.new'), c('file.open', 'mn.open'), ...(s.desk && s.recent.length ? [SEP, ...s.recent.slice(0, 5).map((f, i): MenuItem => ({ id: `recent.${i}`, label: f.name }))] : []), SEP,
    c('tr.play', s.playing ? 'mn.pause' : 'mn.play'), c('tr.rec', s.recording ? 'mn.recStop' : 'mn.rec')];

  return { menus: [...(s.mac ? [app] : []), file, edit, track, transport, view, tools, win, help], dock: s.mac ? dock : [] };
}

/** Tous les identifiants de commande d'une description (contrôle : chacun doit être connu de la page). */
export function specIds(spec: MenuSpec): string[] {
  const out: string[] = [];
  const walk = (xs: MenuItem[]) => { for (const x of xs) { if (x.id) out.push(x.id); if (x.sub) walk(x.sub); } };
  for (const m of spec.menus) walk(m.items);
  walk(spec.dock);
  return out;
}
