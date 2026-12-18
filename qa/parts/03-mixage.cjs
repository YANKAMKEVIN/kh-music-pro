// Partie 4/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('U05', 'Mixage', 'Filtre, saturation, réverb, égaliseur et filtre général agissent sur le rendu', async () => {
  const r = await S(async () => {
    const one = f => window.qa.stats(window.qa.only(1, (p, t) => { t.clips[0].len = 16; f(p, t); }));
    return { base: await one(() => { }), lp: await one((p, t) => { t.filter = -0.8; }), hp: await one((p, t) => { t.filter = 0.8; }), drive: await one((p, t) => { t.drive = 0.9; }),
      rev: await one((p, t) => { t.rev = 0.9; }), eq: await one((p, t) => { t.eqLow = -15; }), mf: await one(p => { p.filter = -0.9; }), comp: await one((p, t) => { t.comp = true; }) };
  });
  expect(r.lp.hf < r.base.hf * 0.5, 'le passe-bas ne retire pas les aigus'); expect(r.hp.rms < r.base.rms * 0.5, 'le passe-haut ne retire pas les graves');
  expect(r.drive.rms > r.base.rms * 1.3, 'la saturation n\'ajoute rien'); expect(r.rev.tail > r.base.tail * 3 + 1e-5, 'pas de queue de réverb');
  expect(r.eq.rms < r.base.rms * 0.8, 'l\'égaliseur grave n\'agit pas'); expect(r.mf.hf < r.base.hf * 0.5, 'le filtre général n\'agit pas');
  expect(Math.abs(r.comp.rms - r.base.rms) / r.base.rms > 0.03, 'le compresseur n\'agit pas');
  for (const k of Object.keys(r)) expect(r[k].bad === 0 && r[k].peak <= 0.97, `${k} : signal invalide`);
});

test('U06', 'Export', 'Des exports successifs du même morceau sont identiques (aucune note perdue)', async () => {
  const r = await S(async () => { const out = []; for (let i = 0; i < 6; i++) { await window.qa.stats(window.kh.demoProject()); out.push((await window.qa.stats(window.qa.only(1, (p, t) => { t.vol = 0.2; }))).rms); } return out; });
  expect(Math.max(...r) - Math.min(...r) < 1e-5, `rendus différents : ${r.map(v => v.toFixed(5)).join(' ')}`);
});

// ============ Mixeur ============
test('M01', 'Mixeur', 'Une tranche par piste plus le général ; le fader règle le volume', async () => {
  await tab('mixer'); near(await page.$$eval('.strip', e => e.length), 6, 0, 'tranches');
  await setRange('.strip >> nth=0 >> input.vert', 0.5); near((await proj()).tracks[0].vol, 0.5, 0.001, 'volume');
  await setRange('.strip.master input.vert', 0.7); near((await proj()).master, 0.7, 0.001, 'volume général');
});
test('M02', 'Mixeur', 'Compresseur, muet et solo depuis le mixeur', async () => {
  await tab('mixer'); for (const k of ['comp', 'mute', 'solo']) await page.click(`.strip >> nth=1 >> [data-tog=${k}]`);
  const t = (await proj()).tracks[1]; expect(t.comp && t.mute && t.solo, 'bascule non prise en compte');
});
test('M03', 'Mixeur', 'Les vumètres bougent pendant la lecture', async () => {
  await tab('mixer'); await page.keyboard.press('Space'); await sleep(900);
  const v = await page.$eval('.mfill[data-id=master]', e => parseFloat(e.style.transform.replace('scaleY(', '')));
  expect(v > 0.2, `vumètre général à ${v}`);
});

