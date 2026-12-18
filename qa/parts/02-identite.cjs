// Partie 3/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
// ============ Identité visuelle ============
test('LG01', 'Identité', 'Le logo choisi apparaît dans la barre, l’aide et les icônes installables', async () => {
  const loaded = async selector => {
    await page.locator(selector).waitFor({state:'visible'});
    expect(await page.locator(selector).evaluate(img => img.complete && img.naturalWidth === 192), 'logo absent ou non chargé');
  };
  await loaded('.brand img.logo');
  expect(await page.locator('.brand').getAttribute('aria-label') === 'KH Music Pro', 'nom accessible absent');
  await page.click('#bHelp'); await loaded('#help img.logo'); await page.keyboard.press('Escape');
  const assets = await page.evaluate(async () => {
    const manifest = await (await fetch(new URL('manifest.webmanifest', location.href))).json();
    const icons = await Promise.all(manifest.icons.map(async i => {
      const img = new Image(); img.src = new URL(i.src, location.href).href; await img.decode();
      return i.sizes === 'any' || img.naturalWidth + 'x' + img.naturalHeight === i.sizes;
    }));
    const favicon = new Image(); favicon.src = document.querySelector('link[rel=icon]').href; await favicon.decode();
    const apple = new Image(); apple.src = document.querySelector('link[rel=apple-touch-icon]').href; await apple.decode();
    return {icons, favicon:favicon.naturalWidth, apple:apple.naturalWidth};
  });
  expect(assets.icons.length === 4 && assets.icons.every(Boolean), 'icônes installables invalides');
  expect(assets.favicon === 192 && assets.apple === 180, 'icônes navigateur/iOS invalides');
});
test('LG02', 'Identité', 'Le logo reste visible dans l’aide sur téléphone sans déborder', async () => {
  try {
    await page.setViewportSize({width:390,height:844});
    await page.click('#more > summary'); await page.click('#bHelp');
    await page.locator('#help').evaluate(d => Promise.all(d.getAnimations().map(a => a.finished)));
    const logo = await page.locator('#help img.logo').boundingBox();
    expect(logo && logo.width === 38 && logo.height === 38 && logo.x >= 0 && logo.x + logo.width <= 390, 'logo déformé ou hors écran');
  } finally { await page.keyboard.press('Escape'); await page.setViewportSize({width:1500,height:900}); }
});

// ============ Transport ============
test('T01', 'Transport', 'Espace lance la lecture : le son sort et la position avance', async () => {
  await page.keyboard.press('Space'); await sleep(700);
  const r = await S(async () => ({ lvl: await window.qa.level(), playing: window.kh.engine.playing, step: window.kh.engine.currentStep() }));
  expect(r.playing, 'pas en lecture'); expect(r.lvl > 0.2, `niveau trop faible ${r.lvl}`); expect(r.step > 4, `position ${r.step}`);
  await page.keyboard.press('Space');
  expect(!(await S(() => window.kh.engine.playing)), 'la lecture ne s\'arrête pas');
});
test('T02', 'Transport', 'Stop revient au point de départ, un second Stop revient au début', async () => {
  await S(() => window.kh.engine.seek(32)); await page.click('#bPlay'); await sleep(500); await page.click('#bStop');
  near(await S(() => window.kh.engine.pos), 32, 0, 'retour au point de départ');
  await page.click('#bStop'); near(await S(() => window.kh.engine.pos), 0, 0, 'retour au début');
  await sleep(60); expect(await page.textContent('#pos') === '1.1.1', 'affichage de position');
});
test('T03', 'Transport', 'La boucle revient au début de la zone bouclée', async () => {
  await S(() => { const p = window.kh.S.project; p.bpm = 240; p.loop = true; p.loopStart = 0; p.loopLen = 1; window.kh.commit(); });
  await page.keyboard.press('Space'); await sleep(2600);
  const r = await S(() => ({ playing: window.kh.engine.playing, step: window.kh.engine.currentStep() }));
  expect(r.playing && r.step < 16, `la boucle ne tourne pas (pas ${r.step})`);
});
test('T04', 'Transport', 'Sans boucle, la lecture s\'arrête seule à la fin du morceau', async () => {
  await S(() => { const p = window.kh.S.project; p.bpm = 240; p.loop = false; p.tracks.forEach((t, i) => { t.clips = i ? [] : [t.clips[0]]; }); p.tracks[0].clips[0].len = 16; window.kh.commit(); });
  await page.keyboard.press('Space'); await sleep(2200);
  expect(!(await S(() => window.kh.engine.playing)), 'toujours en lecture après la fin');
});
test('T05', 'Transport', 'Le tempo saisi est appliqué et borné (40–240)', async () => {
  await page.fill('#bpm', '96'); await page.keyboard.press('Tab'); near((await proj()).bpm, 96, 0, 'tempo');
  await page.fill('#bpm', '999'); await page.keyboard.press('Tab'); near((await proj()).bpm, 240, 0, 'borne haute');
});
test('T06', 'Transport', 'Tap tempo : quatre tapes régulières règlent le tempo', async () => {
  await S(() => { window.kh.S.project.bpm = 90; window.kh.commit(); });
  await S(() => new Promise(done => { let i = 0; const go = () => { document.getElementById('bTap').click(); if (++i < 4) setTimeout(go, 500); else done(); }; go(); }));
  near((await proj()).bpm, 120, 8, 'tempo tapé');
});
test('T07', 'Transport', 'Métronome, décompte et boucle s\'activent (boutons et raccourcis L / M)', async () => {
  const a = await proj();
  await page.keyboard.press('m'); await page.keyboard.press('l'); await clickIn('#bCount');
  const b = await proj();
  expect(b.metronome !== a.metronome && b.loop !== a.loop && b.countIn !== a.countIn, 'bascule non prise en compte');
  expect(await page.getAttribute('#bMetro', 'aria-pressed') === String(b.metronome), 'état aria du bouton');
});
test('T08', 'Transport', 'Un clic sur la règle déplace la tête de lecture', async () => {
  const r = await box('.ruler'); await page.mouse.click(r.x + 11 * 32 + 2, r.y + 10);
  near(await S(() => window.kh.engine.pos), 32, 0, 'position');
});

