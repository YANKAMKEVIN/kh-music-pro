// Partie 31/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('FN02', 'Notes de la voix (V27)', 'Déplacer une note d’un demi-ton à la souris ou au clavier, vibrato adouci, durée allongée', async () => {
  await v27(); await S(() => { window.v27.sung('fn2', [[57, 0.6, 0, 0.4], [60, 0.6]]); window.v27.open('fn2'); window.kh.v27.voice.analyzeFlex(); });
  await page.waitForSelector('.finetabs'); await fineTab('voice'); await page.waitForSelector('.fxnote');
  // Glisser la 2e note vers le haut de deux demi-tons.
  const vb = await box('.voicebox'), span = await S(() => { const n = window.v27.clip().flex.notes; return Math.max(12, Math.max(...n.map(x => x.p)) - Math.min(...n.map(x => x.p)) + 4); });
  const nb = await box('.fxnote[data-i="1"]'), x = nb.x + nb.width / 2, y = nb.y + nb.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - vb.height / span * 2, { steps: 6 }); await page.mouse.up(); await sleep(150);
  near(await S(() => window.v27.clip().flex.notes[1].shift), 2, 0.06, 'glissé de deux demi-tons');
  let m = await S(async () => window.v27.midiAt(await window.v27.render(), 0.95)); near(m, 62, 0.15, 'la 2e note sonne en Ré');
  await page.keyboard.press('ArrowDown'); near(await S(() => window.v27.clip().flex.notes[1].shift), 1, 0.06, 'flèche bas : un demi-ton');
  await page.keyboard.press('ArrowLeft'); expect(await page.evaluate(() => document.activeElement.dataset.i === '0'), 'flèche gauche : note précédente');
  // Vibrato à 0 % : la 1re note devient droite.
  const spread = async () => S(async () => { const b = await window.v27.render(), w = window.v27, v = []; for (let t = 0.2; t < 0.55; t += 0.025) v.push(w.midiAt(b, t)); return Math.max(...v) - Math.min(...v); });
  const s0 = await spread();
  await setRange('[data-role=flexvib]', 0); await sleep(150);
  const s1 = await spread(); expect(s0 > 0.4 && s1 < s0 * 0.4, `vibrato adouci (${s0.toFixed(2)} → ${s1.toFixed(2)} demi-ton)`);
  // Durée à 150 % : le son dure plus longtemps.
  const dur = async () => S(async () => { const b = await window.v27.render(), d = b.getChannelData(0); let last = 0; for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > 0.02) last = i; return last / b.sampleRate; });
  const d0 = await dur(); await setRange('[data-role=flexlen]', 1.5); await sleep(150); const d1 = await dur();
  near(d1 - d0, 0.25, 0.08, 'la 1re note dure 50 % de plus');
  m = await S(async () => window.v27.midiAt(await window.v27.render(), 0.5)); near(m, 57, 0.2, 'allonger ne change pas la hauteur');
});
test('CN01', 'Consolider (V27)', 'Consolider deux clips audio d’une piste : un seul son, même rendu, annulable', async () => {
  await v27();
  await S(() => {
    const k = window.kh, v = window.v21; v.tone('co1a', [[330, 0.3]], 1); v.tone('co1b', [[440, 0.3]], 1);
    const p = v.proj([{ buf: 'co1a' }]); const tr = p.tracks[0];
    tr.clips = [{ id: 'ca', name: 'A', start: 0, len: 8, offset: 0, bufferId: 'co1a', gain: 1, fadeIn: 2 }, { id: 'cb', name: 'B', start: 12, len: 8, offset: 0, bufferId: 'co1b', gain: 0.5, env: [{ s: 0, v: 1 }, { s: 8, v: 0 }] }];
    tr.inserts = [k.newInsert('eq8')]; k.S.project = p; k.S.selTrack = tr.id; k.S.selClip = 'ca'; k.S.selMore.clear(); k.S.selMore.add('cb'); k.resetHistory(); k.commit();
  });
  const before = await S(async () => { const b = await window.v27.render(); return Array.from(b.getChannelData(0).filter((_, i) => i % 50 === 0)); });
  await page.click('.editor [data-act=consolidate]'); await page.waitForFunction(() => window.kh.S.project.tracks[0].clips.length === 1);
  const c = await S(() => window.kh.S.project.tracks[0].clips[0]); expect(c.start === 0 && c.len === 20 && c.name === 'Consolidé', 'clip consolidé : ' + JSON.stringify(c));
  expect(await S(() => window.kh.S.project.tracks[0].inserts.length === 1), 'les effets de la piste restent');
  const after = await S(async () => { const b = await window.v27.render(); return Array.from(b.getChannelData(0).filter((_, i) => i % 50 === 0)); });
  let e = 0, d = 0; for (let i = 0; i < Math.min(before.length, after.length); i++) { e += before[i] ** 2; d += (before[i] - after[i]) ** 2; }
  expect(d / e < 0.003, 'le rendu doit rester le même : écart ' + (d / e).toFixed(5));
  expect(/consolidé/.test(await page.textContent('#toast')), 'message');
  await page.keyboard.press('Control+z'); expect((await S(() => window.kh.S.project.tracks[0].clips.length)) === 2, 'Annuler rend les deux clips');
});
test('CN02', 'Consolider (V27)', 'Consolider un instrument : nouvelle piste audio juste en dessous, même son ; depuis le menu du clip', async () => {
  await v27();
  const n0 = await S(() => { const k = window.kh; k.S.project = window.qa.only(1); k.S.project.loop = false; k.S.selTrack = k.S.project.tracks[0].id; k.S.selClip = k.S.project.tracks[0].clips[0].id; k.resetHistory(); k.commit(); return k.S.project.tracks.length; });
  const before = await S(async () => window.v21.rms(await window.v27.render(), 0.1, 3));
  await page.click('.lane .clip', { button: 'right' }); await page.click('.menu-list.ctx [data-ctx=consolidate]');
  await page.waitForFunction(n => window.kh.S.project.tracks.length === n + 1, n0);
  const r = await S(() => { const p = window.kh.S.project; return { names: p.tracks.map(t => t.type + ':' + t.name), src: p.tracks[0].clips.length, dst: p.tracks[1].clips.length, sel: window.kh.S.selTrack === p.tracks[1].id }; });
  expect(r.names[1].startsWith('audio:') && r.names[1].endsWith('(audio)') && r.src === 0 && r.dst === 1 && r.sel, 'piste audio créée : ' + JSON.stringify(r));
  const after = await S(async () => window.v21.rms(await window.v27.render(), 0.1, 3));
  near(after / before, 1, 0.1, 'même volume après consolidation');
  await page.keyboard.press('Control+z'); expect((await S(() => window.kh.S.project.tracks.length)) === n0, 'Annuler');
});
test('V27L', 'Voix (V27)', 'Trois langues, et édition fine au doigt (téléphone) : onglets, repères, points, notes', async () => {
  await v27(); await S(() => { window.v27.sung('v27l', [[60, 0.5], [64, 0.5]]); window.v27.open('v27l'); });
  for (const [l, tabs, voice] of [['en', 'Sound,Warp,Envelope,Voice notes', 'Voice'], ['es', 'Sonido,Warp,Envolvente,Notas de la voz', 'Voz'], ['fr', 'Son,Warp,Enveloppe,Notes de la voix', 'Voix']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await page.waitForSelector('.finetabs');
    expect((await page.$$eval('.finetabs [role=tab]', e => e.map(x => x.textContent))).join() === tabs, `onglets (${l})`);
    for (const k of ['warp', 'env', 'voice']) { await fineTab(k); const txt = await page.innerText('.fine'); expect(!/\b(wm|env|flex|algo|fine)\.[a-zA-Z]/.test(txt), `texte manquant (${l}, ${k}) : ` + txt.match(/\b(wm|env|flex|algo|fine)\.\S+/)); }
    await S(() => window.kh.showRack(window.kh.S.project.tracks[0].id)); await page.waitForSelector('#fx[open]');
    expect((await page.getAttribute('#fx [data-role=voicefx]', 'label')).startsWith(voice), `menu Voix (${l})`);
    await page.keyboard.press('Escape'); await fineTab('sound');
  }
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.addInitScript(PAGE_HELPERS); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg);
    await pg.evaluate(() => { const k = window.kh, sr = 44100, b = new AudioBuffer({ length: sr * 2, numberOfChannels: 1, sampleRate: sr }), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = 0.3 * Math.sin(2 * Math.PI * (i < sr ? 262 : 330) * i / sr) * Math.min(1, (i % sr) / 800);
      k.buffers.set('mob', b); const t = k.S.project.tracks[4]; t.clips = [{ id: 'mc', name: 'S', start: 0, len: 16, offset: 0, bufferId: 'mob', gain: 1, warp: true, srcBpm: k.S.project.bpm, marks: [{ t: 1, b: 8 }], env: [{ s: 4, v: 0.5 }] }];
      k.S.selTrack = t.id; k.S.selClip = 'mc'; k.S.tab = 'editor'; k.commit(); k.v27.voice.analyzeFlex(); });
    for (const [k, sel] of [['warp', '.wmark'], ['env', '.envpt'], ['voice', '.fxnote']]) {
      await pg.evaluate(k => { window.kh.v27.fine.tab = k; window.kh.emit(); }, k); await pg.waitForSelector(sel);
      const small = await pg.$$eval(`.finetabs [role=tab], .fine button, .fine select`, e => e.filter(b => b.offsetParent && !b.classList.contains('wmark') && !b.classList.contains('fxnote') && !b.classList.contains('envpt') && b.getBoundingClientRect().height < 35.5).map(b => b.textContent.slice(0, 20) || b.className));
      expect(!small.length, `${k} : commandes trop petites au doigt : ` + small.slice(0, 3));
      const hit = await pg.$eval(sel, b => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height); });
      expect(hit >= (k === 'voice' ? 24 : 22), `${k} : cible trop petite (${hit})`);
    }
    // Toucher-glisser un repère au doigt.
    await pg.evaluate(() => { window.kh.v27.fine.tab = 'warp'; window.kh.emit(); }); await pg.waitForSelector('.wmark');
    const m = await pg.$eval('.wmark', b => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    const cdp = await ctx2.newCDPSession(pg);
    const touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: m[1] }] });
    await touch('touchStart', m[0]); for (let i = 1; i <= 5; i++) await touch('touchMove', m[0] + i * 6); await touch('touchEnd'); await pg.waitForTimeout(150);
    const b = await pg.evaluate(() => window.kh.S.project.tracks[4].clips[0].marks[0].b); expect(b > 8, 'repère déplacé au doigt : ' + b);
    const over = await pg.$eval('#panel', d => d.scrollWidth > d.clientWidth + 1); expect(!over, 'l’éditeur déborde en largeur sur téléphone');
  } finally { await ctx2.close(); }
});