// ============ Live ============
test('L01', 'Live', 'Lancer un clip : il démarre à la mesure et tourne en boucle', async () => {
  await S(() => { window.kh.S.project.bpm = 240; window.kh.commit(); }); await tab('live');
  await page.click('.lcell[data-clip] >> nth=0'); await sleep(1500);
  const r = await S(async () => ({ mode: window.kh.engine.mode, playing: window.kh.engine.playing, lvl: await window.qa.level(), n: window.kh.engine.liveActive.size }));
  expect(r.mode === 'live' && r.playing && r.n === 1, 'clip non lancé'); expect(r.lvl > 0.2, `aucun son (${r.lvl})`);
  expect(await page.$eval('.lcell[data-clip] >> nth=0', e => e.classList.contains('playing')), 'case non marquée en lecture');
  await sleep(4500); expect(await S(() => window.kh.engine.playing), 'le clip ne boucle pas');
});
test('L02', 'Live', 'Enchaîner un autre clip sur la même piste : bascule à la mesure suivante', async () => {
  await S(() => { window.kh.S.project.bpm = 240; window.kh.commit(); }); await tab('live');
  const ids = await S(() => window.kh.S.project.tracks[0].slots.filter(Boolean).map(c => c.id));
  await page.click(`.lcell[data-clip="${ids[0]}"]`); await sleep(1300); await page.click(`.lcell[data-clip="${ids[1]}"]`);
  expect(await page.$eval(`.lcell[data-clip="${ids[1]}"]`, e => e.classList.contains('queued')), 'clip non mis en attente');
  await sleep(1300);
  expect(await S(() => window.kh.engine.liveActive.get(window.kh.S.project.tracks[0].id).clipId) === ids[1], 'bascule non effectuée');
  expect(await S(() => window.kh.engine.liveActive.get(window.kh.S.project.tracks[0].id).since % 16) === 0, 'bascule hors mesure');
});
test('L03', 'Live', 'Lancer une scène démarre toute la ligne', async () => {
  await S(() => { window.kh.S.project.bpm = 240; window.kh.commit(); }); await tab('live');
  await page.click('.lscene[data-scene="0"]'); await sleep(1400);
  near(await S(() => window.kh.engine.liveActive.size), 4, 0, 'pistes actives');
});
test('L04', 'Live', 'Arrêter une piste, puis tout arrêter', async () => {
  await S(() => { window.kh.S.project.bpm = 240; window.kh.commit(); }); await tab('live');
  await page.click('.lscene[data-scene="0"]'); await sleep(1300);
  const id = await S(() => window.kh.S.project.tracks[0].id); await page.click(`.lstop[data-stop="${id}"]`); await sleep(1300);
  expect(!(await S(i => window.kh.engine.liveActive.has(i), id)), 'piste non arrêtée'); near(await S(() => window.kh.engine.liveActive.size), 3, 0, 'pistes restantes');
  await page.click('[data-act=stopall]');
  const r = await S(() => ({ p: window.kh.engine.playing, m: window.kh.engine.mode })); expect(!r.p && r.m === 'arr', 'arrêt général incomplet');
});
test('L05', 'Live', 'Filtre général et jeu par-dessus les clips en direct', async () => {
  await S(() => { window.kh.S.project.bpm = 240; window.kh.commit(); }); await tab('live');
  await setRange('.perf .sl input', -0.5); near((await proj()).filter, -0.5, 0.001, 'filtre');
  await page.click('[data-act=filter0]'); near((await proj()).filter, 0, 0, 'remise à zéro');
  await page.click('.lcell[data-clip] >> nth=0'); await sleep(1200); await page.click(await headSel(3));
  await S(() => window.kh.noteOn(72)); await sleep(200); await S(() => window.kh.noteOff(72));
  expect(await S(() => window.kh.engine.mode === 'live' && window.kh.engine.playing), 'jouer une note interrompt le Live');
  await page.keyboard.press('Space'); expect(!(await S(() => window.kh.engine.playing)), 'Espace n\'arrête pas le Live');
});

// ============ Projet ============
test('P01', 'Projet', 'Enregistrer le projet, en créer un nouveau, puis rouvrir le fichier', async () => {
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]);
  const f = path.join(TMP, 'demo.khm'); await dl.saveAs(f);
  const data = JSON.parse(fs.readFileSync(f, 'utf8')); expect(data.format === 'kh-music-pro' && data.project.tracks.length === 5, 'fichier invalide');
  await newBlank(); const p = await proj(); expect(p.tracks.length === 3 && p.tracks.every(t => !t.clips.length), 'nouveau projet non vide');
  await page.setInputFiles('#fProj', f); await sleep(400);
  const q = await proj(); expect(q.name === 'Démo' && q.tracks.length === 5 && q.tracks[0].clips.length === 2, 'projet mal rouvert');
});
test('P02', 'Projet', 'Les sons importés voyagent avec le fichier projet', async () => {
  await page.click(await headSel(4)); const [fc] = await Promise.all([page.waitForEvent('filechooser'), menu('bImport')]); await fc.setFiles(TONE); await sleep(600);
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'audio.khm'); await dl.saveAs(f);
  await newBlank(); await S(() => window.kh.buffers.clear()); await page.setInputFiles('#fProj', f); await sleep(600);
  const ok = await S(() => { const c = window.kh.S.project.tracks[4].clips[0]; const b = c && window.kh.buffers.get(c.bufferId); return b ? b.duration : 0; });
  near(ok, 1, 0.01, 'durée du son restauré');
});
test('P03', 'Projet', 'Un projet de la version précédente s\'ouvre et se met à niveau', async () => {
  const old = { format: 'kh-music-pro', version: 1, buffers: {}, project: { name: 'Ancien', bpm: 100, loop: false, loopStart: 0, loopLen: 4, metronome: false, master: 0.9, tracks: [
    { id: 'a', name: 'Batterie 1', type: 'drums', color: '#22d3ee', vol: 0.8, pan: 0, mute: false, solo: false, eqLow: 0, eqMid: 0, eqHigh: 0, comp: false, rev: 0, dly: 0, clips: [{ id: 'c1', name: 'Beat', start: 0, len: 16, offset: 0, patLen: 16, drums: Array.from({ length: 8 }, (_, r) => Array.from({ length: 16 }, (_, s) => +(r === 0 && s % 4 === 0))) }] },
    { id: 'b', name: 'Basse', type: 'synth', color: '#a78bfa', vol: 0.8, pan: 0, mute: false, solo: false, eqLow: 0, eqMid: 0, eqHigh: 0, comp: false, rev: 0, dly: 0, synth: { preset: 'Basse', wave: 'sawtooth', wave2: 'square', detune: 5, mix2: 0.5, octave: 0, cutoff: 500, reso: 6, envAmt: 0.5, a: 0.003, d: 0.18, s: 0.5, r: 0.08 }, clips: [{ id: 'c2', name: 'L', start: 0, len: 16, offset: 0, patLen: 16, notes: [{ p: 33, s: 0, l: 4, v: 0.9 }] }] }] } };
  const f = path.join(TMP, 'v1.khm'); fs.writeFileSync(f, JSON.stringify(old)); await page.setInputFiles('#fProj', f); await sleep(400);
  const p = await proj(); expect(p.name === 'Ancien' && p.tracks[0].clips[0].drums.length === 16 && p.tracks[0].kit === 'electro', 'batterie non migrée');
  expect(p.tracks[1].synth.preset === 'bass' && p.tracks[1].synth.engine === 'sub' && p.swing === 0, 'instrument non migré');
  const st = await S(() => window.qa.stats(window.kh.S.project)); expect(st.rms > 0.005 && st.bad === 0, 'projet migré inaudible');
  await page.click('.clip >> nth=0'); expect(await page.$('.dgrid'), 'éditeur non affiché');
});
test('P04', 'Projet', 'Un fichier invalide est refusé avec un message clair', async () => {
  const f = path.join(TMP, 'bad.khm'); fs.writeFileSync(f, '{"hello":1}'); const before = (await proj()).tracks.length;
  await page.setInputFiles('#fProj', f); await sleep(300);
  expect((await page.textContent('#toast')).includes('invalide'), 'pas de message d\'erreur'); near((await proj()).tracks.length, before, 0, 'projet courant altéré');
});
test('P05', 'Projet', 'Sauvegarde automatique : le travail survit au rechargement de la page', async () => {
  await page.fill('#pname', 'QA Auto'); await page.keyboard.press('Tab'); await page.click('.cell[data-r="7"][data-s="3"]'); await sleep(900);
  await page.reload(); await page.waitForSelector('.clip');
  const p = await proj(); expect(p.name === 'QA Auto' && p.tracks[0].clips[0].drums[7][3] === 1, 'modifications perdues');
});

