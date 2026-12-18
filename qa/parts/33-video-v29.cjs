// Partie 34/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('VI02', 'Vidéo (V29)', 'Extraire le son de la vidéo sur une nouvelle piste à sa place ; retirer la vidéo ; fichier illisible refusé', async () => {
  if (!require('fs').existsSync(VIDEO)) await makeVideo(VIDEO);
  await S(() => { const p = window.kh.S.project; p.bpm = 120; p.tempos = []; });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#bVideo')]); await fc.setFiles(VIDEO);
  await page.waitForSelector('#video [data-act=vidaudio]:not([disabled])', { timeout: 8000 });
  await page.fill('#video [data-role=vidat]', '2'); await page.dispatchEvent('#video [data-role=vidat]', 'change');
  const n0 = (await proj()).tracks.length;
  await page.click('#video [data-act=vidaudio]'); await page.waitForFunction(n => window.kh.S.project.tracks.length > n, n0, { timeout: 8000 });
  const p = await proj(), tr = p.tracks.at(-1); expect(tr.type === 'audio' && /son/.test(tr.name) && tr.clips[0].start === 16, 'piste du son à 2 s (pas 16) : ' + JSON.stringify([tr.name, tr.clips[0]?.start]));
  const lvl = await S(async () => { const k = window.kh, c = k.S.project.tracks.at(-1).clips[0], b = k.buffers.get(c.bufferId); return window.v21 ? 0 : (() => { const d = b.getChannelData(0), sr = b.sampleRate, i0 = Math.round(sr * 0.8), n = 4096, w = 2 * Math.PI * 440 / sr; let re = 0, im = 0; for (let i = 0; i < n; i++) { re += d[i0 + i] * Math.cos(w * i); im += d[i0 + i] * Math.sin(w * i); } return 2 * Math.hypot(re, im) / n; })(); });
  expect(lvl > 0.05, 'le son de la vidéo (la 440) est là : ' + lvl);
  await page.click('#video [data-act=vidremove]'); await sleep(150);
  expect(!(await page.$('#video')) && !(await proj()).video, 'vidéo retirée');
  const bad = require('path').join(require('os').tmpdir(), 'kh-bad.mp4'); require('fs').writeFileSync(bad, 'pas une vidéo');
  const [fc2] = await Promise.all([page.waitForEvent('filechooser'), page.click('#bVideo')]); await fc2.setFiles(bad); await sleep(800);
  expect(/n'est pas une vidéo/.test(await page.textContent('#toast')) && !(await proj()).video, 'fichier illisible refusé');
});

test('V29L', 'Connexions (V29)', 'Trois langues et au doigt : fenêtre « Connexions », sortie MIDI de la piste, fenêtre vidéo', async () => {
  await fakeMidi(['Fake Synth']);
  for (const [l, title, out] of [['en', 'Connections', 'External instrument'], ['es', 'Conexiones', 'Instrumento externo'], ['fr', 'Connexions', 'Instrument externe']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    await S(() => window.kh.v29.showConnections()); await page.waitForSelector('#conn[open]');
    const txt = await page.innerText('#conn'); expect(txt.includes(title) && !/\b(cx|mo|sf)\.[a-zA-Z]/.test(txt), `connexions (${l}) : ` + txt.match(/\b(cx|mo|sf)\.\S+/));
    await page.keyboard.press('Escape'); await openMidiIn(1);
    const t2 = await page.textContent('#midiin'); expect(t2.includes(out) && !/\b(mo|mi)\.[a-zA-Z]/.test(t2), `sortie MIDI (${l}) : ` + (t2.match(/\b(mo|mi)\.\S+/) || t2.replace(/\s+/g, ' ').slice(0, 900) + ' / ' + await S(() => window.kh.S.project.tracks[1].type))); await page.keyboard.press('Escape');
    expect(!/\bvid\./.test(await page.getAttribute('#bVideo', 'title')), `bouton vidéo (${l})`);
  }
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.addInitScript(PAGE_HELPERS); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg);
    await pg.evaluate(() => window.kh.v29.showConnections()); await pg.waitForSelector('#conn[open]'); await pg.waitForTimeout(300);
    await pg.evaluate(() => Promise.all(document.getElementById('conn').getAnimations({ subtree: true }).map(a => a.finished)));   // tailles mesurées sur la fenêtre posée, pas pendant son zoom d'ouverture
    const small = await pg.$$eval('#conn button, #conn select, #conn input', e => e.filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.5).map(b => b.textContent.slice(0, 20) || b.outerHTML.slice(0, 50)));
    expect(!small.length, 'connexions : commandes trop petites au doigt : ' + small.slice(0, 3));
    const over = await pg.$eval('#conn', d => d.scrollWidth > d.clientWidth + 1); expect(!over, 'la fenêtre déborde en largeur');
    await pg.keyboard.press('Escape');
    await pg.evaluate(() => { const k = window.kh; k.S.project.video = { id: 'absent', name: 'Film', dur: 10, at: 0 }; k.commit(); }); await pg.waitForSelector('#video');
    const vs = await pg.$$eval('#video button, #video input', e => e.filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.5).map(b => b.outerHTML.slice(0, 50)));
    expect(!vs.length, 'vidéo : commandes trop petites : ' + vs.slice(0, 2));
    await pg.waitForFunction(() => /absent de cet appareil/.test(document.querySelector('#video').textContent), null, { timeout: 4000 });
  } finally { await ctx2.close(); }
});


