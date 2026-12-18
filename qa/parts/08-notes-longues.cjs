// Partie 9/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('LH02', 'Notes longues', 'Le maintien conserve l’attaque originale et peut être désactivé sans prolonger le son', async () => {
  for (const id of ['r_drawbar', 'r_strings', 'r_air']) {
    const yes = await heldProject(id), no = await heldProject(id, 60, false);
    const r = await page.evaluate(async ([a, b]) => {
      const x = await window.kh.renderOffline(a, false), y = await window.kh.renderOffline(b, false), X = x.getChannelData(0), Y = y.getChannelData(0); let delta = 0;
      // L'attaque (avant le début de la boucle, 0,6 s après le départ du son) doit rester identique.
      for (let i = 0; i < x.sampleRate * 0.6; i++) delta = Math.max(delta, Math.abs(X[i] - Y[i]));
      const rms = (d, sr) => { let e = 0; for (let i = sr * 7; i < sr * 8; i++) e += d[i] * d[i]; return Math.sqrt(e / sr); };
      return { delta, yes: rms(X, x.sampleRate), no: rms(Y, y.sampleRate) };
    }, [yes, no]);
    expect(r.delta < 1e-5 && r.yes > 0.001 && r.no < 1e-6, `${id} : ${JSON.stringify(r)}`);
  }
});
test('LH03', 'Notes longues', 'Une touche tenue joue au-delà de la durée du fichier et s’arrête quand elle est relâchée', async () => {
  await page.click(await headSel(1)); await page.selectOption('[data-role=preset]', 'r_drawbar'); await S(() => window.kh.engine.prepare()); await sleep(700);
  expect(await page.$eval('[data-act=sustain]', b => b.getAttribute('aria-pressed') === 'true'), 'maintien non activé par défaut');
  await page.keyboard.down('a'); await sleep(3600); const on = await masterRms(); await page.keyboard.up('a');
  await sleep(650); const off = await masterRms(); expect(on > 0.001 && off < on * 0.03, `note tenue ${on}, relâchée ${off}`);
});
test('LH04', 'Notes longues', 'Un ancien projet garde sa durée puis le maintien se règle, s’annule et voyage dans le fichier', async () => {
  const data = await S(() => { const p = window.kh.demoProject(); p.name = 'Legacy sustain'; p.tracks[1].synth = window.kh.makeSynth('r_drawbar'); delete p.tracks[1].synth.hold; return JSON.stringify({ format: 'kh-music-pro', version: 1, project: p, buffers: {} }); });
  const f = path.join(TMP, 'legacy-hold.khm'); fs.writeFileSync(f, data); await page.setInputFiles('#fProj', f); await page.waitForFunction(() => window.kh.S.project.name === 'Legacy sustain');
  await page.click(await headSel(1)); expect((await proj()).tracks[1].synth.hold === false, 'un ancien projet a changé de durée');
  await page.click('[data-act=sustain]'); expect((await proj()).tracks[1].synth.hold === true, 'activation');
  await page.keyboard.press('Control+z'); expect((await proj()).tracks[1].synth.hold === false, 'annulation');
  await page.keyboard.press('Control+Shift+z'); expect((await proj()).tracks[1].synth.hold === true, 'rétablissement');
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const saved = path.join(TMP, 'hold.khm'); await dl.saveAs(saved);
  expect(JSON.parse(fs.readFileSync(saved, 'utf8')).project.tracks[1].synth.hold === true, 'maintien absent du fichier');
  await newBlank(); await page.setInputFiles('#fProj', saved); await page.waitForFunction(() => window.kh.S.project.name === 'Legacy sustain');
  expect((await proj()).tracks[1].synth.hold === true, 'maintien perdu à la réouverture');
});
test('LH05', 'Notes longues', 'Arrêter le transport coupe aussi les voix bouclées sans note bloquée', async () => {
  const p = await heldProject('r_strings'); p.tracks[0].clips[0].notes = [];
  await page.evaluate(p => { const k = window.kh; k.S.project = p; k.S.selTrack = p.tracks[0].id; k.S.selClip = ''; k.commit(); }, p);
  await S(() => window.kh.engine.prepare()); await page.keyboard.press('Space'); await sleep(150); await page.keyboard.down('a'); await sleep(400);
  expect(await S(() => window.qa.level(150)) > 0.005, 'la note ne joue pas');
  await page.keyboard.press('Space'); await page.keyboard.up('a'); await sleep(400);
  expect(await masterRms() < 0.0001, 'une voix reste bloquée après Stop');
});
test('LH06', 'Notes longues', 'L’export WAV contient la note longue et une fin silencieuse sans saturation', async () => {
  const p = await heldProject('r_strings'); p.tracks[0].clips[0].len = 64; p.tracks[0].clips[0].patLen = 64; p.tracks[0].clips[0].notes[0].l = 64;
  await page.evaluate(p => { window.kh.S.project = p; window.kh.commit(); }, p);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.click('#bExport')]); const f = path.join(TMP, 'held.wav'); await dl.saveAs(f);
  const b = fs.readFileSync(f), sr = b.readUInt32LE(24), ch = b.readUInt16LE(22); expect(b.toString('ascii', 0, 4) === 'RIFF', 'WAV invalide');
  const rms = (a, z) => { let e = 0, n = 0; for (let i = Math.floor(a * sr); i < Math.min(Math.floor(z * sr), (b.length - 44) / ch / 2); i++) { e += (b.readInt16LE(44 + i * ch * 2) / 32768) ** 2; n++; } return Math.sqrt(e / n); };
  expect(rms(6, 7) > 0.001 && rms(9.5, 10) < 0.001, `WAV : niveau tardif ${rms(6, 7)}, fin ${rms(9.5, 10)}`);
  let peak = 0; for (let i = 44; i + 1 < b.length; i += 2) peak = Math.max(peak, Math.abs(b.readInt16LE(i))); expect(peak < 32700, 'export saturé');
});