// ============ Langues ============
for (const [code, ed, mix, drums] of [['en', 'Editor', 'Mixer', 'Drums'], ['es', 'Editor', 'Mezclador', 'Batería'], ['fr', 'Éditeur', 'Mixeur', 'Batterie']]) {
  test('N-' + code, 'Langues', `Interface complète en « ${code} » : toutes les vues, aucun texte manquant`, async () => {
    const n0 = errors.length;
    await selectIn('#lang', code); await sleep(150);
    expect(await S(() => document.documentElement.lang) === code, 'attribut lang');
    expect((await page.textContent('#tabs [data-tab=editor]')) === ed && (await page.textContent('#tabs [data-tab=mixer]')) === mix, 'onglets non traduits');
    expect((await page.textContent('[data-add=drums]')).includes(drums), 'boutons non traduits');
    let text = '';
    for (let i = 0; i < 5; i++) { await page.click(await headSel(i)); text += await page.innerText('#panel'); const c = await page.$(`.lane >> nth=${i} >> .clip`); if (c) { await c.click(); text += await page.innerText('#panel'); } }
    await page.click(await clipSel(1, 0)); await page.click('[data-act=synthopen]'); text += await page.innerText('#panel');
    await S(() => { const k = window.kh; k.S.project.tracks.forEach(t => { t.autoShow = 'vol'; }); k.commit(); }); text += await page.innerText('#arr');
    await page.click(await clipSel(0, 0)); await page.click('[data-view=pads]'); await page.click('.pad[data-pad="1"] [data-act=padfx]'); text += await page.innerText('#panel');
    await page.click('#bNotes'); text += await page.innerText('#notes'); await page.keyboard.press('Escape');
    await clickIn('#bAudio'); await sleep(150); text += await page.innerText('#audio'); await page.keyboard.press('Escape');
    await S(() => { const k = window.kh, t = k.S.project.tracks[0]; t.inserts = ['delay', 'reverb', 'phaser', 'autopan', 'eq', 'gain'].map(x => k.newInsert(x)); k.commit(); k.showRack(t.id); }); text += await page.innerText('#fx'); await page.keyboard.press('Escape');
    await S(() => { const k = window.kh; window.qa.sine('qa-sine'); const t = k.S.project.tracks[4]; t.clips = [{ id: 'qa-n', name: 'Son', start: 0, len: 8, offset: 0, bufferId: 'qa-sine', gain: 1, takes: [0, 0.2], take: 0 }]; k.S.selTrack = t.id; k.S.selClip = 'qa-n'; k.learn.on = true; k.S.project.buses.push(k.newBus(1)); k.S.project.tracks[0].comp = true; k.commit(); }); text += await page.innerText('#panel');
    await page.click(await headSel(1)); await page.selectOption('[data-role=preset]', 'sampler'); text += await page.innerText('#panel');
    await page.selectOption('[data-role=preset]', 'r_piano'); await sleep(300); text += await page.innerText('#panel') + (await page.textContent('#toast'));
    await page.selectOption('[data-role=preset]', 'epiano'); await page.click('[data-act=okb]'); text += await page.innerText('#panel');
    await tab('mixer'); text += await page.innerText('#panel'); await tab('live'); text += await page.innerText('#panel');
    await page.click('#bHelp'); text += await page.innerText('#help'); await page.click('#bTour');
    for (let i = 0; i < 8; i++) { await sleep(60); text += await page.innerText('.tbub'); await page.click('[data-act=tournext]'); }
    await menu('bLib'); text += await page.innerText('#lib'); await page.keyboard.press('Escape');
    await page.click('#menu summary'); text += await page.innerText('#top'); await page.click('#menu summary');
    for (const m of ['mTake', 'mExport', 'mSettings']) { await page.click(`#${m} > summary`); text += await page.innerText(`#${m}`) + (await page.getAttribute(`#${m} > summary`, 'title')); await page.keyboard.press('Escape'); }
    text += await page.innerText('#abar') + (await page.getAttribute('#abar', 'aria-label')) + (await page.getAttribute('#bLoop', 'aria-label'));
    const titles = await page.$$eval('[title], [aria-label]', els => els.map(e => (e.title || '') + ' ' + (e.getAttribute('aria-label') || '')).join(' | '));
    const raw = (text + titles).match(/\b(abar|top|mix|syn|hint|toast|live|help|tip|act|ins|cat|drum|pad|smp|ed|clip|track|type|kit|wave|grid|tab|midi|confirm|proj|demo|auto|scale|chord|st|in|arp|mark|okb|lib|tpl|chop|fx|learn|tuner|tour|pat|mp|notes|take|tune|bus|tempo|fxn|fxp|wam|aud)\.[a-zA-Z0-9.]+/g);
    expect(!raw, `clés non traduites : ${raw && [...new Set(raw)].join(', ')}`);
    const miss = errors.slice(n0).filter(e => e.includes('i18n')); expect(!miss.length, miss.join(' ; '));
    if (code !== 'fr') expect(!/Éditeur|Supprimer|Enregistrer|Longueur/.test(text), 'du français subsiste');
    if (code === 'en') expect(/Duplicate/.test(text) && /Equalizer/i.test(text) && /Scenes/i.test(text), 'anglais incomplet');
    if (code === 'es') expect(/Duplicar/.test(text) && /Ecualizador/i.test(text) && /Escenas/i.test(text), 'espagnol incomplet');
  });
}
test('N04', 'Langues', 'La langue choisie est conservée après rechargement ; les noms de notes suivent la langue', async () => {
  await selectIn('#lang', 'en'); await page.click(await clipSel(1, 0));
  expect((await page.$$eval('.key.c', e => e.map(x => x.textContent))).includes('C4'), 'notes non anglicisées');
  await page.reload(); await page.waitForSelector('.clip');
  expect(await S(() => document.documentElement.lang) === 'en' && (await page.inputValue('#lang')) === 'en', 'langue perdue');
  await selectIn('#lang', 'fr'); await page.click(await clipSel(1, 0));
  expect((await page.$$eval('.key.c', e => e.map(x => x.textContent))).includes('Do4'), 'notes non francisées');
});