// ============ V28 — MIDI créatif : groove (GV), outils MIDI (MT), capture (CQ), pistes armées et zones (MZ), MPE (XE), assigner partout (LN), pas à pas (SQ), accord mémorisé (CM) ============
/** Outils de test V28 : clip de notes simple sur une piste (son pur), ouvert dans l'éditeur ; espion des notes jouées. */
async function v28(notes, ti = 1) {
  await page.evaluate(([notes, ti]) => {
    const k = window.kh, tr = k.S.project.tracks[ti], c = tr.clips[0];
    tr.clips.length = 1; c.notes = notes.map(([p, s, l = 1, v = 0.8]) => ({ p, s, l, v })); c.len = c.patLen = 16;
    k.S.selTrack = tr.id; k.S.selClip = c.id; k.S.tab = 'editor'; k.S.grid = '16'; k.resetHistory(); k.commit();
    window.v28 = {
      clip: () => k.S.project.tracks[ti].clips[0],
      notes: () => k.S.project.tracks[ti].clips[0].notes.map(n => [n.p, +n.s.toFixed(3), +n.l.toFixed(3), n.v]).sort((a, b) => a[1] - b[1] || a[0] - b[0]),
      /** Projet d'écoute : la seule piste `ti`, son pur sans effet, 120 BPM. */
      solo() { const p = JSON.parse(JSON.stringify(k.S.project)); p.tracks = [p.tracks[ti]]; p.bpm = 120; p.loop = false; p.tempos = []; p.master = 1; const tr = p.tracks[0]; tr.rev = 0; tr.dly = 0; tr.chorus = 0; tr.inserts = []; eval(window.__PURE); return p; },
      spy() { const log = []; if (!k.engine.noteOn0) k.engine.noteOn0 = k.engine.noteOn; k.engine.noteOn = (tr, m, v, x) => { log.push([tr.name, m]); }; return (window.v28.log = log); },
    };
  }, [notes, ti]);
  await tab('editor'); await page.waitForSelector('.pr, .sgrid');
}
const openMidiIn = async ti => { const id = await page.evaluate(ti => window.kh.S.project.tracks[ti].id, ti); await page.click(`.head[data-id="${id}"] .tmore`); await page.click(`.head[data-id="${id}"] [data-act=midiin]`); await page.waitForSelector('#midiin[open]'); };
const onsets = () => S(() => window.qa.onsets(window.v28.solo(), 0.02, 0.025));