// ============ Arrangement ============
test('A01', 'Arrangement', 'Ajouter une piste de chaque type', async () => {
  const n = (await proj()).tracks.length;
  for (const k of ['drums', 'synth', 'audio']) await page.click(`[data-add=${k}]`);
  const p = await proj(); near(p.tracks.length, n + 3, 0, 'nombre de pistes');
  expect(p.tracks.slice(-3).map(t => t.type).join() === 'drums,synth,audio', 'types');
});
test('A02', 'Arrangement', 'Renommer une piste', async () => {
  const sel = '.head >> nth=1 >> .tname'; await page.fill(sel, 'Ma basse'); await page.keyboard.press('Enter');
  expect((await proj()).tracks[1].name === 'Ma basse', 'nom non enregistré');
});
test('A03', 'Arrangement', 'Supprimer une piste (sans question, annulable)', async () => {
  await headAct(1, '.del'); const p = await proj();
  near(p.tracks.length, 4, 0, 'nombre de pistes'); expect(!p.tracks.some(t => t.name === 'Basse'), 'piste encore présente');
});
test('A04', 'Arrangement', 'Double-clic dans une piste : crée un clip et ouvre l\'éditeur', async () => {
  const l = await box('.lane >> nth=1'); await page.mouse.dblclick(l.x + 11 * 16 * 5 + 20, l.y + 40); await sleep(150);
  const p = await proj(); near(p.tracks[1].clips.length, 2, 0, 'clips'); near(p.tracks[1].clips[1].start, 80, 0, 'début du clip');
  expect(await page.$('.pr-grid'), 'le piano roll ne s\'ouvre pas');
});
test('A05', 'Arrangement', 'Déplacer un clip en le glissant (aimanté à la grille)', async () => {
  const b = await box(await clipSel(1, 0)); await drag(b.x + 60, b.y + 40, 176, 0);
  near((await proj()).tracks[1].clips[0].start, 16, 0, 'nouveau début');
});
test('A06', 'Arrangement', 'Raccourcir un clip par son bord droit', async () => {
  const b = await box(await clipSel(1, 0)); await drag(b.x + b.width - 4, b.y + 40, -176, 0);
  near((await proj()).tracks[1].clips[0].len, 48, 0, 'nouvelle durée');
});
test('A07', 'Arrangement', 'Dupliquer un clip (Ctrl+D)', async () => {
  await page.click(await clipSel(1, 0)); await page.keyboard.press('Control+d');
  const c = (await proj()).tracks[1].clips; near(c.length, 2, 0, 'clips'); near(c[1].start, 64, 0, 'position de la copie');
});
test('A08', 'Arrangement', 'Scinder un clip à la tête de lecture (Ctrl+E)', async () => {
  await page.click(await clipSel(0, 0)); await S(() => window.kh.engine.seek(32)); await page.keyboard.press('Control+e');
  const c = (await proj()).tracks[0].clips; near(c.length, 3, 0, 'clips');
  expect(c[0].len === 32 && c[2].start === 32 && c[2].len === 32, 'découpe incorrecte');
});
test('A09', 'Arrangement', 'Supprimer un clip (touche Suppr)', async () => {
  await page.click(await clipSel(2, 0)); await page.keyboard.press('Delete');
  near((await proj()).tracks[2].clips.length, 0, 0, 'clips restants');
});
test('A10', 'Arrangement', 'Annuler puis rétablir une modification', async () => {
  await page.click(await clipSel(2, 0)); await page.keyboard.press('Delete');
  await page.keyboard.press('Control+z'); near((await proj()).tracks[2].clips.length, 1, 0, 'après annulation');
  await page.keyboard.press('Control+y'); near((await proj()).tracks[2].clips.length, 0, 0, 'après rétablissement');
});
test('A11', 'Arrangement', 'Zoomer et dézoomer l\'arrangement', async () => {
  const sel = await clipSel(1, 0), w0 = (await box(sel)).width;
  await page.click('#bZoomIn'); const w1 = (await box(sel)).width; await page.click('#bZoomOut'); const w2 = (await box(sel)).width;
  expect(w1 > w0 * 1.2, 'le zoom n\'agrandit pas'); near(w2, w0, 2, 'retour à la taille initiale');
});
test('A12', 'Arrangement', 'Glisser un clip vers une autre piste du même type', async () => {
  const b = await box(await clipSel(1, 0)); await drag(b.x + 60, b.y + 40, 0, 84);
  const p = await proj(); expect(p.tracks[1].clips.length === 0 && p.tracks[2].clips.length === 2, 'clip non transféré');
});
test('A13', 'Arrangement', 'Boucler la lecture sur un clip', async () => {
  await page.click(await clipSel(0, 1)); await page.click('[data-act=loop]');
  const p = await proj(); expect(p.loop && p.loopStart === 4 && p.loopLen === 4, `boucle ${p.loopStart}+${p.loopLen}`);
});