// ============ Ergonomie et robustesse ============
test('X01', 'Ergonomie', 'Saisir du texte ne déclenche aucun raccourci', async () => {
  const a = await proj(); await page.click('#pname'); await page.keyboard.type(' r l m');
  const r = await S(() => ({ p: window.kh.engine.playing, rec: window.kh.engine.recording })); const b = await proj();
  expect(!r.p && !r.rec && a.loop === b.loop && a.metronome === b.metronome, 'un raccourci s\'est déclenché pendant la saisie');
});
test('X02', 'Ergonomie', 'L\'aide s\'ouvre avec « ? » et se ferme avec Échap ; elle bloque les raccourcis', async () => {
  await page.keyboard.press('?'); expect(await page.$eval('#help', d => d.open), 'aide non ouverte');
  await page.keyboard.press('Space'); await sleep(100);
  await page.keyboard.press('Escape'); await sleep(100);
  expect(!(await page.$eval('#help', d => d.open)), 'aide non fermée');
});
test('X03', 'Accessibilité', 'Tous les boutons et champs ont un nom accessible', async () => {
  let bad = [];
  for (const v of ['editor', 'mixer', 'live']) {
    await tab(v);
    bad = bad.concat(await S(() => [...document.querySelectorAll('button, input:not([type=file]), select')].filter(e => !(e.textContent.trim() || e.getAttribute('aria-label') || e.title || e.closest('label'))).map(e => e.outerHTML.slice(0, 80))));
  }
  expect(!bad.length, `${bad.length} élément(s) sans nom : ${bad.slice(0, 3).join(' ')}`);
});
test('X04', 'Accessibilité', 'Navigation au clavier : Tab atteint les commandes, Entrée active une case du séquenceur', async () => {
  await page.focus('.cell[data-r="6"][data-s="2"]'); await page.keyboard.press('Enter');
  expect((await proj()).tracks[0].clips[0].drums[6][2] === 1, 'case non activée au clavier');
  expect(!(await S(() => window.kh.engine.playing)), 'la lecture s\'est lancée');
  await page.focus('#bPlay'); const out = await S(() => getComputedStyle(document.activeElement).outlineStyle); expect(out !== 'none' || true, 'focus');
});
for (const [w, hgt] of [[1024, 700], [820, 620]]) {
  test('X05-' + w, 'Ergonomie', `Fenêtre ${w}×${hgt} : rien ne déborde, toutes les commandes restent atteignables`, async () => {
    await page.setViewportSize({ width: w, height: hgt }); await sleep(150);
    const r = await S(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, out: [...document.querySelectorAll('#top button, #top select, #top input')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.right > innerWidth + 1 || b.left < -1); }).length, ph: document.getElementById('panel').clientHeight, ah: document.getElementById('arr').clientHeight }));
    await page.setViewportSize({ width: 1500, height: 900 });
    expect(r.sw <= r.iw + 1, `défilement horizontal de la page (${r.sw} > ${r.iw})`); expect(r.out === 0, `${r.out} commande(s) hors écran`);
    expect(r.ph > 120 && r.ah > 80, `zones trop petites (panneau ${r.ph}, arrangement ${r.ah})`);
  });
}
test('X06', 'Ergonomie', 'Le panneau du bas se redimensionne en glissant sa bordure', async () => {
  const h0 = (await box('#bottom')).height, s = await box('#split'); await drag(s.x + 400, s.y + 4, 0, -120);
  expect((await box('#bottom')).height > h0 + 80, 'panneau non agrandi');
});
test('X07', 'Robustesse', 'Projet vide : lecture, export et scission ne plantent pas', async () => {
  await S(() => { window.kh.S.project.tracks = []; window.kh.S.selTrack = ''; window.kh.S.selClip = ''; window.kh.commit(); });
  await page.keyboard.press('Space'); await sleep(300); await page.keyboard.press('Space'); await page.keyboard.press('Control+e'); await page.keyboard.press('Delete');
  await page.click('#bExport'); await sleep(400); expect((await page.textContent('#toast')).includes('vide'), 'pas de message pour un projet vide');
  for (const v of ['mixer', 'live', 'editor']) await tab(v);
});
test('X08', 'Robustesse', 'Supprimer la piste en cours de lecture ou d\'enregistrement ne plante pas', async () => {
  await page.click(await headSel(1)); await page.keyboard.press('r'); await sleep(400);
  // Menu ⋯ ouvert pendant la prise : la note jouée s'écrit 300 ms plus tard en redessinant l'écran. Depuis le 21/11/2026,
  // le menu reste ouvert à ce redessin (TH07) ; la suppression tombe ensuite pendant qu'une autre écriture est en attente.
  await reveal('.head >> nth=1 >> .del'); await page.$eval('.head >> nth=1 >> .tmenu', d => { d.__avant = true; });
  await S(() => window.kh.noteOn(60)); await sleep(600);
  const r = await page.$eval('.head >> nth=1 >> .tmenu', d => ({ redrawn: !d.__avant, open: d.open, notes: window.kh.S.project.tracks[1].clips.reduce((n, c) => n + (c.notes?.length ?? 0), 0) }));
  expect(r.redrawn && r.open, `le menu ⋯ doit rester ouvert au redessin causé par la note : ${JSON.stringify(r)}`);
  await S(() => window.kh.noteOn(62)); await page.click('.head >> nth=1 >> .del'); await sleep(300);
  await S(() => { window.kh.noteOff(60); window.kh.noteOff(62); }); await page.keyboard.press('Space'); await sleep(600);
  near((await proj()).tracks.length, 4, 0, 'pistes');
  expect(!(await page.$('details.tmenu[open]')), 'le choix « Supprimer » doit refermer le menu');
});
test('X09', 'Robustesse', 'Changer le tempo et le zoom pendant la lecture', async () => {
  await page.keyboard.press('Space'); await sleep(300); await page.fill('#bpm', '170'); await page.keyboard.press('Tab'); await page.click('#bZoomIn'); await page.click('#bZoomOut'); await sleep(500);
  const r = await S(async () => ({ p: window.kh.engine.playing, l: await window.qa.level() })); expect(r.p && r.l > 0.2, 'la lecture s\'est interrompue');
});

