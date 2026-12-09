/* QA de la barre de menus dans la vraie version bureau (V33) : chaque commande est choisie dans le menu construit par
 * Electron (comme un clic dans la barre du Mac), puis son effet est vérifié dans l'application.
 * Usage : npm run build, puis node qa/desktop-menu.cjs (sous Linux sans écran : xvfb-run -a node qa/desktop-menu.cjs). */
const { _electron: electron } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'kh-menu-'));
  const app = await electron.launch({ args: [path.join(__dirname, '..', 'electron', 'main.cjs'), '--no-sandbox', '--user-data-dir=' + prof], env: { ...process.env, LANG: 'fr_FR.UTF-8', LANGUAGE: 'fr' } });
  const results = [], errors = [];
  try {
    const win = await app.firstWindow();
    win.on('pageerror', e => errors.push(e.message));
    // Vu sur un vrai Mac (0.33.0) : un choix de la barre de menus qui ouvre le choix d'un fichier était refusé par Chromium.
    win.on('console', m => { if (/user activation|user gesture/i.test(m.text())) errors.push(m.text()); });
    await win.waitForSelector('.clip', { timeout: 30000 });
    await win.waitForSelector('#boot', { state: 'detached', timeout: 10000 });
    if (await win.waitForSelector('#welcome[open]', { timeout: 10000 }).catch(() => null)) { await win.click('#bWelGo'); await win.waitForSelector('#welcome', { state: 'detached' }); }
    await win.evaluate(() => window.kh.setLang('fr'));
    // Fenêtres « Ouvrir » et « Enregistrer sous » du système : remplacées par une annulation (rien ne doit rester ouvert).
    await app.evaluate(({ dialog }) => { dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] }); dialog.showSaveDialog = async () => ({ canceled: true }); });
    await win.waitForTimeout(400);

    const pick = id => app.evaluate(({ Menu }, id) => { const m = Menu.getApplicationMenu().getMenuItemById(id); if (!m) return 'absent'; if (!m.enabled) return 'grisé'; m.click(); return 'ok'; }, id).then(async r => { await win.waitForTimeout(120); return r; });
    const item = id => app.evaluate(({ Menu }, id) => { const m = Menu.getApplicationMenu().getMenuItemById(id); return m ? { label: m.label, enabled: m.enabled, checked: m.checked, accel: m.accelerator } : null; }, id);
    const S = fn => win.evaluate(fn);
    const settle = () => win.waitForTimeout(250);
    const closeDialogs = async () => { for (let i = 0; i < 3 && await win.$('dialog[open]'); i++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200); } await S(() => document.querySelectorAll('dialog[open]').forEach(d => d.close())); };
    /** Le choix d'un fichier est-il demandé par ce geste ? */
    const chooser = async fn => { const p = win.waitForEvent('filechooser', { timeout: 4000 }).then(() => true).catch(() => false); await fn(); return p; };
    async function check(id, title, fn) {
      let err = '';
      try { await fn(); } catch (e) { err = String(e.message || e).split('\n')[0]; }
      results.push({ id, title, ok: !err, err });
      console.log(`${err ? 'ÉCHEC' : 'ok   '} ${id.padEnd(16)} ${title}${err ? '\n        → ' + err : ''}`);
      await closeDialogs();
    }
    const expect = (c, m) => { if (!c) throw new Error(m); };
    const dlg = async (id, sel) => { expect(await pick(id) === 'ok', id + ' : pas dans le menu ou grisé'); await win.waitForSelector(sel, { timeout: 5000 }); };

    // Barre complète : chaque commande de la page existe dans le vrai menu.
    await check('barre', 'Toutes les commandes sont dans la barre, en français', async () => {
      // La barre passe en français un instant après le changement de langue (système anglais sur le Mac de GitHub).
      let labels = [];
      // Mac de GitHub au premier lancement : le changement peut prendre plusieurs secondes (vu le 09/12 : 3 s ne suffisaient
      // pas) ; on attend jusqu'à 20 s et on redemande le français toutes les 5 s, sans jamais accepter une barre en anglais.
      for (let i = 0; i < 200; i++) {
        labels = await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.map(i => i.label));
        if (labels.includes('Fichier')) break;
        if (i % 50 === 49) await win.evaluate(() => window.kh.setLang('fr'));
        await win.waitForTimeout(100);
      }
      const want = (process.platform === 'darwin' ? ['KH Music Pro'] : []).concat(['Fichier', 'Édition', 'Piste', 'Transport', 'Présentation', 'Outils', 'Fenêtre', 'Aide']);
      expect(labels.join() === want.join(), 'menus : ' + labels);
      const ids = await S(() => window.kh.v33.model.COMMANDS.filter(c => !['app.updates', 'file.saveAs', 'file.recentClear'].includes(c)));
      const missing = []; for (const id of ids) if (!(await item(id))) missing.push(id);
      expect(!missing.length, 'absentes : ' + missing);
    });
    // Fichier
    await check('file.new', 'Nouveau projet ouvre la fenêtre des projets', () => dlg('file.new', '#lib[open]'));
    await check('file.versions', 'Versions enregistrées', () => dlg('file.versions', '#lib[open]'));
    await check('file.open', 'Ouvrir… demande un fichier (fenêtre du système), annuler ne casse rien', async () => { expect(await pick('file.open') === 'ok', 'menu'); await settle(); expect(await S(() => window.kh.S.project.tracks.length) > 0, 'projet perdu'); });
    await check('file.save', 'Enregistrer (premier enregistrement : Enregistrer sous), annuler ne casse rien', async () => { expect(await pick('file.save') === 'ok', 'menu'); await settle(); });
    await check('file.import', 'Importer un son… demande un fichier', async () => expect(await chooser(() => pick('file.import')), 'aucun choix de fichier'));
    await check('file.importMidi', 'Importer un fichier MIDI… demande un fichier', async () => expect(await chooser(() => pick('file.importMidi')), 'aucun choix de fichier'));
    await check('file.video', 'Vidéo… demande un fichier', async () => { await S(() => { delete window.kh.S.project.video; }); expect(await chooser(() => pick('file.video')), 'aucun choix de fichier'); });
    await check('file.analyze', 'Du son à la séquence par le menu, puis « Choisir un son… » demande un fichier (trois fois de suite)', async () => {
      await dlg('file.analyze', '#analyze[open]');
      for (let i = 0; i < 3; i++) expect(await chooser(() => win.click('#anPick')), 'aucun choix de fichier au clic ' + (i + 1));
    });
    await check('file.analyze2', 'Même chose après avoir ouvert et fermé une autre fenêtre par le menu', async () => {
      await dlg('tools.loops', '#loops[open]'); await closeDialogs();
      await dlg('file.analyze', '#analyze[open]');
      expect(await chooser(() => win.click('#anPick')), 'aucun choix de fichier');
    });
    await check('file.rename', 'Renommer le projet demande un nom', async () => { expect(await pick('file.rename') === 'ok', 'menu'); await win.waitForSelector('dialog[open] input', { timeout: 4000 }); });
    // Export
    await check('exp.score', 'Exporter › Partition…', () => dlg('exp.score', '#score[open]'));
    await check('exp.options', 'Exporter › Options d’export…', () => dlg('exp.options', '#expopts[open]'));
    // Édition
    await check('edition', 'Copier, Coller, Dupliquer, Scinder, Couper, Supprimer, Annuler, Rétablir sur un clip', async () => {
      await S(() => { const k = window.kh, tr = k.S.project.tracks[1]; k.S.selTrack = tr.id; k.S.selClip = tr.clips[0].id; k.resetHistory(); k.emit(); }); await settle();
      expect(!(await item('edit.undo')).enabled, 'Annuler actif sans historique');
      const n = () => S(() => window.kh.S.project.tracks[1].clips.length), n0 = await n();
      expect(await pick('edit.copy') === 'ok', 'Copier'); await settle();
      expect(await pick('edit.paste') === 'ok' && await n() === n0 + 1, 'Coller'); await settle();
      expect(await pick('edit.duplicate') === 'ok' && await n() === n0 + 2, 'Dupliquer'); await settle();
      expect(await pick('edit.undo') === 'ok' && await n() === n0 + 1, 'Annuler'); await settle();
      expect(await pick('edit.redo') === 'ok' && await n() === n0 + 2, 'Rétablir'); await settle();
      await S(() => { const k = window.kh, c = k.S.project.tracks[1].clips[0]; k.S.selClip = c.id; k.engine.seek(c.start + 4); k.emit(); }); await settle();
      expect(await pick('edit.split') === 'ok' && await n() === n0 + 3, 'Scinder'); await settle();
      expect(await pick('edit.cut') === 'ok' && await n() === n0 + 2, 'Couper'); await settle();
      await S(() => { const k = window.kh; k.S.selClip = k.S.project.tracks[1].clips[0].id; k.emit(); }); await settle();
      expect(await pick('edit.delete') === 'ok' && await n() === n0 + 1, 'Supprimer');
    });
    await check('edit.texte', 'Dans le nom du projet : Tout sélectionner et Copier agissent sur le texte', async () => {
      await win.click('#pname'); await settle();
      const before = await S(() => JSON.stringify(window.kh.S.project.tracks));
      expect(await pick('edit.selectAll') === 'ok', 'Tout sélectionner grisé dans le champ'); await settle();
      const sel = await S(() => { const i = document.getElementById('pname'); return i.selectionEnd - i.selectionStart === i.value.length && i.value.length > 0; });
      expect(sel, 'texte non sélectionné');
      expect(await pick('edit.copy') === 'ok', 'Copier'); await settle();
      expect(await S(() => JSON.stringify(window.kh.S.project.tracks)) === before, 'le morceau a changé');
      await S(() => document.activeElement.blur());
    });
    // Piste
    await check('piste', 'Nouvelles pistes, Muet, Solo, Dupliquer, Grouper, Supprimer', async () => {
      const n = () => S(() => window.kh.S.project.tracks.length), n0 = await n();
      for (const id of ['track.drums', 'track.synth', 'track.audio']) { expect(await pick(id) === 'ok', id); await settle(); }
      expect(await n() === n0 + 3, 'pistes ajoutées'); await settle();
      expect(await pick('track.mute') === 'ok', 'Muet'); await settle(); expect((await item('track.mute')).checked, 'Muet non coché');
      expect(await pick('track.solo') === 'ok', 'Solo'); await settle(); expect((await item('track.solo')).checked, 'Solo non coché');
      expect(await pick('track.duplicate') === 'ok' && await n() === n0 + 4, 'Dupliquer');
      expect(await pick('track.delete') === 'ok' && await n() === n0 + 3, 'Supprimer');
      expect(!(await item('track.group')).enabled, 'Grouper actif sans piste choisie (la piste vient d’être supprimée)');
      await S(() => { const k = window.kh; k.S.selTrack = k.S.project.tracks[0].id; k.emit(); }); await settle();
      const b0 = await S(() => window.kh.S.project.buses.length);
      expect(await pick('track.group') === 'ok' && await S(() => window.kh.S.project.buses.length) === b0 + 1, 'Grouper');
    });
    await check('track.alts', 'Versions de la piste…', async () => { await S(() => { const k = window.kh; k.S.selTrack = k.S.project.tracks[1].id; k.emit(); }); await settle(); await dlg('track.alts', '#alts[open]'); });
    await check('track.lighten', 'Alléger le projet…', () => dlg('track.lighten', '#lite[open]'));
    // Transport
    await check('transport', 'Lecture devient Pause, Arrêt, Retour au début, Boucle et Métronome cochés', async () => {
      expect(await pick('tr.play') === 'ok', 'Lecture'); await win.waitForTimeout(600);
      expect(await S(() => window.kh.engine.playing), 'ne joue pas'); expect((await item('tr.play')).label === 'Pause', 'pas « Pause »');
      expect(await pick('tr.stop') === 'ok', 'Arrêt'); await settle(); expect(!(await S(() => window.kh.engine.playing)), 'joue encore');
      const l0 = await S(() => window.kh.S.project.loop); expect(await pick('tr.loop') === 'ok', 'Boucle'); await settle();
      expect((await item('tr.loop')).checked === !l0 && await S(() => window.kh.S.project.loop) === !l0, 'Boucle non suivie');
      const m0 = await S(() => window.kh.S.project.metronome); expect(await pick('tr.metro') === 'ok', 'Métronome'); await settle();
      expect((await item('tr.metro')).checked === !m0, 'Métronome non suivi');
      await S(() => window.kh.engine.seek(32)); expect(await pick('tr.start') === 'ok', 'Retour au début'); await settle();
      expect(await S(() => window.kh.engine.currentStep()) < 0.5, 'pas revenu au début');
    });
    await check('tr.marker', 'Ajouter un repère', async () => { const n0 = await S(() => (window.kh.S.project.markers || []).length); expect(await pick('tr.marker') === 'ok', 'menu'); await settle(); if (await win.$('dialog[open] input')) { await win.keyboard.press('Enter'); await settle(); } expect(await S(() => (window.kh.S.project.markers || []).length) === n0 + 1, 'pas de repère'); });
    // Présentation
    await check('présentation', 'Éditeur, Mixeur, Live (coché), zoom', async () => {
      for (const t of ['mixer', 'live', 'editor']) { expect(await pick('view.' + t) === 'ok', t); await settle(); expect(await S(() => window.kh.S.tab) === t && (await item('view.' + t)).checked, t + ' non affiché ou non coché'); }
      const px = await S(() => window.kh.S.px); expect(await pick('view.zoomIn') === 'ok', 'zoom'); expect(await S(() => window.kh.S.px) > px, 'zoom avant');
      expect(await pick('view.zoomOut') === 'ok', 'zoom arrière'); expect(Math.abs(await S(() => window.kh.S.px) - px) < 0.01, 'zoom arrière');
    });
    await check('view.notes', 'Notes du projet', () => dlg('view.notes', '#notes[open]'));
    // Outils
    for (const [id, sel, title] of [['tools.band', '#band[open]', 'Musiciens virtuels'], ['tools.loops', '#loops[open]', 'Boucles'], ['tools.score', '#score[open]', 'Partition'], ['tools.connections', '#conn[open]', 'Connexions'], ['tools.audio', '#audio[open]', 'Réglages audio'], ['tools.lighten', '#lite[open]', 'Alléger le projet'], ['tools.analyze', '#analyze[open]', 'Du son à la séquence']])
      await check(id, title, () => dlg(id, sel));
    // Réglages, aide
    await check('app.settings', 'Réglages… ouvre le menu ⚙', async () => { expect(await pick('app.settings') === 'ok', 'menu'); await win.waitForSelector('#mSettings[open]'); await win.keyboard.press('Escape'); });
    await check('help.shortcuts', 'Raccourcis clavier', () => dlg('help.shortcuts', '#help[open]'));
    await check('help.tour', 'Visite guidée', async () => { expect(await pick('help.tour') === 'ok', 'menu'); await win.waitForSelector('.tour', { timeout: 4000 }); await win.keyboard.press('Escape'); });
    // Langue
    await check('langue', 'Anglais puis espagnol : la barre suit', async () => {
      await S(() => window.kh.setLang('en')); await win.waitForTimeout(400);
      const en = await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.map(i => i.label).filter(l => l !== 'KH Music Pro').join());
      await S(() => window.kh.setLang('es')); await win.waitForTimeout(400);
      const es = await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.map(i => i.label).filter(l => l !== 'KH Music Pro')[0]);
      await S(() => window.kh.setLang('fr'));
      expect(en === 'File,Edit,Track,Transport,View,Tools,Window,Help' && es === 'Archivo', en + ' / ' + es);
    });
  } finally { await app.close(); }
  const ko = results.filter(r => !r.ok);
  if (errors.length) console.log('Erreurs de la page : ' + errors.slice(0, 3).join(' | '));
  console.log(`\n${results.length - ko.length}/${results.length} commandes du menu vérifiées`);
  process.exitCode = ko.length || errors.length ? 1 : 0;
})().catch(e => { console.error(e); process.exit(2); });
