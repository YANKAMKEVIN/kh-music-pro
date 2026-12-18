// Partie 35/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('V31L', 'Partition (V31)', 'Trois langues et au doigt : signatures, partition, versions de piste', async () => {
  for (const [l, sig, score, alt] of [['en', 'Time signature from bar', 'Score', 'Versions of'], ['es', 'Compás a partir del compás', 'Partitura', 'Versiones de la pista'], ['fr', 'Signature à partir de la mesure', 'Partition', 'Versions de la piste']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    await S(() => window.kh.engine.seek(20)); await clickIn('#bSigAdd'); await page.waitForSelector('dialog.sigask');
    expect((await page.textContent('dialog.sigask')).includes(sig), `signature (${l})`); await page.keyboard.press('Escape');
    expect((await page.textContent('#bScore')).includes(score), `menu partition (${l})`);
    const ti = await altTi(); await headAct(ti, '[data-act=alts]'); await page.waitForSelector('#alts[open]');
    const txt = await page.textContent('#alts'); expect(txt.includes(alt.split(' ')[0]) && !/\balt\.[a-z]/.test(txt), `versions (${l})`); await page.keyboard.press('Escape');
  }
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.addInitScript(PAGE_HELPERS); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg);
    await pg.evaluate(() => window.kh.v31.score.showScore()); await pg.waitForSelector('#score[open]'); await pg.waitForTimeout(400);
    const sm = await pg.$$eval('#score button, #score .scorepick', e => e.filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.5).map(b => b.outerHTML.slice(0, 50)));
    expect(!sm.length, 'partition : commandes trop petites : ' + sm.slice(0, 2));
    expect(!(await pg.$eval('#score', d => d.getBoundingClientRect().right > innerWidth + 1)), 'partition hors écran');
    await pg.keyboard.press('Escape');
    await pg.evaluate(() => { const k = window.kh, t = k.S.project.tracks.find(t => t.type === 'synth'); k.v31.alts.newAlt(t.id); k.v31.showAlts(t.id); }); await pg.waitForSelector('#alts[open]'); await pg.waitForTimeout(400);
    const sa = await pg.$$eval('#alts button, #alts input', e => e.filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.5).map(b => b.outerHTML.slice(0, 50)));
    expect(!sa.length, 'versions : commandes trop petites : ' + sa.slice(0, 2));
    await pg.keyboard.press('Escape');
    await pg.evaluate(() => { window.kh.v31.meter.askSig('Signature', [4, 4], true); }); await pg.waitForSelector('dialog.sigask'); await pg.waitForTimeout(300);
    const ss = await pg.$$eval('dialog.sigask button', e => e.filter(b => b.getBoundingClientRect().height < 43.5).length); expect(!ss, 'signatures : boutons trop petits : ' + ss);
  } finally { await ctx2.close(); }
});