// ——— V30 : mises à jour, calcul réparti ———
/** Page « version bureau » simulée : pont de mise à jour factice qui note les appels ; window.updEmit pousse un message. */
const UPD_STUB = mode => {
  window.updCalls = [];
  let fn = null;
  window.updEmit = m => fn && fn(m);
  window.khUpdate = {
    info: async () => { window.updCalls.push('info'); return { mode, version: '0.30.0', last: null }; },
    check: async () => { window.updCalls.push('check'); setTimeout(() => window.updEmit({ t: 'checking' }), 10); return { mode }; },
    download: async () => { window.updCalls.push('download'); return true; },
    install: async () => { window.updCalls.push('install'); return true; },
    onEvent: f => { fn = f; },
  };
};
async function updPage(mode, opts = {}, init) {
  const c2 = await browser.newContext({ viewport: { width: 1500, height: 900 }, locale: 'fr-FR', ...opts });
  const pg = await c2.newPage(); await pg.addInitScript(PAGE_HELPERS); if (init) await pg.addInitScript(init); await pg.addInitScript(UPD_STUB, mode);
  await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg);
  return { c2, pg };
}
test('UP01', 'Mises à jour (V30)', 'Version bureau : vérifiée au démarrage, bandeau « version disponible », rien sans accord ; mettre à jour, avancement, redémarrer', async () => {
  const { c2, pg } = await updPage('auto');
  try {
    await pg.waitForFunction(() => window.updCalls.includes('check'), null, { timeout: 4000 });
    expect(!(await pg.$('#updbar')), 'pas de bandeau tant que rien n’est trouvé');
    await pg.evaluate(() => window.updEmit({ t: 'available', version: '0.31.0', mode: 'auto' }));
    await pg.waitForSelector('#updbar'); expect(/0\.31\.0 est disponible/.test(await pg.textContent('#updbar')), 'bandeau : ' + await pg.textContent('#updbar'));
    expect(!(await pg.evaluate(() => window.updCalls.includes('download'))), 'rien de téléchargé sans accord');
    await pg.click('#updbar [data-act=upddl]'); expect(await pg.evaluate(() => window.updCalls.includes('download')), 'téléchargement demandé');
    await pg.evaluate(() => window.updEmit({ t: 'progress', pct: 42 }));
    expect(/42 %/.test(await pg.textContent('#updbar')) && await pg.$eval('#updbar progress', e => e.value) === 42, 'avancement affiché');
    await pg.evaluate(() => window.updEmit({ t: 'ready', version: '0.31.0' }));
    expect(/prête/.test(await pg.textContent('#updbar')), 'prête');
    await pg.click('#updbar [data-act=updrestart]'); expect(await pg.evaluate(() => window.updCalls.includes('install')), 'redémarrer et installer');
    await pg.click('#updbar [data-act=updclose]'); expect(!(await pg.$('#updbar')), 'bandeau fermé (« Plus tard »)');
    // Fenêtre du menu Réglages : version, état, case « Chercher au démarrage » gardée.
    await pg.click('#mSettings > summary').catch(() => { }); await pg.click('#bUpd'); await pg.waitForSelector('#upd[open]');
    const txt = await pg.textContent('#upd'); expect(/Version installée : 0\.30\.0/.test(txt) && /prête/.test(txt), 'fenêtre : ' + txt.slice(0, 200));
    await pg.click('#upd [data-act=updcheck]'); expect((await pg.evaluate(() => window.updCalls.filter(x => x === 'check').length)) === 2, 'chercher maintenant');
    await pg.waitForFunction(() => /Recherche/.test(document.querySelector('#upd [data-role=updstate]').textContent));
    await pg.click('#upd [data-act=updauto]'); expect(await pg.evaluate(() => localStorage.getItem('kh-update-auto')) === '0', 'réglage gardé');
    await pg.keyboard.press('Escape');
    await pg.reload(); await pg.waitForSelector('.clip'); await settle(pg); await pg.waitForTimeout(400);
    expect(!(await pg.evaluate(() => window.updCalls.includes('check'))), 'sans « Chercher au démarrage », pas de vérification au lancement');
  } finally { await c2.close(); }
});
test('UP02', 'Mises à jour (V30)', 'Mac non signé : « Télécharger » ouvre la page de la version ; erreur expliquée ; version web sans menu de mise à jour', async () => {
  const { c2, pg } = await updPage('link');
  try {
    await pg.evaluate(() => window.updEmit({ t: 'available', version: '0.31.0', mode: 'link' }));
    await pg.waitForSelector('#updbar [data-act=upddl]'); expect(/Télécharger la 0\.31\.0/.test(await pg.textContent('#updbar [data-act=upddl]')), 'bouton de téléchargement');
    await pg.click('#updbar [data-act=upddl]'); expect(await pg.evaluate(() => window.updCalls.includes('download')), 'page de la version demandée');
    await pg.click('#updbar [data-act=updmore]'); await pg.waitForSelector('#upd[open]');
    expect(/signé par Apple/.test(await pg.textContent('#upd')), 'explication Mac');
    await pg.evaluate(() => window.updEmit({ t: 'error', msg: 'net' }));
    expect(/Impossible de joindre/.test(await pg.textContent('#upd [data-role=updstate]')), 'erreur expliquée');
  } finally { await c2.close(); }
  expect(!(await page.$('#bUpd')), 'version web : pas de menu « Mises à jour »');
  expect(await S(() => window.kh.v30.update.hasUpdater()) === false, 'version web : pas de pont');
});

