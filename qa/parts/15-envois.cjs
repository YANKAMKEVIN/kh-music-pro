// Partie 16/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('SD03', 'Envois', 'Gros projet : export parallèle identique à l’export d’un seul tenant avec envois et sidechain', async () => {
  const r = await S(async () => {
    const k = window.kh, p = k.demoProject(); p.target = 0; p.tracks.forEach(t => { t.rev = 0; t.dly = 0; t.inserts = []; });
    const base = p.tracks[1]; const extra = Array.from({ length: 12 }, (_, i) => { const t = JSON.parse(JSON.stringify(base)); t.id = 'e' + i; t.clips.forEach((c, j) => { c.id = 'e' + i + j; }); t.vol = 0.05; return t; });
    p.tracks = p.tracks.filter(t => t.type !== 'drums').concat(extra);
    p.buses = [k.newBus(1), k.newBus(2)]; p.buses[1].filter = -0.5;
    p.tracks[0].sends = [{ id: 's1', bus: p.buses[0].id, amt: 0.7, pre: false }]; p.tracks[3].sends = [{ id: 's2', bus: p.buses[1].id, amt: 1, pre: true }];
    p.tracks[2].sc = p.tracks[0].id; p.tracks[2].duck = 0.8; p.tracks[5].sc = p.tracks[6].id; p.tracks[5].duck = 1;
    const groups = k.renderGroups(p, 8);
    k.renderOpts.parallel = true; const a = await k.renderOffline(p, false), parts = k.lastRender.parts;
    k.renderOpts.parallel = false; const b = await k.renderOffline(p, false); k.renderOpts.parallel = true;
    let diff = 0; const x = a.getChannelData(0), y = b.getChannelData(0); for (let i = 0; i < x.length; i++) diff = Math.max(diff, Math.abs(x[i] - y[i]));
    const together = (u, v) => groups.some(g => g.tracks.some(t => t.id === u) && g.tracks.some(t => t.id === v));
    return { diff, parts, cores: navigator.hardwareConcurrency, sc: together(p.tracks[2].id, p.tracks[0].id) && together(p.tracks[5].id, p.tracks[6].id), bus: groups.every(g => g.tracks.every(t => !(t.sends || []).length || t.sends.every(sd => g.buses.some(b => b.id === sd.bus)))) };
  });
  expect(r.sc, 'une piste et sa source de sidechain doivent être rendues ensemble'); expect(r.bus, 'un envoi doit trouver son bus dans son groupe');
  if (r.cores >= 3) expect(r.parts > 1, 'export non découpé');
  expect(r.diff < 1e-3, 'parallèle ≠ un seul tenant : ' + r.diff);   // même seuil qu'AD07 (−60 dB)
});
test('SD04', 'Envois', 'Envois et source du sidechain traduits, gardés au rechargement', async () => {
  await scProject();
  await S(async () => { const k = window.kh, [syn, au] = k.S.project.tracks; syn.sc = au.id; syn.duck = 0.6; k.S.project.buses = [k.newBus(1)]; syn.sends = [{ id: 'sx', bus: k.S.project.buses[0].id, amt: 0.4, pre: true }]; k.commit(); await k.store.saveNow(); });
  await page.reload(); await page.waitForSelector('.clip'); await closeWelcome(page);
  const t0 = await S(() => window.kh.S.project.tracks[0]);
  expect(t0.sc === (await S(() => window.kh.S.project.tracks[1].id)) && t0.sends?.[0]?.pre === true && t0.sends[0].amt === 0.4, 'réglages perdus : ' + JSON.stringify([t0.sc, t0.sends]));
  await tab('mixer');
  for (const [l, w, sd] of [['en', 'Sequencer kick', 'Sends'], ['es', 'Bombo del secuenciador', 'Envíos']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    const txt = await page.$eval('.strip >> nth=1', e => e.textContent);
    expect(txt.includes(w) && txt.includes(sd), 'non traduit en ' + l);
  }
  await page.evaluate(() => window.kh.setLang('fr'));
});


// ============ V19 — chantier 5 : quantification fine, swing, humanisation, légato ============
/** Ouvre le clip de la piste « Basse » avec des notes jouées à côté de la grille. */
async function looseNotes(notes) {
  await page.evaluate(notes => { const k = window.kh, tr = k.S.project.tracks[1], c = tr.clips[0]; c.notes = notes.map(([s, l, v]) => ({ p: 48, s, l, v: v ?? 0.8 })); k.S.selTrack = tr.id; k.S.selClip = c.id; k.S.grid = '16'; k.commit(); }, notes);
  await tab('editor');
}
const qNotes = async () => (await proj()).tracks[1].clips[0].notes.map(n => [+n.s.toFixed(4), +n.l.toFixed(4), n.v]);
test('QZ01', 'Quantification', 'Force 50 % à la souris : chaque note fait la moitié du chemin vers la grille ; la durée est gardée', async () => {
  await looseNotes([[0.4, 1.3], [3.8, 0.7], [6.2, 2]]);
  await page.click('[data-act=qmenu]'); await setSlider('.qmenu', 'Force', 0.5); await page.click('.qmenu [data-act=apply]');
  const n = await qNotes();
  expect(JSON.stringify(n.map(x => x.slice(0, 2))) === JSON.stringify([[0.2, 1.3], [3.9, 0.7], [6.1, 2]]), 'positions : ' + JSON.stringify(n));
  expect(/50 %/.test(await page.textContent('[data-act=quantize]')), 'le bouton 🧲 n’affiche pas la force');
  await page.keyboard.press('Control+z'); expect((await qNotes())[0][0] === 0.4, 'annulation');
});
test('QZ02', 'Quantification', 'Swing 66 % : une double-croche sur deux est retardée d’un tiers de pas, et l’export le fait entendre', async () => {
  await looseNotes([[0, 0.5], [1.1, 0.5], [2, 0.5], [2.9, 0.5]]);
  await page.click('[data-act=qmenu]'); await setSlider('.qmenu', 'Swing', 0.66); await page.click('.qmenu [data-act=apply]');
  const n = await qNotes();
  expect(JSON.stringify(n.map(x => x[0])) === JSON.stringify([0, 1.33, 2, 3.33]), 'positions avec swing : ' + JSON.stringify(n.map(x => x[0])));
  // À 120 BPM, la 2e note (1,33 pas) commence à 0,166 s au lieu de 0,125 s : silence juste avant, son juste après.
  const w = await S(async () => { const k = window.kh, p = k.S.project; p.bpm = 120; p.swing = 0; p.tracks = [p.tracks[1]]; const tr = p.tracks[0]; eval(window.__PURE); tr.inserts = []; tr.comp = false; tr.clips = [tr.clips[0]]; tr.clips[0].len = 16; p.target = 0;
    const b = await k.renderOffline(p, false), d = b.getChannelData(0), sr = b.sampleRate, rms = (a, z) => { let q = 0; for (let i = Math.floor(a * sr); i < Math.floor(z * sr); i++) q += d[i] * d[i]; return Math.sqrt(q / ((z - a) * sr)); };
    return [rms(0.135, 0.16), rms(0.175, 0.2)]; });
  expect(w[0] < w[1] * 0.1 && w[1] > 0.02, 'la note retardée par le swing ne tombe pas au bon moment : ' + w.map(x => x.toFixed(4)));
});
test('QZ03', 'Quantification', 'Humaniser : petits décalages (± 0,12 pas) et forces (± 12 %) au hasard, annulables ; sur la sélection seulement', async () => {
  await looseNotes(Array.from({ length: 12 }, (_, i) => [i * 2, 1, 0.7]));
  const nb = await box('.note[data-i="0"]'); await page.mouse.click(nb.x + 5, nb.y + 8);
  await page.keyboard.press('Control+a');   // tout sélectionner au clavier
  await page.click('[data-act=qmenu]'); await setSlider('.qmenu', 'Humanisation', 1); await page.click('.qmenu [data-act=humanize]');
  const n = await qNotes();
  expect(n.every((x, i) => Math.abs(x[0] - i * 2) <= 0.1201 && Math.abs(x[2] - 0.7) <= 0.7 * 0.12 + 0.006), 'hors des bornes : ' + JSON.stringify(n));
  expect(n.filter((x, i) => x[0] !== i * 2).length >= 6 && new Set(n.map(x => x[2])).size >= 4, 'presque rien n’a bougé : ' + JSON.stringify(n));
  await page.keyboard.press('Control+z'); expect((await qNotes()).every((x, i) => x[0] === i * 2 && x[2] === 0.7), 'annulation');
  // Une seule note sélectionnée (clip réaffiché, comme après avoir rouvert l'éditeur).
  await looseNotes(Array.from({ length: 12 }, (_, i) => [i * 2, 1, 0.7])); await sleep(150);
  const nb2 = await box('.note[data-i="3"]'); await page.mouse.click(nb2.x + 4, nb2.y + 8); await sleep(150);
  await clickIn('.qmenu [data-act=humanize]');
  const m = await qNotes(); expect(m.every((x, i) => i === 3 || (x[0] === i * 2 && x[2] === 0.7)), 'des notes non sélectionnées ont bougé');
});
test('QZ04', 'Quantification', 'Légato : chaque note va jusqu’à la suivante, un accord garde une seule fin, la dernière va jusqu’au bout du clip', async () => {
  await looseNotes([[0, 1], [0, 0.5], [4, 1], [9, 2]]);
  await page.click('[data-act=qmenu]'); await page.click('.qmenu [data-act=legato]');
  const n = await qNotes(), len = (await proj()).tracks[1].clips[0].patLen;
  expect(JSON.stringify(n.map(x => x.slice(0, 2))) === JSON.stringify([[0, 4], [0, 4], [4, 5], [9, len - 9]]), 'durées : ' + JSON.stringify(n));
});
test('QZ05', 'Quantification', 'Menu au clavier (Tab, Entrée, flèches), réglages gardés pendant la séance, textes traduits', async () => {
  await looseNotes([[0.4, 1]]);
  await page.focus('[data-act=quantize]'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
  expect(await page.$eval('.qmenu', d => d.open), 'le menu ne s’ouvre pas au clavier');
  await page.keyboard.press('Tab'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
  const str = await page.$eval('.qmenu .sl.qstr input', e => +e.value); near(str, 0.9, 0.001, 'force réglée aux flèches');
  await page.keyboard.press('Escape'); expect(!(await page.$eval('.qmenu', d => d.open)), 'Échap ne referme pas');
  await page.click('[data-act=quantize]'); expect((await qNotes())[0][0] === 0.04, 'le bouton 🧲 n’utilise pas la force réglée : ' + (await qNotes())[0][0]);
  for (const [l, w] of [['en', 'Strength'], ['es', 'Fuerza']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await page.click('[data-act=qmenu]');
    expect((await page.textContent('.qmenu .menu-list')).includes(w), 'non traduit en ' + l); await page.keyboard.press('Escape');
  }
  await page.evaluate(() => window.kh.setLang('fr'));
});


// ============ V19 — chantier 6 : instruments Audio Unit du Mac (module natif simulé ; l'essai réel est qa/au-instrument.cjs) ============
/** Branche le module simulé, choisit DLSMusicDevice sur la piste « Basse » par la liste, et espionne les messages MIDI envoyés au plugin. */
async function macInstrument() {
  await S(() => { window.qa.fakeNative(); window.kh.setLang('fr'); });
  await page.click(await headSel(1)); await S(() => { window.kh.S.selClip = ''; window.kh.commit(); });
  await page.selectOption('[data-role=auinst]', 'aumu:dls :appl');
  await page.waitForSelector('[data-act=auiwindow]:not([disabled])', { timeout: 5000 });
  await S(() => { const k = window.kh, au = k.engine.mix.instOf(k.S.project.tracks[1].id); window.__midi = []; const m = au.midi; au.midi = (st, a, b, t) => { window.__midi.push([st, a, b, t]); m(st, a, b, t); }; });
}
test('AI01', 'Instruments du Mac', 'Choisir un instrument du Mac dans la liste : la piste le joue, ses réglages sont dans sa fenêtre', async () => {
  await macInstrument();
  const r = await S(() => { const k = window.kh, sp = k.S.project.tracks[1].synth, f = window.khNative; return { sp, open: f.calls.filter(c => c[0] === 'open').map(c => c[1]) }; });
  expect(r.sp.engine === 'au' && r.sp.auUrl === 'aumu:dls :appl' && /DLSMusicDevice/.test(r.sp.auName), 'instrument non gardé : ' + JSON.stringify(r.sp));
  expect(r.open.includes('aumu:dls :appl'), 'le plugin n’a pas été ouvert : ' + JSON.stringify(r.open));
  expect(!(await page.$('.synth .sl')) || await page.$$eval('.synth .sl .lb', l => l.every(x => /Octave|pitch bend/i.test(x.textContent))), 'réglages du synthé intégré encore affichés');
  expect((await page.$eval('[data-role=preset]', s => s.selectedOptions[0].textContent)).includes('DLSMusicDevice'), 'le son affiché n’est pas l’instrument du Mac');
  await page.click('[data-act=auiwindow]'); expect(await S(() => window.khNative.calls.some(c => c[0] === 'uiOpen')), 'fenêtre de l’instrument non ouverte');
  await page.selectOption('[data-role=preset]', 'r_salamander'); expect((await proj()).tracks[1].synth.engine === 'multi', 'retour à un son intégré');
});
test('AI02', 'Instruments du Mac', 'Jeu au clavier MIDI : note, relâchement, pitch bend, molette et pédale partent vers le plugin', async () => {
  await macInstrument();
  const m = await S(async () => { const k = window.kh, w = ms => new Promise(r => setTimeout(r, ms)); k.onMidi([0x90, 60, 100]); k.onMidi([0xe0, 0x7f, 0x7f]); k.onMidi([0xb0, 1, 64]); await w(50); k.onMidi([0x80, 60, 0]); k.onMidi([0xe0, 0, 0x40]); return window.__midi.map(x => x.slice(0, 3)); });
  const has = x => m.some(y => y.join() === x.join());
  expect(has([0x90, 60, 100]) && has([0x80, 60, 0]) && has([0xe0, 127, 127]) && has([0xe0, 0, 64]) && has([0xb0, 1, 64]), 'messages : ' + JSON.stringify(m));
  await S(() => { window.__midi.length = 0; const k = window.kh; k.onMidi([0xb0, 64, 127]); k.onMidi([0x90, 62, 90]); k.onMidi([0x80, 62, 0]); });
  expect(!(await S(() => window.__midi.some(x => x[0] === 0x80))), 'la pédale doit retenir le relâchement');
  await S(() => window.kh.onMidi([0xb0, 64, 0])); expect(await S(() => window.__midi.some(x => x[0] === 0x80 && x[1] === 62)), 'relâchement au lever de la pédale');
});
test('AI03', 'Instruments du Mac', 'Lecture d’un clip : chaque note part à son instant et se relâche à sa fin ; l’arrêt coupe tout', async () => {
  await macInstrument();
  await S(() => { const k = window.kh, p = k.S.project, tr = p.tracks[1]; p.bpm = 120; p.loop = false; p.tracks.forEach(t => { if (t !== tr) t.clips = []; }); tr.clips = [{ id: 'ai', name: 'n', start: 0, len: 16, offset: 0, patLen: 16, notes: [{ p: 60, s: 0, l: 2, v: 1 }, { p: 64, s: 4, l: 2, v: 0.5 }], ctl: { pb: [{ s: 6, v: 1 }] } }]; k.commit(); window.__midi.length = 0; });
  await S(() => window.kh.engine.play()); await sleep(1300);
  const r = await S(() => { const m = window.__midi, on = m.filter(x => x[0] === 0x90), off = m.filter(x => x[0] === 0x80); return { on, off, pb: m.filter(x => x[0] === 0xe0) }; });
  expect(r.on.length >= 2 && r.on[0][1] === 60 && r.on[1][1] === 64 && r.on[1][2] === 64, 'notes : ' + JSON.stringify(r.on));
  near(r.on[1][3] - r.on[0][3], 0.5, 0.002, 'écart entre les deux notes (4 pas à 120 BPM)');
  near(r.off[0][3] - r.on[0][3], 0.245, 0.01, 'durée de la première note');
  expect(r.pb.some(x => x[1] === 127 && x[2] === 127), 'le pitch bend du clip ne part pas vers le plugin : ' + JSON.stringify(r.pb));
  await S(() => window.kh.engine.stop()); await sleep(100);
  expect(await S(() => window.__midi.some(x => x[0] === 0xb0 && x[1] === 123)), 'l’arrêt n’envoie pas « toutes les notes coupées »');
});
test('AI04', 'Instruments du Mac', 'L’état réglé dans la fenêtre est gardé dans le projet, rechargé dans le plugin, et l’export reste d’un seul tenant', async () => {
  await macInstrument();
  await page.click('[data-act=auiwindow]');
  await S(() => { const f = window.khNative, k = window.kh, id = k.engine.mix.instOf(k.S.project.tracks[1].id).auId; f.states[id] = 'TU9OLVNPTg=='; f.ui[id] = false; });
  await until(() => S(() => window.kh.S.project.tracks[1].synth.auState === 'TU9OLVNPTg=='), 'état non recopié à la fermeture de la fenêtre', 3000);
  await page.keyboard.press('Control+z'); expect((await proj()).tracks[1].synth.auState !== 'TU9OLVNPTg==', 'l’annulation doit défaire l’état recopié');
  await page.keyboard.press('Control+y');
  // Nouvel instrument (projet rouvert) : il reçoit l'état gardé.
  await S(() => { const k = window.kh, tr = k.S.project.tracks[1]; tr.synth.auUrl = 'aumu:samp:appl'; k.commit(); tr.synth.auUrl = 'aumu:dls :appl'; k.commit(); });
  await until(() => S(() => window.khNative.calls.some(c => c[0] === 'setState' && c[2] === 'TU9OLVNPTg==')), 'état non rechargé dans le plugin', 3000);
  const g = await S(() => { const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)), base = p.tracks[0]; for (let i = 0; i < 12; i++) { const t = JSON.parse(JSON.stringify(base)); t.id = 'z' + i; p.tracks.push(t); } return k.renderGroups(p, 8); });
  expect(g === null, 'un projet avec un instrument du Mac doit être rendu d’un seul tenant');
});
test('AI05', 'Instruments du Mac', 'Version web : pas de liste, piste muette annoncée, export possible ; textes traduits', async () => {
  await S(() => { const k = window.kh, tr = k.S.project.tracks[1]; Object.assign(tr.synth, { engine: 'au', auUrl: 'aumu:dls :appl', auName: 'Apple: DLSMusicDevice' }); k.S.selTrack = tr.id; k.S.selClip = ''; k.commit(); });
  expect(!(await page.$('[data-role=auinst]')), 'liste des instruments du Mac affichée sans le module natif');
  expect(/version bureau/.test(await page.textContent('[data-aui=state]')), 'piste muette non annoncée');
  const st = await S(() => window.qa.stats(window.kh.S.project)); expect(st.bad === 0 && st.peak > 0.05, 'l’export doit marcher avec les autres pistes');
  await S(() => { window.qa.fakeNative(); window.kh.setLang('en'); });
  expect((await page.textContent('.synth')).includes('Mac instrument'), 'non traduit en anglais');
  await S(() => window.kh.setLang('es')); expect((await page.textContent('.synth')).includes('Instrumento del Mac'), 'non traduit en espagnol');
  await S(() => window.kh.setLang('fr'));
});

// ============ UX15 : quinze améliorations d'interface ============
/** Projet assez lourd pour qu'un export dure (la démo recopiée `n` fois). */
const heavy = (n = 3) => page.evaluate(n => { const k = window.kh, p = k.S.project, base = JSON.parse(JSON.stringify(p.tracks)); for (let r = 0; r < n; r++) for (const t of base) { const c = JSON.parse(JSON.stringify(t)); c.id = 'h' + r + t.id; c.clips.forEach((x, i) => { x.id = 'h' + r + i + x.id; }); p.tracks.push(c); } k.commit(); }, n);
test('UX01a', 'Export', 'Pendant un export, le bouton Exporter devient une barre qui avance, puis revient ; le fichier arrive', async () => {
  await heavy();
  const dlp = page.waitForEvent('download', { timeout: 120000 }); await page.click('#bExport');
  await until(() => page.isVisible('#xProg'), 'barre d’avancement absente');
  expect(!(await page.isVisible('#bExport')) && await page.isVisible('#bExportCancel'), 'Exporter doit laisser la place à Annuler');
  expect(await page.getAttribute('#xProg', 'role') === 'progressbar', 'rôle de la barre');
  await until(async () => +(await page.getAttribute('#xProg', 'aria-valuenow')) > 0 || !(await page.isVisible('#xProg')), 'la barre ne quitte pas 0 %', 60000);
  const mid = await S(() => ({ busy: window.kh.exportJob.busy, toast: document.getElementById('toast').textContent }));
  if (mid.busy) expect(/Rendu|moitié/.test(mid.toast) && mid.toast.includes('Annuler'), 'message d’export sans bouton Annuler : ' + mid.toast);
  const dl = await dlp; expect(dl.suggestedFilename().endsWith('.wav'), 'fichier : ' + dl.suggestedFilename());
  await until(() => page.isVisible('#bExport'), 'le bouton Exporter ne revient pas');
  expect(!(await page.isVisible('#xProg')) && !(await page.isVisible('#bExportCancel')), 'barre encore affichée après l’export');
  expect((await page.textContent('#toast')).includes('terminé'), 'message de fin : ' + await page.textContent('#toast'));
});
test('UX01b', 'Export', 'Annuler un export : aucun fichier, message clair, et l’export suivant marche', async () => {
  await heavy(5);
  let got = 0; const onDl = () => { got++; }; page.on('download', onDl);
  try {
    await page.click('#bExport'); await until(() => page.isVisible('#bExportCancel'), 'bouton Annuler absent');
    // Un second export pendant le premier est refusé.
    await S(() => window.kh.exportJob.busy && document.getElementById('bMp3').click()); expect(await S(() => window.kh.exportJob.busy), 'export interrompu par une seconde demande');
    await page.click('#bExportCancel');
    await until(() => page.isVisible('#bExport'), 'le bouton Exporter ne revient pas après l’annulation', 5000);
    expect((await page.textContent('#toast')).includes('annulé'), 'message d’annulation : ' + await page.textContent('#toast'));
    await sleep(1500); expect(got === 0, 'un fichier a été téléchargé malgré l’annulation');
    await S(() => { const p = window.kh.S.project; p.tracks.length = 2; window.kh.commit(); });
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#bExport')]);
    expect(dl.suggestedFilename().endsWith('.wav'), 'export suivant : ' + dl.suggestedFilename());
  } finally { page.off('download', onDl); }
});
test('UX01c', 'Export', 'Pistes séparées : « piste i sur n » dans la barre ; part faite calculée juste ; annulation au clavier ; trois langues', async () => {
  const r = await S(() => { const j = window.kh.jobPct; return [j(0, 1, 0.5), j(2, 4, 0.5), j(3, 3, 1), j(0, 0, 2), j(1, 4, -1)]; });
  expect(JSON.stringify(r) === '[0.5,0.625,1,1,0.25]', 'part faite : ' + JSON.stringify(r));
  await heavy(2);
  await menu('bStems'); await until(() => page.isVisible('#xProg'), 'barre absente pour les pistes séparées');
  await until(async () => /piste \d+ sur \d+/i.test(await page.textContent('#xProg')), 'la barre ne dit pas quelle piste est rendue : ' + await page.textContent('#xProg'));
  expect(/piste \d+ sur \d+/i.test(await page.getAttribute('#xProg', 'aria-valuetext')), 'texte lu par les lecteurs d’écran');
  await page.focus('#bExportCancel'); await page.keyboard.press('Enter');
  await until(() => page.isVisible('#bExport'), 'annulation au clavier sans effet', 5000);
  for (const [l, w] of [['en', 'Cancel'], ['es', 'Cancelar'], ['fr', 'Annuler']]) { await page.evaluate(l => window.kh.setLang(l), l); expect((await page.textContent('#bExportCancel')).includes(w), 'bouton Annuler non traduit en ' + l); }
});

test('UX02a', 'Arrangement', 'Ctrl + molette zoome autour du pointeur : la mesure visée ne bouge pas ; les boutons − et + restent', async () => {
  const z = await S(() => { const f = window.kh.zoomAt; return [f(10, 2, 100, 50), f(10, 0.5, 100, 50), f(40, 2, 0, 0), f(4, 0.1, 30, 0)]; });
  expect(JSON.stringify(z) === JSON.stringify([{ px: 20, scroll: 200 }, { px: 5, scroll: 0 }, { px: 44, scroll: 0 }, { px: 3, scroll: 0 }]), 'calcul du zoom : ' + JSON.stringify(z));
  const sel = await clipSel(0, 1), b0 = await box(sel);   // deuxième clip de la batterie : il commence à la mesure 5
  await page.mouse.move(b0.x, b0.y + 30); await page.keyboard.down('Control');
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -100); await sleep(60); }
  await page.keyboard.up('Control'); await sleep(150);
  const px1 = await S(() => window.kh.S.px), b1 = await box(sel);
  expect(px1 > 11 * 1.5, `le zoom n'a pas agrandi (${px1} px par pas)`); near(b1.x, b0.x, 3, 'le début de la mesure visée a glissé sous le pointeur');
  expect(b1.width > b0.width * 1.5, 'le clip ne s’est pas élargi');
  await page.keyboard.down('Control'); for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 100); await sleep(40); } await page.keyboard.up('Control'); await sleep(150);
  const px2 = await S(() => window.kh.S.px); expect(px2 < px1 && px2 >= 3, `dézoom : ${px2}`);
  await page.click('#bZoomIn'); expect(await S(() => window.kh.S.px) > px2, 'le bouton + ne zoome plus');
});
test('UX02b', 'Arrangement', 'Maj + molette fait défiler dans le temps ; la molette seule ne zoome pas', async () => {
  const l = await box('.lane >> nth=1'); await page.mouse.move(l.x + 300, l.y + 30);
  await page.keyboard.down('Shift'); await page.mouse.wheel(0, 300); await page.keyboard.up('Shift'); await sleep(120);
  const r = await S(() => ({ x: document.getElementById('arr').scrollLeft, px: window.kh.S.px }));
  expect(r.x >= 250, `pas de défilement horizontal (${r.x})`); near(r.px, 11, 0, 'Maj + molette ne doit pas zoomer');
  await page.mouse.wheel(0, 200); await sleep(100); near(await S(() => window.kh.S.px), 11, 0, 'la molette seule ne doit pas zoomer');
  await S(() => { document.getElementById('arr').scrollLeft = 0; });
});
test('UX02c', 'Piano roll', 'Ctrl + molette zoome le piano roll autour du pointeur ; les notes restent éditables', async () => {
  await page.click(await clipSel(1, 0)); await page.waitForSelector('.pr-grid');
  const n0 = await box('.note >> nth=2'); await page.mouse.move(n0.x, n0.y + 5);
  await page.keyboard.down('Control'); for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, -100); await sleep(80); } await page.keyboard.up('Control'); await sleep(200);
  const epx = await S(() => window.kh.S.epx), n1 = await box('.note >> nth=2');
  expect(epx > 28 * 1.3, `piano roll non zoomé (${epx})`); near(n1.x, n0.x, 3, 'la note visée a glissé sous le pointeur'); expect(n1.width > n0.width * 1.3, 'la note ne s’est pas élargie');
  // Une note posée après le zoom tombe sur le bon pas.
  await page.$eval('.pr', e => { e.scrollLeft = 0; }); await sleep(80);
  const g = await box('.pr-grid'), pr = await box('.pr'), used = new Set((await proj()).tracks[1].clips[0].notes.map(n => n.p)), before = used.size && (await proj()).tracks[1].clips[0].notes.length;
  let y = pr.y + 40; while (used.has(96 - Math.floor((y - g.y) / 16))) y += 16;   // une rangée sans note
  await page.mouse.click(g.x + 8.5 * epx, y); await sleep(150);
  const notes = (await proj()).tracks[1].clips[0].notes; expect(notes.length === before + 1, 'note non ajoutée après le zoom');
  near(notes[notes.length - 1].s, 8, 0.001, 'pas de la note posée après le zoom');
  await page.keyboard.down('Control'); for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 100); await sleep(30); } await page.keyboard.up('Control'); await sleep(150);
  expect(await S(() => window.kh.S.epx) >= 10, 'zoom minimal du piano roll');
});
test('UX02d', 'Téléphone', 'Pincer à deux doigts zoome l’arrangement ; un clip touché en premier ne se déplace pas', async () => {
  const ctx2 = await browser.newContext({ viewport: { width: 820, height: 700 }, hasTouch: true, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.addInitScript(() => { try { localStorage.setItem('kh-welcome', '1'); } catch { } });
    await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg);
    const cdp = await ctx2.newCDPSession(pg), l = await (await pg.$('.lane >> nth=0')).boundingBox(), y = l.y + 40;
    const before = await pg.evaluate(() => ({ px: window.kh.S.px, starts: window.kh.S.project.tracks[0].clips.map(c => c.start) }));
    const pts = (a, b) => [{ x: a, y, id: 1 }, { x: b, y: y + 4, id: 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 420, y, id: 1 }] }); await pg.waitForTimeout(60);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(420, 480) }); await pg.waitForTimeout(60);
    for (let i = 1; i <= 6; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(420 - i * 15, 480 + i * 15) }); await pg.waitForTimeout(40); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pg.waitForTimeout(200);
    const after = await pg.evaluate(() => ({ px: window.kh.S.px, starts: window.kh.S.project.tracks[0].clips.map(c => c.start) }));
    expect(after.px > before.px * 2, `pincement sans zoom (${before.px} → ${after.px})`);
    expect(JSON.stringify(after.starts) === JSON.stringify(before.starts), 'un clip a bougé pendant le pincement : ' + JSON.stringify(after.starts));
  } finally { await ctx2.close(); }
});