async function prKey(label) { await page.click(await clipSel(1, 0)); const k = page.locator(`.keys .key[data-p="${label}"]`); await k.scrollIntoViewIfNeeded(); return k.boundingBox(); }
async function organOnTrack1() { await S(() => { const k = window.kh, tr = k.S.project.tracks[1]; tr.synth = k.makeSynth('r_drawbar'); tr.rev = 0; tr.dly = 0; k.commit(); }); await S(() => window.kh.engine.prepare()); await sleep(700); }
test('LH07', 'Notes longues', 'Une touche du clavier du piano roll tenue à la souris joue tant qu’elle est enfoncée, puis s’arrête au relâchement', async () => {
  await organOnTrack1(); const b = await prKey(60);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await sleep(3600); const on = await masterRms();
  await page.mouse.up(); await sleep(650); const off = await masterRms();
  expect(on > 0.001 && off < on * 0.03, `touche tenue ${on}, relâchée ${off}`);
});
test('LH08', 'Notes longues', 'Au doigt : la touche tenue joue, la colonne des touches reste le moyen de défiler, et la note s’arrête même si le doigt est levé ailleurs', async () => {
  await organOnTrack1(); await prKey(60);
  expect(await page.$eval('.keys .key[data-p="60"]', e => getComputedStyle(e).touchAction) === 'pan-y', 'la colonne des touches doit défiler verticalement, et seulement verticalement');
  const fire = (type, target) => page.evaluate(([type, target]) => { const el = target === 'key' ? document.querySelector('.keys .key[data-p="60"]') : document.body; el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true })); }, [type, target]);
  await fire('pointerdown', 'key'); await sleep(3600); const on = await masterRms();
  await fire('pointerup', 'body'); await sleep(650); const off = await masterRms();
  expect(on > 0.001 && off < on * 0.03, `doigt tenu ${on}, levé ailleurs ${off}`);
});
test('LH09', 'Notes longues', 'Une touche tenue pendant que l’écran se redessine ne reste pas bloquée ; un geste annulé coupe aussi la note', async () => {
  await organOnTrack1(); await prKey(60);
  const fire = (type, target) => page.evaluate(([type, target]) => { const el = target === 'key' ? document.querySelector('.keys .key[data-p="60"]') : window; el.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true })); }, [type, target]);
  await fire('pointerdown', 'key'); await sleep(300); await S(() => window.kh.commit()); await sleep(300);
  expect(await masterRms() > 0.001, 'la note s’est arrêtée au redessin');
  await fire('pointerup', 'win'); await sleep(650); const off1 = await masterRms();
  await fire('pointerdown', 'key'); await sleep(400); await fire('pointercancel', 'win'); await sleep(650); const off2 = await masterRms();
  expect(off1 < 0.0005 && off2 < 0.0005, `note bloquée (relâchée ${off1}, annulée ${off2})`);
});
test('LH10', 'Notes longues', 'Accords à un doigt depuis le clavier du piano roll, à la souris : la touche tenue joue tout l’accord, le relâchement le coupe', async () => {
  await S(() => { const p = window.kh.S.project; p.key = 9; p.scale = 'minor'; window.kh.commit(); });
  await page.click(await clipSel(1, 0)); await page.selectOption('[data-role=chord]', '3'); const b = await prKey(57);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await sleep(150);
  const on = await S(() => window.kh.engine.voices.size); await page.mouse.up(); await sleep(100);
  const off = await S(() => window.kh.engine.voices.size);
  expect(on === 3 && off === 0, `voix : ${on} tenues, ${off} après relâchement`);
});
test('LH11', 'Notes longues', 'Enregistrer en jouant sur le clavier du piano roll à la souris : la note tenue est écrite avec sa durée', async () => {
  await S(() => { const p = window.kh.S.project; p.loop = false; p.bpm = 120; window.kh.commit(); });
  await page.click(await clipSel(1, 0)); const before = (await proj()).tracks[1].clips[0].notes.filter(n => n.p === 72).length;
  const b = await prKey(72); await page.keyboard.press('r'); await sleep(400);
  expect(await S(() => window.kh.engine.recording === 'midi'), 'enregistrement non démarré');
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await sleep(1000); await page.mouse.up(); await sleep(300);
  await page.keyboard.press('Space'); await sleep(600);
  const ns = (await proj()).tracks[1].clips.flatMap(c => c.notes || []).filter(n => n.p === 72);
  const added = ns.length - before, longest = Math.max(...ns.map(n => n.l));
  expect(added === 1 && longest >= 6, `notes ajoutées ${added}, durée la plus longue ${longest} pas (1 s à 120 = 8 pas)`);
});
test('GE01', 'Gestes réels', 'Clavier à l’écran : une touche tenue pendant un redessin (enregistrement, bouton MIDI) ne reste pas bloquée, arpégiateur compris', async () => {
  await page.click(await headSel(3)); await page.click('[data-act=okb]'); const k = await box('.wk[data-m="60"]');
  const voices = () => S(() => window.kh.engine.voices.size);
  await page.mouse.move(k.x + k.width / 2, k.y + k.height - 10); await page.mouse.down(); await sleep(150);
  await S(() => window.kh.commit()); await sleep(100); const held = await voices();
  const lit = await page.$eval('.wk[data-m="60"]', e => e.classList.contains('on'));
  await page.mouse.up(); await sleep(150); const after = await voices();
  expect(held === 1 && lit && after === 0, `voix tenue ${held} (touche allumée : ${lit}), après relâchement ${after}`);
  await S(() => { window.kh.kb.arp = 'up'; window.kh.commit(); }); const k2 = await box('.wk[data-m="60"]');
  await page.mouse.move(k2.x + k2.width / 2, k2.y + k2.height - 10); await page.mouse.down(); await sleep(400);
  await S(() => window.kh.commit()); await sleep(200); const arpOn = await masterRms(); await page.mouse.up(); await sleep(1500);
  const arpOff = await masterRms(); expect(arpOn > 0.001 && arpOff < arpOn * 0.05, `l’arpégiateur continue après relâchement (pendant ${arpOn}, après ${arpOff})`);
});
test('GE02', 'Gestes réels', 'Effet Live tenu à la souris puis au clavier pendant un redessin : l’effet s’arrête au relâchement et le bouton reste fidèle', async () => {
  await tab('live'); const b = await box('[data-fx=echo]');
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await sleep(100);
  await S(() => window.kh.commit()); await sleep(100);
  const lit = await page.$eval('[data-fx=echo]', e => e.classList.contains('on')), on = await S(() => window.kh.engine.fxOn.has('echo'));
  await page.mouse.up(); await sleep(100); const off = await S(() => window.kh.engine.fxOn.size);
  expect(lit && on && off === 0, `bouton allumé après redessin : ${lit}, effet actif : ${on}, effets restants : ${off}`);
  await page.focus('[data-fx=delay], [data-fx=reverb]'); await page.keyboard.down('Space'); await S(() => window.kh.commit()); await page.keyboard.up('Space'); await sleep(100);
  expect(await S(() => window.kh.engine.fxOn.size === 0 && !window.kh.engine.playing), 'effet resté actif ou lecture lancée au clavier');
});
test('GE03', 'Gestes réels', 'Espace sur un bouton atteint au clavier actionne ce bouton ; après un clic à la souris, Espace reste la lecture', async () => {
  await tab('live'); const sel = await S(() => `[data-lmute="${window.kh.S.project.tracks[0].id}"]`);
  await page.keyboard.press('Tab'); await page.focus(sel); await page.keyboard.press('Space'); await sleep(150);
  expect((await proj()).tracks[0].mute && !(await S(() => window.kh.engine.playing)), 'Espace sur le bouton atteint au clavier doit couper la piste sans lancer la lecture');
  await page.click(sel); await page.keyboard.press('Space'); await sleep(300);
  const r = await S(() => window.kh.engine.playing); await page.keyboard.press('Space');
  expect(r && !(await proj()).tracks[0].mute, 'après un clic à la souris, Espace doit lancer la lecture');
});
test('GE04', 'Gestes réels', 'Pad au clavier avec répétition de notes : la répétition s’arrête au relâchement de la touche ; un autre doigt levé ne coupe pas un pad tenu', async () => {
  await page.click(await headSel(0)); await page.click('[data-view=pads]'); await S(() => { window.kh.kb.repeat = 2; });
  await page.focus('.pad[data-pad="0"]'); await page.keyboard.down('Enter'); await sleep(600); const on = await masterRms();
  await page.keyboard.up('Enter'); await sleep(900); const off = await masterRms();
  expect(on > 0.001 && off < on * 0.03, `répétition au clavier : pendant ${on}, après ${off}`);
  const fire = (type, id, target) => page.evaluate(([type, id, target]) => { const el = target ? document.querySelector(target) : window; el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', bubbles: true, cancelable: true })); }, [type, id, target]);
  await fire('pointerdown', 21, '.pad[data-pad="0"]'); await fire('pointerdown', 22, '.pad[data-pad="1"]'); await sleep(200);
  await fire('pointerup', 22, null); await sleep(600); const still = await masterRms(); await fire('pointerup', 21, null); await sleep(900);
  const end = await masterRms(); expect(still > 0.001 && end < still * 0.03, `pad tenu coupé par l’autre doigt (pendant ${still}, après ${end})`);
});
test('GE05', 'Gestes réels', 'La première touche d’un instrument pas encore chargé sonne dès la fin du chargement si elle est toujours tenue', async () => {
  await page.click(await clipSel(1, 0)); await S(() => { const k = window.kh, tr = k.S.project.tracks[1]; tr.synth = k.makeSynth('r_church'); tr.rev = 0; tr.dly = 0; k.commit(); });
  const ready = await S(() => { window.kh.banks.forgetBank('church'); return window.kh.engine.voices.size; });
  const b = await prKey(60); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await sleep(4000);
  const on = await masterRms(); await page.mouse.up(); await sleep(700);
  expect(on > 0.001 && await masterRms() < on * 0.05, `première touche : tenue ${on}, relâchée ${await masterRms()} (${ready})`);
});
test('GE06', 'Gestes réels', 'Au clavier seul : un curseur du mixeur garde le focus d’un cran à l’autre, et un bouton actionné reste sélectionné', async () => {
  await tab('mixer'); const id = await S(() => window.kh.S.project.tracks[1].id), sel = `.strip[data-id="${id}"] input[type=range]`;
  const v0 = await page.$eval(sel, e => +e.value), step = await page.$eval(sel, e => +e.step);
  await page.keyboard.press('Tab'); await page.focus(sel);
  for (let n = 0; n < 3; n++) { await page.keyboard.press('ArrowRight'); await sleep(60); }
  const r = await page.evaluate(sel => { const a = document.activeElement, e = document.querySelector(sel); return { same: a === e, v: +e.value }; }, sel);
  expect(r.same && Math.abs(r.v - (v0 + 3 * step)) < 1e-6, `focus gardé : ${r.same}, valeur ${r.v} (attendu ${v0 + 3 * step})`);
  const m = await S(() => `[data-lmute="${window.kh.S.project.tracks[0].id}"]`); await tab('live');
  await page.keyboard.press('Tab'); await page.focus(m); await page.keyboard.press('Enter'); await sleep(100);
  const still = await page.evaluate(m => document.activeElement === document.querySelector(m), m); await page.keyboard.press('Enter'); await sleep(100);
  expect(still && !(await proj()).tracks[0].mute, `bouton : focus gardé ${still}, piste rétablie au second appui`);
});
test('SB01', 'Navigateur de sons', 'Les 121 sons (9 bruitages et 4 instruments de la V38, kora de la V39 compris), les familles et les commandes du navigateur sont nommés dans les trois langues', async () => {
  for (const lang of ['fr', 'en', 'es']) {
    await page.evaluate(l => window.kh.setLang(l), lang); await soundsOpen();
    near(await page.$$eval('#sounds [data-sound]', es => es.length), 121, 0, 'sons');
    near(await page.$$eval('[data-role=sound-family] option', es => es.length), 22, 0, 'familles');
    expect(await page.$eval('[data-role=sound-search]', e => document.activeElement === e), 'recherche non focalisée');
    const bad = await page.$$eval('#sounds button, #sounds input, #sounds select', es => es.filter(e => !(e.getAttribute('aria-label') || e.textContent.trim())).length); near(bad, 0, 0, 'commandes sans nom');
    expect(!/sounds\.|cat\.|ins\./.test(await page.innerText('#sounds')), `texte manquant en ${lang}`);
    if (lang === 'fr') await page.screenshot({ path: path.join(__dirname, 'shots/v15.1-sounds-desktop.png') });
    await closeSounds();
  }
  await S(() => window.kh.setLang('fr'));
});
test('SB02', 'Navigateur de sons', 'Recherche sans accents, filtres combinés et favoris conservés après rechargement', async () => {
  await S(() => localStorage.removeItem('kh-sound-favorites')); await soundsOpen();
  await page.fill('[data-role=sound-search]', '  PIANO electrique '); expect(await page.$(soundRow('r_epiano')), 'recherche sans accents');
  await page.selectOption('[data-role=sound-family]', 'realBass'); near(await page.$$eval('#sounds [data-sound]', es => es.length), 0, 0, 'intersection des filtres');
  await page.selectOption('[data-role=sound-family]', ''); await page.fill('[data-role=sound-search]', '');
  await page.click(soundRow('r_drawbar') + ' [data-act=sound-favorite]'); await page.click('[data-act=sound-favorites]');
  near(await page.$$eval('#sounds [data-sound]', es => es.length), 1, 0, 'favori'); expect(await page.$(soundRow('r_drawbar')), 'mauvais favori');
  await page.fill('[data-role=sound-search]', 'guitare'); expect((await page.textContent('.sound-empty')).includes('Aucun'), 'état vide absent');
  await closeSounds(); await sleep(750); await page.reload(); await page.waitForSelector('.clip'); await soundsOpen(); await page.click('[data-act=sound-favorites]');
  expect(await page.$(soundRow('r_drawbar')), 'favori perdu'); await closeSounds();
});
test('SB03', 'Navigateur de sons', 'La préécoute et les favoris ne changent ni le projet ni le transport', async () => {
  const before = JSON.stringify(await proj()); await soundsOpen();
  await page.click(soundRow('r_drawbar') + ' [data-act=sound-preview]');
  await until(() => page.$eval('.sound-status', e => e.textContent.startsWith('Préécoute')), 'préécoute non prête');
  expect(await S(() => window.qa.level(200)) > 0.005, 'préécoute muette');
  await page.click(soundRow('r_drawbar') + ' [data-act=sound-favorite]');
  expect(JSON.stringify(await proj()) === before && await S(() => !window.kh.engine.playing && !window.kh.engine.recording), 'la préécoute a modifié le projet ou le transport');
  await page.click('[data-act=sound-stop]'); await sleep(150); expect(await masterRms() < 0.0001, 'préécoute non arrêtée'); await closeSounds();
});
test('SB04', 'Navigateur de sons', 'Fermer pendant le chargement empêche une préécoute tardive', async () => {
  await reset(); await sleep(750); await page.reload(); await page.waitForSelector('.clip'); await reset();
  await page.route('**/banks/church_organ/**', async r => { await sleep(250); await r.continue(); });
  const before = JSON.stringify(await proj());
  try {
    await soundsOpen(); await page.click(soundRow('r_church') + ' [data-act=sound-preview]');
    await closeSounds(); await S(() => window.kh.engine.loadBank('church')); await sleep(150);
    expect(!(await page.$('#sounds')), 'fenêtre encore ouverte'); expect(await masterRms() < 0.0001, 'une préécoute a démarré après fermeture');
    expect(JSON.stringify(await proj()) === before, 'le projet a été modifié');
  } finally { await page.unroute('**/banks/church_organ/**'); }
});
test('SB05', 'Navigateur de sons', 'Choisir un instrument est annulable et conserve les sons personnels du sampler', async () => {
  await S(() => { window.qa.sine('sound-browser-user'); const t = window.kh.S.project.tracks[1]; t.synth.bufferId = 'sound-browser-user'; t.synth.sampleName = 'Personnel'; t.synth.root = 57; window.kh.commit(); });
  const previous = (await proj()).tracks[1].synth.preset; await soundsOpen(); await page.fill('[data-role=sound-search]', 'slap');
  await page.click(soundRow('r_slap') + ' [data-act=sound-use]'); await page.waitForSelector('#sounds', { state: 'detached' }); expect(!(await page.$('#sounds')), 'choisir devrait fermer la fenêtre');
  let sp = (await proj()).tracks[1].synth; expect(sp.preset === 'r_slap' && sp.bufferId === 'sound-browser-user' && sp.root === 57 && sp.sampleName === 'Personnel', 'son personnel perdu');
  await page.keyboard.press('Control+z'); expect((await proj()).tracks[1].synth.preset === previous, 'annulation');
  await page.keyboard.press('Control+Shift+z'); expect((await proj()).tracks[1].synth.preset === 'r_slap', 'rétablissement');
});
test('SB06', 'Navigateur de sons', 'La recherche bloque les raccourcis musicaux et Échap rend le focus à la piste', async () => {
  await soundsOpen(); await page.fill('[data-role=sound-search]', 'r '); await page.keyboard.press('Space');
  expect(await S(() => !window.kh.engine.playing && !window.kh.engine.recording), 'un raccourci a démarré le transport');
  await closeSounds(); expect(await page.$eval('[data-act=sound-browser]', b => document.activeElement === b), 'focus non rendu');
  await page.click('[data-act=sound-browser]'); await page.keyboard.press('Tab'); expect(await page.$eval('[data-role=sound-family]', b => document.activeElement === b), 'navigation au clavier');
  await closeSounds();
});
test('SB07', 'Navigateur de sons', 'Sur téléphone et en paysage, les filtres et les boutons restent atteignables au doigt', async () => {
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg);
    await pg.tap('.head >> nth=1 >> .tname'); await pg.tap('[data-act=sound-browser]');
    await pg.fill('[data-role=sound-search]', 'orgue'); await pg.selectOption('[data-role=sound-family]', 'realKeys');
    await pg.tap(soundRow('r_drawbar') + ' [data-act=sound-favorite]');
    const fit = async () => pg.$eval('#sounds', d => { const r = d.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && d.scrollWidth <= d.clientWidth + 1; });
    expect(await fit(), 'fenêtre hors écran sur téléphone');
    await pg.waitForTimeout(250);   // UX15 : la fenêtre s'ouvre en douceur (agrandissement), on mesure une fois posée
    const targets = await pg.$$eval('.sound-icon', es => es.map(e => { const r = e.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; })); expect(targets.every(Boolean), 'cibles tactiles trop petites');
    await pg.screenshot({ path: path.join(__dirname, 'shots/v15.1-sounds-phone.png') });
    await pg.setViewportSize({ width: 844, height: 390 }); expect(await fit(), 'fenêtre hors écran en paysage');
    await pg.tap('[data-act=sound-close]'); await pg.waitForSelector('#sounds', { state: 'detached' }); expect(!(await pg.$('#sounds')), 'fermeture tactile');
  } finally { await ctx2.close(); }
});
test('SB08', 'Navigateur de sons', 'Des favoris invalides sont ignorés et le sampler vide explique comment être préécouté', async () => {
  await S(() => localStorage.setItem('kh-sound-favorites', '[null,42,"inconnu","r_air"]')); await soundsOpen(); await page.click('[data-act=sound-favorites]');
  near(await page.$$eval('#sounds [data-sound]', es => es.length), 1, 0, 'favoris valides'); expect(await page.$(soundRow('r_air')), 'favori valide absent');
  await page.click('[data-act=sound-favorites]'); await page.fill('[data-role=sound-search]', 'sampler');
  await page.click(soundRow('sampler') + ' [data-act=sound-preview]'); expect((await page.textContent('.sound-status')).includes('Chargez'), 'sampler vide non expliqué'); await closeSounds();
  await S(() => localStorage.setItem('kh-sound-favorites', '{')); await soundsOpen(); near(await page.$$eval('#sounds [data-sound]', es => es.length), 121, 0, 'favoris corrompus'); await closeSounds();
});
test('SB09', 'Navigateur de sons', 'Une préécoute indisponible signale l’échec puis fonctionne après réessai', async () => {
  await reset(); await sleep(750); await page.reload(); await page.waitForSelector('.clip'); await reset();
  await page.route('**/banks/violin/**', r => r.abort()); ignoreErr = /ERR_FAILED/;
  try { await soundsOpen(); await page.click(soundRow('r_violin') + ' [data-act=sound-preview]'); await until(() => page.$eval('.sound-status', e => e.textContent.includes('ne peut pas')), 'échec de préécoute non signalé'); }
  finally { await page.unroute('**/banks/violin/**'); }
  await page.click(soundRow('r_violin') + ' [data-act=sound-preview]'); await until(() => page.$eval('.sound-status', e => e.textContent.startsWith('Préécoute')), 'réessai non prêt');
  expect(await S(() => window.qa.level(180)) > 0.005, 'préécoute muette après réessai'); await closeSounds();
});
test('SB10', 'Navigateur de sons', 'Changer de projet pendant l’ouverture ne permet pas de modifier une ancienne piste', async () => {
  await soundsOpen(); await S(() => window.kh.createFromTemplate('empty')); const before = JSON.stringify(await proj());
  await page.click(soundRow('r_piano') + ' [data-act=sound-use]'); expect((await page.textContent('.sound-status')).includes('plus disponible'), 'piste disparue non signalée');
  expect(JSON.stringify(await proj()) === before, 'le nouveau projet a changé'); await closeSounds();
});