// ——— V32 : écran d'ouverture animé ———
const splashCtx = (opts = {}) => browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'fr-FR', splash: true, ...opts });
test('OV01', 'Écran d’ouverture (V32)', 'Première ouverture : halo, logo net après flou, reflet et nom en environ 2 s, puis zoom et fondu ; l’accueil n’apparaît qu’après, jamais par-dessus', async () => {
  const c = await splashCtx();
  try {
    const pg = await c.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(BASE); await pg.waitForSelector('.clip', { state: 'attached' });
    const at = await pg.evaluate(() => performance.now());
    const s1 = await pg.evaluate(() => { const b = document.getElementById('boot'); return { boot: !!b && !b.classList.contains('out'), welcome: !!document.querySelector('#welcome'), hidden: b?.getAttribute('aria-hidden'), word: b?.querySelector('.bword')?.textContent, glow: !!b?.querySelector('.bglow') }; });
    expect(s1.boot && !s1.welcome, 'pendant l’animation : écran d’ouverture seul : ' + JSON.stringify(s1));
    expect(s1.hidden === 'true' && s1.word === 'KH Music Pro' && s1.glow, 'halo, logo et nom, caché des lecteurs d’écran : ' + JSON.stringify(s1));
    await pg.waitForTimeout(Math.max(0, 1750 - await pg.evaluate(() => performance.now())));
    const mid = await pg.evaluate(() => { const b = document.getElementById('boot'), cs = e => getComputedStyle(b.querySelector(e)); return { logo: +cs('span').opacity, word: +cs('.bword').opacity, blur: cs('span').filter, still: !b.classList.contains('out') }; });
    expect(mid.still && mid.logo > 0.95 && mid.word > 0.9 && /blur\(0(\.0\d*)?px\)|none/.test(mid.blur), 'à 1,75 s tout est apparu et net : ' + JSON.stringify(mid));
    await pg.waitForSelector('#boot', { state: 'detached', timeout: 3000 });
    const end = await pg.evaluate(() => performance.now());
    const due = Math.max(2000, at) + 440;   // 2 s d'animation (ou l'application prête plus tard, machine lente) + le fondu
    expect(end > 2300 && end < due + 800, 'durée totale (2 s + fondu) : ' + Math.round(end) + ' ms, application prête à ' + Math.round(at));
    await pg.waitForSelector('#welcome[open]', { timeout: 1500 });
    expect(!errs.length, 'erreur : ' + errs[0]);
  } finally { await c.close(); }
});
test('OV02', 'Écran d’ouverture (V32)', 'Un toucher ou une touche le passe tout de suite, sans agir sur l’application dessous ; rechargé dans la même session, il ne fait plus attendre', async () => {
  const c = await splashCtx();
  try {
    const pg = await c.newPage(); await pg.goto(BASE); await pg.waitForSelector('.clip', { state: 'attached' });
    const playing0 = await pg.evaluate(() => window.kh.engine.playing);
    await pg.mouse.click(640, 30);   // là où se trouve le bouton lecture, sous l'écran d'ouverture
    await pg.waitForSelector('#boot', { state: 'detached', timeout: 1200 });
    const t = await pg.evaluate(() => performance.now());
    expect(t < 2000, 'passé au toucher avant la fin de l’animation : ' + Math.round(t) + ' ms');
    expect(!playing0 && !(await pg.evaluate(() => window.kh.engine.playing)), 'le toucher a lancé la lecture dessous');
    await pg.reload(); await pg.waitForSelector('#boot', { state: 'detached', timeout: 5000 });
    const ready = await pg.evaluate(() => performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd), gone = await pg.evaluate(() => performance.now());
    expect(gone < 1900, 'rechargement dans la session : pas d’attente (' + Math.round(gone) + ' ms, page prête à ' + Math.round(ready) + ')');
    // Au clavier, dans une nouvelle session.
    const pg2 = await (await splashCtx()).newPage();
    try {
      await pg2.goto(BASE); await pg2.waitForSelector('.clip', { state: 'attached' }); await pg2.keyboard.press('Enter');
      await pg2.waitForSelector('#boot', { state: 'detached', timeout: 1200 }); expect(await pg2.evaluate(() => performance.now()) < 2000, 'passé au clavier');
      expect(!(await pg2.evaluate(() => window.kh.engine.playing)), 'la touche n’a rien lancé');
    } finally { await pg2.context().close(); }
  } finally { await c.close(); }
});
test('OV03', 'Écran d’ouverture (V32)', 'Moins d’animations demandé par le système : logo et nom fixes, pas d’attente ; téléphone : tout tient à l’écran, logo centré', async () => {
  const c = await splashCtx({ reducedMotion: 'reduce' });
  try {
    const pg = await c.newPage(); await pg.goto(BASE, { waitUntil: 'commit' }); await pg.waitForSelector('#boot span', { state: 'attached' });
    const st = await pg.evaluate(() => { const b = document.getElementById('boot'); if (!b) return null; const cs = e => getComputedStyle(b.querySelector(e)); return { anim: cs('span').animationName, logo: cs('span').opacity, word: cs('.bword').opacity }; });
    expect(!st || (st.anim === 'none' && st.logo === '1' && st.word === '1'), 'pas d’animation : ' + JSON.stringify(st));
    await pg.waitForSelector('.clip', { state: 'attached' }); const ready = await pg.evaluate(() => performance.now());
    await pg.waitForSelector('#boot', { state: 'detached', timeout: 1500 });
    expect(await pg.evaluate(() => performance.now()) - ready < 900, 'retiré dès que l’application est prête');
  } finally { await c.close(); }
  const c2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-FR', splash: true });
  try {
    const pg = await c2.newPage(); await pg.goto(BASE); await pg.waitForTimeout(Math.max(0, 1500 - await pg.evaluate(() => performance.now())));
    const g = await pg.evaluate(() => { const b = document.getElementById('boot'); if (!b) return null; const r = e => b.querySelector(e).getBoundingClientRect(), l = r('span'), w = r('.bword'), m = r('.bmark'); return { cx: l.left + l.width / 2, my: m.top + m.height / 2, w0: w.left, w1: w.right, wy: w.top, lb: l.bottom, sw: document.documentElement.scrollWidth }; });
    expect(g, 'écran d’ouverture déjà parti à 1,5 s');
    expect(Math.abs(g.cx - 195) < 3 && Math.abs(g.my - 422) < 3, 'logo et nom centrés : ' + JSON.stringify(g));
    expect(g.w0 > 12 && g.w1 < 378 && g.wy > g.lb + 8 && g.sw <= 390, 'nom sous le logo, dans l’écran : ' + JSON.stringify(g));
    await pg.touchscreen.tap(195, 600); await pg.waitForSelector('#boot', { state: 'detached', timeout: 1200 });
  } finally { await c2.close(); }
});