const ctxItems = () => page.$$eval('.menu-list.ctx [role=menuitem]', l => l.map(b => ({ id: b.dataset.ctx, txt: b.querySelector('span').textContent, key: b.querySelector('kbd')?.textContent ?? '', off: b.disabled })));
test('UX03a', 'Arrangement', 'Clic droit sur un clip : menu avec Renommer, Dupliquer, Scinder ici, Boucler, Copier, Copier dans la vue Session, Consolider, Supprimer et leurs raccourcis', async () => {
  const sel = await clipSel(1, 0); await page.click(sel, { button: 'right', position: { x: 200, y: 40 } });
  expect(await page.isVisible('.menu-list.ctx'), 'menu du clip absent');
  const it = await ctxItems(); expect(it.map(x => x.id).join() === 'rename,dup,split,loop,copy,toslot,consolidate,del', 'lignes : ' + JSON.stringify(it));
  expect(it[1].key === 'Ctrl+D' && it[4].key === 'Ctrl+C' && it[7].key === 'Suppr' && it[2].txt === 'Scinder ici', 'raccourcis ou libellés : ' + JSON.stringify(it));
  expect(await page.getAttribute('.menu-list.ctx', 'role') === 'menu' && (await page.getAttribute('.menu-list.ctx', 'aria-label')).includes('Ligne de basse'), 'nom accessible du menu');
  expect(await S(() => window.kh.S.selClip === window.kh.S.project.tracks[1].clips[0].id), 'le clip visé doit être sélectionné');
  const m = await box('.menu-list.ctx'); expect(m.x >= 0 && m.y >= 0 && m.x + m.width <= 1500 && m.y + m.height <= 900, 'menu hors de l’écran');
  await page.click('[data-ctx=dup]'); expect(!(await page.$('.menu-list.ctx')), 'le menu reste ouvert après un choix');
  near((await proj()).tracks[1].clips.length, 2, 0, 'clip non dupliqué');
  // Échap referme sans rien faire et rend le focus au clip ; un clic ailleurs referme aussi.
  await page.click(sel, { button: 'right', position: { x: 100, y: 40 } }); await page.keyboard.press('Escape');
  expect(!(await page.$('.menu-list.ctx')), 'Échap ne referme pas'); expect(await page.evaluate(s => document.activeElement === document.querySelector(s), sel), 'le focus ne revient pas au clip');
  await page.click(sel, { button: 'right', position: { x: 100, y: 40 } }); await page.mouse.click(700, 500); expect(!(await page.$('.menu-list.ctx')), 'un clic ailleurs ne referme pas');
  near((await proj()).tracks[1].clips.length, 2, 0, 'rien ne doit changer en refermant');
});
test('UX03b', 'Arrangement', 'Menu du clip : scinder à l’endroit visé, boucler, copier puis coller, renommer, supprimer', async () => {
  const sel = await clipSel(1, 0), open = x => page.click(sel, { button: 'right', position: { x, y: 40 } });
  await open(11 * 20 + 3); await page.click('[data-ctx=split]');   // pas 20 : aimanté sur le temps (grille de 4 pas)
  let c = (await proj()).tracks[1].clips; expect(c.length === 2 && c[0].len === 20 && c[1].start === 20 && c[1].len === 44, 'scission : ' + JSON.stringify(c.map(x => [x.start, x.len])));
  await open(30); await page.click('[data-ctx=loop]'); let p = await proj(); expect(p.loop && p.loopStart === 0 && p.loopLen === 2, `boucle ${p.loopStart}+${p.loopLen}`);
  await open(30); await page.click('[data-ctx=copy]'); await S(() => window.kh.engine.seek(96)); await page.keyboard.press('Control+v');
  c = (await proj()).tracks[1].clips; expect(c.length === 3 && c[2].start === 96 && c[2].len === 20, 'copier puis coller : ' + JSON.stringify(c.map(x => [x.start, x.len])));
  await tab('mixer'); await open(30); await page.click('[data-ctx=rename]');
  expect(await page.evaluate(() => document.activeElement?.classList.contains('cname-in')), 'le champ du nom ne prend pas le focus');
  await page.keyboard.type('Couplet'); await page.keyboard.press('Tab'); expect((await proj()).tracks[1].clips[0].name === 'Couplet', 'nom non enregistré');
  await open(30); await page.click('[data-ctx=del]'); c = (await proj()).tracks[1].clips; expect(c.length === 2 && !c.some(x => x.name === 'Couplet'), 'clip non supprimé');
  await page.keyboard.press('Control+z'); expect((await proj()).tracks[1].clips.length === 3, 'la suppression doit être annulable');
  // Au bord du clip, « Scinder ici » est grisé.
  await open(2); expect((await ctxItems())[2].off, 'scinder au bord du clip devrait être grisé'); await page.keyboard.press('Escape');
});
test('UX03c', 'Accessibilité', 'Menu du clip au clavier : Maj+F10 l’ouvre, les flèches le parcourent, Entrée choisit ; Suppr n’agit pas derrière le menu', async () => {
  const sel = await clipSel(2, 0); await page.focus(sel); await page.keyboard.press('Shift+F10');
  expect(await page.isVisible('.menu-list.ctx'), 'Maj+F10 n’ouvre pas le menu');
  const it = await ctxItems(); expect(it[2].txt === 'Scinder à la tête de lecture' && it[2].key === 'Ctrl+E' && it[2].off, 'scission au clavier : ' + JSON.stringify(it[2]));
  expect(await page.evaluate(() => document.activeElement?.dataset.ctx) === 'rename', 'la première ligne doit avoir le focus');
  await page.keyboard.press('Delete'); await page.keyboard.press('Space');   // Espace actionne la ligne (Renommer), pas la lecture ; refermons
  expect(!(await S(() => window.kh.engine.playing)), 'Espace a lancé la lecture derrière le menu'); near((await proj()).tracks[2].clips.length, 1, 0, 'Suppr a supprimé le clip derrière le menu');
  await page.focus(sel); await page.keyboard.press('Shift+F10');
  await page.keyboard.press('ArrowDown'); expect(await page.evaluate(() => document.activeElement?.dataset.ctx) === 'dup', 'flèche bas');
  await page.keyboard.press('End'); expect(await page.evaluate(() => document.activeElement?.dataset.ctx) === 'del', 'touche Fin');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp'); expect(await page.evaluate(() => document.activeElement?.dataset.ctx) === 'loop', 'flèche haut (la ligne grisée est sautée)');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  near((await proj()).tracks[2].clips.length, 0, 0, 'Entrée sur Supprimer');
  for (const [l, w] of [['en', 'Split here'], ['es', 'Dividir aquí'], ['fr', 'Scinder ici']]) { await page.evaluate(l => window.kh.setLang(l), l); await page.click(await clipSel(1, 0), { button: 'right', position: { x: 100, y: 40 } }); expect((await ctxItems())[2].txt === w, 'non traduit en ' + l); await page.keyboard.press('Escape'); }
});
test('UX03d', 'Téléphone', 'Appui long au doigt sur un clip : le menu s’ouvre, le clip ne bouge pas, Supprimer et Dupliquer marchent au doigt', async () => {
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.addInitScript(() => { try { localStorage.setItem('kh-welcome', '1'); } catch { } });
    await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg);
    // L'endroit touché est relu avant chaque appui et vérifié : le doigt doit tomber sur le clip, pas à côté.
    const cid = await pg.evaluate(() => window.kh.S.project.tracks[0].clips[0].id);
    const cdp = await ctx2.newCDPSession(pg); let x = 0, y = 0;
    const aim = async () => {
      const b = await pg.locator(`.clip[data-id="${cid}"]`).boundingBox(); x = b.x + Math.min(40, b.width / 3); y = b.y + 40;   // téléphone : quatre mesures visibles, clips plus étroits (loin de la poignée de droite)
      expect(await pg.evaluate(([x, y, id]) => document.elementFromPoint(x, y)?.closest('.clip')?.dataset.id === id, [x, y, cid]), 'le doigt ne tombe pas sur le clip');
    };
    const hold = async ms => { await aim(); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await pg.waitForTimeout(ms); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pg.waitForTimeout(120); };
    await hold(150); expect(!(await pg.$('.menu-list.ctx')), 'un appui bref ne doit pas ouvrir le menu');
    await hold(800); expect(await pg.isVisible('.menu-list.ctx'), 'l’appui long n’ouvre pas le menu');
    // Téléphone occupé quand le doigt se pose (chargement des sons, gros redessin) : l'appui n'est traité qu'avec retard, et le lever
    // arrive avant que le minuteur de l'appui long ait pu passer. Le menu s'ouvre quand même, parce que c'est la durée réelle de
    // l'appui qui compte ; un appui bref reste un appui bref.
    const busyHold = async ms => {
      await aim(); await pg.evaluate(() => { setTimeout(() => { const a = performance.now(); while (performance.now() - a < 700) { /* occupé */ } }, 0); }); await pg.waitForTimeout(30);
      const down = cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await pg.waitForTimeout(ms);
      await Promise.all([down, cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })]); await pg.waitForTimeout(120);
    };
    await pg.keyboard.press('Escape'); await busyHold(150); expect(!(await pg.$('.menu-list.ctx')), 'téléphone occupé : un appui bref ne doit pas ouvrir le menu');
    await busyHold(800); expect(await pg.isVisible('.menu-list.ctx'), 'téléphone occupé : l’appui long n’ouvre pas le menu');
    expect((await pg.evaluate(() => window.kh.S.project.tracks[0].clips.map(c => c.start))).every(s => s % 16 === 0), 'téléphone occupé : le clip a bougé');
    // Doigt gardé longtemps après l'ouverture du menu : le clic produit par le lever ne doit pas le refermer.
    await pg.keyboard.press('Escape'); await hold(1300); await pg.waitForTimeout(400); expect(await pg.isVisible('.menu-list.ctx'), 'le menu se referme quand le doigt se lève après un long appui');
    const m = await (await pg.$('.menu-list.ctx')).boundingBox(), hgt = await pg.$eval('[data-ctx=del]', e => e.offsetHeight);
    expect(m.x >= 0 && m.x + m.width <= 390 && m.y + m.height <= 844, 'menu hors de l’écran du téléphone'); expect(hgt >= 44, `ligne trop petite pour le doigt (${hgt} px)`);
    const n0 = await pg.evaluate(() => window.kh.S.project.tracks[0].clips.length);
    await pg.tap('[data-ctx=dup]'); expect(await pg.evaluate(() => window.kh.S.project.tracks[0].clips.length) === n0 + 1, 'Dupliquer au doigt');
    await hold(800); await pg.tap('[data-ctx=del]'); const r = await pg.evaluate(() => ({ n: window.kh.S.project.tracks[0].clips.length, starts: window.kh.S.project.tracks[0].clips.map(c => c.start) }));
    expect(r.n === n0, 'Supprimer au doigt'); expect(r.starts.every(s => s % 16 === 0), 'un clip a bougé pendant l’appui long : ' + r.starts);
  } finally { await ctx2.close(); }
});