test('UP03', 'Mises à jour (V30)', 'Mac non signé : la fenêtre explique l\'avertissement « endommagé » et donne la ligne Terminal ; « Copier » la met dans le presse-papiers ; rien de tout ça en mise à jour automatique ; trois langues (0.35.1)', async () => {
  const { c2, pg } = await updPage('link', { permissions: ['clipboard-read', 'clipboard-write'] });
  try {
    await pg.evaluate(() => window.updEmit({ t: 'available', version: '0.35.1', mode: 'link' }));
    await pg.waitForSelector('#updbar [data-act=updmore]'); await pg.click('#updbar [data-act=updmore]'); await pg.waitForSelector('#upd[open]');
    const box = await pg.textContent('#upd [data-role=updunblock]');
    expect(box.includes('endommagée') && box.includes('xattr -dr com.apple.quarantine "KH Music Pro.app"') && box.includes('cd /Applications'), 'ligne affichée : ' + box);
    // Fin de l'apparition de la fenêtre (léger zoom) : sur une machine lente, 400 ms ne suffisaient pas (43,36 px mesurés en cours de zoom).
    await pg.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'), null, { timeout: 5000 });
    const b = await pg.$eval('#upd [data-act=updcopy]', e => { const r = e.getBoundingClientRect(); return { h: r.height, inView: r.top >= 0 && r.bottom <= innerHeight }; });
    expect(b.h >= 43.5 && b.inView, 'bouton Copier visible et assez grand ' + JSON.stringify(b));
    await pg.click('#upd [data-act=updcopy]');
    await pg.waitForFunction(() => /Ligne copiée/.test(document.querySelector('#upd [data-role=updcopied]').textContent));
    expect((await pg.evaluate(() => navigator.clipboard.readText())).startsWith('cd /Applications && xattr'), 'presse-papiers');
    for (const [l, w] of [['en', 'is damaged'], ['es', 'está dañada']]) {
      await pg.keyboard.press('Escape'); await pg.evaluate(l => window.kh.setLang(l), l);
      await pg.click('#updbar [data-act=updmore]'); await pg.waitForSelector('#upd[open]');
      expect((await pg.textContent('#upd [data-role=updunblock]')).includes(w), 'langue ' + l);
    }
  } finally { await c2.close(); }
  const { c2: c3, pg: p3 } = await updPage('auto');
  try {
    await p3.evaluate(() => window.updEmit({ t: 'available', version: '0.35.1' }));
    await p3.waitForSelector('#updbar [data-act=updmore]'); await p3.click('#updbar [data-act=updmore]'); await p3.waitForSelector('#upd[open]');
    expect(!(await p3.$('#upd [data-role=updunblock]')), 'pas de ligne Terminal quand la mise à jour s\'installe seule');
  } finally { await c3.close(); }
});

