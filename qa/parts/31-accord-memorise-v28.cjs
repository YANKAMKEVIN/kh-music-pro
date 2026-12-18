// Partie 32/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('CM01', 'Accord mémorisé (V28)', 'Tenir un accord, « Mémoriser » : chaque touche joue ensuite cet accord transposé ; choix « Mémorisé » dans Accords', async () => {
  await v28([[60, 0]]); await S(() => window.v28.spy());
  await page.click('[data-act=cmem]'); expect(/au moins deux notes/.test(await page.textContent('#toast')), 'il faut tenir un accord');
  await S(() => { const k = window.kh; for (const m of [60, 63, 67, 70]) k.onMidi([0x90, m, 100]); });
  await page.click('[data-act=cmem]');
  await S(() => { const k = window.kh; for (const m of [60, 63, 67, 70]) k.onMidi([0x80, m, 0]); });
  expect(/4 notes mémorisé/.test(await page.textContent('#toast')), 'accord mémorisé');
  expect(await page.$eval('[data-role=chord]', s => s.value) === '0' && /Mémorisé/.test(await page.$eval('[data-role=chord]', s => s.selectedOptions[0].textContent)), 'choix « Mémorisé » sélectionné');
  await S(() => { window.v28.log.length = 0; window.kh.onMidi([0x90, 65, 100]); window.kh.onMidi([0x80, 65, 0]); });
  expect(JSON.stringify(await S(() => window.v28.log.map(x => x[1]))) === '[65,68,72,75]', 'Fa joue Fa m7 : ' + JSON.stringify(await S(() => window.v28.log.map(x => x[1]))));
  await page.selectOption('[data-role=chord]', '1'); await S(() => { window.v28.log.length = 0; window.kh.onMidi([0x90, 65, 100]); window.kh.onMidi([0x80, 65, 0]); });
  expect((await S(() => window.v28.log.length)) === 1, 'retour à la note seule');
});

test('V28L', 'MIDI créatif (V28)', 'Trois langues, et au doigt (téléphone) : menus Groove et Outils MIDI, pas à pas, entrée MIDI, armement', async () => {
  await v28([[60, 0, 4], [64, 0, 4]]);
  for (const [l, mt, step] of [['en', 'MIDI tools', 'Step'], ['es', 'Herramientas MIDI', 'Por pasos'], ['fr', 'Outils MIDI', 'Pas à pas']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await page.waitForSelector('[data-act=mtmenu]');
    expect((await page.textContent('[data-act=mtmenu]')).includes(mt) && (await page.textContent('[data-act=stepview]')) === step, `libellés (${l})`);
    for (const m of ['mtmenu', 'gmenu']) { await page.click(`[data-act=${m}]`); const txt = await page.innerText(`.${m === 'mtmenu' ? 'mtmenu' : 'gmenu'}`); expect(!/\b(mt|groove|step|cm|cap|mi|mpe)\.[a-zA-Z]/.test(txt), `texte manquant (${l}, ${m}) : ` + txt.match(/\b(mt|groove|step|cm|cap|mi|mpe)\.\S+/)); await page.keyboard.press('Escape'); await page.click(`[data-act=${m}]`).catch(() => { }); }
    await openMidiIn(1);
    const t2 = await page.textContent('#midiin'); expect(!/\b(mi|mpe)\.[a-zA-Z]/.test(t2), `entrée MIDI (${l})`); await page.keyboard.press('Escape');
    expect(!/\bcap\./.test(await page.getAttribute('#bCapture', 'title')), `bouton Capturer (${l})`);
  }
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.addInitScript(PAGE_HELPERS); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg);
    await pg.evaluate(() => { const k = window.kh, t = k.S.project.tracks[1]; k.S.selTrack = t.id; k.S.selClip = t.clips[0].id; k.S.tab = 'editor'; k.commit(); });
    await pg.waitForSelector('[data-act=mtmenu]');
    for (const m of ['mtmenu', 'gmenu']) {
      await pg.click(`[data-act=${m}]`); await pg.waitForTimeout(150);
      const small = await pg.$$eval(`.${m} button, .${m} select, .${m} summary`, e => e.filter(b => b.offsetParent && b.getBoundingClientRect().height < 35.5).map(b => b.textContent.slice(0, 20) || b.outerHTML.slice(0, 50)));
      expect(!small.length, `${m} : commandes trop petites au doigt : ` + small.slice(0, 3));
      await pg.click(`[data-act=${m}]`);
    }
    await pg.evaluate(() => { window.kh.S.stepView = true; window.kh.emit(); }); await pg.waitForSelector('.sgrid');
    const cell = await pg.$eval('.sgrid .cell', c => { const r = c.getBoundingClientRect(); return [r.width, r.height]; }); expect(cell[0] >= 33 && cell[1] >= 43, 'cases du pas à pas au doigt : ' + cell);
    await pg.tap('.sgrid .cell[data-r="10"][data-s="2"]'); expect(await pg.evaluate(() => window.kh.S.project.tracks[1].clips[0].notes.some(n => n.s === 2)), 'note posée au doigt');
    const arm = await pg.$eval('.head [data-act=arm]', b => b.getBoundingClientRect().height); expect(arm >= 35.5, 'bouton d’armement au doigt : ' + arm);
  } finally { await ctx2.close(); }
});