// ——— V33 : barre de menus du système (Mac : en haut de l'écran) ———
/** Pont de la version bureau simulé (electron/preload.cjs) : garde les menus reçus et les commandes d'édition du système. */
async function fakeMenu(platform = 'darwin') {
  await page.evaluate(platform => {
    window.khMenu = { platform, sets: [], natives: [], fn: null, set(j) { this.sets.push(JSON.parse(j)); }, onCommand(fn) { this.fn = fn; }, native(op) { this.natives.push(op); } };
    window.kh.v33.installAppMenu();
    window.mn = {
      last: () => window.khMenu.sets.at(-1),
      labels: () => window.khMenu.sets.at(-1).menus.map(m => m.label),
      item: id => { const walk = xs => { for (const x of xs) { if (x.id === id) return x; const y = x.sub && walk(x.sub); if (y) return y; } }; return walk(window.khMenu.sets.at(-1).menus.flatMap(m => m.items)); },
      /** Choix dans la barre de menus, comme si on cliquait (key : par un raccourci du clavier). */
      pick: (id, key = false) => window.khMenu.fn(id, key),
    };
  }, platform);
  await page.waitForFunction(() => window.khMenu.sets.length > 0);
}
const menuSettle = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
const dropMenu = () => S(() => { delete window.khMenu; delete window.mn; });
// (un échec dans fakeMenu laisse le pont en place : la remise à zéro du cas suivant le retire aussi)
test('MN01', 'Barre de menus (V33)', 'Version bureau Mac : la page envoie ses menus (KH Music Pro, Fichier, Édition, Piste, Transport, Présentation, Outils, Fenêtre, Aide) et les renvoie traduits quand on change de langue', async () => {
  await fakeMenu();
  try {
    expect(JSON.stringify(await S(() => mn.labels())) === JSON.stringify(['KH Music Pro', 'Fichier', 'Édition', 'Piste', 'Transport', 'Présentation', 'Outils', 'Fenêtre', 'Aide']), 'menus : ' + await S(() => mn.labels()));
    const fr = await S(() => ({ save: mn.item('file.save'), sets: window.khMenu.sets.length }));
    expect(fr.save.label === 'Enregistrer' && fr.save.accel === 'CmdOrCtrl+S', 'Enregistrer ⌘S : ' + JSON.stringify(fr.save));
    await S(() => window.kh.setLang('en')); await menuSettle();
    expect((await S(() => mn.labels())).slice(1).join() === 'File,Edit,Track,Transport,View,Tools,Window,Help', 'anglais : ' + await S(() => mn.labels()));
    await S(() => window.kh.setLang('es')); await menuSettle();
    expect((await S(() => mn.item('file.save').label)) === 'Guardar', 'espagnol');
    // Rien n'a changé : rien n'est renvoyé (pas de reconstruction inutile des menus à chaque image).
    await S(() => window.kh.setLang('fr')); await menuSettle(); const n = await S(() => window.khMenu.sets.length);
    await S(() => window.kh.emit()); await menuSettle();
    expect(await S(() => window.khMenu.sets.length) === n, 'menus renvoyés sans changement');
    // Windows et Linux : pas de menu « KH Music Pro », Quitter dans Fichier.
    await fakeMenu('win32');
    const w = await S(() => ({ first: mn.labels()[0], quit: window.khMenu.sets.at(-1).menus[0].items.some(x => x.role === 'quit'), dock: window.khMenu.sets.at(-1).dock.length }));
    expect(w.first === 'Fichier' && w.quit && !w.dock, 'Windows : ' + JSON.stringify(w));
  } finally { await dropMenu(); }
});
test('MN02', 'Barre de menus (V33)', 'Fichier : Nouveau projet ouvre la fenêtre des projets ; Enregistrer et Enregistrer sous écrivent le fichier ; Projets récents liste les fichiers et en rouvre un', async () => {
  const files = await S(() => { const f = window.kh.__f = window.qa.fakeFiles(); f.disk['/m/Ancien.khm'] = JSON.stringify(window.kh.S.project); f.recents = ['/m/Ancien.khm']; return true; });
  expect(files, 'pont des fichiers');
  await fakeMenu();
  try {
    await page.waitForFunction(() => mn.item('recent.0')?.label === 'Ancien');
    await S(() => mn.pick('file.new')); await page.waitForSelector('#lib[open]'); await page.keyboard.press('Escape');
    await page.waitForSelector('#lib[open]', { state: 'detached' });
    await S(() => { window.kh.__f.next.saveAs = '/m/Nouveau.khm'; mn.pick('file.saveAs'); });
    await page.waitForFunction(() => window.kh.__f.calls.includes('saveAs') && '/m/Nouveau.khm' in window.kh.__f.disk);
    await page.waitForFunction(() => mn.item('recent.0')?.label === 'Nouveau' && mn.item('recent.1')?.label === 'Ancien');
    await S(() => mn.pick('file.save')); await page.waitForFunction(() => window.kh.__f.calls.includes('save'));
    await S(() => mn.pick('recent.1')); await page.waitForFunction(() => window.kh.__f.calls.includes('openRecent'));
    expect(await S(() => mn.pick('recent.9') === undefined), 'rang absent');
    await S(() => mn.pick('file.recentClear')); await page.waitForFunction(() => mn.item('recent.0') === undefined);
    const none = await S(() => window.khMenu.sets.at(-1).menus[1].items.find(x => x.label === 'Projets récents').sub[0]);
    expect(none.label === 'Aucun projet récent' && none.enabled === false, 'liste vide : ' + JSON.stringify(none));
  } finally { await dropMenu(); }
});
test('MN03', 'Barre de menus (V33)', 'Édition : Annuler et Rétablir grisés sans historique, puis actifs ; Copier, Coller, Couper, Dupliquer, Scinder et Supprimer agissent sur le clip choisi', async () => {
  await fakeMenu();
  try {
    await S(() => { window.kh.resetHistory(); window.kh.emit(); }); await menuSettle();
    expect(await S(() => !mn.item('edit.undo').enabled && !mn.item('edit.redo').enabled), 'Annuler grisé au départ');
    const n0 = await S(() => window.kh.S.project.tracks[1].clips.length);
    await S(() => { const k = window.kh, tr = k.S.project.tracks[1]; k.S.selTrack = tr.id; k.S.selClip = tr.clips[0].id; k.emit(); }); await menuSettle();
    expect(await S(() => mn.item('edit.copy').enabled && mn.item('edit.split').enabled && !mn.item('edit.paste').enabled), 'clip choisi : Copier actif, Coller grisé');
    await S(() => mn.pick('edit.copy')); await menuSettle();
    expect(await S(() => mn.item('edit.paste').enabled), 'Coller actif après Copier');
    await S(() => mn.pick('edit.paste')); expect(await S(() => window.kh.S.project.tracks[1].clips.length) === n0 + 1, 'collé');
    await menuSettle(); expect(await S(() => mn.item('edit.undo').enabled), 'Annuler actif');
    await S(() => mn.pick('edit.undo')); expect(await S(() => window.kh.S.project.tracks[1].clips.length) === n0, 'annulé');
    await menuSettle(); expect(await S(() => mn.item('edit.redo').enabled), 'Rétablir actif');
    await S(() => mn.pick('edit.redo')); expect(await S(() => window.kh.S.project.tracks[1].clips.length) === n0 + 1, 'rétabli');
    await S(() => mn.pick('edit.duplicate')); expect(await S(() => window.kh.S.project.tracks[1].clips.length) === n0 + 2, 'dupliqué');
    await S(() => { const k = window.kh, c = k.S.project.tracks[1].clips[0]; k.S.selClip = c.id; k.S.selMore.clear(); k.engine.pos = c.start + 4; k.engine.seek(c.start + 4); });
    await S(() => mn.pick('edit.split')); expect(await S(() => window.kh.S.project.tracks[1].clips.length) === n0 + 3, 'scindé à la tête de lecture');
    await S(() => mn.pick('edit.cut')); expect(await S(() => window.kh.S.project.tracks[1].clips.length) === n0 + 2, 'coupé');
    await S(() => { const k = window.kh; k.S.selClip = k.S.project.tracks[1].clips[0].id; mn.pick('edit.delete'); });
    expect(await S(() => window.kh.S.project.tracks[1].clips.length) === n0 + 1, 'supprimé');
  } finally { await dropMenu(); }
});
test('MN04', 'Barre de menus (V33)', 'Dans un champ de texte (nom du projet) : Annuler, Copier, Coller, Tout sélectionner agissent sur le texte (commande du système), jamais sur le morceau', async () => {
  await fakeMenu();
  try {
    await S(() => { window.kh.commit(); }); const before = await S(() => JSON.stringify(window.kh.S.project));
    await page.focus('#pname'); await menuSettle();
    expect(await S(() => mn.item('edit.selectAll').enabled && mn.item('edit.paste').enabled && mn.item('edit.undo').enabled), 'actifs dans le champ');
    await S(() => { for (const id of ['edit.selectAll', 'edit.copy', 'edit.cut', 'edit.paste', 'edit.undo', 'edit.redo']) mn.pick(id); });
    expect((await S(() => window.khMenu.natives.join())) === 'selectAll,copy,cut,paste,undo,redo', 'commandes du système : ' + await S(() => window.khMenu.natives.join()));
    expect(await S(() => JSON.stringify(window.kh.S.project)) === before, 'le morceau a changé');
    await page.evaluate(() => document.activeElement.blur()); await menuSettle();
    expect(await S(() => !mn.item('edit.selectAll').enabled), 'Tout sélectionner grisé hors champ');
  } finally { await dropMenu(); }
});
test('MN05', 'Barre de menus (V33)', 'Transport : Lecture devient Pause pendant la lecture ; Arrêt, Retour au début ; Boucle et Métronome cochés comme les boutons ; Espace, R, L, M seulement affichés', async () => {
  await fakeMenu();
  try {
    const sp = await S(() => ({ play: mn.item('tr.play'), loop: mn.item('tr.loop') }));
    expect(sp.play.label === 'Lecture' && sp.play.accel === 'Space' && sp.play.shown, 'Lecture (Espace) : ' + JSON.stringify(sp.play));
    await S(() => mn.pick('tr.play')); await page.waitForFunction(() => window.kh.engine.playing); await page.waitForFunction(() => mn.item('tr.play').label === 'Pause');
    await S(() => mn.pick('tr.stop')); await page.waitForFunction(() => !window.kh.engine.playing && mn.item('tr.play').label === 'Lecture');
    const loop0 = await S(() => window.kh.S.project.loop);
    await S(() => mn.pick('tr.loop')); await menuSettle();
    expect(await S(() => window.kh.S.project.loop) === !loop0 && (await S(() => mn.item('tr.loop').checked)) === !loop0, 'Boucle');
    expect((await page.getAttribute('#bLoop', 'aria-pressed')) === String(!loop0), 'le bouton ⟲ suit');
    const m0 = await S(() => window.kh.S.project.metronome);
    await S(() => mn.pick('tr.metro')); await menuSettle(); expect(await S(() => mn.item('tr.metro').checked) === !m0, 'Métronome');
    await S(() => { window.kh.engine.seek(32); mn.pick('tr.start'); }); expect(await S(() => window.kh.engine.currentStep()) < 0.5, 'retour au début');
  } finally { await dropMenu(); }
});
test('MN06', 'Barre de menus (V33)', 'Piste : nouvelles pistes, Muet et Solo cochés sur la piste choisie, Grouper, Dupliquer et Supprimer ; grisés sans piste choisie', async () => {
  await fakeMenu();
  try {
    const n0 = await S(() => window.kh.S.project.tracks.length);
    await S(() => { mn.pick('track.synth'); mn.pick('track.audio'); mn.pick('track.drums'); });
    const types = await S(() => window.kh.S.project.tracks.slice(-3).map(t => t.type).join());
    expect(types === 'synth,audio,drums', 'nouvelles pistes : ' + types);
    await S(() => mn.pick('track.mute')); await menuSettle();
    expect(await S(() => window.kh.S.project.tracks.at(-1).mute && mn.item('track.mute').checked), 'Muet coché');
    await S(() => mn.pick('track.solo')); await menuSettle(); expect(await S(() => mn.item('track.solo').checked), 'Solo coché');
    await S(() => mn.pick('track.duplicate')); expect(await S(() => window.kh.S.project.tracks.length) === n0 + 4, 'dupliquée');
    await S(() => mn.pick('track.delete')); expect(await S(() => window.kh.S.project.tracks.length) === n0 + 3, 'supprimée');
    const b0 = await S(() => window.kh.S.project.buses.length);
    await S(() => { const k = window.kh; k.S.selTrack = k.S.project.tracks[0].id; mn.pick('track.group'); });
    expect(await S(() => window.kh.S.project.buses.length) === b0 + 1 && await S(() => !!window.kh.S.project.tracks[0].out), 'groupe créé');
    await S(() => { window.kh.S.selTrack = ''; window.kh.emit(); }); await menuSettle();
    expect(await S(() => !mn.item('track.mute').enabled && !mn.item('track.group').enabled && !mn.item('track.freeze').enabled), 'grisés sans piste');
  } finally { await dropMenu(); }
});
test('MN07', 'Barre de menus (V33)', 'Présentation, Outils, Aide : onglets Éditeur, Mixeur, Live (coché), zoom, Boucles, Musiciens, Connexions, Raccourcis clavier ; Réglages ouvre le menu ⚙', async () => {
  await fakeMenu();
  try {
    await S(() => mn.pick('view.mixer')); await menuSettle();
    expect(await S(() => window.kh.S.tab === 'mixer' && mn.item('view.mixer').checked && !mn.item('view.editor').checked), 'Mixeur');
    await S(() => mn.pick('view.live')); expect(await S(() => window.kh.S.tab) === 'live', 'Live');
    await S(() => mn.pick('view.editor'));
    const px = await S(() => window.kh.S.px); await S(() => mn.pick('view.zoomIn')); expect(await S(() => window.kh.S.px) > px, 'zoom avant');
    for (const [id, sel] of [['tools.loops', '#loops[open]'], ['tools.band', '#band[open]'], ['tools.connections', '#conn[open]'], ['help.shortcuts', '#help[open]'], ['tools.audio', '#audio[open]']]) {
      await page.evaluate(id => mn.pick(id), id); await page.waitForSelector(sel, { timeout: 4000 }); await page.keyboard.press('Escape'); await page.waitForSelector(sel, { state: 'detached', timeout: 4000 });
    }
    await S(() => mn.pick('app.settings')); await page.waitForSelector('#mSettings[open]');
    expect(await page.evaluate(() => !!document.activeElement.closest('#mSettings')), 'focus dans les réglages');
    await page.keyboard.press('Escape');
  } finally { await dropMenu(); }
});
test('MN08', 'Barre de menus (V33)', 'Raccourci joué une seule fois : ⌘Z géré par la page puis relayé par le menu n’annule qu’un pas ; commande inconnue refusée sans effet', async () => {
  await fakeMenu();
  try {
    await S(() => { const k = window.kh; k.S.project.bpm = 101; k.commit(); k.S.project.bpm = 102; k.commit(); });
    await page.keyboard.press('Control+z'); await S(() => mn.pick('edit.undo', true));
    expect(await S(() => window.kh.S.project.bpm) === 101, 'un seul pas annulé : ' + await S(() => window.kh.S.project.bpm));
    await sleep(300); await S(() => mn.pick('edit.undo', true));
    expect(await S(() => window.kh.S.project.bpm) !== 101, 'un ⌘Z suivant, venu du menu seul, annule bien');
    const before = await S(() => JSON.stringify(window.kh.S.project));
    expect(await S(() => window.kh.v33.run('track.format') === false && window.kh.v33.run('recent.x') === false), 'inconnue acceptée');
    expect(await S(() => JSON.stringify(window.kh.S.project)) === before, 'effet d’une commande inconnue');
  } finally { await dropMenu(); }
});
test('MN09', 'Barre de menus (V33)', 'Dans le navigateur (sans version bureau) : rien n’est envoyé, la page garde ses boutons ; la description reste complète pour la version bureau', async () => {
  const r = await S(() => { window.kh.v33.push(); const s = window.kh.v33.spec(); return { bridge: 'khMenu' in window, menus: s.menus.length, top: !!document.getElementById('bSave') }; });
  expect(!r.bridge && r.menus >= 8 && r.top, JSON.stringify(r));
});