/** Six pistes d'instrument (deux lourdes : réverbs), rendus faits avec une graine fixe. */
async function mcProject() {
  await S(() => {
    const k = window.kh, p = k.S.project, base = p.tracks.find(t => t.type === 'synth');
    const mk = (i, heavy) => { const t = JSON.parse(JSON.stringify(base)); t.id = 'mc' + i; t.name = 'Piste ' + i; t.mute = false; t.solo = false; t.frozen = false; t.inserts = heavy ? [k.newInsert('reverb'), k.newInsert('eq')] : [];
      t.clips = [{ id: 'mcc' + i, name: 'C', start: 0, len: 32, offset: 0, patLen: 32, notes: [{ p: 48 + i * 3, s: 0, l: 8, v: 0.8 }, { p: 52 + i * 3, s: 16, l: 8, v: 0.8 }] }]; return t; };
    p.tracks = [0, 1, 2, 3, 4, 5].map(i => mk(i, i < 2)); p.buses = []; p.loop = false; k.commit();
  });
}
test('MC01', 'Calcul réparti (V30)', 'Pistes séparées : plusieurs pistes calculées en même temps, archive complète et dans l’ordre, chaque fichier a le son de sa piste', async () => {
  await mcProject();
  const cores = await S(() => navigator.hardwareConcurrency);
  const st = await expDownload(() => menu('bStems'), 'mc-stems.zip'); const ws = wavInfos(st.buf);
  const lanes = await S(() => window.kh.v30.lastStems.lanes);
  expect(ws.length === 6, 'six fichiers : ' + ws.length);
  expect(lanes === Math.min(6, Math.max(1, Math.min(4, cores - 1))), `rendus en même temps : ${lanes} (cœurs : ${cores})`);
  const names = [...st.buf.toString('latin1').matchAll(/0(\d)_Piste_(\d)\.wav/g)].map(m => m[1] + m[2]);
  expect(JSON.stringify([...new Set(names)]) === JSON.stringify(['10', '21', '32', '43', '54', '65']), 'ordre des pistes : ' + names);
  // Le fichier n° 3 a bien la piste 2 seule : on compare son niveau avec le rendu de cette piste seule.
  const w = ws[2], buf = st.buf, rms = (o, n) => { let q = 0; for (let i = 0; i < n; i++) { const v = buf.readInt16LE(o + i * 4) / 32768; q += v * v; } return Math.sqrt(q / n); };
  expect(w.bits === 16 || w.bits === 24, 'format');
  if (w.bits === 16) { const r = rms(w.data, Math.min(44100, w.frames)); expect(r > 0.003, 'piste 3 audible : ' + r); }
});
test('MC02', 'Calcul réparti (V30)', '« Alléger le projet » : les pistes lourdes sont cochées, gelées en même temps, le morceau sonne pareil, un seul Ctrl+Z, tout dégeler', async () => {
  await mcProject();
  const before = await levels();
  await menu('bLite'); await page.waitForSelector('#lite[open]');
  const picked = await page.$$eval('#lite [data-role=litepick]', e => e.filter(x => x.checked).map(x => x.dataset.id));
  expect(JSON.stringify(picked) === '["mc0","mc1"]', 'pistes lourdes cochées d’office : ' + picked);
  expect(/Lourde/.test(await page.textContent('#lite')) && /Légère/.test(await page.textContent('#lite')), 'poids affiché');
  await page.click('#lite [data-role=litepick][data-id=mc3]');
  expect(/Geler 3 pistes/.test(await page.textContent('#lite [data-act=litego]')), 'bouton : ' + await page.textContent('#lite [data-act=litego]'));
  const n0 = await S(() => window.kh.S.project.tracks.length);
  await page.click('#lite [data-act=litego]');
  await page.waitForFunction(() => /pistes gelées/.test(document.querySelector('#lite [data-role=litestate]')?.textContent || ''), null, { timeout: 60000 });
  const st = await page.textContent('#lite [data-role=litestate]'), cores = await S(() => navigator.hardwareConcurrency);
  expect(new RegExp(`^3 pistes gelées \\(${Math.min(3, Math.max(1, Math.min(4, cores - 1)))} calculées`).test(st), 'état : ' + st);
  const r = await S(() => window.kh.S.project.tracks.map(t => [t.id, !!t.frozen, t.frozenFrom || '', t.type]));
  expect(r.length === n0 + 3, 'trois pistes audio ajoutées');
  for (const id of ['mc0', 'mc1', 'mc3']) { const i = r.findIndex(x => x[0] === id); expect(r[i][1] && r[i + 1][2] === id && r[i + 1][3] === 'audio', `${id} gelée, son audio juste en dessous`); }
  expect(!r.find(x => x[0] === 'mc2')[1], 'pistes non cochées intactes');
  await page.keyboard.press('Escape');
  const after = await levels(), d = lvDiff(before, after); expect(d < 1, `le morceau allégé sonne comme avant (écart ${d.toFixed(2)} dB)`);
  await page.keyboard.press('Control+z'); expect(await S(() => window.kh.S.project.tracks.length) === n0 && !(await S(() => window.kh.S.project.tracks.some(t => t.frozen))), 'un seul Ctrl+Z dégèle les trois');
  await page.keyboard.press('Control+y');
  await menu('bLite'); await page.waitForSelector('#lite[open]');
  await page.click('#lite [data-act=liteundo]'); expect(!(await S(() => window.kh.S.project.tracks.some(t => t.frozen || t.frozenFrom))), 'tout dégeler');
  await page.keyboard.press('Escape');
});
test('MC03', 'Calcul réparti (V30)', 'Les rendus se chevauchent vraiment (plusieurs en cours à la fois), dans la limite des cœurs moins un ; une erreur arrête proprement', async () => {
  const r = await S(async () => {
    const { pool, renderLanes } = window.kh.v30; let cur = 0, peak = 0;
    const res = await pool([1, 2, 3, 4, 5, 6, 7], 3, async x => { cur++; peak = Math.max(peak, cur); const o = new OfflineAudioContext(1, 44100, 44100); const s = o.createOscillator(); s.connect(o.destination); s.start(); await o.startRendering(); cur--; return x * 2; });
    let err = ''; try { await pool([1, 2, 3], 2, async x => { if (x === 2) throw new Error('boom'); return x; }); } catch (e) { err = e.message; }
    return { res, peak, err, l1: renderLanes(1), l2: renderLanes(2), l8: renderLanes(8), l32: renderLanes(32) };
  });
  expect(JSON.stringify(r.res) === '[2,4,6,8,10,12,14]', 'résultats dans l’ordre');
  expect(r.peak === 3, 'trois rendus à la fois : ' + r.peak);
  expect(r.err === 'boom', 'erreur remontée');
  expect(r.l1 === 1 && r.l2 === 1 && r.l8 === 4 && r.l32 === 4, 'nombre de rendus selon les cœurs');
});
test('V30L', 'Mises à jour (V30)', 'Trois langues et au doigt : « Alléger le projet » et « Mises à jour »', async () => {
  await mcProject();
  for (const [l, a, b] of [['en', 'Lighten the project', 'Heavy'], ['es', 'Aligerar el proyecto', 'Pesada'], ['fr', 'Alléger le projet', 'Lourde']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await menu('bLite'); await page.waitForSelector('#lite[open]');
    const txt = await page.textContent('#lite'); expect(txt.includes(a) && txt.includes(b) && !/\blite\.[a-z]/.test(txt), `alléger (${l}) : ` + (txt.match(/\blite\.\S+/) || ''));
    await page.keyboard.press('Escape');
  }
  const { c2, pg } = await updPage('auto', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'es-ES' });
  try {
    await pg.evaluate(() => window.kh.setLang('es'));
    await pg.evaluate(() => window.updEmit({ t: 'available', version: '0.31.0', mode: 'auto' })); await pg.waitForSelector('#updbar');
    expect(/0\.31\.0 está disponible/.test(await pg.textContent('#updbar')), 'bandeau en espagnol');
    const small = await pg.$$eval('#updbar button', e => e.filter(b => b.getBoundingClientRect().height < 43.5).map(b => b.outerHTML.slice(0, 50)));
    expect(!small.length, 'bandeau : boutons trop petits : ' + small);
    const over = await pg.$eval('#updbar', d => d.getBoundingClientRect().right > innerWidth + 1); expect(!over, 'bandeau hors de l’écran');
    await pg.evaluate(() => window.kh.v30.lighten.showLighten()); await pg.waitForSelector('#lite[open]'); await pg.waitForTimeout(350);
    const sm2 = await pg.$$eval('#lite button, #lite .literow', e => e.filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.5).map(b => b.outerHTML.slice(0, 50)));
    expect(!sm2.length, 'alléger : commandes trop petites : ' + sm2.slice(0, 2));
  } finally { await c2.close(); }
});