test('UX04a', 'Enregistrement', 'Décompte visible : 4 · 3 · 2 · 1 en grand à la place du compteur, puis la position revient ; la barre ne change pas de hauteur', async () => {
  await S(() => { const k = window.kh, p = k.S.project; p.bpm = 100; p.countIn = true; k.S.selTrack = p.tracks[1].id; k.S.selClip = ''; k.commit(); });
  const h0 = await page.$eval('#top', e => e.offsetHeight);
  await page.keyboard.press('r');
  const seen = [], hs = new Set(); let after = '';
  for (let i = 0; i < 80; i++) {
    const r = await page.evaluate(() => ({ t: document.getElementById('pos').textContent, c: document.querySelector('.display').classList.contains('count'), h: document.getElementById('top').offsetHeight, rec: !!window.kh.engine.recording }));
    if (r.c) { if (seen[seen.length - 1] !== r.t) seen.push(r.t); hs.add(r.h); expect(r.rec, 'décompte affiché sans enregistrement'); }
    else if (seen.length) { after = r.t; break; }
    await sleep(50);
  }
  await page.keyboard.press('Space');
  expect(seen.length >= 3 && seen[0] === '4' && seen[seen.length - 1] === '1' && seen.every((v, i) => !i || +v < +seen[i - 1]), 'décompte affiché : ' + JSON.stringify(seen));
  expect(/^\d+\.\d\.\d$/.test(after), 'après le décompte, la position doit revenir : ' + after);
  expect([...hs].every(h => h === h0), `la barre du haut change de hauteur pendant le décompte (${h0} → ${[...hs]})`);
  expect(!(await page.$eval('.display', e => e.classList.contains('count'))), 'décompte encore affiché à l’arrêt');
});
test('UX04b', 'Transport', 'Témoin du temps : il bat à chaque temps, plus fort sur le premier ; éteint à l’arrêt ; fixe si le système demande moins d’animations', async () => {
  const r = await S(() => { const f = window.kh.beatLight; return [f(false, 0, 3, 16, false), f(true, 0, 0.5, 16, false), f(true, 0, 2, 16, false), f(true, 0, 4.2, 16, false), f(true, 0, 16.1, 16, false), f(true, 3.9, 0, 16, false), f(true, 3.3, 0, 16, false), f(true, 0, 2, 16, true), f(true, 0, 12.3, 12, false)].map(x => +x.on + '' + +x.acc).join(); });
  expect(r === '00,11,01,10,11,11,01,10,11', 'calcul du témoin : ' + r);
  expect(!(await page.$eval('#beat', e => e.classList.contains('on'))), 'témoin allumé à l’arrêt');
  await S(() => { window.kh.S.project.bpm = 120; window.kh.commit(); }); await page.keyboard.press('Space');
  const st = new Set(); for (let i = 0; i < 50; i++) { st.add(await page.$eval('#beat', e => (e.classList.contains('on') ? 'on' : 'off') + (e.classList.contains('acc') ? '+' : ''))); await sleep(40); }
  expect(st.has('on') && st.has('on+') && (st.has('off') || st.has('off+')), 'le témoin ne bat pas : ' + [...st]);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  try { await sleep(150); const s2 = new Set(); for (let i = 0; i < 20; i++) { s2.add(await page.$eval('#beat', e => e.className)); await sleep(40); } expect(s2.size === 1 && s2.has('on'), 'avec « moins d’animations », le témoin doit rester fixe : ' + [...s2]); }
  finally { await page.emulateMedia({ reducedMotion: 'no-preference' }); }
  await S(() => window.kh.engine.stop()); await until(() => page.$eval('#beat', e => !e.classList.contains('on')), 'témoin encore allumé après l’arrêt', 4000);
});

const sects = (n, dots = false) => page.$$eval(`.mixer > .strip >> nth=${n} >> details.msec`, (l, dots) => l.map(d => `${d.dataset.sect}:${d.open ? 'o' : 'f'}${dots && d.classList.contains('act') ? '*' : ''}`).join(), dots);