// ============ V38 : musique de jeu — boucle parfaite, OGG, un fichier par section, bruitages, instruments africains ============
/** Fichiers d'une archive ZIP (nom, contenu en base64), lus par Python comme le ferait un moteur de jeu. */
const zipFiles = f => JSON.parse(require('child_process').execFileSync('python3', ['-c', 'import zipfile,json,sys,base64\nz=zipfile.ZipFile(sys.argv[1])\nprint(json.dumps({"bad":z.testzip(),"files":[[i.filename,base64.b64encode(z.read(i)).decode()] for i in z.infolist()]}))', f], { maxBuffer: 1 << 28 }).toString());
/** Décode un fichier audio (base64) dans la page : longueur, crête, niveau RMS et volume perçu (LUFS). */
const decodeIn = b64 => page.evaluate(async b64 => {
  const u = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), b = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(u.buffer);
  let pk = 0, e = 0; const d = b.getChannelData(0); for (const v of d) { pk = Math.max(pk, Math.abs(v)); e += v * v; }
  return { len: b.length, rate: b.sampleRate, ch: b.numberOfChannels, pk, rms: Math.sqrt(e / d.length), lufs: window.kh.lufs(b) };
}, b64);
test('GM01', 'Musique de jeu (V38)', 'Boucle pour jeu vidéo : le fichier dure exactement la boucle, la fin du son (réverb, notes qui sonnent encore) est reportée sur son début, nom en « _loop »', async () => {
  await S(() => { const p = window.kh.S.project; p.loopStart = 1; p.loopLen = 2; window.kh.commit(); });
  await menu('bExpOpts'); await page.check('[data-range=loop]'); await page.check('[data-role=expgame]');
  expect((await proj()).exp.game === true, 'réglage non gardé dans le projet');
  expect(await page.isDisabled('[data-role=exptail]'), 'la case « queue de son » doit être inactive pour une boucle de jeu');
  expect(/boucle pour jeu/.test(await page.textContent('#expSum')), 'résumé : ' + await page.textContent('#expSum'));
  const { buf, name } = await expDownload(() => page.click('#bExpGo'), 'game.wav');
  const w = wavInfos(buf)[0], want = await S(() => { const k = window.kh, p = k.S.project; return Math.round((k.timeOf(p, 48) - k.timeOf(p, 16)) * 44100); });
  near(w.frames, want, 0, 'longueur exacte de la boucle (échantillons)'); expect(/_m2-3_loop\.wav$/.test(name), 'nom : ' + name);
  // Repli vérifié échantillon par échantillon : boucle = extrait sans queue + ce qui sonne après sa fin, ramené au début.
  const r = await S(async () => {
    // Son pur à longue relâche (la réverb tire son impulsion au hasard : deux rendus ne seraient pas identiques à l'échantillon près).
    const k = window.kh, p = k.demoProject(); p.target = 0; p.bpm = 120; p.tracks = [p.tracks[1]]; const tr = p.tracks[0]; eval(window.__PURE); tr.synth.r = 1.5; tr.rev = 0; tr.dly = 0; tr.inserts = [];
    tr.clips = [{ id: 'c', name: 'c', start: 0, len: 64, offset: 0, patLen: 64, notes: [{ p: 57, s: 16, l: 8, v: 0.8 }, { p: 64, s: 40, l: 8, v: 0.8 }] }];
    const L = (await k.renderOffline(p, false, { from: 16, to: 48, loop: true })).getChannelData(0), D = (await k.renderOffline(p, false, { from: 16, to: 48, tail: false })).getChannelData(0), F = (await k.renderOffline(p, false, { from: 16, to: 48 })).getChannelData(0);
    const n = L.length; let fold = 0, plain = 0, tail = 0;
    for (let i = 0; i < n; i++) { const t = n + i < F.length ? F[n + i] : 0; tail = Math.max(tail, Math.abs(t)); fold = Math.max(fold, Math.abs(L[i] - D[i] - t)); plain = Math.max(plain, Math.abs(L[i] - D[i])); }
    // Raccord : le saut entre le dernier et le premier échantillon, comparé aux écarts habituels d'un échantillon au suivant près de la fin.
    const dif = []; for (let i = n - 2000; i < n; i++) dif.push(Math.abs(L[i] - L[i - 1])); dif.sort((a, b) => a - b);
    return { n, dn: D.length, fold, plain, tail, seam: Math.abs(L[0] - L[n - 1]) / (dif[Math.floor(dif.length * 0.99)] || 1e-9) };
  });
  near(r.n, r.dn, 0, 'même longueur que l’extrait sans queue');
  expect(r.tail > 0.01, 'la dernière note doit sonner après la fin de la boucle : ' + r.tail);
  expect(r.fold < 1e-5 && r.plain > r.tail * 0.5, `queue mal reportée sur le début : écart ${r.fold.toFixed(4)}, sans repli ${r.plain.toFixed(4)}`);
  expect(r.seam < 3, 'clic au raccord de la boucle : ' + r.seam.toFixed(2));
});
test('GM02', 'Musique de jeu (V38)', 'Exporter en OGG (menu et options) : fichier Ogg Vorbis valide, relu à l’échantillon près à la durée du WAV, même volume, sans saturer', async () => {
  await S(() => { const p = window.kh.S.project; Object.assign(p.exp, { range: 'bars', from: 1, to: 2, tail: false }); window.kh.commit(); });
  const og = await expDownload(() => menu('bOgg'), 'x.ogg');
  expect(og.buf.toString('latin1', 0, 4) === 'OggS' && og.buf.includes('vorbis'), 'en-tête Ogg Vorbis absent'); expect(/_m1-2\.ogg$/.test(og.name), 'nom : ' + og.name);
  const wv = await expDownload(() => page.click('#bExport'), 'x.wav'); expect(/_m1-2\.wav$/.test(wv.name), 'le bouton Exporter reste en WAV : ' + wv.name);
  const a = await decodeIn(og.buf.toString('base64')), b = await decodeIn(wv.buf.toString('base64'));
  near(a.len, b.len, 0, 'longueur décodée (échantillons) : un OGG sans silence ajouté, qui boucle juste');
  // L'OGG est ramené sous 0,89 de crête une fois relu (les décodeurs des jeux débordent sinon) : au plus 1,6 dB sous le WAV, jamais au-dessus.
  const dB = 20 * Math.log10(a.rms / b.rms); expect(dB > -1.6 && dB < 0.3, 'volume OGG / WAV : ' + dB.toFixed(2) + ' dB'); expect(a.pk <= 0.9 && a.ch === 2, `crête ${a.pk.toFixed(3)}, canaux ${a.ch}`);
  expect(og.buf.length < wv.buf.length / 4, `OGG pas plus léger : ${og.buf.length} contre ${wv.buf.length}`);
  await menu('bExpOpts'); await page.selectOption('[data-role=expfmt]', 'ogg');
  expect((await proj()).exp.fmt === 'ogg' && await page.isDisabled('[data-role=expbits]'), 'OGG : la profondeur en bits doit être inactive');
  expect(/Ogg Vorbis/.test(await page.textContent('#expSum')), 'résumé : ' + await page.textContent('#expSum'));
  const go = await expDownload(() => page.click('#bExpGo'), 'y.ogg'); expect(/\.ogg$/.test(go.name) && go.buf.toString('latin1', 0, 4) === 'OggS', 'Exporter depuis les options : ' + go.name);
});
test('GM03', 'Musique de jeu (V38)', 'Un fichier par section entre repères : une archive, chaque fichier nommé d’après son repère, de la durée de sa section, au volume visé ; en boucles de jeu ; sans repère, un message clair', async () => {
  await S(() => { const k = window.kh, p = k.S.project; p.markers = [{ s: 32, name: 'Combat' }, { s: 0, name: 'Écran titre' }, { s: 48, name: 'Fin' }]; p.target = -16; p.exp.tail = true; k.commit(); });
  const secs = await S(() => { const k = window.kh, p = k.S.project; return k.v38.markerSections(p).map(s => ({ ...s, d: k.timeOf(p, s.to) - k.timeOf(p, s.from) })); });
  expect(secs.length === 3 && secs[0].name === 'Écran titre' && secs[0].to === 32, 'sections : ' + JSON.stringify(secs));
  await menu('bExpOpts'); await page.check('[data-range=marks]');
  expect(/3 sections entre repères/.test(await page.textContent('#expSum')), 'résumé : ' + await page.textContent('#expSum'));
  let { buf, name } = await expDownload(() => page.click('#bExpGo'), 'sec.zip');
  expect(name === 'Demo_sections.zip', 'nom de l’archive : ' + name);
  let z = zipFiles(path.join(TMP, 'sec.zip')); expect(z.bad === null, 'archive corrompue');
  expect(z.files.map(f => f[0]).join() === '01_Ecran_titre.wav,02_Combat.wav,03_Fin.wav', 'fichiers : ' + z.files.map(f => f[0]));
  for (const [i, [fn, b64]] of z.files.entries()) {
    const w = wavInfos(Buffer.from(b64, 'base64'))[0]; near(w.dur, secs[i].d + 2.5, 2 / 44100, fn + ' : durée (section + queue)');
    const d = await decodeIn(b64); near(d.lufs, -16, 1, fn + ' : volume perçu (LUFS)'); expect(d.pk <= 0.97, fn + ' : saturation');
  }
  await menu('bExpOpts'); await page.check('[data-role=expgame]');
  ({ buf, name } = await expDownload(() => page.click('#bExpGo'), 'secloop.zip'));
  expect(name === 'Demo_loop_sections.zip', 'nom : ' + name); z = zipFiles(path.join(TMP, 'secloop.zip'));
  for (const [i, [fn, b64]] of z.files.entries()) near(wavInfos(Buffer.from(b64, 'base64'))[0].frames, Math.round(secs[i].d * 44100), 0, fn + ' : boucle à la durée exacte');
  await S(() => { window.kh.S.project.markers = []; window.kh.commit(); });
  const got = page.waitForEvent('download', { timeout: 2500 }).catch(() => null);
  await menu('bExpOpts'); await page.click('#bExpGo');
  expect(/Pas de repère/.test(await page.textContent('#toast')), 'message : ' + await page.textContent('#toast')); expect(!(await got), 'aucun fichier sans repère');
});
test('GM04', 'Musique de jeu (V38)', 'Options d’export du jeu traduites (anglais, espagnol), réglables au clavier ; le niveau d’export se choisit dans la même fenêtre', async () => {
  for (const [l, words] of [['en', ['Video game loop', 'Ogg Vorbis (video games)', 'between markers']], ['es', ['Bucle para videojuego', 'Ogg Vorbis (videojuegos)', 'entre marcadores']]]) {
    await page.evaluate(l => window.kh.setLang(l), l); await menu('bExpOpts');
    const txt = await page.textContent('#expopts'); for (const w of words) expect(txt.includes(w), `${l} : « ${w} » absent`);
    expect(!/Boucle pour jeu|chaque section/i.test(txt), l + ' : texte resté en français');
    await page.keyboard.press('Escape');
  }
  await page.evaluate(() => window.kh.setLang('fr')); await menu('bExpOpts');
  await page.focus('[data-role=expgame]'); await page.keyboard.press('Space'); expect((await proj()).exp.game === true, 'case cochée au clavier');
  await page.selectOption('[data-role=explevel]', '-14'); near((await proj()).target, -14, 0, 'niveau d’export');
  // Échap sur une liste ouverte ne referme que la liste : on revient sur une case avant de fermer la fenêtre.
  await page.focus('[data-role=expgame]'); await page.keyboard.press('Escape'); expect(!(await page.$eval('#expopts', d => d.open)), 'Échap referme la fenêtre');
  await sleep(300); await page.keyboard.press('Control+z'); await sleep(150); near(await S(() => window.kh.S.project.target), 0, 0, 'annuler ramène le niveau');
});