test('GV01', 'Groove (V28)', 'Groove swing 66 % sur un clip de notes : la 2e double-croche est retardée à l’écoute, dosage à 50 %, notes inchangées', async () => {
  await v28([[60, 0, 0.5], [60, 1, 0.5], [60, 4, 0.5], [60, 5, 0.5]]);
  const o0 = await onsets(); near(o0[1] - o0[0], 0.125, 0.004, 'sans groove');
  await openMenu('gmenu'); await page.selectOption('.gmenu [data-role=groove]', 'sw66'); await sleep(120);
  expect(JSON.stringify((await proj()).tracks[1].clips[0].groove) === '{"id":"sw66","amt":1}', 'groove enregistré dans le clip');
  const o1 = await onsets(); near(o1[1] - o1[0], 0.165, 0.005, 'avec swing 66 %, 2e note'); near(o1[2] - o1[0], 0.5, 0.004, 'le temps suivant reste à sa place');
  expect(JSON.stringify(await S(() => window.v28.notes())) === JSON.stringify([[60, 0, 0.5, 0.8], [60, 1, 0.5, 0.8], [60, 4, 0.5, 0.8], [60, 5, 0.5, 0.8]]), 'les notes ne bougent pas tant qu’on n’applique pas');
  await openMenu('gmenu'); await setSlider('.gmenu', 'Dosage', 0.5); await sleep(80);
  near((await proj()).tracks[1].clips[0].groove.amt, 0.5, 0.001, 'dosage enregistré');
  const o2 = await onsets(); near(o2[1] - o2[0], 0.145, 0.005, 'avec dosage 50 %');
  expect(/Swing ternaire/.test(await page.textContent('[data-act=gmenu]')), 'le bouton affiche le groove choisi');
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  expect(!(await proj()).tracks[1].clips[0].groove, 'annulation');
});
test('GV02', 'Groove (V28)', 'Appliquer pour de bon : les notes prennent la place du groove, le clip ne le suit plus, l’écoute est la même', async () => {
  await v28([[60, 0, 0.5], [60, 1, 0.5], [60, 4, 0.5], [60, 5, 0.5]]);
  await openMenu('gmenu'); await page.selectOption('.gmenu [data-role=groove]', 'sw66'); await sleep(100);
  const before = await onsets();
  await openMenu('gmenu'); await page.click('.gmenu [data-act=gcommit]'); await sleep(100);
  const c = (await proj()).tracks[1].clips[0]; expect(!c.groove, 'le clip ne suit plus de groove');
  const n = await S(() => window.v28.notes()); near(n[1][1], 1.32, 0.001, 'note déplacée'); expect(n[1][3] < 0.8, 'note plus douce : ' + n[1][3]);
  const after = await onsets(); near(after[1] - after[0], before[1] - before[0], 0.003, 'même écoute');
  await page.keyboard.press('Control+z'); expect((await S(() => window.v28.notes()))[1][1] === 1, 'annulation');
});
test('GV03', 'Groove (V28)', 'Batterie : groove boom bap retarde les contretemps à l’écoute ; pas d’« appliquer pour de bon » (la grille ne peut pas garder l’écart)', async () => {
  await S(() => { const k = window.kh, t = k.S.project.tracks[0], c = t.clips[0]; t.clips.length = 1; c.len = 16; c.drums = c.drums.map((r, i) => r.map((_, s) => +(i === 0 && s < 2))); k.S.selTrack = t.id; k.S.selClip = c.id; k.commit(); });
  await tab('editor'); await page.waitForSelector('.dgrid');
  const ratio = () => S(async () => {
    const p = window.qa.only(0, (p, t) => { p.bpm = 120; p.swing = 0; t.rev = 0; t.clips[0] = JSON.parse(JSON.stringify(window.kh.S.project.tracks[0].clips[0])); });
    const b = await window.kh.renderOffline(p), d = b.getChannelData(0), sr = b.sampleRate; const hf = (t0, t1) => { let e = 0; for (let i = Math.floor(t0 * sr); i < t1 * sr; i++) e += (d[i] - d[i - 1]) ** 2; return e; };
    return hf(0.125, 0.148) / (hf(0.152, 0.175) + 1e-12);
  });
  expect((await ratio()) > 2, 'sans groove, le 2e coup est sur la double-croche');
  await openMenu('gmenu'); await page.selectOption('.gmenu [data-role=groove]', 'boombap'); await sleep(100);
  const r = await ratio(); expect(r < 0.5, 'avec boom bap, le 2e coup est retardé (' + r.toFixed(2) + ')');
  await openMenu('gmenu'); expect(!(await page.$('.gmenu [data-act=gcommit]')), 'pas de bouton « Appliquer pour de bon » en batterie');
  expect(await page.$('.gmenu [data-act=gextract]'), 'on peut tirer un groove d’une batterie');
});
test('GV04', 'Groove (V28)', 'Tirer le groove d’un jeu (notes ou son enregistré), le donner à un autre clip, le retrouver après rechargement, le supprimer', async () => {
  await v28([[60, 0, 0.5, 1], [60, 2.2, 0.5, 0.5], [60, 4, 0.5, 1], [60, 6.2, 0.5, 0.5], [60, 8, 0.5, 1], [60, 10.2, 0.5, 0.5]]);
  await openMenu('gmenu'); await page.click('.gmenu [data-act=gextract]'); await sleep(150);
  let p = await proj(); expect(p.grooves?.length === 1 && /Groove de/.test(p.grooves[0].name), 'groove ajouté au projet : ' + JSON.stringify(p.grooves?.map(g => g.name)));
  near(p.grooves[0].pts[2].d, 0.2, 0.001, 'retard mesuré sur la 3e double-croche'); expect(p.grooves[0].pts[2].v < 1, 'accent plus doux mesuré');
  expect(p.tracks[1].clips[0].groove?.id === p.grooves[0].id, 'le clip suit le groove tiré');
  // Sur un autre clip (la batterie), il apparaît dans « Mes grooves ».
  await S(() => { const k = window.kh, t = k.S.project.tracks[0]; k.S.selTrack = t.id; k.S.selClip = t.clips[0].id; k.commit(); }); await page.waitForSelector('.dgrid');
  await openMenu('gmenu');
  const mine = await page.$$eval('.gmenu [data-role=groove] optgroup:last-of-type option', o => o.map(x => x.textContent)); expect(mine.length === 1 && /Groove de/.test(mine[0]), 'Mes grooves : ' + mine);
  await page.selectOption('.gmenu [data-role=groove]', p.grooves[0].id); await sleep(100);
  // Groove tiré d'un son enregistré (attaques en retard).
  await v27(); const gid = await S(() => { const k = window.kh; window.v27.hits('gvh', [0, 0.15, 0.25, 0.4, 0.5, 0.65], 1.2); const t = k.S.project.tracks[4]; t.clips = [{ id: 'gva', name: 'Prise', start: 0, len: 16, offset: 0, bufferId: 'gvh', gain: 1 }]; k.S.project.bpm = 120; k.S.selTrack = t.id; k.S.selClip = 'gva'; k.commit(); return k.v28.midi.extractGroove(); });
  p = await proj(); const g2 = p.grooves.find(g => g.id === gid); expect(g2, 'groove tiré du son'); near(g2.pts[1].d, 0.2, 0.06, 'retard mesuré dans le son (2e double-croche)'); near(g2.pts[0].d, 0, 0.06, 'temps à sa place');
  await S(() => window.kh.store.saveNow()); await page.reload(); await page.waitForSelector('.clip'); await settle(page); await closeWelcome(page);
  p = await proj(); expect(p.grooves?.length === 2 && p.tracks[0].clips[0].groove?.id === p.grooves[0].id, 'grooves et réglage retrouvés après rechargement : ' + JSON.stringify([p.grooves?.map(g => g.id), p.tracks[0].clips[0]?.groove]));
  await S(() => { const k = window.kh, t = k.S.project.tracks[0]; k.S.selTrack = t.id; k.S.selClip = t.clips[0].id; k.S.tab = 'editor'; k.commit(); }); await tab('editor'); await page.waitForSelector('.dgrid');
  await openMenu('gmenu'); await page.click('.gmenu [data-act=gdelete]'); await sleep(100);
  p = await proj(); expect(p.grooves.length === 1 && !p.tracks[0].clips[0].groove && !p.tracks[1].clips[0].groove, 'groove supprimé partout');
});