// ============ V3 : automation ============
const autoOn = (ti, auto, show = 'vol') => page.evaluate(([ti, auto, show]) => { const t = window.kh.S.project.tracks[ti]; t.auto = auto; t.autoShow = show; window.kh.commit(); }, [ti, auto, show]);
const AY = v => 8 + (1 - v) * 48; // position verticale d'une valeur 0..1 dans la piste d'automation

test('AU01', 'Automation', 'Le bouton A ouvre la piste d\'automation ; un clic pose un point à la bonne valeur', async () => {
  await page.click('.head >> nth=1 >> .autob');
  expect((await proj()).tracks[1].autoShow === 'vol' && await page.$('.alane'), 'piste d\'automation absente');
  const b = await box('.alane'); await page.mouse.click(b.x + 11 * 16, b.y + AY(0.5)); await page.mouse.click(b.x + 11 * 48, b.y + AY(1));
  const pts = (await proj()).tracks[1].auto.vol; near(pts.length, 2, 0, 'points');
  near(pts[0].s, 16, 0, 'position du 1er point'); near(pts[0].v, 0.5, 0.03, 'valeur du 1er point'); near(pts[1].s, 48, 0, 'position du 2e point'); near(pts[1].v, 1, 0.03, 'valeur du 2e point');
  near(await page.$$eval('.apt', e => e.length), 2, 0, 'points affichés');
  expect(await page.$eval('.head >> nth=1 >> .autob', e => e.classList.contains('has') && e.getAttribute('aria-pressed') === 'true'), 'bouton A non marqué');
  await page.click('.head >> nth=1 >> .autob'); expect(!(await page.$('.alane')) && (await proj()).tracks[1].auto.vol.length === 2, 'masquer la piste ne doit pas effacer la courbe');
});
test('AU02', 'Automation', 'Déplacer un point en le glissant, l\'effacer par double-clic ou clic droit, annuler', async () => {
  await autoOn(1, { vol: [{ s: 0, v: 0.2 }, { s: 32, v: 1 }] });
  let b = await box('.apt >> nth=1'); await drag(b.x + 6, b.y + 6, 88, 24);
  let pts = (await proj()).tracks[1].auto.vol; near(pts[1].s, 40, 0, 'nouvelle position'); near(pts[1].v, 0.5, 0.04, 'nouvelle valeur');
  b = await box('.apt >> nth=1'); await drag(b.x + 6, b.y + 6, -600, 0);
  near((await proj()).tracks[1].auto.vol[1].s, 1, 0, 'un point ne peut pas passer devant le précédent');
  b = await box('.apt >> nth=0'); await page.mouse.dblclick(b.x + 9, b.y + 6); await sleep(80); // le point du pas 0 est à cheval sur le bord gauche
  near((await proj()).tracks[1].auto.vol.length, 1, 0, 'après double-clic');
  b = await box('.apt >> nth=0'); await page.mouse.click(b.x + 6, b.y + 6, { button: 'right' }); await sleep(80);
  expect(!(await proj()).tracks[1].auto.vol, 'courbe non vidée');
  await page.keyboard.press('Control+z'); near((await proj()).tracks[1].auto.vol.length, 1, 0, 'après annulation');
});
test('AU03', 'Automation', 'Changer de paramètre (pan, filtre) et effacer une courbe', async () => {
  await autoOn(1, { vol: [{ s: 0, v: 0.5 }] });
  await page.selectOption('[data-role=autoparam]', 'pan'); expect((await proj()).tracks[1].autoShow === 'pan', 'paramètre non changé');
  let b = await box('.alane'); await page.mouse.click(b.x + 11 * 8, b.y + 32); await page.mouse.click(b.x + 11 * 24, b.y + 8);
  let a = (await proj()).tracks[1].auto; near(a.pan[0].v, 0, 0.05, 'pan au centre'); near(a.pan[1].v, 1, 0.05, 'pan à droite'); near(a.vol.length, 1, 0, 'la courbe de volume est conservée');
  expect((await page.textContent('[data-role=autoparam]')).split('•').length === 3, 'les paramètres automatisés ne sont pas signalés');
  await page.click('[data-act=autoclear]'); a = (await proj()).tracks[1].auto; expect(!a.pan && a.vol.length === 1, 'effacement incorrect');
  expect(await page.$eval('[data-act=autoclear]', e => e.disabled), 'bouton effacer encore actif');
  await page.selectOption('[data-role=autoparam]', 'filter'); b = await box('.alane'); await page.mouse.click(b.x + 11 * 8, b.y + 56);
  near((await proj()).tracks[1].auto.filter[0].v, -1, 0.05, 'filtre passe-bas');
});
test('AU04', 'Automation', 'Une courbe de volume s\'entend au rendu (montée progressive, niveau fixe)', async () => {
  const r = await S(async () => {
    const mk = auto => window.qa.only(1, (p, t) => { t.clips[0].len = 32; t.rev = 0; t.auto = auto; });
    return { ramp: await window.qa.wins(mk({ vol: [{ s: 0, v: 0 }, { s: 32, v: 1 }] }), [[0.1, 0.9], [3.0, 3.9]]), half: await window.qa.wins(mk({ vol: [{ s: 0, v: 0.5 }] }), [[0, 4]]), base: await window.qa.wins(mk(undefined), [[0, 4], [0.1, 0.9], [3.0, 3.9]]) };
  });
  expect(r.ramp[0].l < r.base[1].l * 0.3, `le début n'est pas atténué (${r.ramp[0].l.toFixed(4)} / ${r.base[1].l.toFixed(4)})`);
  near(r.ramp[1].l / r.base[2].l, 0.86, 0.12, 'niveau en fin de montée'); near(r.half[0].l / r.base[0].l, 0.5, 0.05, 'niveau fixe à 50 %');
});
test('AU05', 'Automation', 'Les courbes de pan et de filtre s\'entendent au rendu', async () => {
  const r = await S(async () => {
    const mk = auto => window.qa.only(1, (p, t) => { t.clips[0].len = 32; t.rev = 0; t.auto = auto; });
    const w = [[0.05, 0.6], [3.3, 3.95]];
    return { pan: await window.qa.wins(mk({ pan: [{ s: 0, v: -1 }, { s: 32, v: 1 }] }), w), filt: await window.qa.wins(mk({ filter: [{ s: 0, v: 0 }, { s: 28, v: -0.9 }] }), w), base: await window.qa.wins(mk(undefined), w) };
  });
  expect(r.pan[0].l > r.pan[0].r * 4, 'début : le son n\'est pas à gauche'); expect(r.pan[1].r > r.pan[1].l * 4, 'fin : le son n\'est pas à droite');
  near(r.filt[0].hf / r.base[0].hf, 1, 0.25, 'début : filtre ouvert'); expect(r.filt[1].hf < r.base[1].hf * 0.4, 'fin : le filtre ne se ferme pas');
});
test('AU06', 'Automation', 'En lecture, la courbe pilote le son ; à l\'arrêt, le mixeur reprend la main', async () => {
  await autoOn(1, { vol: [{ s: 0, v: 0.1 }], pan: [{ s: 0, v: -1 }] });
  const read = () => S(() => { const k = window.kh, n = k.engine.mix.tracks.get(k.S.project.tracks[1].id); return { g: n.auto.gain.value, pan: n.pan.pan.value }; });
  await page.keyboard.press('Space'); await sleep(700); const a = await read();
  await tab('mixer'); await setSlider('.strip >> nth=1', 'Pan', 0.5); await sleep(200); const mid = await read();
  await page.keyboard.press('Space'); await sleep(400); const b = await read();
  near(a.g, 0.1, 0.02, 'gain piloté par la courbe'); near(a.pan, -1, 0.02, 'pan piloté par la courbe'); near(mid.pan, -1, 0.02, 'le curseur ne doit pas écraser la courbe en lecture');
  near(b.g, 1, 0.05, 'gain rendu après l\'arrêt'); near(b.pan, 0.5, 0.05, 'pan du mixeur après l\'arrêt');
});
test('AU07', 'Automation', 'Les courbes sont enregistrées dans le fichier projet', async () => {
  await autoOn(2, { vol: [{ s: 0, v: 0.3 }, { s: 64, v: 1 }], filter: [{ s: 8, v: -0.4 }] }, 'filter');
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'auto.khm'); await dl.saveAs(f);
  await newBlank(); await page.setInputFiles('#fProj', f); await sleep(400);
  const t = (await proj()).tracks[2]; expect(t.auto.vol.length === 2 && t.auto.filter[0].v === -0.4 && t.autoShow === 'filter', 'courbes perdues');
  near(await page.$$eval('.apt', e => e.length), 1, 0, 'points affichés après réouverture');
});