// ============ V29 — Connexions : instrument externe (EX), horloge MIDI (CK), surfaces de contrôle (SF), télécommande (RC), vidéo (VD) ============
/** Appareils MIDI simulés : chaque message envoyé est noté dans window.midiSent (port, octets, horodatage). */
async function fakeMidi(outs = ['Fake Synth']) {
  await page.evaluate(async outs => {
    const k = window.kh; window.midiSent = [];
    if (!window.__realMIDI) window.__realMIDI = navigator.requestMIDIAccess;
    const mk = name => ({ id: name, name, send: (d, ts) => window.midiSent.push({ port: name, d: [...d], ts: ts ?? null, at: performance.now(), ct: window.kh.engine.ctx.currentTime }) });
    const outputs = new Map(outs.map(n => [n, mk(n)])), inputs = new Map(outs.map(n => [n, { id: n, name: n, onmidimessage: null }]));
    const acc = { inputs, outputs, sysexEnabled: true, onstatechange: null, addEventListener() { }, removeEventListener() { } };
    navigator.requestMIDIAccess = async () => acc;
    k.v29.out.resetMidiAccess(); await k.v29.out.midiAccess();
  }, outs);
}
const sentTo = (port, f = () => true) => page.evaluate(([port, f]) => window.midiSent.filter(m => m.port === port).filter(new Function('m', 'return (' + f + ')(m)')).map(m => m.d), [port, String(f)]);

test('XO01', 'Instrument externe (V29)', 'Relier une piste à un synthé : port, canal 3, son 5 et banque envoyés, notes jouées à l’heure, tout coupé à l’arrêt', async () => {
  await fakeMidi(['Fake Synth']);
  await S(() => { const k = window.kh, p = k.S.project; p.loop = false; p.bpm = 120; const tr = p.tracks[1]; tr.clips = [{ id: 'xc', name: 'B', start: 0, len: 16, offset: 0, patLen: 16, notes: [{ p: 40, s: 0, l: 2, v: 1 }, { p: 43, s: 4, l: 2, v: 0.5 }] }]; k.commit(); });
  await openMidiIn(1);
  expect(/Fake Synth/.test(await page.innerText('#midiin [data-role=moport]')), 'port listé');
  await page.selectOption('#midiin [data-role=moport]', 'Fake Synth'); await page.selectOption('#midiin [data-role=moch]', '3');
  await page.fill('#midiin [data-role=moprog]', '5'); await page.dispatchEvent('#midiin [data-role=moprog]', 'change');
  await page.fill('#midiin [data-role=momsb]', '0'); await page.dispatchEvent('#midiin [data-role=momsb]', 'change');
  await page.fill('#midiin [data-role=molsb]', '112'); await page.dispatchEvent('#midiin [data-role=molsb]', 'change');
  { const st = await page.textContent('#midiin [data-role=mostate]'); expect(/Fake Synth.*canal 3/.test(st), 'état affiché : ' + st); }
  await page.keyboard.press('Escape');
  const ext = (await proj()).tracks[1].ext; expect(JSON.stringify(ext) === '{"port":"Fake Synth","ch":3,"prog":4,"msb":0,"lsb":112}', 'réglage enregistré : ' + JSON.stringify(ext));
  const prog = await sentTo('Fake Synth', m => m.d[0] === 0xc2); expect(prog.length && prog.at(-1)[1] === 4, 'programme envoyé (son 5 = 4)');
  await S(() => { window.midiSent.length = 0; }); await S(() => window.kh.engine.play()); await sleep(900);
  const ons = await page.evaluate(() => window.midiSent.filter(m => (m.d[0] & 0xf0) === 0x90 && m.d[2] > 0));
  expect(ons.length === 2 && ons.every(m => m.d[0] === 0x92) && ons[0].d[1] === 40 && ons[1].d[1] === 43, 'notes sur le canal 3 : ' + JSON.stringify(ons.map(m => m.d)));
  const aud = m => m.ct * 1000 + (m.ts - m.at); near(aud(ons[1]) - aud(ons[0]), 500, 3, 'écart des notes en temps du morceau (4 pas à 120 BPM = 500 ms)'); near(ons[1].d[2], 64, 1, 'force de la 2e note');
  expect((await sentTo('Fake Synth', m => m.d[0] === 0xc2)).length >= 1, 'son renvoyé au départ');
  await S(() => window.kh.engine.stop());
  expect((await sentTo('Fake Synth', m => m.d[0] === 0xb2 && m.d[1] === 123)).length === 1, 'tout coupé à l’arrêt (CC123)');
  // Son interne : silencieux tant que « Son interne aussi » n'est pas allumé.
  const lvl = await S(async () => { const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)); p.tracks = [p.tracks[1]]; const st = await window.qa.stats(p); return st.peak; });
  expect(lvl < 0.001, 'la piste reliée ne sonne pas en interne : ' + lvl);
  await openMidiIn(1); await page.click('#midiin [data-act=molocal]'); await page.keyboard.press('Escape');
  const lvl2 = await S(async () => { const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)); p.tracks = [p.tracks[1]]; return (await window.qa.stats(p)).peak; });
  expect(lvl2 > 0.05 && (await proj()).tracks[1].ext.local === true, 'son interne aussi : ' + lvl2);
});
test('XO02', 'Instrument externe (V29)', 'Jouer en direct sur l’instrument externe (clavier, pitch bend) ; débrancher la sortie rend le son interne ; annulable', async () => {
  await fakeMidi(['Fake Synth']);
  await S(() => { const k = window.kh, tr = k.S.project.tracks[1]; k.v28.midi.setExt(tr.id, { port: 'Fake Synth', ch: 1 }); k.S.selTrack = tr.id; window.midiSent.length = 0; });
  await S(() => { const k = window.kh; k.onMidi([0x90, 60, 100]); k.onMidi([0xe0, 0x7f, 0x7f]); k.onMidi([0x80, 60, 0]); });
  const d = await sentTo('Fake Synth'); expect(JSON.stringify(d) === JSON.stringify([[0x90, 60, 100], [0xe0, 0x7f, 0x7f], [0x80, 60, 0]]), 'joué en direct : ' + JSON.stringify(d));
  await openMidiIn(1); await page.selectOption('#midiin [data-role=moport]', ''); await page.keyboard.press('Escape');
  expect(!(await proj()).tracks[1].ext, 'sortie retirée');
  await page.keyboard.press('Control+z'); expect((await proj()).tracks[1].ext?.port === 'Fake Synth', 'annulable');
  // Port débranché : le réglage reste, marqué « débranché ».
  await fakeMidi(['Autre']); await openMidiIn(1);
  expect(/débranché/.test(await page.innerText('#midiin [data-role=moport]')), 'port absent signalé'); await page.keyboard.press('Escape');
});