test('MT01', 'Outils MIDI (V28)', 'Strum : un accord s’égrène vers le haut puis vers le bas, la fin reste, annulable', async () => {
  await v28([[60, 0, 8], [64, 0, 8], [67, 0, 8]]);
  await openMenu('mtmenu'); await setSlider('.mtmenu', 'Écart', 0.5); await page.click('.mtmenu [data-act=strumup]'); await sleep(80);
  expect(JSON.stringify(await S(() => window.v28.notes())) === JSON.stringify([[60, 0, 8, 0.8], [64, 0.5, 7.5, 0.8], [67, 1, 7, 0.8]]), 'vers le haut : ' + JSON.stringify(await S(() => window.v28.notes())));
  expect(!(await page.$('.mtmenu[open]')), 'le menu se ferme après l’outil');
  await page.keyboard.press('Control+z');
  await openMenu('mtmenu'); await page.click('.mtmenu [data-act=strumdown]'); await sleep(80);
  const n = await S(() => window.v28.notes()); expect(n[0][0] === 67 && n[0][1] === 0 && n[2][0] === 60 && n[2][1] === 1, 'vers le bas (la note haute d’abord) : ' + JSON.stringify(n));
  expect(/égrenés/.test(await page.textContent('#toast')), 'message');
});
test('MT02', 'Outils MIDI (V28)', 'Rythme euclidien 3 sur 8 en croches sur un accord tenu : tresillo (0, 6, 12), à l’écoute aussi', async () => {
  await v28([[60, 0, 16], [64, 0, 16]]);
  await openMenu('mtmenu');
  await page.selectOption('.mtmenu [data-role=mtk]', '3'); await page.selectOption('.mtmenu [data-role=mtn]', '8'); await page.selectOption('.mtmenu [data-role=mtdiv]', '2');
  await page.click('.mtmenu [data-act=rhythm]'); await sleep(80);
  const n = await S(() => window.v28.notes()); expect(JSON.stringify([...new Set(n.map(x => x[1]))]) === '[0,6,12]' && n.length === 6, 'tresillo : ' + JSON.stringify(n));
  const o = await onsets(); expect(o.length === 3, 'trois coups entendus : ' + o.map(x => x.toFixed(3))); near(o[1] - o[0], 0.75, 0.005, '2e coup');
  await openMenu('mtmenu'); await page.selectOption('.mtmenu [data-role=mtrot]', '1'); await page.click('.mtmenu [data-act=rhythm]'); await sleep(80);
  expect(/sur 8/.test(await page.textContent('#toast')), 'message du rythme');
});
test('MT03', 'Outils MIDI (V28)', 'Variation : quelques notes changent dans la gamme, la 1re de la mesure reste, chaque clic donne une autre version', async () => {
  await S(() => { const p = window.kh.S.project; p.key = 0; p.scale = 'major'; });
  const mel = [[60, 0], [62, 2], [64, 4], [65, 6], [67, 8], [69, 10], [71, 12], [72, 14]];
  await v28(mel);
  await openMenu('mtmenu'); await setSlider('.mtmenu', 'Intensité', 1); await page.click('.mtmenu [data-act=vary]'); await sleep(80);
  const a = await S(() => window.v28.notes()); expect(a[0][0] === 60, '1re note gardée');
  expect(a.some((n, i) => n[0] !== mel[i][0] || n[3] !== 0.8), 'quelque chose a changé');
  expect(a.every(n => [0, 2, 4, 5, 7, 9, 11].includes(n[0] % 12)), 'tout reste dans la gamme : ' + a.map(n => n[0]));
  await page.keyboard.press('Control+z'); await openMenu('mtmenu'); await page.click('.mtmenu [data-act=vary]'); await sleep(80);
  const b = await S(() => window.v28.notes()); expect(JSON.stringify(a) !== JSON.stringify(b), 'une autre version au clic suivant');
});
test('MT05', 'Outils MIDI (V28)', 'Un menu ouvert (Outils MIDI, Groove) reste ouvert quand l’écran se redessine tout seul ; un outil lancé le referme', async () => {
  await v28([[60, 0], [64, 4]]);
  await openMenu('mtmenu'); await page.waitForSelector('.mtmenu[open]');
  await S(() => { window.kh.emit(); }); await sleep(150);
  expect(!!(await page.$('.mtmenu[open]')), 'Outils MIDI refermé par un redessin');
  expect(await page.isVisible('.mtmenu [data-act=vary]'), 'outil visible');
  await page.click('.mtmenu [data-act=strumup]'); await sleep(120); expect(!(await page.$('.mtmenu[open]')), 'refermé après l’outil');
  await openMenu('gmenu'); await page.waitForSelector('.gmenu[open]'); await S(() => { window.kh.emit(); }); await sleep(150);
  expect(!!(await page.$('.gmenu[open]')), 'Groove refermé par un redessin'); await page.keyboard.press('Escape');
});
test('MT04', 'Outils MIDI (V28)', 'Hasard : force et placement bougent sans sortir du clip ; hauteur à 0 = mêmes notes ; annulable', async () => {
  await v28(Array.from({ length: 8 }, (_, i) => [60 + (i % 2) * 7, i * 2, 1]));
  await openMenu('mtmenu'); await setSlider('.mtmenu', 'Hauteur', 0); await setSlider('.mtmenu', 'Force', 1); await setSlider('.mtmenu', 'Placement', 1);
  await page.click('.mtmenu [data-act=randomize]'); await sleep(80);
  const n = await S(() => window.v28.notes());
  expect(n.every(x => x[0] === 60 || x[0] === 67), 'hauteurs inchangées'); expect(new Set(n.map(x => x[3])).size > 2, 'forces variées');
  expect(n.some((x, i) => x[1] % 2 !== 0), 'placements bougés'); expect(n.every(x => x[1] >= 0 && x[1] + x[2] <= 16), 'dans le clip');
  await page.keyboard.press('Control+z'); expect((await S(() => window.v28.notes())).every(x => x[3] === 0.8 && x[1] % 2 === 0), 'annulation');
});