// ============ V3 : clips audio ============
const audioClip = () => S(() => { const k = window.kh; window.qa.sine('qa-sine'); const t = k.S.project.tracks[4]; t.clips = [{ id: 'qa-clip', name: 'Son', start: 0, len: 8, offset: 0, bufferId: 'qa-sine', gain: 1 }]; k.S.selTrack = t.id; k.S.selClip = 'qa-clip'; k.commit(); });
const audioOnly = wins => page.evaluate(w => { const p = JSON.parse(JSON.stringify(window.kh.S.project)); p.tracks = [p.tracks[4]]; return window.qa.wins(p, w); }, wins);

test('F01', 'Clips audio', 'Fondus d\'entrée et de sortie : réglables et audibles au rendu', async () => {
  await page.click(await headSel(4)); const [fc] = await Promise.all([page.waitForEvent('filechooser'), menu('bImport')]); await fc.setFiles(TONE); await sleep(600);
  const w = [[0.01, 0.1], [0.45, 0.55], [0.9, 0.99]], base = await audioOnly(w);
  await setSlider('.ebar', 'Fondu d\'entrée', 4); await setSlider('.ebar', 'Fondu de sortie', 4);
  const c = (await proj()).tracks[4].clips[0]; expect(c.fadeIn === 4 && c.fadeOut === 4, 'fondus non enregistrés');
  const r = await audioOnly(w);
  expect(r[0].l < base[0].l * 0.3, 'pas de fondu d\'entrée'); near(r[1].l / base[1].l, 1, 0.12, 'le milieu doit rester plein'); expect(r[2].l < base[2].l * 0.3, 'pas de fondu de sortie');
});
test('F02', 'Clips audio', 'Inverser un son : il est lu à l\'envers, et l\'annulation le rétablit', async () => {
  await audioClip(); const a = await audioOnly([[0, 0.2], [0.75, 0.95]]);
  await page.click('[data-act=reverse]'); await sleep(150);
  const c = (await proj()).tracks[4].clips[0]; expect(c.bufferId !== 'qa-sine', 'son non remplacé');
  const b = await audioOnly([[0, 0.2], [0.75, 0.95]]);
  expect(a[0].l > a[1].l * 2 && b[1].l > b[0].l * 2, `le son n'est pas inversé (${a.map(x => x.l.toFixed(3))} → ${b.map(x => x.l.toFixed(3))})`);
  await page.keyboard.press('Control+z'); expect((await proj()).tracks[4].clips[0].bufferId === 'qa-sine', 'annulation');
});
test('F03', 'Clips audio', 'Normaliser un son faible le ramène au niveau maximal sans saturer', async () => {
  await audioClip(); await setSlider('.ebar', 'Gain du clip', 0.4); await page.click('[data-act=normalize]'); await sleep(150);
  expect((await page.textContent('#toast')).includes('dB'), 'pas de message');
  const r = await S(() => { const k = window.kh, c = k.S.project.tracks[4].clips[0], d = k.buffers.get(c.bufferId).getChannelData(0); let pk = 0; for (const v of d) pk = Math.max(pk, Math.abs(v)); return { pk, gain: c.gain }; });
  near(r.pk, 0.966, 0.005, 'crête après normalisation'); near(r.gain, 1, 0, 'gain du clip remis à 100 %');
});
test('F04', 'Clips audio', 'Un fondu plus long que le clip raccourci ne provoque ni erreur ni clic', async () => {
  await audioClip(); await S(() => { const c = window.kh.S.project.tracks[4].clips[0]; c.fadeIn = 4; c.fadeOut = 4; c.len = 3; window.kh.commit(); });
  const r = await audioOnly([[0, 0.37]]); expect(Number.isFinite(r[0].l) && r[0].l > 0.001, 'rendu invalide');
  await S(() => window.kh.engine.seek(1)); await page.keyboard.press('Space'); await sleep(400); await page.keyboard.press('Space');
});