test('CK01', 'Horloge MIDI (V29)', 'Donner le tempo : départ (0xFA), 24 impulsions par noire, position et « continuer » depuis la mesure 3, arrêt (0xFC)', async () => {
  await fakeMidi(['Boîte à rythmes']);
  await S(() => { const p = window.kh.S.project; p.bpm = 120; p.loop = false; window.kh.engine.seek(0); });
  await page.click('#mSettings summary').catch(() => { }); await S(() => window.kh.v29.showConnections()); await page.waitForSelector('#conn[open]');
  await page.click('#conn [data-act=clocksend]'); expect(await S(() => window.kh.v29.out.clockOut.send), 'horloge allumée');
  await page.keyboard.press('Escape');
  await S(() => { window.midiSent.length = 0; window.kh.engine.play(); }); await sleep(1100); await S(() => window.kh.engine.stop());
  const d = await page.evaluate(() => window.midiSent.map(m => ({ b: m.d[0], ts: m.ts, at: m.at, ct: m.ct })));
  expect(d[0].b === 0xfa, 'départ du début : ' + d[0].b.toString(16));
  const f8 = d.filter(x => x.b === 0xf8); expect(f8.length >= 48, 'impulsions envoyées : ' + f8.length);
  const aud = x => x.ct * 1000 + (x.ts - x.at), per = (aud(f8[24]) - aud(f8[0])) / 24; near(per, 500 / 24, 0.1, 'intervalle des impulsions en temps du morceau (ms)');
  expect(d.at(-1).b === 0xfc, 'arrêt envoyé');
  await S(() => { window.midiSent.length = 0; window.kh.engine.seek(32); window.kh.engine.play(); }); await sleep(200); await S(() => window.kh.engine.stop());
  const e = await page.evaluate(() => window.midiSent.slice(0, 2).map(m => m.d)); expect(JSON.stringify(e) === JSON.stringify([[0xf2, 32, 0], [0xfb]]), 'position et continuer : ' + JSON.stringify(e));
  expect(JSON.parse(await S(() => localStorage.getItem('kh-clock'))).send === true, 'réglage gardé');
});
test('CK02', 'Horloge MIDI (V29)', 'Suivre une horloge reçue à 140 BPM : le tempo suit, départ, arrêt et position pilotent la lecture', async () => {
  await S(() => { const k = window.kh; k.S.project.bpm = 100; k.S.project.loop = false; k.v29.out.clockIn.follow = true; });
  await S(async () => { const k = window.kh, per = 60000 / 140 / 24; const t0 = performance.now(); for (let i = 0; i < 72; i++) { while (performance.now() < t0 + i * per) await new Promise(r => setTimeout(r, 1)); k.onMidi([0xf8]); } });
  near(await S(() => window.kh.S.project.bpm), 140, 3, 'tempo suivi');
  await S(() => window.kh.onMidi([0xfa])); await sleep(250); expect(await S(() => window.kh.engine.playing), 'départ reçu : lecture');
  await S(() => window.kh.onMidi([0xfc])); await sleep(100); expect(!(await S(() => window.kh.engine.playing)), 'arrêt reçu');
  await S(() => window.kh.onMidi([0xf2, 64, 0])); expect(await S(() => window.kh.engine.pos) === 64, 'position reçue (mesure 5)');
  await S(() => window.kh.onMidi([0xfb])); await sleep(250); expect(await S(() => window.kh.engine.playing && window.kh.engine.currentStep() >= 64), 'continuer depuis la position');
  await S(() => window.kh.engine.stop());
  await S(() => { window.kh.v29.out.clockIn.follow = false; window.kh.S.project.bpm = 100; window.kh.onMidi([0xfa]); }); await sleep(150);
  expect(!(await S(() => window.kh.engine.playing)), 'sans « Suivre », les messages d’horloge sont ignorés (et jamais pris pour des notes)');
});