test('CQ01', 'Capture (V28)', 'Capturer après coup à l’arrêt : les notes jouées sans enregistrer deviennent un clip (nouvelle piste si la place est prise), Maj+R', async () => {
  await S(() => { const k = window.kh, t = k.S.project.tracks[1]; k.S.selTrack = t.id; k.S.selClip = ''; k.engine.seek(0); k.commit(); }); await sleep(200);
  const play = async (m, ms) => { await page.evaluate(m => window.kh.onMidi([0x90, m, 100]), m); await sleep(ms); await page.evaluate(m => window.kh.onMidi([0x80, m, 0]), m); await sleep(60); };
  await play(60, 200); await play(64, 200); await play(67, 400);
  const n0 = (await proj()).tracks.length;
  await page.click('#bCapture'); await sleep(150);
  const p = await proj(); expect(p.tracks.length === n0 + 1, 'nouvelle piste (la place était prise)');
  const tr = p.tracks[2]; expect(/capture/.test(tr.name) && tr.synth.preset === p.tracks[1].synth.preset, 'piste « (capture) » au même son : ' + tr.name);
  const c = tr.clips[0]; expect(c.notes.map(n => n.p).join() === '60,64,67', 'trois notes : ' + c.notes.map(n => n.p));
  const step = 15 / p.bpm; near(c.notes[1].s - c.notes[0].s, 0.26 / step, 0.6, 'écart entre les notes respecté'); expect(c.start === 0, 'à la tête de lecture');
  expect(await S(() => window.kh.S.selClip) === c.id, 'le clip capturé est choisi');
  await page.keyboard.press('Shift+R'); await sleep(100); expect(/Rien à capturer/.test(await page.textContent('#toast')), 'rien de nouveau à capturer');
  await play(62, 150); await page.keyboard.press('Shift+R'); await sleep(150);
  expect((await proj()).tracks.length === n0 + 2, 'Maj+R capture aussi'); expect(!(await S(() => window.kh.engine.recording)), 'sans lancer l’enregistrement');
  await page.keyboard.press('Control+z'); expect((await proj()).tracks.length === n0 + 1, 'annulable');
});
test('CQ02', 'Capture (V28)', 'Capturer ce qui a été joué pendant la lecture : chaque note garde sa place dans le morceau ; batterie aussi', async () => {
  await S(() => { const k = window.kh, p = k.S.project; p.loop = false; p.tracks[1].clips = []; p.tracks[0].clips = []; k.S.selTrack = p.tracks[1].id; k.commit(); k.engine.seek(16); });
  await S(() => window.kh.engine.play()); await sleep(300);
  const at = []; for (const m of [60, 62]) { at.push(await S(() => window.kh.engine.currentStep())); await page.evaluate(m => window.kh.onMidi([0x90, m, 90]), m); await sleep(250); await page.evaluate(m => window.kh.onMidi([0x80, m, 0]), m); await sleep(100); }
  await S(() => window.kh.engine.stop());
  await page.click('#bCapture'); await sleep(150);
  const c = (await proj()).tracks[1].clips[0]; expect(c, 'clip sur la piste jouée (place libre)');
  near(c.start + c.notes[0].s, at[0], 0.6, 'la 1re note est à sa place dans le morceau'); near(c.start + c.notes[1].s, at[1], 0.6, 'la 2e aussi');
  expect(c.start === 16, 'le clip commence à la mesure jouée : ' + c.start);
  await S(() => { const k = window.kh; k.S.selTrack = k.S.project.tracks[0].id; k.engine.seek(0); }); await sleep(100);
  for (const m of [36, 38, 36]) { await page.evaluate(m => window.kh.onMidi([0x99, m, 120]), m); await sleep(130); }
  await page.click('#bCapture'); await sleep(150);
  const d = (await proj()).tracks[0].clips[0]; expect(d?.drums, 'clip de batterie capturé');
  expect(d.drums[0].filter(Boolean).length === 2 && d.drums[2].filter(Boolean).length === 1, 'pads joués retrouvés : ' + d.drums.map(r => r.filter(Boolean).length).join());
});