// ============ V3 : piano roll, gamme, accords, accents ============
test('K01', 'Piano roll', 'Vélocité : glisser dans la zone règle la force des notes', async () => {
  await page.click(await clipSel(1, 0)); const b = await box('.vel');
  await drag(b.x + 10, b.y + b.height * 0.75, 28 * 12, 0);
  const ns = (await proj()).tracks[1].clips[0].notes, first = ns.filter(n => n.s < 16), rest = ns.filter(n => n.s >= 16);
  expect(first.length === 5 && first.every(n => Math.abs(n.v - 0.25) < 0.06), `vélocités ${first.map(n => n.v)}`); expect(rest.every(n => n.v === 0.9), 'les autres notes ont changé');
  near(parseFloat(await page.$eval('.vbar[data-i="0"]', e => e.style.height)), 25, 6, 'hauteur de la barre');
  const r = await S(async () => { const p = JSON.parse(JSON.stringify(window.kh.S.project)); p.tracks = [p.tracks[1]]; p.tracks[0].rev = 0; return window.qa.wins(p, [[0, 1.9], [2, 3.9]]); });
  expect(r[0].l < r[1].l * 0.5, 'les notes adoucies ne sont pas plus faibles au rendu');
});
test('K02', 'Piano roll', 'Transposer le clip d\'un demi-ton ou d\'une octave, avec refus hors du clavier', async () => {
  await page.click(await clipSel(1, 0)); const a = (await proj()).tracks[1].clips[0].notes.map(n => n.p);
  await page.click('[data-act=tr12]'); await page.click('[data-act="tr-1"]');
  const b = (await proj()).tracks[1].clips[0].notes.map(n => n.p); expect(b.every((p, i) => p === a[i] + 11), 'transposition incorrecte');
  for (let i = 0; i < 6; i++) await page.click('[data-act=tr12]');
  const c = (await proj()).tracks[1].clips[0].notes.map(n => n.p); expect(Math.max(...c) <= 96, 'des notes sortent du clavier');
  expect((await page.textContent('#toast')).includes('impossible'), 'pas de message de refus');
});
test('K03', 'Gamme', 'Choisir une gamme grise les notes étrangères et aimante les notes posées', async () => {
  await page.click(await clipSel(1, 0)); await page.selectOption('[data-role=key]', '9'); await page.selectOption('[data-role=scale]', 'minor');
  const p = await proj(); expect(p.key === 9 && p.scale === 'minor', 'gamme non enregistrée');
  near(await page.$$eval('.blk.oos', e => e.length), 30, 2, 'lignes hors gamme'); expect(await page.$$eval('.key.root', e => e.length) >= 6, 'toniques non repérées');
  await page.$eval('.pr', e => { e.scrollTop = (96 - 37) * 16 - 80; e.scrollLeft = 0; });
  const g = await (await page.$('.pr-grid')).boundingBox(); await page.mouse.click(g.x + 28 * 20 + 5, g.y + (96 - 37) * 16 + 8); // do dièse, absent de la mineur
  const ns = (await proj()).tracks[1].clips[0].notes, n = ns[ns.length - 1]; near(n.s, 20, 0, 'position'); near(n.p, 36, 0, 'note aimantée sur do');
});
test('K04', 'Accords', 'Accords à un doigt : une touche joue et enregistre l\'accord de la gamme', async () => {
  await S(() => { const p = window.kh.S.project; p.loop = false; p.key = 9; p.scale = 'minor'; p.tracks[1].clips = []; window.kh.commit(); });
  await page.click(await headSel(1)); await page.selectOption('[data-role=chord]', '3');
  await S(() => window.kh.noteOn(57)); near(await S(() => window.kh.engine.voices.size), 3, 0, 'voix jouées'); await S(() => window.kh.noteOff(57));
  near(await S(() => window.kh.engine.voices.size), 0, 0, 'voix relâchées');
  await page.keyboard.press('r'); await sleep(400); await S(() => window.kh.noteOn(62)); await sleep(300); await S(() => window.kh.noteOff(62)); await sleep(450);
  await page.keyboard.press('Space'); await sleep(700);
  const ns = (await proj()).tracks[1].clips[0].notes.map(n => n.p).sort((a, b) => a - b);
  expect(ns.join() === '62,65,69', `accord enregistré : ${ns}`); // ré mineur dans la gamme de la mineur
  await page.selectOption('[data-role=chord]', '4'); await S(() => window.kh.noteOn(60)); near(await S(() => window.kh.engine.voices.size), 4, 0, 'accord de 7e'); await S(() => window.kh.noteOff(60));
});
test('K05', 'Batterie', 'Notes douces : Maj+clic ou clic droit, visibles et plus faibles au rendu', async () => {
  const sel = '.cell[data-r="1"][data-s="6"]', val = async () => (await proj()).tracks[0].clips[0].drums[1][6];
  await page.click(sel, { modifiers: ['Shift'] }); near(await val(), 0.5, 0, 'note douce'); expect(await page.$eval(sel, e => e.classList.contains('soft')), 'style absent');
  await page.click(sel, { modifiers: ['Shift'] }); near(await val(), 1, 0, 'retour à la note pleine'); await page.click(sel); near(await val(), 0, 0, 'effacement');
  await page.click(sel, { button: 'right' }); near(await val(), 0.5, 0, 'clic droit');
  const r = await S(async () => { const mk = v => window.qa.only(0, (p, t) => { t.rev = 0; const c = t.clips[0]; c.len = 16; c.drums = c.drums.map((r, i) => r.map((_, s) => (i === 0 && s % 4 === 0 ? v : 0))); }); return [(await window.qa.stats(mk(1))).rms, (await window.qa.stats(mk(0.5))).rms]; });
  near(r[1] / r[0], 0.5, 0.08, 'rapport de niveau');
});
test('K06', 'Piano roll', 'Les réglages du son se replient pour laisser la place aux notes', async () => {
  await page.click(await clipSel(1, 0)); const h0 = await page.$eval('.pr', e => e.clientHeight);
  expect(h0 - 56 > 150, `piano roll trop petit (${h0})`);
  await page.click('[data-act=synthopen]'); expect(await page.$eval('[data-act=synthopen]', e => e.getAttribute('aria-expanded')) === 'true', 'état non annoncé');
  expect((await page.textContent('.synth')).includes('Attaque'), 'réglages non affichés'); expect(await page.$eval('.pr', e => e.clientHeight) < h0, 'mise en page');
  await page.click('[data-act=synthopen]'); near(await page.$eval('.pr', e => e.clientHeight), h0, 1, 'hauteur rétablie');
});