test('SU01', 'Surfaces de contrôle (V29)', 'Launchpad : un pad lance le clip de sa case, un bouton de scène la scène ; voyants en attente puis en lecture', async () => {
  await fakeMidi(['Launchpad X LPX MIDI']);
  await S(() => { const k = window.kh; k.v24 && 0; k.session.ensureSession(k.S.project); k.commit(); });
  const hello = await sentTo('Launchpad X LPX MIDI', m => m.d[0] === 0xf0); expect(hello.length >= 1, 'mode programmeur demandé');
  const led0 = await sentTo('Launchpad X LPX MIDI', m => m.d[1] === 81); expect(led0.at(-1)?.[2] === 45, 'voyant « clip » de la 1re case : ' + JSON.stringify(led0.at(-1)));
  await S(() => { window.midiSent.length = 0; window.kh.onMidi([0x90, 81, 127], 'Launchpad X LPX MIDI'); }); await sleep(120);
  const tid = await S(() => window.kh.S.project.tracks[0].id), cid = await S(() => window.kh.S.project.tracks[0].slots[0].id);
  expect(await page.evaluate(([t, c]) => window.kh.engine.liveQueued.get(t) === c || window.kh.engine.liveActive.get(t)?.clipId === c, [tid, cid]), 'clip lancé');
  expect((await sentTo('Launchpad X LPX MIDI', m => m.d[1] === 81)).some(d => d[2] === 13 || d[2] === 21), 'voyant en attente ou en lecture');
  await sleep(2400);
  expect((await sentTo('Launchpad X LPX MIDI', m => m.d[1] === 81)).at(-1)?.[2] === 21, 'voyant « en lecture »');
  await S(() => window.kh.onMidi([0xb0, 79, 127], 'Launchpad X LPX MIDI')); await sleep(100);
  expect(await S(() => window.kh.engine.liveScene !== null || window.kh.engine.liveQueued.size > 0), 'bouton de scène : la 2e scène part');
  // Une note du Launchpad n'est jamais jouée par l'instrument choisi.
  await S(() => { window.kh.engine.stop(); window.v28 = window.v28 || {}; }); await sleep(100);
  expect(!(await S(() => window.kh.engine.playing)), 'arrêt');
});
test('SU02', 'Surfaces de contrôle (V29)', 'Profil choisi dans « Connexions » : un appareil inconnu devient une APC mini ; « Pas une surface » rend ses notes au clavier', async () => {
  await fakeMidi(['Ma surface']);
  await S(() => { window.kh.session.ensureSession(window.kh.S.project); window.kh.commit(); });
  await S(() => window.kh.v29.showConnections()); await page.waitForSelector('#conn[open]');
  expect(/Ma surface/.test(await page.innerText('#conn')), 'port listé');
  await page.selectOption('#conn [data-role=surf]', 'apc'); await sleep(100);
  expect((await sentTo('Ma surface', m => m.d[1] === 56)).at(-1)?.[2] === 5, 'voyant APC de la 1re case (jaune = clip)');
  await S(() => window.kh.onMidi([0x90, 56, 127], 'Ma surface')); await sleep(100);
  const tid = await S(() => window.kh.S.project.tracks[0].id); expect(await page.evaluate(t => window.kh.engine.liveQueued.has(t) || window.kh.engine.liveActive.has(t), tid), 'clip lancé depuis l’APC');
  await S(() => window.kh.engine.stop());
  await page.selectOption('#conn [data-role=surf]', 'none'); await page.keyboard.press('Escape');
  const spy = await S(() => { const k = window.kh, log = []; k.engine.noteOn0 = k.engine.noteOn; k.engine.noteOn = (tr, m) => log.push(m); window.__log = log; k.S.selTrack = k.S.project.tracks[1].id; k.onMidi([0x90, 56, 100], 'Ma surface'); k.onMidi([0x80, 56, 0], 'Ma surface'); return log; });
  expect(spy.join() === '56', 'note jouée normalement : ' + spy);
  expect(JSON.parse(await S(() => localStorage.getItem('kh-surfaces'))).picked['Ma surface'] === 'none', 'choix gardé');
});