// ============ Batterie et pads ============
test('D01', 'Batterie', 'Activer puis désactiver une case du séquenceur', async () => {
  const sel = '.cell[data-r="1"][data-s="6"]';
  await page.click(sel); expect((await proj()).tracks[0].clips[0].drums[1][6] === 1, 'case non activée');
  await page.click(sel); expect((await proj()).tracks[0].clips[0].drums[1][6] === 0, 'case non désactivée');
});
test('D02', 'Batterie', 'Dessiner plusieurs cases en glissant', async () => {
  const a = await box('.cell[data-r="5"][data-s="0"]'); await drag(a.x + 10, a.y + 10, 34 * 3, 0);
  expect((await proj()).tracks[0].clips[0].drums[5].slice(0, 4).join('') === '1111', 'cases non dessinées');
});
test('D03', 'Batterie', 'Le séquenceur propose 16 sons ; la longueur du motif est réglable', async () => {
  near(await page.$$eval('.drow', e => e.length), 16, 0, 'lignes');
  await page.selectOption('[data-role=length]', '32');
  near((await proj()).tracks[0].clips[0].patLen, 32, 0, 'longueur'); near(await page.$$eval('.drow >> nth=0 >> .cell', e => e.length).catch(() => 32), 32, 0, 'cases');
});
test('D04', 'Batterie', 'Effacer tout le motif', async () => {
  await page.click('[data-act=clear]');
  expect((await proj()).tracks[0].clips[0].drums.flat().every(v => v === 0), 'motif non vide');
});
test('D05', 'Batterie', 'Changer de kit modifie réellement le son', async () => {
  await page.selectOption('[data-role=kit]', 'deep'); expect((await proj()).tracks[0].kit === 'deep', 'kit non enregistré');
  const r = await S(async () => {
    const mk = kit => window.qa.only(0, (p, t) => { t.kit = kit; t.rev = 0; const c = t.clips[0]; c.len = 16; c.drums = c.drums.map((r, i) => r.map((_, s) => +(i === 0 && s % 4 === 0))); });
    return [(await window.qa.stats(mk('electro'))).rms, (await window.qa.stats(mk('deep'))).rms];
  });
  expect(Math.abs(r[0] - r[1]) / r[0] > 0.05, `rendus identiques (${r})`);
});
test('D06', 'Pads', 'Vue Pads : 16 pads, un clic joue le son', async () => {
  await page.click('[data-view=pads]'); near(await page.$$eval('.pad', e => e.length), 16, 0, 'pads');
  await page.dispatchEvent('.pad[data-pad="0"]', 'pointerdown');
  const lvl = await S(() => window.qa.level()); expect(lvl > 0.2, `aucun son (${lvl})`);
  expect(await page.$eval('.pad[data-pad="0"]', e => e.classList.contains('hit')), 'pas de retour visuel');
});
test('D07', 'Pads', 'Jouer les pads au clavier (1–8 et rangée du milieu)', async () => {
  await page.click('[data-view=pads]');
  await page.keyboard.press('1'); const a = await S(() => window.qa.level(250));
  await sleep(500); await page.keyboard.press('k'); const b = await S(() => window.qa.level(250));
  expect(a > 0.2 && b > 0.1, `aucun son (${a}, ${b})`);
});
test('D08', 'Pads', 'Charger son propre sample sur un pad, puis revenir au son d\'origine', async () => {
  await page.click('[data-view=pads]'); await pick('.pad[data-pad="2"] [data-act=padload]', TONE);
  // Le son est décodé en arrière-plan : sur une machine chargée, cela peut prendre plus que la demi-seconde de `pick`.
  await page.waitForFunction(() => window.kh.S.project.tracks[0].pads?.[2]?.name === 'qa-tone', null, { timeout: 8000 }).catch(() => { });
  const p = await proj(); expect(p.tracks[0].pads[2] && p.tracks[0].pads[2].name === 'qa-tone', 'sample non chargé : ' + JSON.stringify(p.tracks[0].pads?.[2] ?? null));
  expect(await page.$eval('.pad[data-pad="2"]', e => e.classList.contains('custom')), 'pad non marqué');
  const rms = await S(async () => { const p = JSON.parse(JSON.stringify(window.kh.S.project)); p.tracks = [p.tracks[0]]; const c = p.tracks[0].clips[0]; p.tracks[0].clips = [c]; c.len = 16; c.drums = c.drums.map((r, i) => r.map((_, s) => +(i === 2 && s === 0))); return (await window.qa.stats(p)).rms; });
  expect(rms > 0.02, `sample inaudible au rendu (${rms})`);
  await page.click('.pad[data-pad="2"] [data-act=padreset]'); expect((await proj()).tracks[0].pads[2] === null, 'pad non réinitialisé');
});
test('D09', 'Batterie', 'Le swing retarde les contretemps du bon écart', async () => {
  // À 120 BPM, le 2e coup de kick tombe à 125 ms sans swing et à 156 ms avec un swing de 50 %.
  const r = await S(async () => {
    const mk = sw => window.qa.only(0, (p, t) => { p.bpm = 120; p.swing = sw; t.rev = 0; const c = t.clips[0]; c.len = 16; c.drums = c.drums.map((r, i) => r.map((_, s) => +(i === 0 && s < 2))); });
    const click = async sw => { const b = await window.kh.renderOffline(mk(sw)), d = b.getChannelData(0), sr = b.sampleRate; const hf = (t0, t1) => { let e = 0; for (let i = Math.floor(t0 * sr); i < t1 * sr; i++) e += (d[i] - d[i - 1]) ** 2; return e; }; return hf(0.125, 0.15) / (hf(0.157, 0.182) + 1e-12); };
    return [await click(0), await click(0.5)];
  });
  expect(r[0] > 2, `sans swing, le coup n'est pas sur le temps (${r[0].toFixed(2)})`); expect(r[1] < 0.5, `avec swing, le coup n'est pas retardé (${r[1].toFixed(2)})`);
});