test('MZ01', 'Entrée MIDI (V28)', 'Armer deux pistes depuis leur en-tête : le clavier MIDI joue les deux ensemble, plus la piste choisie non armée', async () => {
  await S(() => window.v28 ? 0 : 0); await v28([[60, 0]]);
  const log = await S(() => { window.v28.spy(); return true; });
  await page.click(`.head[data-id="${await S(() => window.kh.S.project.tracks[1].id)}"] [data-act=arm]`);
  await page.click(`.head[data-id="${await S(() => window.kh.S.project.tracks[2].id)}"] [data-act=arm]`);
  let p = await proj(); expect(p.tracks[1].midiIn?.arm && p.tracks[2].midiIn?.arm, 'pistes armées enregistrées');
  expect(await page.getAttribute(`.head[data-id="${p.tracks[1].id}"] [data-act=arm]`, 'aria-pressed') === 'true', 'bouton allumé');
  await S(() => { const k = window.kh; k.S.selTrack = k.S.project.tracks[3].id; k.commit(); });
  await S(() => window.kh.onMidi([0x90, 60, 100])); await S(() => window.kh.onMidi([0x80, 60, 0]));
  const names = await S(() => window.v28.log.map(x => x[0]));
  expect(names.join() === [p.tracks[1].name, p.tracks[2].name].join(), 'joué par les deux pistes armées seulement : ' + names);
  await page.click(`.head[data-id="${p.tracks[2].id}"] [data-act=arm]`); await page.click(`.head[data-id="${p.tracks[1].id}"] [data-act=arm]`);
  p = await proj(); expect(!p.tracks[1].midiIn && !p.tracks[2].midiIn, 'désarmées : plus de réglage enregistré');
  await S(() => { const k = window.kh; k.S.selTrack = k.S.project.tracks[3].id; window.v28.log.length = 0; k.onMidi([0x90, 62, 100]); k.onMidi([0x80, 62, 0]); });
  expect((await S(() => window.v28.log.map(x => x[0]))).join() === p.tracks[3].name, 'sans piste armée, la piste choisie joue');
});
test('MZ02', 'Entrée MIDI (V28)', 'Partager le clavier : basse sous Do 4, accords à partir de Do 4, réglés dans la fenêtre « Entrée MIDI »', async () => {
  await v28([[60, 0]]); await S(() => { window.v28.spy(); });
  const ids = await S(() => window.kh.S.project.tracks.map(t => t.id));
  await openMidiIn(1);
  await page.click('#midiin [data-act=miarm]'); await page.selectOption('#midiin [data-role=mihi]', '59'); await page.keyboard.press('Escape');
  await openMidiIn(2);
  await page.click('#midiin [data-act=miarm]'); await page.selectOption('#midiin [data-role=milo]', '60');
  expect(/Pistes armées/.test(await page.textContent('#midiin [data-role=miarmed]')), 'liste des pistes armées');
  await page.keyboard.press('Escape');
  const p = await proj(); expect(JSON.stringify(p.tracks[1].midiIn) === '{"ch":0,"lo":0,"hi":59,"arm":true}' && p.tracks[2].midiIn.lo === 60, 'zones enregistrées : ' + JSON.stringify([p.tracks[1].midiIn, p.tracks[2].midiIn]));
  await S(() => { for (const m of [40, 72]) { window.kh.onMidi([0x90, m, 100]); window.kh.onMidi([0x80, m, 0]); } });
  const log = await S(() => window.v28.log); expect(JSON.stringify(log) === JSON.stringify([[p.tracks[1].name, 40], [p.tracks[2].name, 72]]), 'chaque zone sa piste : ' + JSON.stringify(log));
  // Fenêtre : focus revient au bouton ⋯, « Tout le clavier » remet la zone.
  await openMidiIn(1); await page.click('#midiin [data-act=mifull]'); await page.keyboard.press('Escape');
  expect((await proj()).tracks[1].midiIn.hi === 127, 'tout le clavier');
});
test('MZ03', 'Entrée MIDI (V28)', 'Canaux : la piste sur le canal 2 n’écoute que le canal 2 (deux claviers ou un clavier partagé)', async () => {
  await v28([[60, 0]]); await S(() => { window.v28.spy(); const m = window.kh.v28.midi, t = window.kh.S.project.tracks; m.setMidiIn(t[1].id, { arm: true, ch: 2 }); m.setMidiIn(t[2].id, { arm: true, ch: 3 }); });
  await S(() => { const k = window.kh; k.onMidi([0x91, 50, 100]); k.onMidi([0x81, 50, 0]); k.onMidi([0x92, 70, 100]); k.onMidi([0x82, 70, 0]); k.onMidi([0x90, 65, 100]); k.onMidi([0x80, 65, 0]); });
  const p = await proj(), log = await S(() => window.v28.log);
  expect(JSON.stringify(log) === JSON.stringify([[p.tracks[1].name, 50], [p.tracks[2].name, 70]]), 'canal 2 → piste 1, canal 3 → piste 2, canal 1 → personne : ' + JSON.stringify(log));
  await S(() => window.kh.onMidi([0x90, 65, 100])); await S(() => window.kh.onMidi([0x80, 65, 0]));
  // Clavier de l'ordinateur (pas de canal) : les pistes armées le reçoivent.
  await S(() => { window.v28.log.length = 0; window.kh.noteOn(60); window.kh.noteOff(60); });
  expect((await S(() => window.v28.log.length)) === 2, 'le clavier de l’ordinateur joue les pistes armées');
});