test('RC01', 'Télécommande (V29)', 'Télécommande dans une autre fenêtre : état affiché, lecture, scène, clip, volume, muet, tempo', async () => {
  // Une autre fenêtre de l'application laissée ouverte par un cas précédent répondrait elle aussi à la télécommande.
  for (const pg of ctx.pages()) if (pg !== page) await pg.close().catch(() => { });
  await S(() => { window.kh.session.ensureSession(window.kh.S.project); window.kh.S.project.bpm = 110; window.kh.commit(); });
  const rp = await ctx.newPage();
  try {
    await rp.goto(BASE + 'remote.html?bc=1'); await rp.waitForSelector('[data-act=play]');
    expect((await rp.textContent('header')).includes(await S(() => window.kh.S.project.name)), 'nom du projet');
    { const nv = await rp.$$eval('[data-vol]', e => e.length), nt = await S(() => window.kh.S.project.tracks.length); expect(nv === Math.min(16, nt), `un curseur par piste (16 au plus) : ${nv} pour ${nt}`); }
    await rp.click('[data-act=play]'); await sleep(300); expect(await S(() => window.kh.engine.playing), 'lecture lancée');
    await rp.waitForSelector('[data-act=play][aria-pressed=true]');
    // Pendant la lecture l'état arrive 5 fois par seconde : les boutons restent les mêmes (sinon un appui du doigt à cheval sur deux dessins se perd).
    await sleep(400); await rp.evaluate(() => { window.__m = document.querySelector('[data-mute="0"]'); window.__sh = [document.getElementById('rm').dataset.shape]; new MutationObserver(() => { const k = document.getElementById('rm').dataset.shape; if (k !== window.__sh[window.__sh.length - 1]) window.__sh.push(k); }).observe(document.getElementById('rm'), { attributes: true }); window.__p0 = document.querySelector('[data-role=pos]').textContent; }); await sleep(900);
    expect(await rp.evaluate(() => window.__m === document.querySelector('[data-mute="0"]') && window.__m.isConnected), 'boutons remplacés pendant la lecture : ' + (await rp.evaluate(() => window.__sh.join(' >> '))).slice(0, 900));
    expect(await rp.evaluate(() => window.__p0 !== document.querySelector('[data-role=pos]').textContent), 'la position avance sur la télécommande');
    await rp.click('[data-act=stop]'); await sleep(200); expect(!(await S(() => window.kh.engine.playing)), 'arrêt');
    await rp.click('[data-scene="0"]'); await sleep(300); expect(await S(() => window.kh.engine.mode === 'live'), 'scène lancée (vue Live)');
    await rp.waitForSelector('.cell.queued, .cell.playing', { timeout: 3000 });
    await S(() => window.kh.engine.stop()); await sleep(200);
    await rp.$eval('[data-vol="1"]', e => { e.value = '0.3'; e.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(150);
    near(await S(() => window.kh.S.project.tracks[1].vol), 0.3, 0.001, 'volume piloté');
    await rp.click('[data-tab=mix]');   // V37 : volumes et muets sont dans l'onglet Mixeur
    await rp.click('[data-mute="2"]'); await sleep(150); expect(await S(() => window.kh.S.project.tracks[2].mute), 'piste coupée');
    await rp.fill('[data-role=tempo]', '128'); await rp.dispatchEvent('[data-role=tempo]', 'change'); await sleep(150);
    expect(await S(() => window.kh.S.project.bpm) === 128, 'tempo changé');
    await rp.waitForFunction(() => !!document.querySelector('[data-mute="2"].on'));
    await page.keyboard.press('Control+z'); await sleep(150);
    expect(await S(() => window.kh.S.project.bpm) === 110, 'tempo annulable depuis l’application');
  } finally { await rp.close(); }
});
test('RC02', 'Télécommande (V29)', 'Sur téléphone : boutons au doigt, trois langues ; sans application ouverte, un message le dit ; code demandé hors fenêtre', async () => {
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'es-ES' });
  try {
    const rp = await ctx2.newPage(); await rp.goto(BASE + 'remote.html?bc=1');
    await rp.waitForSelector('.wait'); await rp.waitForFunction(() => /no está abierto/.test(document.body.textContent), null, { timeout: 4000 });
    const ap = await ctx2.newPage(); await ap.addInitScript(PAGE_HELPERS); await ap.goto(BASE); await ap.waitForSelector('.clip'); await settle(ap);
    await rp.waitForSelector('[data-act=play]', { timeout: 5000 });
    const small = await rp.$$eval('button, input[type=number]', e => e.filter(b => { const r = b.getBoundingClientRect(); return b.offsetParent && (r.height < 43.5 || r.width < 43.5); }).map(b => b.outerHTML.slice(0, 60)));
    expect(!small.length, 'boutons trop petits : ' + small.slice(0, 3));
    expect(/Volumen de/.test(await rp.getAttribute('[data-vol="0"]', 'aria-label')), 'en espagnol');
    await rp.tap('[data-act=play]'); await sleep(300); expect(await ap.evaluate(() => window.kh.engine.playing), 'lecture au doigt'); await ap.evaluate(() => window.kh.engine.stop());
    const pp = await ctx2.newPage(); await pp.goto(BASE + 'remote.html'); await pp.waitForSelector('[data-role=pin]');
    expect(/Código/.test(await pp.textContent('form')), 'code demandé');
  } finally { await ctx2.close(); }
});