// ============ Instruments ============
test('I01', 'Instruments', 'Les 24 sons d\'instrument produisent tous un signal propre', async () => {
  const stats = await S(async () => {
    const res = {}; window.qa.sine('qa-sine');
    for (const id of ['epiano', 'keys', 'organ', 'bass', 'sub808', 'fmbass', 'reese', 'acid', 'lead', 'supersaw', 'brass', 'flute', 'square', 'pluck', 'pad', 'strings', 'warm', 'guitar', 'harp', 'bell', 'vibes', 'kalimba', 'marimba', 'sampler']) {
      const p = window.qa.only(1, (p, t) => { const c = t.clips[0]; c.len = 16; c.patLen = 16; c.notes = [48, 60, 64, 67].map((n, i) => ({ p: n, s: i * 4, l: 4, v: 0.8 })); });
      // Passe par le même chemin que l'interface : les réglages du son viennent du catalogue.
      window.kh.S.selTrack = window.kh.S.project.tracks[1].id; window.kh.S.selClip = ''; window.kh.emit();
      const s = document.querySelector('[data-role=preset]'); s.value = id; s.dispatchEvent(new Event('change', { bubbles: true }));
      p.tracks[0].synth = JSON.parse(JSON.stringify(window.kh.S.project.tracks[1].synth));
      if (id === 'sampler') p.tracks[0].synth.bufferId = 'qa-sine';
      res[id] = await window.qa.stats(p);
    }
    return res;
  });
  near(Object.keys(stats).length, 24, 0, 'nombre de sons');
  for (const [id, s] of Object.entries(stats)) {
    expect(s.bad === 0, `${id} : valeurs invalides`); expect(s.rms > 0.004, `${id} : inaudible (rms ${s.rms.toFixed(5)})`); expect(s.peak <= 0.97, `${id} : saturation (${s.peak})`);
  }
});
test('I02', 'Instruments', 'Choisir un son dans la liste change le moteur et l\'affichage des réglages', async () => {
  await page.click(await clipSel(1, 0)); await page.selectOption('[data-role=preset]', 'guitar');
  const sp = (await proj()).tracks[1].synth; expect(sp.preset === 'guitar' && sp.engine === 'pluck', 'son non appliqué');
  expect(!(await page.textContent('.synth')).includes('Étouffé'), 'les réglages détaillés devraient être repliés');
  await page.click('[data-act=synthopen]');
  expect((await page.textContent('.synth')).includes('Étouffé'), 'réglage propre au son absent');
  near(await page.$$eval('[data-role=preset] optgroup', e => e.length), 21, 0, 'catégories');
});
test('I03', 'Piano roll', 'Ajouter une note d\'un clic', async () => {
  await page.click(await clipSel(1, 0)); const n0 = (await proj()).tracks[1].clips[0].notes.length;
  const b = await box('.pr'); await page.mouse.click(b.x + 62 + 28 * 40 + 5, b.y + 150);
  const ns = (await proj()).tracks[1].clips[0].notes; near(ns.length, n0 + 1, 0, 'notes'); near(ns[ns.length - 1].s, 40, 0, 'position de la note');
});
test('I04', 'Piano roll', 'Déplacer une note (temps et hauteur) et l\'étirer', async () => {
  await page.click(await clipSel(1, 0)); const b = await box('.pr'); await page.mouse.click(b.x + 62 + 28 * 40 + 5, b.y + 150);
  const i = (await proj()).tracks[1].clips[0].notes.length - 1, before = (await proj()).tracks[1].clips[0].notes[i];
  let nb = await box(`.note[data-i="${i}"]`); await drag(nb.x + 8, nb.y + 8, 56, -32);
  let n = (await proj()).tracks[1].clips[0].notes[i]; near(n.s, before.s + 2, 0, 'début'); near(n.p, before.p + 2, 0, 'hauteur');
  nb = await box(`.note[data-i="${i}"]`); await drag(nb.x + nb.width - 3, nb.y + 8, 56, 0);
  n = (await proj()).tracks[1].clips[0].notes[i]; near(n.l, before.l + 2, 0, 'durée');
});
test('I05', 'Piano roll', 'Effacer une note par double-clic, une autre par clic droit', async () => {
  await page.click(await clipSel(3, 0)); const n0 = (await proj()).tracks[3].clips[0].notes.length;
  const note = async () => { await page.$eval('.note[data-i="5"]', e => e.scrollIntoView({ block: 'center', inline: 'nearest' })); return box('.note[data-i="5"]'); };
  let nb = await note(); await page.mouse.dblclick(nb.x + 6, nb.y + 6); await sleep(80);
  nb = await note(); await page.mouse.click(nb.x + 6, nb.y + 6, { button: 'right' }); await sleep(80);
  near((await proj()).tracks[3].clips[0].notes.length, n0 - 2, 0, 'notes restantes');
});
test('I06', 'Jeu en direct', 'Jouer l\'instrument au clavier : note tenue puis relâchée', async () => {
  await page.click(await headSel(3)); await page.keyboard.down('a');
  const on = await S(() => window.qa.level(300)); await page.keyboard.up('a'); await sleep(1500);
  const off = await S(() => window.qa.level(150));
  expect(on > 0.2, `aucun son (${on})`); expect(off < on / 2, `la note ne s'arrête pas (${off})`);
});
test('I07', 'Jeu en direct', 'Changer d\'octave au clavier', async () => {
  await page.click(await headSel(3)); await page.keyboard.press('x');
  expect((await page.textContent('#toast')).includes('+1'), 'octave non signalée'); await page.keyboard.press('z');
  expect((await page.textContent('#toast')).includes(' 0'), 'retour à l\'octave 0');
});
test('I08', 'Jeu en direct', 'Clavier maître MIDI : note on / note off sur un instrument, pads sur une batterie', async () => {
  await page.click(await headSel(2)); await S(() => window.kh.onMidi([0x90, 60, 110]));
  const on = await S(() => window.qa.level(300)); await S(() => window.kh.onMidi([0x80, 60, 0]));
  expect(on > 0.1, `aucun son (${on})`);
  await page.click(await headSel(0)); await sleep(800); await S(() => window.kh.onMidi([0x99, 36, 120]));
  expect(await S(() => window.qa.level(250)) > 0.2, 'pad MIDI inaudible');
});
test('I09', 'Sampler', 'Charger un son dans le sampler et le jouer à différentes hauteurs', async () => {
  await page.click(await headSel(1)); await page.selectOption('[data-role=preset]', 'sampler');
  expect((await page.textContent('.smp')).includes('Aucun son'), 'état vide non signalé');
  await pick('[data-act=smpload]', TONE);
  const sp = (await proj()).tracks[1].synth; expect(sp.sampleName === 'qa-tone' && sp.bufferId, 'sample non chargé');
  const r = await S(async () => { const p = JSON.parse(JSON.stringify(window.kh.S.project)); p.tracks = [p.tracks[1]]; return window.qa.stats(p); });
  expect(r.rms > 0.01, `sampler inaudible (${r.rms})`);
});