test('XE01', 'MPE (V28)', 'Clavier MPE : bend, pression et glisse d’une note sur son canal sont enregistrés dans la note, sans toucher la voisine', async () => {
  await v28([]); await S(() => { const k = window.kh; k.S.project.loop = false; k.S.project.countIn = false; k.engine.seek(0); });
  await openMidiIn(1);
  await page.click('#midiin [data-act=mpe]'); expect(await S(() => window.kh.v28.mpe.on), 'MPE activé');
  await page.selectOption('#midiin [data-role=mperange]', '48'); await page.keyboard.press('Escape');
  await S(() => window.kh.engine.play()); await S(() => { const k = window.kh; k.S.selTrack = k.S.project.tracks[1].id; }); await page.keyboard.press('r'); await sleep(200);
  await S(() => { const k = window.kh; k.onMidi([0x91, 60, 100]); k.onMidi([0x92, 67, 100]); });
  for (let i = 1; i <= 6; i++) { await page.evaluate(i => { const k = window.kh, b = 8192 + Math.round(i * 8191 / 48 / 6 * 2); k.onMidi([0xe1, b & 0x7f, b >> 7]); k.onMidi([0xd1, 20 * i]); k.onMidi([0xb1, 74, 10 * i]); }, i); await sleep(60); }
  await S(() => { const k = window.kh; k.onMidi([0x81, 60, 0]); k.onMidi([0x82, 67, 0]); }); await sleep(200);
  await page.keyboard.press('r'); await S(() => window.kh.engine.stop()); await sleep(200);
  const notes = (await proj()).tracks[1].clips.flatMap(c => c.notes || []);
  const a = notes.find(n => n.p === 60), b = notes.find(n => n.p === 67);
  expect(a && b, 'deux notes enregistrées : ' + JSON.stringify(notes.map(n => n.p)));
  expect(a.x?.pb?.length >= 3 && a.x.pr?.length >= 3 && a.x.sl?.length >= 3, 'expression de la note : ' + JSON.stringify(a.x));
  near(a.x.pb[a.x.pb.length - 1].v, 2, 0.05, 'bend final en demi-tons (± 48)'); near(a.x.pr[a.x.pr.length - 1].v, 120 / 127, 0.01, 'pression');
  expect(!b.x, 'la note voisine (autre canal) n’a pas bougé');
});
test('XE02', 'MPE (V28)', 'Expression enregistrée rejouée : une note qui monte d’une quinte par son bend sonne bien plus haut à la fin', async () => {
  await v27(); await v28([]);
  await S(() => { const c = window.v28.clip(); c.notes = [{ p: 60, s: 0, l: 16, v: 0.8, x: { pb: [{ s: 0, v: 0 }, { s: 4, v: 0 }, { s: 8, v: 7 }] } }]; window.kh.commit(); });
  const r = await S(async () => { const b = await window.kh.renderOffline(window.v28.solo(), false); return [window.v27.midiAt(b, 0.1), window.v27.midiAt(b, 1.5)]; });
  near(r[0], 60, 0.3, 'début : Do'); near(r[1], 67, 0.3, 'fin : Sol (une quinte plus haut)');
});