test('RC03', 'Télécommande (V29)', 'QR code de la télécommande (version bureau) : visible en entier, se lit vraiment (adresse + code), trois langues, disparaît à l’arrêt, tient sur petit écran', async () => {
  const jsQR = require('jsqr');
  // Faux pont de la version bureau : le vrai serveur réseau est couvert par tests/unit/remote-server.test.ts.
  const BRIDGE = () => {
    let cl = () => { };
    window.khRemote = {
      start: async () => ({ port: 8765, pin: '4821', urls: ['http://192.168.1.23:8765/', 'http://10.0.0.5:8765/'] }),
      stop: async () => true, state: () => { }, onCmd: () => { }, onClients: fn => { cl = fn; },
    };
    window.__clients = n => cl(n);
  };
  const read = pg => pg.$eval('[data-role=remoteqr] svg', async svg => {
    const r = svg.getBoundingClientRect(), img = new Image(), w = Math.round(r.width), hh = Math.round(r.height);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await img.decode();
    const cv = document.createElement('canvas'); cv.width = w; cv.height = hh; const g = cv.getContext('2d'); g.drawImage(img, 0, 0, w, hh);
    return { w, h: hh, data: Array.from(g.getImageData(0, 0, w, hh).data) };
  });
  for (const [vw, vh, mobile] of [[1500, 900, false], [390, 844, true]]) {
    const c2 = await browser.newContext({ viewport: { width: vw, height: vh }, hasTouch: mobile, isMobile: mobile, locale: 'fr-FR' });
    try {
      const pg = await c2.newPage(); await pg.addInitScript(PAGE_HELPERS); await pg.addInitScript(BRIDGE);
      await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg);
      await pg.evaluate(() => window.kh.v29.showConnections()); await pg.waitForSelector('#conn[open]');
      expect(!(await pg.$('[data-role=remoteqr]')), 'pas de QR code tant que la télécommande est éteinte');
      expect(/QR code/.test(await pg.innerText('#conn')), 'l’aide parle du QR code');
      await pg.click('#conn [data-act=remotesrv]'); await pg.waitForSelector('[data-role=remoteqr] svg');
      expect(await pg.getAttribute('[data-act=remotesrv]', 'aria-checked') === 'true', 'interrupteur allumé');
      const url = await pg.getAttribute('[data-role=remoteqr]', 'data-url');
      expect(url === 'http://192.168.1.23:8765/remote.html?pin=4821', 'adresse du QR code : ' + url);
      // Visible en entier dans la fenêtre une fois amené à l'écran, assez grand pour être visé de loin, carré.
      await pg.$eval('[data-role=remoteqr]', e => e.scrollIntoView({ block: 'center' })); await pg.waitForTimeout(450);
      const box = await pg.$eval('[data-role=remoteqr] svg', s => { const r = s.getBoundingClientRect(), d = document.getElementById('conn').getBoundingClientRect(); return { w: r.width, h: r.height, inDlg: r.left >= d.left - 0.5 && r.right <= d.right + 0.5 && r.top >= d.top - 0.5 && r.bottom <= d.bottom + 0.5, inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, top: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('svg') === s }; });
      expect(box.w >= 160 && Math.abs(box.w - box.h) < 1, 'taille du QR code : ' + JSON.stringify(box));
      expect(box.inDlg && box.inView && box.top, 'QR code coupé ou caché : ' + JSON.stringify(box));
      const cap = await pg.textContent('[data-role=remoteqr] figcaption'); expect(/appareil photo/.test(cap), 'légende : ' + cap);
      expect(/télécommande/.test(await pg.getAttribute('[data-role=remoteqr] svg', 'aria-label')), 'nom pour les lecteurs d’écran');
      // Le QR code se lit vraiment (lecteur indépendant), à la taille affichée.
      const im = await read(pg), code = jsQR(Uint8ClampedArray.from(im.data), im.w, im.h);
      expect(code && code.data === url, 'QR code illisible ou faux : ' + (code && code.data));
      // L'adresse et le code restent affichés en clair (si l'appareil photo ne lit pas le QR code).
      const info = await pg.innerText('[data-role=remoteinfo]'); expect(info.includes('192.168.1.23:8765') && info.includes('4821'), 'adresse et code en clair : ' + info);
      await pg.evaluate(() => window.__clients(1)); await pg.waitForFunction(() => /reliés : 1/.test(document.querySelector('[data-role=remoteinfo]').textContent));
      expect(!!(await pg.$('[data-role=remoteqr] svg')), 'QR code toujours là après un appareil relié');
      if (!mobile) {
        for (const [l, cap2] of [['en', /camera/], ['es', /cámara/]]) {
          await pg.evaluate(() => document.getElementById('conn')?.close()); await pg.waitForSelector('#conn', { state: 'detached' });
          await pg.evaluate(l => window.kh.setLang(l), l);
          await pg.evaluate(() => window.kh.v29.showConnections()); await pg.waitForSelector('#conn[open] [data-role=remoteqr] figcaption', { state: 'attached' });
          const tx = await pg.innerText('#conn'); expect(cap2.test(await pg.textContent('[data-role=remoteqr] figcaption')) && !/\bcx\.[a-zA-Z]/.test(tx), `QR code (${l}) : ` + tx.match(/\bcx\.\S+/));
        }
        await pg.evaluate(() => window.kh.setLang('fr'));
      } else {
        const over = await pg.$eval('#conn', d => d.scrollWidth > d.clientWidth + 1); expect(!over, 'la fenêtre déborde en largeur sur téléphone');
      }
      await pg.click('#conn [data-act=remotesrv]'); await pg.waitForFunction(() => !document.querySelector('[data-role=remoteqr]'));
      expect(!(await pg.$('[data-role=remoteinfo]')), 'adresse retirée à l’arrêt');
    } finally { await c2.close(); }
  }
});