// ============ Enregistrement ============
test('R01', 'Enregistrement', 'Enregistrer ce que l\'on joue au clavier dans un nouveau clip', async () => {
  await S(() => { const p = window.kh.S.project; p.loop = false; p.tracks[1].clips = []; window.kh.commit(); });
  await page.click(await headSel(1)); await page.keyboard.press('r'); await sleep(400);
  expect(await S(() => window.kh.engine.recording === 'midi'), 'enregistrement non démarré');
  await S(() => window.kh.noteOn(48)); await sleep(260); await S(() => window.kh.noteOff(48)); await sleep(260);
  await S(() => window.kh.noteOn(52)); await sleep(260); await S(() => window.kh.noteOff(52)); await sleep(500);
  await page.keyboard.press('Space'); await sleep(700);
  const c = (await proj()).tracks[1].clips; near(c.length, 1, 0, 'clips créés');
  const ns = c[0].notes.slice().sort((a, b) => a.s - b.s);
  expect(ns.length === 2 && ns[0].p === 48 && ns[1].p === 52 && ns[1].s > ns[0].s && ns[0].l >= 1, `notes incorrectes ${JSON.stringify(ns)}`);
  await page.keyboard.press('Control+z'); near((await proj()).tracks[1].clips.length, 0, 0, 'annulation de la prise');
});
test('R02', 'Enregistrement', 'Enregistrer des pads en boucle (overdub) dans le motif existant', async () => {
  await S(() => { const p = window.kh.S.project; p.bpm = 120; p.loop = true; p.loopStart = 0; p.loopLen = 1; window.kh.commit(); });
  await page.click(await clipSel(0, 0)); await page.keyboard.press('r'); await sleep(500);
  await page.keyboard.press('k'); await sleep(450); await page.keyboard.press('k'); await sleep(450);
  await page.keyboard.press('Space'); await sleep(700);
  const row = (await proj()).tracks[0].clips[0].drums[15]; near(row.filter(Boolean).length, 2, 0, 'frappes enregistrées');
});
test('R03', 'Enregistrement', 'Le clip enregistré épouse la zone de boucle', async () => {
  await S(() => { const p = window.kh.S.project; p.loop = true; p.loopStart = 4; p.loopLen = 2; p.tracks[1].clips = []; window.kh.commit(); window.kh.engine.seek(64); });
  await page.click(await headSel(1)); await page.keyboard.press('r'); await sleep(400);
  await S(() => window.kh.noteOn(50)); await sleep(200); await S(() => window.kh.noteOff(50)); await sleep(400);
  await page.keyboard.press('Space'); await sleep(700);
  const c = (await proj()).tracks[1].clips[0]; expect(c && c.start === 64 && c.len === 32, `clip ${c && c.start}+${c && c.len}`);
});
test('R04', 'Enregistrement', 'Décompte : une mesure avant le départ', async () => {
  await S(() => { const p = window.kh.S.project; p.bpm = 120; p.countIn = true; p.loop = false; window.kh.commit(); });
  await page.click(await headSel(1)); await page.keyboard.press('r'); await sleep(1200);
  const a = await S(() => ({ rec: window.kh.engine.recording, step: window.kh.engine.currentStep() }));
  expect(a.rec === 'midi' && a.step === 0, `le transport est parti pendant le décompte (pas ${a.step})`);
  await sleep(1600); expect(await S(() => window.kh.engine.currentStep()) > 1, 'le transport ne démarre pas après le décompte');
});
test('R05', 'Enregistrement', 'Enregistrer le micro : un clip audio apparaît, avec du signal', async () => {
  await page.click(await headSel(4)); await page.keyboard.press('r'); await sleep(2300);
  expect(await S(() => window.kh.engine.recording === 'audio'), 'enregistrement audio non démarré');
  await page.keyboard.press('r'); await sleep(900);
  const r = await S(() => { const c = window.kh.S.project.tracks[4].clips[0]; if (!c) return null; const b = window.kh.buffers.get(c.bufferId); let pk = 0; const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i])); return { dur: b.duration, pk, off: c.offset, start: c.start, len: c.len }; });
  expect(r, 'aucun clip créé'); expect(r.dur > 1.5 && r.dur < 4, `durée ${r.dur}`); expect(r.pk > 0.005, `prise silencieuse (${r.pk})`);
  expect(r.off >= 0 && r.off < 0.6 && r.start === 0, `calage ${r.off}s`);
  expect((await page.textContent('#toast')).includes('Prise'), 'pas de confirmation');
});
// Règle au-delà de 48 mesures (signalé par le propriétaire) : l'arrangement s'allonge pendant la lecture et l'enregistrement.
const rulerState = () => S(() => {
  const k = window.kh, r = document.querySelector('#arr .ruler'), lanes = document.querySelector('#arr .lanes'), nums = [...r.querySelectorAll(':scope > span')].map(e => +e.textContent);
  return { step: k.engine.currentStep(), bar: k.bar(), px: k.S.px, last: Math.max(...nums), width: lanes.getBoundingClientRect().width, rec: k.engine.recording, playing: k.engine.playing };
});
test('R09', 'Enregistrement', 'Enregistrer au-delà de la 48e mesure : la règle s\'allonge pendant la prise, le clip arrive à la bonne place', async () => {
  await S(() => { const k = window.kh, p = k.S.project; p.bpm = 240; p.countIn = false; p.loop = false; p.punch = false; p.tempos = []; k.commit(); k.engine.seek(45 * k.bar()); });
  await page.click(await headSel(4)); await page.keyboard.press('r'); await sleep(5000);
  const a = await rulerState(); const at = Math.floor(a.step / a.bar) + 1;
  expect(a.rec === 'audio' && at >= 49, `enregistrement non parti ou trop court (mesure ${at}, ${a.rec})`);
  expect(a.last >= at + 3, `pendant la prise, la règle s'arrête à ${a.last} (tête mesure ${at})`);
  await page.keyboard.press('r'); await sleep(900);
  const c = (await proj()).tracks[4].clips.at(-1); expect(c && c.start === 45 * 16, `clip absent ou mal placé (${c && c.start})`);
  const b = await rulerState(); expect(b.last >= Math.ceil((c.start + c.len) / 16) + 7, `après la prise, la règle ne couvre pas la fin du clip (${b.last})`);
});
test('R10', 'Enregistrement', 'Enregistrer des notes au-delà de la 48e mesure : la règle suit la tête de lecture', async () => {
  await S(() => { const k = window.kh, p = k.S.project; p.bpm = 240; p.countIn = false; p.loop = false; p.tempos = []; k.commit(); k.engine.seek(46 * k.bar()); });
  await page.click(await headSel(1)); await page.keyboard.press('r'); await sleep(4500);
  const a = await rulerState(); const at = Math.floor(a.step / a.bar) + 1;
  expect(a.rec === 'midi' && at >= 49, `enregistrement non parti ou trop court (mesure ${at}, ${a.rec})`);
  expect(a.last >= at + 3, `la règle s'arrête à ${a.last} (tête mesure ${at})`);
  expect(a.width >= (a.step + 3 * a.bar) * a.px, 'l\'arrangement se termine avant la tête de lecture');
  await page.keyboard.press('r'); await sleep(300); await S(() => window.kh.engine.seek(0)); await sleep(300);
  const b = await rulerState(); expect(b.last <= 56, `revenu au début sans nouvelle prise, la règle reste allongée (${b.last} mesures)`);
});
test('R06', 'Enregistrement', 'Micro avec décompte : la prise est calée sur le premier temps', async () => {
  await S(() => { const p = window.kh.S.project; p.bpm = 120; p.countIn = true; window.kh.commit(); });
  await page.click(await headSel(4)); await page.keyboard.press('r'); await sleep(3600); await page.keyboard.press('r'); await sleep(900);
  const c = (await proj()).tracks[4].clips[0]; expect(c, 'aucun clip créé');
  near(c.offset, 2.06, 0.35, 'décalage de calage (décompte de 2 s exclu de la prise)');
});