// ===== V15.2 : nuances, raccords de boucle mesurés, registres égalisés =====
const touchProject = (id, vel, touch) => page.evaluate(([id, vel, touch]) => window.qa.only(1, (p, tr) => {
  p.bpm = 120; p.loop = false; tr.rev = 0; tr.dly = 0; tr.chorus = 0; tr.synth = window.kh.makeSynth(id); tr.synth.hold = false; if (touch !== undefined) tr.synth.touch = touch;
  tr.clips = [{ id: 'touch-note', name: id, start: 0, len: 16, offset: 0, patLen: 16, notes: [{ p: 60, s: 0, l: 4, v: vel }] }];
}), [id, vel, touch]);
const brightness = async p => { const [w] = await page.evaluate(p => window.qa.wins(p, [[0.02, 0.5]]), p); return { l: w.l, b: w.hf / Math.max(1e-9, w.l) }; };
test('NU01', 'Nuances', 'Une note jouée doucement est plus sombre qu’une note jouée fort sur cinq instruments enregistrés', async () => {
  for (const id of ['r_piano', 'r_clavinet', 'r_nylon', 'r_brass', 'r_strings']) {
    const soft = await brightness(await touchProject(id, 0.25)), loud = await brightness(await touchProject(id, 1));
    expect(soft.l < loud.l && soft.b < loud.b * 0.9, `${id} : doux ${JSON.stringify(soft)}, fort ${JSON.stringify(loud)}`);
  }
});
test('NU02', 'Nuances', 'Nuances à zéro : la force ne change que le volume, pas le timbre', async () => {
  const soft = await brightness(await touchProject('r_piano', 0.25, 0)), loud = await brightness(await touchProject('r_piano', 1, 0));
  near(soft.b / loud.b, 1, 0.03, 'le timbre a changé sans nuances'); expect(soft.l < loud.l * 0.4, 'le volume doit suivre la force');
});
test('NU03', 'Nuances', 'Un ancien projet garde exactement son son : nuances à zéro après ouverture', async () => {
  const data = await S(() => { const p = window.kh.demoProject(); p.name = 'Legacy touch'; p.tracks[1].synth = window.kh.makeSynth('r_piano'); delete p.tracks[1].synth.touch; p.tracks[1].clips[0].notes.forEach(n => { n.v = 0.3; }); return JSON.stringify({ format: 'kh-music-pro', version: 1, project: p, buffers: {} }); });
  const f = path.join(TMP, 'legacy-touch.khm'); fs.writeFileSync(f, data); await page.setInputFiles('#fProj', f); await page.waitForFunction(() => window.kh.S.project.name === 'Legacy touch');
  expect((await proj()).tracks[1].synth.touch === 0, 'un ancien projet a reçu des nuances');
  expect(await S(() => window.kh.makeSynth('r_piano').touch) > 0, 'un nouvel instrument enregistré doit avoir des nuances');
  expect(await S(() => window.kh.makeSynth('lead').touch) === 0, 'un son de synthèse ne doit pas changer');
});
test('NU04', 'Nuances', 'Le réglage Nuances s’affiche pour un instrument enregistré, s’annule et voyage dans le fichier', async () => {
  await newBlank(); await page.click(await headSel(1)); await page.selectOption('[data-role=preset]', 'r_piano');
  const sel = 'input[aria-label="Nuances"]'; await page.waitForSelector(sel);
  await page.$eval(sel, i => { i.value = '0.2'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); });
  near((await proj()).tracks[1].synth.touch, 0.2, 1e-6, 'réglage non appliqué');
  await page.keyboard.press('Control+z'); near((await proj()).tracks[1].synth.touch, 0.7, 1e-6, 'annulation');
  await page.keyboard.press('Control+Shift+z'); near((await proj()).tracks[1].synth.touch, 0.2, 1e-6, 'rétablissement');
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const saved = path.join(TMP, 'touch.khm'); await dl.saveAs(saved);
  near(JSON.parse(fs.readFileSync(saved, 'utf8')).project.tracks[1].synth.touch, 0.2, 1e-6, 'nuances absentes du fichier');
  await page.selectOption('[data-role=preset]', 'lead'); expect(!(await page.$(sel)), 'le réglage ne concerne que les instruments enregistrés');
});
test('NU05', 'Nuances', 'Le réglage est traduit dans les trois langues', async () => {
  await page.click(await headSel(1)); await page.selectOption('[data-role=preset]', 'r_piano');
  for (const [lang, label] of [['en', 'Dynamics'], ['es', 'Matices'], ['fr', 'Nuances']]) {
    await page.evaluate(l => window.kh.setLang(l), lang); await page.click(await headSel(1));
    expect(!!(await page.$(`input[aria-label="${label}"]`)), `${lang} : « ${label} » absent`);
  }
});
test('NU06', 'Nuances', 'Le timbre s’ouvre progressivement avec la force et ne descend jamais sous le troisième harmonique', async () => {
  const r = await S(() => { const k = window.kh.banks, p = { touch: 1 }, f = 65.4, cut = [0.1, 0.4, 0.7, 1].map(v => k.touchCutoff(k.touchSoftness(p, v), f)); return { cut, low: k.touchCutoff(1, f), off: k.touchSoftness({ touch: 0 }, 0.1) }; });
  expect(r.cut.every((c, i) => !i || c > r.cut[i - 1]) && r.cut[3] === 18000 && r.low >= 65.4 * 3 && r.off === 0, JSON.stringify(r));
});
test('NU07', 'Nuances', 'Une touche jouée doucement au clavier MIDI sonne plus sombre en direct', async () => {
  await page.click(await headSel(1)); await page.selectOption('[data-role=preset]', 'r_piano'); await S(() => window.kh.engine.prepare()); await sleep(500);
  const hit = async v => { await page.evaluate(v => window.kh.onMidi([0x90, 60, v]), v); await sleep(250); const r = await S(() => { const a = window.kh.engine.mix.analyser, d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); let e = 0, hf = 0; for (let i = 1; i < d.length; i++) { e += d[i] * d[i]; hf += (d[i] - d[i - 1]) ** 2; } return { l: Math.sqrt(e / d.length), b: Math.sqrt(hf / Math.max(1e-12, e)) }; }); await S(() => window.kh.onMidi([0x80, 60, 0])); await sleep(700); return r; };
  const soft = await hit(25), loud = await hit(127);
  expect(soft.l > 0 && loud.l > soft.l && soft.b < loud.b, `doux ${JSON.stringify(soft)}, fort ${JSON.stringify(loud)}`);
});
test('LP01', 'Raccords de boucle', 'Les 292 boucles de maintien (53 de l’orchestre V36, 2 du saxophone ténor V38) : ni clic ni saut de niveau au raccord, mesurés note par note', async () => {
  const r = await S(async () => {
    const k = window.kh.banks, res = [];
    for (const id of k.SUSTAIN_BANKS) { await k.loadBank(id);
      for (let m = 24; m <= 96; m += 3) { const x = k.sampleFor(id, m); if (!x || x.rate !== 1 || !x.s.held) continue;
        const b = x.s.held.buf, sr = b.sampleRate, st = Math.round(x.s.held.loop.start * sr), en = Math.round(x.s.held.loop.end * sr), d = b.getChannelData(0);
        const W = Math.round(Math.max(0.02 * sr, 3 * sr / (440 * 2 ** ((m - 69) / 12))));
        const db = (get, a, z) => { let e = 0; for (let i = a; i < z; i++) { const v = get(i); e += v * v; } return 10 * Math.log10(e / (z - a) + 1e-20); };
        const wrap = i => (i < 0 ? d[en + i] : d[st + i]);
        let jw = 0; for (let o = -W; o <= 0; o += Math.round(W / 8)) jw = Math.max(jw, Math.abs(db(wrap, o, o + W) - db(wrap, o - W, o)));
        let jn = 0; for (let o = st + W; o < en - W; o += Math.round(W / 2)) jn = Math.max(jn, Math.abs(db(i => d[i], o, o + W) - db(i => d[i], o - W, o)));
        const dif = []; for (let i = st + 1; i < st + W; i++) dif.push(Math.abs(d[i] - d[i - 1])); dif.sort((a, z) => a - z);
        res.push({ n: id + '/' + m, jump: jw - jn, click: Math.abs(d[st] - d[en - 1]) / (dif[Math.floor(dif.length * 0.99)] || 1e-9) });
      } }
    return res;
  });
  near(r.length, 292, 0, 'nombre de boucles');
  const bad = r.filter(x => x.jump > 1.5 || x.click > 1.5); expect(!bad.length, 'raccords défaillants : ' + JSON.stringify(bad.slice(0, 5)));
});
test('LP02', 'Raccords de boucle', 'Une note tenue dix secondes ne varie pas plus que l’enregistrement d’origine, sans pulsation à chaque tour', async () => {
  for (const id of ['r_choir', 'r_cello', 'r_strings', 'r_violin']) for (const midi of [36, 60, 84]) {
    const p = await heldProject(id, midi);
    const w = await page.evaluate(p => window.qa.wins(p, Array.from({ length: 32 }, (_, i) => [3 + i * 0.2, 3.2 + i * 0.2])), p);
    const lv = w.map(x => 20 * Math.log10(x.l + 1e-9)); let jump = 0; for (let i = 1; i < lv.length; i++) jump = Math.max(jump, Math.abs(lv[i] - lv[i - 1]));
    // Variation naturelle de l'enregistrement (vibrato, archet) sur sa partie tenue, mêmes tranches de 200 ms.
    const nat = await page.evaluate(async ([bank, midi]) => { const k = window.kh.banks; await k.loadBank(bank); const x = k.sampleFor(bank, midi), b = x.s.buf, d = b.getChannelData(0), sr = b.sampleRate, lv = [];
      for (let t = x.s.off + 0.6; t + 0.2 < x.s.off + 2.2; t += 0.1) { let e = 0; const i0 = Math.round(t * sr); for (let i = i0; i < i0 + 0.2 * sr; i++) e += d[i] * d[i]; lv.push(10 * Math.log10(e / (0.2 * sr) + 1e-20)); }
      let m = 0; for (let i = 2; i < lv.length; i++) m = Math.max(m, Math.abs(lv[i] - lv[i - 2])); return m; }, [id.slice(2), midi]);
    expect(jump < Math.max(3, nat + 1.5), `${id}/${midi} : saut de ${jump.toFixed(1)} dB entre deux tranches de 200 ms (enregistrement : ${nat.toFixed(1)} dB)`);
  }
});
test('RG01', 'Registres', 'D’une note enregistrée à sa voisine, le volume perçu ne saute pas de plus de 2 dB, sur les 29 instruments', async () => {
  const r = await S(async () => {
    const k = window.kh.banks, out = {};
    for (const id of Object.keys(k.BANKS)) { if (id === 'drums') continue; await k.loadBank(id); const row = [];
      for (let m = 24; m <= 96; m += 3) { const x = k.sampleFor(id, m); if (x && x.rate === 1) row.push(k.noteLoudness(x.s.buf, x.s.off) + 20 * Math.log10(x.s.gain)); }
      let jump = 0; for (let i = 1; i < row.length; i++) jump = Math.max(jump, Math.abs(row[i] - row[i - 1]));
      out[id] = { jump, span: Math.max(...row) - Math.min(...row), n: row.length };
    }
    return out;
  });
  near(Object.keys(r).length, 29, 0, 'instruments');
  const bad = Object.entries(r).filter(([, v]) => v.jump > 2 || v.span > 12 || v.n < 8); expect(!bad.length, JSON.stringify(bad));
});
test('RG02', 'Registres', 'Aucune note ne sature après égalisation : la plus forte reste sous la pleine échelle', async () => {
  const r = await S(async () => {
    const k = window.kh.banks, bad = [];
    for (const id of Object.keys(k.BANKS)) { await k.loadBank(id);
      for (let m = 24; m <= 96; m += 3) { const x = k.sampleFor(id, m); if (!x || x.rate !== 1) continue; const d = x.s.buf.getChannelData(0); let pk = 0; for (let i = 0; i < d.length; i += 4) pk = Math.max(pk, Math.abs(d[i])); if (pk * x.s.gain > 0.91) bad.push(id + '/' + m); } }
    return bad;
  });
  expect(!r.length, 'crêtes au-delà de 0,9 : ' + r.join(', '));
});
test('RG03', 'Registres', 'Une gamme jouée sur trois octaves au piano reste régulière à l’export', async () => {
  const p = await page.evaluate(() => window.qa.only(1, (p, tr) => {
    p.bpm = 120; p.loop = false; tr.rev = 0; tr.dly = 0; tr.chorus = 0; tr.synth = window.kh.makeSynth('r_piano');
    tr.clips = [{ id: 'scale', name: 'scale', start: 0, len: 80, offset: 0, patLen: 80, notes: Array.from({ length: 19 }, (_, i) => ({ p: 36 + i * 2, s: i * 4, l: 3, v: 0.8 })) }];
  }));
  const w = await page.evaluate(p => window.qa.wins(p, Array.from({ length: 19 }, (_, i) => [i * 0.5 + 0.01, i * 0.5 + 0.2])), p);
  const lv = w.map(x => 20 * Math.log10(x.l + 1e-9)); let jump = 0; for (let i = 1; i < lv.length; i++) jump = Math.max(jump, Math.abs(lv[i] - lv[i - 1]));
  expect(jump < 4, `écart de ${jump.toFixed(1)} dB entre deux notes voisines : ${lv.map(v => v.toFixed(1)).join(' ')}`);
});

// ============ V17 : banques expressives et jeu MIDI ============
test('EX01', 'Banques expressives', 'Piano et kit Studio sélectionnables dans les trois langues, avec de vrais noms de pads', async () => {
  for (const lang of ['fr', 'en', 'es']) {
    await S(() => window.kh.engine.stop()); await page.evaluate(l => window.kh.setLang(l), lang);
    await page.click(await headSel(1)); await page.selectOption('[data-role=preset]', 'r_salamander');
    expect(await S(() => window.kh.engine.prepare()), 'piano non chargé');
    expect((await page.textContent('[data-role=preset] option:checked')).includes('Salamander'), 'nom du piano');
    await page.click(await headSel(0)); await page.selectOption('[data-role=kit]', 'studio');
    expect(await S(() => window.kh.engine.prepare()), 'batterie non chargée');
    await page.click('[data-view=pads]');
    expect(!(await page.textContent('.pad[data-pad="2"]')).includes('Clap'), 'nom synthétique au lieu du rimshot');
    expect(!(await page.textContent('[data-role=kit]')).includes('kit.studio'), 'traduction du kit absente');
  }
});