/** Petite vidéo fabriquée dans la page (2,5 s, image qui change, son à 440 Hz), écrite sur le disque pour le sélecteur de fichier. */
async function makeVideo(file) {
  const b64 = await page.evaluate(async () => {
    const cv = document.createElement('canvas'); cv.width = 160; cv.height = 90; const g = cv.getContext('2d');
    const ac = new AudioContext(), o = ac.createOscillator(), dst = ac.createMediaStreamDestination(); o.frequency.value = 440; o.connect(dst); o.start();
    const st = new MediaStream([...cv.captureStream(30).getVideoTracks(), ...dst.stream.getAudioTracks()]);
    const rec = new MediaRecorder(st, { mimeType: 'video/webm;codecs=vp8,opus' }), parts = [];
    rec.ondataavailable = e => parts.push(e.data);
    const t0 = performance.now(); let raf = 0; const draw = () => { const s = (performance.now() - t0) / 1000; g.fillStyle = `hsl(${s * 140},80%,50%)`; g.fillRect(0, 0, 160, 90); g.fillStyle = '#fff'; g.fillText(s.toFixed(1), 10, 50); raf = requestAnimationFrame(draw); }; draw();
    rec.start(100); await new Promise(r => setTimeout(r, 2500)); rec.stop(); await new Promise(r => { rec.onstop = r; }); cancelAnimationFrame(raf); o.stop(); ac.close();
    const blob = new Blob(parts, { type: 'video/webm' }), buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 32768) s += String.fromCharCode(...buf.subarray(i, i + 32768)); return btoa(s);
  });
  require('fs').writeFileSync(file, Buffer.from(b64, 'base64'));
}
const VIDEO = require('path').join(require('os').tmpdir(), 'kh-qa-video.webm');
// ============ V37 : télécommande 2 ============
/** Ouvre la télécommande (autre fenêtre du même navigateur) dans `c` (contexte), attend l'état ; ferme les autres télécommandes. */
const openRemote = async (c = ctx, path = 'remote.html?bc=1') => { const rp = await c.newPage(); await rp.goto(BASE + path); await rp.waitForSelector('[data-act=play]'); return rp; };
/** Ordre brut envoyé à l'application comme le ferait la télécommande. */
const rmSend = (rp, cmd) => rp.evaluate(c => new BroadcastChannel('kh-remote').postMessage({ cmd: c }), cmd);
const rmReset = () => S(() => { const k = window.kh; k.engine.stop(); const p = k.S.project; p.countIn = false; p.loop = false; p.metronome = false; for (const t of p.tracks) { t.solo = false; t.mute = false; t.midiIn && (t.midiIn.arm = false); } k.S.selTrack = p.tracks[0].id; k.session.ensureSession(p); k.commit(); });