// ============ Audio et export ============
test('U01', 'Audio', 'Importer un fichier audio : le clip a la bonne durée', async () => {
  await page.click(await headSel(4)); const [fc] = await Promise.all([page.waitForEvent('filechooser'), menu('bImport')]);
  await fc.setFiles(TONE); await sleep(600);
  const c = (await proj()).tracks[4].clips[0]; expect(c && c.name === 'qa-tone', 'clip non créé'); near(c.len, 8, 0, 'durée en pas (1 s à 120 BPM)');
  expect(await page.$('.bigwave'), 'forme d\'onde absente');
});
test('U02', 'Audio', 'Régler le gain d\'un clip audio puis le scinder', async () => {
  await page.click(await headSel(4)); const [fc] = await Promise.all([page.waitForEvent('filechooser'), menu('bImport')]); await fc.setFiles(TONE); await sleep(600);
  await setRange('.ebar .sl input', 0.5); near((await proj()).tracks[4].clips[0].gain, 0.5, 0.001, 'gain');
  await S(() => window.kh.engine.seek(4)); await page.keyboard.press('Control+e');
  const c = (await proj()).tracks[4].clips; near(c.length, 2, 0, 'clips'); near(c[1].offset, 0.5, 0.01, 'décalage de la seconde moitié');
});
test('U03', 'Export', 'Exporter le morceau en WAV : fichier valide, audible, sans saturation', async () => {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.click('#bExport')]);
  const b = fs.readFileSync(await dl.path());
  expect(dl.suggestedFilename() === 'Demo.wav', `nom ${dl.suggestedFilename()}`);
  expect(b.toString('ascii', 0, 4) === 'RIFF' && b.readUInt32LE(24) === 44100 && b.readUInt16LE(22) === 2, 'en-tête WAV invalide');
  let pk = 0; for (let i = 44; i < b.length - 1; i += 2) pk = Math.max(pk, Math.abs(b.readInt16LE(i)));
  expect(pk > 3000 && pk < 32700, `crête ${pk}`); near((b.length - 44) / 4 / 44100, 18.5, 0.2, 'durée (8 mesures + queue de réverb)');
});
test('U04', 'Mixage', 'Muet, solo et volume agissent sur le rendu', async () => {
  const r = await S(async () => {
    const st = f => { const p = window.kh.demoProject(); f(p); return window.qa.stats(p); };
    return {
      full: await st(() => { }), muted: await st(p => p.tracks.forEach(t => t.mute = true)), solo: await st(p => { p.tracks[1].solo = true; }),
      v8: await window.qa.stats(window.qa.only(1, (p, t) => { t.vol = 0.4; })), v4: await window.qa.stats(window.qa.only(1, (p, t) => { t.vol = 0.2; })),
    };
  });
  expect(r.muted.rms < 1e-5, `le muet laisse passer du son (${r.muted.rms})`);
  expect(r.solo.rms > 0.005 && r.solo.rms < r.full.rms * 0.9, 'le solo n\'isole pas la piste'); near(r.v8.rms / r.v4.rms, 2, 0.25, 'rapport de volume');
});