test('GM05', 'Musique de jeu (V38)', 'Boucle d’une section : elle ne commence pas par la fin de la section d’avant (ni note tenue, ni réverb) ; le raccord fin → début ne claque pas', async () => {
  const r = await S(async () => {
    const k = window.kh, p = k.demoProject(); p.target = 0; p.bpm = 120; p.tracks = [p.tracks[1]]; const tr = p.tracks[0]; eval(window.__PURE); tr.synth.r = 1.2; tr.rev = 0.5; tr.dly = 0; tr.inserts = [];
    // Section A (pas 0 à 32) : un la 220 tenu jusqu'au pas 40, au-delà du repère ; section B (32 à 64) : un la 440.
    tr.clips = [{ id: 'c', name: 'c', start: 0, len: 64, offset: 0, patLen: 64, notes: [{ p: 57, s: 0, l: 40, v: 0.8 }, { p: 69, s: 34, l: 26, v: 0.8 }] }];
    p.markers = [{ s: 0, name: 'A' }, { s: 32, name: 'B' }];
    const sec = k.v38.markerSections(p)[1], L = (await k.renderOffline(p, false, { from: sec.from, to: sec.to, loop: true })).getChannelData(0);
    const cut = (await k.renderOffline(p, false, { from: sec.from, to: sec.to, tail: false })).getChannelData(0);
    const amp = (x, f, a, z) => { const sr = 44100, i0 = Math.floor(a * sr), n = Math.floor((z - a) * sr); let re = 0, im = 0; for (let i = 0; i < n; i++) { const w = 2 * Math.PI * f * i / sr; re += x[i0 + i] * Math.cos(w); im += x[i0 + i] * Math.sin(w); } return 2 * Math.hypot(re, im) / n; };
    const n = L.length, dif = []; for (let i = n - 2000; i < n; i++) dif.push(Math.abs(L[i] - L[i - 1])); dif.sort((a, b) => a - b);
    return { a220: amp(L, 220, 0, 0.2), cut220: amp(cut, 220, 0, 0.2), a440end: amp(L, 440, 3.2, 3.6), n, want: Math.round((k.timeOf(p, 64) - k.timeOf(p, 32)) * 44100), seam: Math.abs(L[0] - L[n - 1]) / (dif[Math.floor(dif.length * 0.99)] || 1e-9) };
  });
  near(r.n, r.want, 0, 'longueur exacte de la section');
  expect(r.cut220 > 0.05, 'le la 220 de la section A doit déborder sur B dans le morceau : ' + r.cut220.toFixed(4));
  expect(r.a220 < r.cut220 * 0.01, `la boucle de B commence par la fin de A : ${r.a220.toFixed(5)} (morceau : ${r.cut220.toFixed(4)})`);
  expect(r.a440end > 0.05, 'B doit sonner dans sa boucle');
  expect(r.seam < 3, 'claquement au raccord : ' + r.seam.toFixed(2));
});
// ---- Bruitages : source de bruit ----
test('NZ01', 'Bruitages (V38)', 'Trois couleurs de bruit : blanc plat, rose −3 dB par octave, brun −6 dB par octave ; tirage fixe, crête maîtrisée', async () => {
  const r = await S(() => {
    const k = window.kh, n = 1 << 17, F = [172, 689, 2756], out = {};
    for (const c of ['white', 'pink', 'brown']) {
      const d = k.v38.noiseData(c, n, 7), N = 1024, pw = F.map(() => 0);
      for (let o = 0; o + N <= n; o += N) F.forEach((f, j) => { let re = 0, im = 0; for (let i = 0; i < N; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N), a = 2 * Math.PI * f * i / 44100; re += d[o + i] * w * Math.cos(a); im += d[o + i] * w * Math.sin(a); } pw[j] += re * re + im * im; });
      let pk = 0; for (const v of d) pk = Math.max(pk, Math.abs(v));
      out[c] = { slope: [10 * Math.log10(pw[1] / pw[0]) / 2, 10 * Math.log10(pw[2] / pw[1]) / 2], pk };
    }
    const a = k.v38.noiseData('pink', 5000, 7), b = k.v38.noiseData('pink', 5000, 7), c = k.v38.noiseData('pink', 5000, 8);
    out.same = a.every((v, i) => v === b[i]); out.other = c.some((v, i) => v !== a[i]); return out;
  });
  for (const [c, want, tol] of [['white', 0, 1.2], ['pink', -3, 1.2], ['brown', -6, 1.5]]) for (const s of r[c].slope) near(s, want, tol, `${c} : pente en dB par octave`);
  for (const c of ['white', 'pink', 'brown']) near(r[c].pk, 0.9, 0.001, c + ' : crête');
  expect(r.same && r.other, 'le même tirage doit redonner le même bruit, un autre tirage un autre bruit');
});