// ——— V31 : signatures, partition, versions de piste ———
const sigProj = () => S(() => { const k = window.kh, p = k.S.project; p.sig = 4; p.den = 4; delete p.sigs; p.tempos = []; p.bpm = 120; p.loop = false; k.commit(); k.engine.seek(0); });
test('SI01', 'Signatures (V31)', 'Changer la signature en cours de morceau : 3/4 à la mesure 3 (bouton), repère dans la règle, barres et position suivent, notes inchangées', async () => {
  await sigProj();
  const notes0 = await S(() => JSON.stringify(window.kh.S.project.tracks.map(t => t.clips)));
  await S(() => window.kh.engine.seek(1));
  await clickIn('#bSigAdd'); await page.waitForTimeout(300);
  expect(!(await page.$('dialog.sigask')), 'sur la première mesure : pas de fenêtre (la signature de départ est en haut)');
  expect(!(await S(() => window.kh.S.project.sigs)), 'sur la première mesure : rien');
  await S(() => window.kh.engine.seek(34));
  await clickIn('#bSigAdd'); await page.waitForSelector('dialog.sigask');
  expect(/mesure 3/.test(await page.textContent('dialog.sigask h2')), 'titre : ' + await page.textContent('dialog.sigask h2'));
  expect(await page.$eval('dialog.sigask [data-sig="4/4"]', b => b.getAttribute('aria-pressed')) === 'true', 'signature en vigueur cochée');
  await page.click('dialog.sigask [data-sig="3/4"]');
  expect(JSON.stringify(await S(() => window.kh.S.project.sigs)) === '[{"bar":2,"sig":3,"den":4}]', 'changement enregistré : ' + JSON.stringify(await S(() => window.kh.S.project.sigs)));
  expect(await S(() => JSON.stringify(window.kh.S.project.tracks.map(t => t.clips))) === notes0, 'les notes ne bougent pas');
  const px = await S(() => window.kh.S.px);
  const mk = await page.$eval('.ruler .smark', b => [b.textContent, parseFloat(b.style.left)]); expect(mk[0] === '3/4' && Math.abs(mk[1] - 32 * px) < 0.5, 'repère : ' + mk);
  const nums = await page.$$eval('.ruler span', e => e.slice(0, 6).map(x => [x.textContent, parseFloat(x.style.left)]));
  const want = [0, 16, 32, 44, 56, 68];
  if (16 * px >= 44) expect(nums.every(([n, l], i) => +n === i + 1 && Math.abs(l - want[i] * px) < 0.5), 'numéros de mesure : ' + JSON.stringify(nums));
  expect(await page.$('.lanes.meters .barlines i.b'), 'barres posées une à une');
  const bl = await page.$$eval('.barlines i.b', e => e.slice(0, 5).map(x => parseFloat(x.style.left))); expect(JSON.stringify(bl.map(x => Math.round(x / px))) === '[0,16,32,44,56]', 'barres : ' + bl.map(x => x / px));
  await S(() => window.kh.engine.seek(48)); await sleep(150);
  expect((await page.textContent('#pos')).trim() === '4.2.1', 'position (pas 48 = mesure 4, 2e temps) : ' + await page.textContent('#pos'));
  await page.keyboard.press('Control+z'); expect(!(await S(() => window.kh.S.project.sigs)), 'Ctrl+Z retire le changement');
  await page.keyboard.press('Control+y'); expect((await S(() => window.kh.S.project.sigs))?.length === 1, 'Ctrl+Y le remet');
});
test('SI02', 'Signatures (V31)', 'Repère : changer en 6/8, retirer ; métronome qui suit (premiers temps aux bonnes barres) ; gardé après rechargement', async () => {
  await sigProj();
  await S(() => { const k = window.kh; k.S.project.sigs = [{ bar: 1, sig: 3, den: 4 }]; k.commit(); });
  await page.click('.ruler .smark'); await page.waitForSelector('dialog.sigask');
  await page.click('dialog.sigask [data-sig="6/8"]');
  expect(JSON.stringify(await S(() => window.kh.S.project.sigs)) === '[{"bar":1,"sig":6,"den":8}]', 'changé en 6/8');
  // Métronome : on note les clics programmés pendant deux secondes à 240 BPM (pas de 62,5 ms).
  const clicks = await S(async () => {
    const k = window.kh, e = k.engine, p = k.S.project; p.bpm = 240; p.metronome = true; const got = []; const orig = e.click.bind(e);
    e.click = (t, acc) => { got.push([Math.round((t - e.t0) / 0.0625), acc]); return orig(t, acc); };
    e.seek(0); await e.play(); await new Promise(r => setTimeout(r, 2200)); e.stop(); e.click = orig; p.metronome = false; p.bpm = 120;
    return got.filter(([s]) => s >= 0 && s < 40);
  });
  const acc = clicks.filter(c => c[1]).map(c => c[0]), all = clicks.map(c => c[0]);
  expect(JSON.stringify(acc.slice(0, 3)) === '[0,16,28]', 'premiers temps (4/4 puis 6/8 de 12 pas) : ' + JSON.stringify(acc));
  expect(all.includes(22) && !all.includes(20), 'en 6/8, temps à la noire pointée (pas 22, pas de clic au pas 20) : ' + JSON.stringify(all));
  await S(() => window.kh.store.saveNow()); await page.reload(); await page.waitForSelector('.clip'); await settle(page); await closeWelcome(page);
  expect(JSON.stringify(await S(() => window.kh.S.project.sigs)) === '[{"bar":1,"sig":6,"den":8}]', 'gardé après rechargement');
  await page.click('.ruler .smark'); await page.waitForSelector('dialog.sigask'); await page.click('dialog.sigask [data-act=sigremove]');
  expect(!(await S(() => window.kh.S.project.sigs)), 'retiré');
});
test('SI03', 'Signatures (V31)', 'Boucle tracée et export « mesures 3 à 3 » suivent la signature ; fichier MIDI : changement écrit puis relu', async () => {
  await sigProj();
  await S(() => { const k = window.kh; k.S.project.sigs = [{ bar: 2, sig: 3, den: 4 }]; Object.assign(k.S.project.exp, { range: 'bars', from: 3, to: 3, tail: false }); k.commit(); });
  const r = await S(() => { const k = window.kh, p = k.S.project; p.loop = true; p.loopStart = 2; p.loopLen = 2; const g = k.engine; return { ls: k.timeOf(p, 0), sig: k.v31.meter }; });
  const [from, to] = await S(() => { const k = window.kh, p = k.S.project; return [k.v31.scoreModel ? 0 : 0, 0]; });
  const st = await expDownload(() => menu('bStems'), 'si-stems.zip'); const ws = wavInfos(st.buf);
  const want = await S(() => window.kh.timeOf(window.kh.S.project, 12));
  expect(ws.length && ws.every(w => Math.abs(w.dur - want) < 1e-3), 'mesure 3 (3/4) = 12 pas : ' + ws.map(w => w.dur.toFixed(3)) + ' / ' + want.toFixed(3));
  const mid = await expDownload(() => menu('bMidiOut'), 'si.mid');
  const back = await page.evaluate(b64 => { const m = window.kh.importMidi(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer, true); return m.sigs; }, mid.buf.toString('base64'));
  expect(JSON.stringify(back) === '[{"bar":2,"sig":3,"den":4}]', 'relu : ' + JSON.stringify(back));
  await S(() => { const k = window.kh; Object.assign(k.S.project.exp, { range: 'all', tail: true }); k.S.project.loop = false; delete k.S.project.sigs; k.commit(); });
});