test('LN01', 'Assigner MIDI (V28)', 'Assigner un bouton du contrôleur à un réglage d’effet (fenêtre des effets) : le curseur et le son suivent', async () => {
  await addFx(1, 'delay');
  const insId = await S(() => window.kh.S.project.tracks[1].inserts.find(i => i.type === 'delay').id);
  await page.click('#fx [data-act=learn]'); expect(await S(() => document.body.classList.contains('learning')), 'mode assignation actif');
  const sl = await page.$('#fx .mappable input'); const key = await sl.getAttribute('data-map'); expect(key.startsWith('fx:') && key.includes(insId), 'réglage d’effet assignable : ' + key);
  const before = JSON.stringify((await proj()).tracks[1].inserts);
  const b = await sl.boundingBox(); await page.mouse.click(b.x + b.width * 0.9, b.y + b.height / 2);
  expect(await S(() => window.kh.learn.target) === key && JSON.stringify((await proj()).tracks[1].inserts) === before, 'le clic désigne sans modifier');
  expect(/bougez/.test(await page.textContent('#fx .learnbar')), 'consigne dans la fenêtre');
  await S(() => window.kh.onMidi([0xb0, 30, 100])); expect(await S(() => window.kh.learn.map['30']) === key, 'assignation enregistrée');
  await page.click('#fx [data-act=learn]');
  await S(() => window.kh.onMidi([0xb0, 30, 127])); await sleep(200);
  const [, , , k, min, max] = key.split(':'); const v = (await proj()).tracks[1].inserts.find(i => i.id === insId).p[k];
  near(v, +max, 1e-6, 'le réglage va au maximum'); near(+(await page.$eval(`#fx input[data-map="${key}"]`, e => e.value)), +max, 1e-6, 'le curseur suit à l’écran');
  await S(() => window.kh.onMidi([0xb0, 30, 0])); await sleep(150); near((await proj()).tracks[1].inserts.find(i => i.id === insId).p[k], +min, 1e-6, 'et au minimum');
});
test('LN02', 'Assigner MIDI (V28)', 'Assigner un réglage d’instrument (synthé du piano roll) : le contrôleur le pilote, retrouvé après rechargement', async () => {
  await v28([[60, 0]]); await S(() => { window.kh.S.synthOpen = true; window.kh.emit(); }); await page.waitForSelector('.synth [data-act=learn]');
  await page.click('.synth [data-act=learn]');
  const el = page.locator('.synth .mappable input[data-map^="syn:"]').first(); await el.scrollIntoViewIfNeeded(); const key = await el.getAttribute('data-map');
  const bb = await el.boundingBox(); await page.mouse.click(bb.x + 4, bb.y + bb.height / 2);
  await S(() => window.kh.onMidi([0xb0, 31, 1])); await page.click('.synth [data-act=learn]');
  await S(() => window.kh.onMidi([0xb0, 31, 127])); await sleep(200);
  const [, tid, k, , max] = key.split(':'); near((await proj()).tracks[1].synth[k], +max, 1e-6, `réglage ${k} piloté`);
  await S(() => window.kh.store.saveNow()); await page.reload(); await page.waitForSelector('.clip'); await settle(page); await closeWelcome(page);
  await S(() => window.kh.onMidi([0xb0, 31, 0])); await sleep(200);
  const [, , , min] = key.split(':').slice(1); near((await proj()).tracks.find(t => t.id === tid).synth[k], +key.split(':')[3], 1e-6, 'assignation retrouvée après rechargement');
});

test('SQ01', 'Pas à pas (V28)', 'Vue pas à pas d’un clip de notes : lignes dans la gamme, clic pose une note d’un pas, Maj = douce, glisser, clavier', async () => {
  await S(() => { const p = window.kh.S.project; p.key = 9; p.scale = 'minor'; }); await v28([[57, 0, 1]]);
  await page.click('[data-act=stepview]'); await page.waitForSelector('.sgrid');
  const rows = await page.$$eval('.sgrid .dlabel', e => e.map(x => x.textContent)); expect(rows.length === 16 && rows[15] === 'La3', 'lignes de La3 vers le haut : ' + rows.slice(-3));
  expect(rows.every(r => !/#|♯|b$/.test(r) || /Do#|Ré#|Fa#|Sol#/.test(r) === false), 'lignes dans la gamme de La mineur : ' + rows);
  expect(await page.getAttribute('.sgrid .cell[data-r="15"][data-s="0"]', 'aria-pressed') === 'true', 'la note existante est allumée');
  await page.click('.sgrid .cell[data-r="13"][data-s="4"]'); await page.click('.sgrid .cell[data-r="12"][data-s="8"]', { modifiers: ['Shift'] });
  let n = await S(() => window.v28.notes()); expect(JSON.stringify(n) === JSON.stringify([[57, 0, 1, 0.8], [60, 4, 1, 0.9], [62, 8, 1, 0.5]]), 'notes posées : ' + JSON.stringify(n));
  // Glisser sur une ligne pose une suite de notes.
  const a = await box('.sgrid .cell[data-r="11"][data-s="0"]'), z = await box('.sgrid .cell[data-r="11"][data-s="3"]');
  await page.mouse.move(a.x + 5, a.y + 5); await page.mouse.down(); await page.mouse.move(z.x + 5, z.y + 5, { steps: 6 }); await page.mouse.up();
  n = await S(() => window.v28.notes()); expect(n.filter(x => x[0] === 64).length === 4, 'quatre notes glissées : ' + JSON.stringify(n));
  await page.keyboard.press('Control+z'); expect((await S(() => window.v28.notes())).filter(x => x[0] === 64).length === 0, 'le glissé s’annule d’un coup');
  // Au clavier : flèches puis Entrée efface la note.
  await page.focus('.sgrid .cell[data-r="13"][data-s="4"]'); await page.keyboard.press('Enter');
  expect(!(await S(() => window.v28.notes())).some(x => x[0] === 60), 'Entrée efface'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
  expect((await S(() => window.v28.notes())).some(x => x[0] === 60 && x[1] === 5), 'flèche puis Entrée pose');
  await page.click('[data-act=stepup]'); expect((await page.$$eval('.sgrid .dlabel', e => e.map(x => x.textContent)))[15] === 'La4', 'une octave plus haut');
  await page.click('[data-act=rollview]'); await page.waitForSelector('.pr'); expect(await page.$$eval('.pr .note', e => e.length) === 3, 'retour au piano roll avec les mêmes notes');
});
test('SQ02', 'Pas à pas (V28)', 'Les notes posées en pas à pas s’entendent au bon moment ; la tête de lecture suit la grille', async () => {
  await S(() => { const p = window.kh.S.project; p.key = 0; p.scale = 'off'; }); await v28([[60, 0, 1]]);
  await page.click('[data-act=stepview]'); await page.waitForSelector('.sgrid');
  await page.click('.sgrid .cell[data-r="15"][data-s="4"]'); await page.click('.sgrid .cell[data-r="15"][data-s="8"]');
  const o = await onsets(); expect(o.length === 3, 'trois notes : ' + o.map(x => x.toFixed(3))); near(o[1] - o[0], 0.5, 0.005, '2e note sur le 2e temps');
  await S(() => { const k = window.kh; k.S.project.bpm = 30; k.engine.seek(8); k.engine.play(); }); await sleep(250);
  const ph = await page.$eval('.sgrid .ed-ph', e => e.offsetLeft), cell = await page.$eval('.sgrid .cell[data-r="15"][data-s="8"]', c => c.offsetLeft);
  await S(() => window.kh.engine.stop());
  expect(Math.abs(ph - cell) < 6, `tête de lecture au pas 9 (${ph} contre ${cell})`);
});