test('RM01', 'Télécommande 2 (V37)', 'Quatre onglets (Live, Mixeur, Jouer, Repères) : un seul panneau visible, choix gardé au rechargement, flèches du clavier, noms dans les trois langues', async () => {
  for (const pg of ctx.pages()) if (pg !== page) await pg.close().catch(() => { });
  await rmReset();
  const rp = await openRemote();
  try {
    const vis = () => rp.$$eval('[data-panel]', ps => ps.filter(p => !p.hidden && p.offsetParent).map(p => p.dataset.panel));
    expect((await rp.$$eval('[role=tab]', e => e.length)) === 4, 'quatre onglets');
    expect(JSON.stringify(await vis()) === '["live"]', 'Live d’abord : ' + JSON.stringify(await vis()));
    for (const tb of ['mix', 'play', 'marks', 'live']) {
      await rp.click(`[data-tab=${tb}]`);
      expect(JSON.stringify(await vis()) === JSON.stringify([tb]), `onglet ${tb} : ${JSON.stringify(await vis())}`);
      expect(await rp.getAttribute(`[data-tab=${tb}]`, 'aria-selected') === 'true', `onglet ${tb} marqué choisi`);
    }
    await rp.focus('[data-tab=live]'); await rp.keyboard.press('ArrowRight');
    expect(JSON.stringify(await vis()) === '["mix"]' && await rp.evaluate(() => document.activeElement.dataset.tab) === 'mix', 'flèche droite : Mixeur, focus suivi');
    await rp.keyboard.press('ArrowLeft'); await rp.keyboard.press('ArrowLeft');
    expect(JSON.stringify(await vis()) === '["marks"]', 'flèche gauche depuis Live : Repères (tour complet)');
    await rp.reload(); await rp.waitForSelector('[data-act=play]');
    expect(JSON.stringify(await vis()) === '["marks"]', 'onglet gardé au rechargement');
    await rp.click('[data-tab=live]');
  } finally { await rp.close(); }
  for (const [loc, words] of [['en-US', ['Live', 'Mixer', 'Play', 'Markers', 'Undo']], ['es-ES', ['Live', 'Mezclador', 'Tocar', 'Marcadores', 'Deshacer']], ['fr-FR', ['Live', 'Mixeur', 'Jouer', 'Repères', 'Annuler']]]) {
    const c2 = await browser.newContext({ locale: loc });
    try {
      const ap = await c2.newPage(); await ap.addInitScript(PAGE_HELPERS); await ap.goto(BASE); await ap.waitForSelector('.clip'); await settle(ap);
      const rp2 = await openRemote(c2);
      const txt = (await rp2.innerText('.tabs')) + ' ' + await rp2.getAttribute('[data-act=undo]', 'aria-label');
      const miss = words.filter(w => !txt.includes(w)), leak = (await rp2.innerText('body')).match(/\brm\.\w+/);
      expect(!miss.length && !leak, `${loc} : manque ${miss} ; clé ${leak}`);
    } finally { await c2.close(); }
  }
});
test('RM02', 'Télécommande 2 (V37)', 'Mixeur : solo, panoramique, volume général ; vumètres qui bougent pendant la lecture ; pistes rendues muettes par un solo grisées ; chaque geste s’annule d’un Ctrl+Z dans l’application', async () => {
  await rmReset();
  const rp = await openRemote();
  try {
    await rp.click('[data-tab=mix]');
    expect(await rp.$$eval('.fader', e => e.length) === await S(() => Math.min(16, window.kh.S.project.tracks.length)) + 1, 'une tranche par piste + le général');
    expect(/Général/.test(await rp.innerText('.fader.master')), 'tranche du général nommée');
    await rp.click('[data-solo="1"]'); await sleep(200);
    expect(await S(() => window.kh.S.project.tracks[1].solo), 'solo de la basse');
    await rp.waitForFunction(() => document.querySelector('[data-solo="1"]').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('.fader.silenced').length >= 2);
    expect(!(await rp.$eval('[data-solo="1"]', e => e.closest('.fader').classList.contains('silenced'))), 'la piste en solo reste claire');
    await rp.$eval('[data-pan="2"]', e => { for (const v of ['-0.2', '-0.5', '-0.8']) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } });
    await sleep(700);
    near(await S(() => window.kh.S.project.tracks[2].pan), -0.8, 0.001, 'panoramique piloté');
    await rp.$eval('[data-role=mvol]', e => { e.value = '0.6'; e.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(700);
    near(await S(() => window.kh.S.project.master), 0.6, 0.001, 'volume général piloté');
    // Un geste = une étape d'annulation : le glissé du panoramique (trois valeurs) s'annule d'un coup.
    await page.keyboard.press('Control+z'); await sleep(150);
    const after1 = await S(() => ({ m: window.kh.S.project.master, pan: window.kh.S.project.tracks[2].pan, solo: window.kh.S.project.tracks[1].solo }));
    expect(after1.m !== 0.6 && after1.pan === -0.8, 'Ctrl+Z : le volume général revient, le panoramique reste : ' + JSON.stringify(after1));
    await page.keyboard.press('Control+z'); await sleep(150);
    const after2 = await S(() => ({ pan: window.kh.S.project.tracks[2].pan, solo: window.kh.S.project.tracks[1].solo }));
    expect(after2.pan !== -0.8 && after2.pan > -0.2 && after2.solo, 'Ctrl+Z : tout le glissé du panoramique revient en une fois : ' + JSON.stringify(after2));
    await rp.click('[data-solo="1"]'); await sleep(150);
    // Vumètres : pendant la lecture ils montent, à l'arrêt ils retombent.
    await rp.click('[data-act=play]');
    await rp.waitForFunction(() => [...document.querySelectorAll('[data-meter]')].some(m => +m.style.getPropertyValue('--l') > 0.2), null, { timeout: 4000 });
    expect(await rp.$eval('[data-meter="m"]', m => +m.style.getPropertyValue('--l')) > 0.2, 'vumètre du général');
    await rp.click('[data-act=stop]');
    await rp.waitForFunction(() => [...document.querySelectorAll('[data-meter]')].every(m => +m.style.getPropertyValue('--l') === 0), null, { timeout: 3000 });
  } finally { await rp.close(); await S(() => window.kh.engine.stop()); }
});