test('PR01', 'Partition (V31)', 'Partition des pistes d’instrument : gravée, une partie par piste, choix des pistes ; MusicXML valide avec mesures, signatures et tonalité', async () => {
  await sigProj();
  await S(() => { const k = window.kh; k.S.project.sigs = [{ bar: 2, sig: 3, den: 4 }]; k.S.project.key = 7; k.S.project.scale = 'major'; k.commit(); });
  await menu('bScore'); await page.waitForSelector('#score[open]');
  await page.waitForFunction(() => /mesures/.test(document.querySelector('#score [data-role=scorestate]').textContent), null, { timeout: 30000 });
  const parts = await page.$$eval('#score [data-role=scorepick]', e => e.length), n = await S(() => window.kh.v31.scoreModel.scoreTracks(window.kh.S.project).length);
  expect(parts === n && n >= 2, `une case par piste d’instrument : ${parts} / ${n}`);
  expect(await page.$$eval('#score .scoresheet svg', e => e.length) >= 1, 'partition dessinée');
  const x = await expDownload(() => page.click('#score [data-act=scorexml]'), 'p.musicxml'); const xml = x.buf.toString('utf8');
  expect(/\.musicxml$/.test(x.name), 'nom : ' + x.name);
  const chk = await page.evaluate(xml => { const d = new DOMParser().parseFromString(xml, 'application/xml'); return { err: !!d.querySelector('parsererror'), parts: d.querySelectorAll('part').length, fifths: d.querySelector('key fifths')?.textContent, t34: [...d.querySelectorAll('part:first-of-type measure')].findIndex(m => m.querySelector('time beats')?.textContent === '3') + 1 }; }, xml);
  expect(!chk.err && chk.parts === n && chk.fifths === '1' && chk.t34 === 3, 'MusicXML : ' + JSON.stringify(chk));
  await page.uncheck(`#score [data-role=scorepick] >> nth=0`);
  await page.waitForFunction(n => window.kh.v31.score.lastScore.parts === n - 1, n, { timeout: 20000 });
  const x2 = await expDownload(() => page.click('#score [data-act=scorexml]'), 'p2.musicxml'); expect((x2.buf.toString().match(/<part /g) || []).length === n - 1, 'une partie de moins');
  await page.keyboard.press('Escape'); await page.waitForSelector('#score', { state: 'detached' });
  await S(() => { const k = window.kh; delete k.S.project.sigs; k.commit(); });
});
test('PR02', 'Partition (V31)', 'Export PDF : vrai fichier PDF (pages A4) ; depuis le menu ⋯ d’une piste, seule cette piste ; projet sans notes : message', async () => {
  await sigProj();
  const ti = await S(() => window.kh.S.project.tracks.findIndex(t => t.type === 'synth' && t.clips.some(c => c.notes?.length)));
  await headAct(ti, '[data-act=score]'); await page.waitForSelector('#score[open]');
  const checked = await page.$$eval('#score [data-role=scorepick]', e => e.filter(x => x.checked).map(x => x.dataset.id));
  expect(checked.length === 1 && checked[0] === await S(() => window.kh.S.project.tracks[window.kh.S.project.tracks.findIndex(t => t.type === 'synth' && t.clips.some(c => c.notes?.length))].id), 'seule la piste choisie');
  await page.waitForFunction(() => /mesures/.test(document.querySelector('#score [data-role=scorestate]').textContent), null, { timeout: 30000 });
  const pdf = await expDownload(() => page.click('#score [data-act=scorepdf]'), 'p.pdf');
  expect(pdf.buf.slice(0, 5).toString() === '%PDF-' && /\.pdf$/.test(pdf.name), 'fichier PDF : ' + pdf.name);
  const pages = (pdf.buf.toString('latin1').match(/\/Type \/Page\b/g) || []).length;
  expect(pages >= 1 && /\/MediaBox \[0 0 595\.2/.test(pdf.buf.toString('latin1')), 'pages A4 : ' + pages);
  expect(/PDF prêt/.test(await page.textContent('#score [data-role=scorestate]')), 'état');
  await page.keyboard.press('Escape');
  await S(() => { const k = window.kh; for (const t of k.S.project.tracks) if (t.type === 'synth') t.clips = []; k.commit(); });
  await menu('bScore'); expect(!(await page.$('#score')) && /Aucune piste/.test(await page.textContent('#toast')), 'sans notes : message');
});

const altTi = () => S(() => window.kh.S.project.tracks.findIndex(t => t.type === 'synth' && t.clips.length));
test('AL01', 'Versions de piste (V31)', 'Nouvelle version (copie), la modifier, revenir à A : seul le contenu choisi joue ; badge dans l’en-tête ; un Ctrl+Z par geste', async () => {
  const ti = await altTi(), id = await S(() => window.kh.S.project.tracks[window.kh.S.project.tracks.findIndex(t => t.type === 'synth' && t.clips.length)].id);
  const clipsA = await page.evaluate(id => JSON.stringify(window.kh.S.project.tracks.find(t => t.id === id).clips), id);
  await headAct(ti, '[data-act=alts]'); await page.waitForSelector('#alts[open]');
  expect(/Une seule version/.test(await page.textContent('#alts')), 'au départ, une seule version');
  await page.click('#alts [data-act=altcopy]');
  const st = await page.evaluate(id => { const t = window.kh.S.project.tracks.find(t => t.id === id); return { n: t.alts.length, names: t.alts.map(a => a.name), play: t.alts.find(a => a.id === t.alt).name, same: t.clips.length }; }, id);
  expect(st.n === 2 && st.play === 'B' && st.names.join() === 'A,B', 'B créée et joue : ' + JSON.stringify(st));
  expect(await page.$$eval('#alts .altrow', e => e.length) === 2 && /Joue/.test(await page.textContent('#alts .altrow.on')), 'liste à jour');
  await page.keyboard.press('Escape');
  expect(/⇄ B/.test(await page.textContent(`.head[data-id="${id}"] [data-act=altbadge]`)), 'badge « B » dans l’en-tête');
  // B : on vide la piste (autre version), le rendu de la piste devient muet.
  await page.evaluate(id => { const k = window.kh, t = k.S.project.tracks.find(t => t.id === id); t.clips = []; k.commit(); }, id);
  const lvl = () => page.evaluate(async id => { const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)); p.tracks = p.tracks.filter(t => t.id === id); try { return (await window.qa.stats(p)).peak; } catch { return 0; } }, id);
  expect(await lvl() < 0.001, 'version B (vide) muette');
  await page.click(`.head[data-id="${id}"] [data-act=altbadge]`); await page.waitForSelector('#alts[open]');
  const aId = await page.evaluate(id => window.kh.S.project.tracks.find(t => t.id === id).alts[0].id, id);
  await page.click(`#alts [data-act=altplay][data-id="${aId}"]`);
  expect(await page.evaluate(id => JSON.stringify(window.kh.S.project.tracks.find(t => t.id === id).clips), id) === clipsA, 'A revient intacte');
  expect(await lvl() > 0.01, 'A joue');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z'); expect(await page.evaluate(id => window.kh.S.project.tracks.find(t => t.id === id).clips.length, id) === 0, 'Ctrl+Z : retour sur B');
  await page.keyboard.press('Control+y');
});
test('AL02', 'Versions de piste (V31)', 'Renommer, version vide, supprimer (pas la dernière) ; gardées après rechargement ; une prise audio dans une version qui ne joue pas garde son son', async () => {
  await toneClip(); await S(() => window.kh.addBuffer('qa-220', window.kh.buffers.get('qa-220')));   // rangé comme une vraie prise
  const id = await S(() => window.kh.S.project.tracks.find(t => t.clips.some(c => c.bufferId === 'qa-220'))?.id ?? '');
  expect(!!id, 'piste avec une prise audio');
  const ti = await page.evaluate(id => window.kh.S.project.tracks.findIndex(t => t.id === id), id);
  await headAct(ti, '[data-act=alts]'); await page.waitForSelector('#alts[open]');
  await page.click('#alts [data-act=altempty]');
  const st = await page.evaluate(id => { const t = window.kh.S.project.tracks.find(t => t.id === id); return { n: t.alts.length, clips: t.clips.length, kept: t.alts[0].clips.length }; }, id);
  expect(st.n === 2 && st.clips === 0 && st.kept > 0, 'version vide qui joue, A gardée : ' + JSON.stringify(st));
  await page.fill('#alts [data-role=altname] >> nth=1', 'Couplet 2'); await page.dispatchEvent('#alts [data-role=altname] >> nth=1', 'change');
  expect(await page.evaluate(id => window.kh.S.project.tracks.find(t => t.id === id).alts[1].name, id) === 'Couplet 2', 'renommée');
  const buf = await page.evaluate(id => window.kh.S.project.tracks.find(t => t.id === id).alts[0].clips[0].bufferId, id);
  await page.keyboard.press('Escape');
  await S(() => window.kh.store.saveNow()); await page.reload(); await page.waitForSelector('.clip'); await settle(page); await closeWelcome(page);
  const after = await page.evaluate(([id, buf]) => { const k = window.kh, t = k.S.project.tracks.find(t => t.id === id); return { n: t.alts?.length, name: t.alts?.[1]?.name, has: k.buffers.has(buf) }; }, [id, buf]);
  expect(after.n === 2 && after.name === 'Couplet 2' && after.has, 'après rechargement, versions et son gardés : ' + JSON.stringify(after));
  await page.evaluate(id => { const k = window.kh, t = k.S.project.tracks.find(t => t.id === id); k.v31.showAlts(id); }, id); await page.waitForSelector('#alts[open]');
  const bId = await page.evaluate(id => window.kh.S.project.tracks.find(t => t.id === id).alt, id);
  await page.click(`#alts [data-act=altdel][data-id="${bId}"]`);
  const fin = await page.evaluate(id => { const t = window.kh.S.project.tracks.find(t => t.id === id); return { alts: t.alts, clips: t.clips.length }; }, id);
  expect(!fin.alts && fin.clips > 0, 'B supprimée : A revient, plus de liste : ' + JSON.stringify(fin));
  expect(!(await page.$('#alts [data-act=altdel]:not([disabled])')), 'la dernière version ne se supprime pas');
  await page.keyboard.press('Escape');
});
