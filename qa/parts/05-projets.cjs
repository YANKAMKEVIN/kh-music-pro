// Partie 6/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('LB02', 'Projets', 'Chaque modèle (trap, house, lo-fi, vide) donne un projet jouable, propre et dans sa gamme', async () => {
  const r = await S(async () => { const k = window.kh, out = {}; for (const tpl of ['trap', 'house', 'lofi', 'empty']) { k.createFromTemplate(tpl); const p = JSON.parse(JSON.stringify(k.S.project)); const iv = { minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], off: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }[p.scale]; const notes = p.tracks.flatMap(t => t.clips.flatMap(c => c.notes || [])); out[tpl] = { st: tpl === 'empty' ? null : await window.qa.stats(p), tracks: p.tracks.length, out: notes.filter(n => !iv.includes(((n.p - p.key) % 12 + 12) % 12)).length, clips: p.tracks.reduce((a, t) => a + t.clips.length, 0), sel: !!k.S.selTrack }; } return out; });
  for (const k of ['trap', 'house', 'lofi']) { const x = r[k]; expect(x.st.bad === 0 && x.st.rms > 0.02 && x.st.peak <= 0.97, `${k} : signal ${JSON.stringify(x.st)}`); near(x.out, 0, 0, `${k} : notes hors gamme`); expect(x.tracks === 4 && x.clips === 3 && x.sel, `${k} : structure`); }
  expect(r.empty.tracks === 3 && r.empty.clips === 0, 'modèle vide');
});
test('LB03', 'Projets', 'Dupliquer et supprimer un projet ; la bibliothèque survit au rechargement de la page', async () => {
  await S(() => { window.kh.S.project.name = 'Original QA'; window.kh.commit(); }); await sleep(700);
  await libOpen(); const n0 = await libCount(); expect(await page.$eval('#lib .plist li.cur [data-act=libdel]', e => e.disabled), 'le projet ouvert ne doit pas pouvoir être supprimé');
  await page.click('#lib .plist li.cur [data-act=libdup]'); await sleep(300); near(await libCount(), n0 + 1, 0, 'après duplication');
  expect(await page.$('#lib .plist li:has-text("Original QA 2")'), 'copie absente'); await page.keyboard.press('Escape');
  await page.reload(); await page.waitForSelector('.clip'); expect((await proj()).name === 'Original QA', 'projet courant non retrouvé après rechargement');
  await libOpen(); near(await libCount(), n0 + 1, 0, 'bibliothèque après rechargement');
  await page.click('#lib .plist li:has-text("Original QA 2") [data-act=libdel]'); await refuse(); near(await libCount(), n0 + 1, 0, 'un refus ne doit rien supprimer');
  await page.click('#lib .plist li:has-text("Original QA 2") [data-act=libdel]'); await answer(); await sleep(300); near(await libCount(), n0, 0, 'après suppression'); await page.keyboard.press('Escape');
  await page.keyboard.press('Space'); await sleep(250); expect(await S(() => window.kh.engine.playing), 'après fermeture de la fenêtre, les raccourcis doivent reprendre');
});
test('LB04', 'Projets', 'Ouvrir un fichier .khm crée un nouveau projet sans écraser celui en cours', async () => {
  await S(() => { window.kh.S.project.name = 'En cours QA'; window.kh.commit(); }); await sleep(700);
  const data = await S(() => { const p = window.kh.templateProject('house'); p.name = 'Fichier QA'; return JSON.stringify({ format: 'kh-music-pro', version: 1, project: p, buffers: {} }); });
  const f = path.join(TMP, 'lib.khm'); fs.writeFileSync(f, data); await page.setInputFiles('#fProj', f); await sleep(900);
  expect((await proj()).name === 'Fichier QA', 'fichier non ouvert'); await libOpen();
  expect(await page.$('#lib .plist li:has-text("En cours QA")') && await page.$eval('#lib .plist li.cur strong', e => e.textContent) === 'Fichier QA', 'le projet précédent a été écrasé');
});

// ============ V6 : découpage sur les pads ============
/** Clip audio de test de 2 s (16 pas à 120 BPM). kind : 'steps' = une note différente par pas, 'hits' = 4 coups brefs. */
const loopClip = kind => page.evaluate(kind => { const k = window.kh, sr = 44100, b = new AudioBuffer({ length: sr * 2, numberOfChannels: 1, sampleRate: sr }), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) { const t = i / sr; if (kind === 'steps') d[i] = 0.5 * Math.sin(2 * Math.PI * (200 + 40 * Math.floor(t / 0.125)) * t); else { const u = t % 0.5; d[i] = u < 0.12 ? 0.7 * Math.exp(-u * 40) * Math.sin(2 * Math.PI * 180 * u) : 0; } }
  k.buffers.set('qa-loop', b); k.S.project.bpm = 120; const t = k.S.project.tracks[4]; t.clips = [{ id: 'qa-clip', name: 'Boucle', start: 16, len: 16, offset: 0, bufferId: 'qa-loop', gain: 1 }]; k.S.selTrack = t.id; k.S.selClip = 'qa-clip'; k.commit(); }, kind);

test('CH01', 'Découpage', 'Découper une boucle en 16 tranches : pads chargés, motif qui rejoue la boucle, piste d\'origine en muet', async () => {
  await loopClip('steps'); await page.click('[data-act=chop]'); await sleep(300);
  const r = await S(() => { const k = window.kh, p = k.S.project, t = p.tracks[5], c = t && t.clips[0]; return t && { n: p.tracks.length, type: t.type, name: t.name, pads: t.pads.filter(Boolean).length, lens: t.pads.map(x => k.buffers.get(x.bufferId).length), first: t.pads[0].name, start: c.start, len: c.len, diag: c.drums.every((row, i) => row.every((v, s) => !!v === (s === i))), muted: p.tracks[4].mute, sel: k.S.selTrack === t.id, view: k.S.drumView }; });
  expect(r && r.n === 6 && r.type === 'drums' && r.pads === 16 && r.name.includes('Boucle'), `piste découpée absente (${JSON.stringify(r)})`);
  expect(r.lens.every(l => Math.abs(l - 5512) <= 2), `tranches de longueur inégale (${r.lens.slice(0, 4)})`); expect(r.first === 'Tranche 1', 'nom des pads');
  expect(r.start === 16 && r.len === 16 && r.diag, 'le motif ne rejoue pas la boucle dans l\'ordre'); expect(r.muted && r.sel && r.view === 'pads', 'piste d\'origine non coupée ou pads non affichés');
  near(await page.$$eval('.pad.custom', e => e.length), 16, 0, 'pads affichés');
  const w = await S(async () => { const k = window.kh, mk = i => { const p = JSON.parse(JSON.stringify(k.S.project)); p.tracks = [p.tracks[i]]; p.tracks[0].mute = false; p.tracks[0].rev = 0; return window.qa.wins(p, [[2.0, 3.9], [2.5, 2.6]]); }; return { src: await mk(4), chop: await mk(5) }; });
  near(w.chop[0].l / w.src[0].l, 1, 0.1, 'la piste découpée doit sonner comme l\'original'); near(w.chop[1].hf / w.src[1].hf, 1, 0.1, 'contenu de la 5e tranche');
  await page.keyboard.press('Control+z'); const p = await proj(); expect(p.tracks.length === 5 && !p.tracks[4].mute, 'annulation');
});
test('CH02', 'Découpage', 'Découper selon les attaques : une tranche par coup, placée sur son temps', async () => {
  await loopClip('hits'); await page.selectOption('[data-role=chopmode]', '0'); await page.click('[data-act=chop]'); await sleep(300);
  const r = await S(() => { const t = window.kh.S.project.tracks[5], c = t.clips[0]; return { pads: t.pads.filter(Boolean).length, steps: c.drums.map(row => row.findIndex(v => v)).filter(s => s >= 0) }; });
  near(r.pads, 4, 0, 'tranches détectées'); expect(r.steps.join() === '0,4,8,12', `coups placés aux pas ${r.steps}`);
  expect((await page.textContent('#toast')).includes('4'), 'message');
});
test('CH03', 'Découpage', 'Un son trop court est refusé ; 8 tranches égales fonctionne', async () => {
  await loopClip('steps'); await S(() => { const k = window.kh; k.buffers.set('qa-tiny', new AudioBuffer({ length: 800, numberOfChannels: 1, sampleRate: 44100 })); k.S.project.tracks[4].clips[0].bufferId = 'qa-tiny'; k.commit(); });
  await page.click('[data-act=chop]'); expect((await page.textContent('#toast')).includes('court') && (await proj()).tracks.length === 5, 'son trop court accepté');
  await S(() => { window.kh.S.project.tracks[4].clips[0].bufferId = 'qa-loop'; window.kh.commit(); });
  await page.selectOption('[data-role=chopmode]', '8'); await page.click('[data-act=chop]'); await sleep(200);
  const t = (await proj()).tracks[5]; expect(t.pads.filter(Boolean).length === 8 && t.clips[0].drums[3][6] === 1, '8 tranches');
});

// ============ V6 : effets de performance ============
const hold = sel => page.dispatchEvent(sel, 'pointerdown'), release = sel => page.dispatchEvent(sel, 'pointerup');
const levelAt = async (wait, ms = 250) => { await sleep(wait); return page.evaluate(async ms => { for (let i = 0; i < 40; i++) window.kh.engine.level('master'); return window.qa.level(ms); }, ms); };

test('FX01', 'Effets Live', 'Écho et réverb à la volée : le son se prolonge tant que le bouton est maintenu', async () => {
  await tab('live'); near(await page.$$eval('[data-fx]', e => e.length), 4, 0, 'boutons d\'effet');
  const hit = () => S(() => window.kh.padHit(1, 1, window.kh.S.project.tracks[0]));
  await hit(); const dry = await levelAt(700);
  await hold('[data-fx=echo]'); expect(await page.$eval('[data-fx=echo]', e => e.classList.contains('on')), 'bouton non allumé'); await sleep(60); await hit(); const echo = await levelAt(700); await release('[data-fx=echo]');
  expect(!(await page.$eval('[data-fx=echo]', e => e.classList.contains('on'))), 'bouton resté allumé'); await sleep(2500);
  await hold('[data-fx=reverb]'); await sleep(60); await hit(); const rev = await levelAt(700); await release('[data-fx=reverb]');
  expect(dry < 0.12, `référence trop forte (${dry.toFixed(2)})`); expect(echo > dry + 0.2, `écho inaudible (${echo.toFixed(2)} contre ${dry.toFixed(2)})`); expect(rev > dry + 0.2, `réverb inaudible (${rev.toFixed(2)})`);
});
test('FX02', 'Effets Live', 'Bégaiement : le dernier instant tourne en boucle, même transport arrêté, puis le son reprend normalement', async () => {
  await tab('live'); await page.keyboard.press('Space'); await sleep(700);
  await hold('[data-fx=stut16]'); await sleep(300); expect(await S(() => !!window.kh.engine.mix.stutter && window.kh.engine.fxOn.has('stut16')), 'bégaiement non actif');
  await page.keyboard.press('Space'); const frozen = await levelAt(600, 300);
  await release('[data-fx=stut16]'); const after = await levelAt(500, 300);
  expect(frozen > 0.15, `la boucle ne tourne pas (${frozen.toFixed(2)})`); expect(after < 0.08, `le son ne s'arrête pas au relâchement (${after.toFixed(2)})`);
  await page.keyboard.press('Space'); const normal = await levelAt(500, 300); expect(normal > 0.2, 'la lecture normale ne passe plus');
});
test('FX03', 'Effets Live', 'Couper une piste d\'un geste depuis la grille ; les effets se jouent aussi au clavier', async () => {
  await tab('live'); const sel = await S(() => `[data-lmute="${window.kh.S.project.tracks[0].id}"]`);
  await page.click(sel); expect((await proj()).tracks[0].mute && await page.getAttribute(sel, 'aria-pressed') === 'true', 'piste non coupée');
  await page.click(sel); expect(!(await proj()).tracks[0].mute, 'piste non rétablie');
  await page.focus('[data-fx=reverb]'); await page.keyboard.down('Space'); const on = await S(() => window.kh.engine.fxOn.has('reverb') && !window.kh.engine.playing); await page.keyboard.up('Space');
  expect(on, 'Espace sur un bouton d\'effet doit l\'activer sans lancer la lecture'); expect(await S(() => !window.kh.engine.fxOn.has('reverb')), 'effet resté actif');
});

// ============ V6 : assignation MIDI ============
test('ML01', 'Assignation MIDI', 'Relier un bouton de contrôleur à un réglage, le piloter, retrouver l\'assignation après rechargement, l\'effacer', async () => {
  await tab('mixer'); await page.click('[data-act=learn]'); expect(await page.$('.mixer.learning'), 'mode assignation non actif');
  const revSel = '.strip >> nth=1 >> [data-map="1:rev"]', before = (await proj()).tracks[1].rev;
  const b = await box(revSel + ' >> input'); await page.mouse.click(b.x + b.width * 0.9, b.y + b.height / 2);
  expect(await S(() => window.kh.learn.target) === '1:rev' && (await proj()).tracks[1].rev === before, 'en mode assignation, le clic doit désigner le réglage sans le modifier');
  expect((await page.textContent('.mtools')).includes('bougez'), 'consigne absente');
  await S(() => window.kh.onMidi([0xb0, 21, 100])); expect(await S(() => window.kh.learn.map['21']) === '1:rev' && (await proj()).tracks[1].rev === before, 'assignation non enregistrée');
  expect(await page.getAttribute(revSel, 'data-cc') === 'CC 21', 'bouton relié non affiché');
  await page.locator('[data-map="m:master"]').scrollIntoViewIfNeeded(); const f = await box('[data-map="m:master"]'); await page.mouse.click(f.x + f.width / 2, f.y + 20); await S(() => window.kh.onMidi([0xb0, 7, 10]));
  await page.click('[data-act=learn]'); expect(!(await page.$('.mixer.learning')), 'sortie du mode assignation');
  await S(() => { window.kh.onMidi([0xb0, 21, 64]); window.kh.onMidi([0xb0, 7, 127]); }); await sleep(250);
  let p = await proj(); near(p.tracks[1].rev, 0.5, 0.01, 'réverb pilotée'); near(p.master, 1.25, 0.01, 'volume général piloté');
  near(+(await page.$eval(revSel + ' >> input', e => e.value)), 0.5, 0.01, 'le curseur suit à l\'écran');
  near(await S(() => window.kh.engine.mix.tracks.get(window.kh.S.project.tracks[1].id).revSend.gain.value), 0.5, 0.05, 'le son suit');
  await page.reload(); await page.waitForSelector('.clip'); await S(() => window.kh.onMidi([0xb0, 21, 0])); await sleep(200);
  near((await proj()).tracks[1].rev, 0, 0.001, 'assignation conservée après rechargement');
  await tab('mixer'); await page.click('[data-act=learnclear]'); expect(await S(() => Object.keys(window.kh.learn.map).length) === 0 && !(await page.$('[data-act=learnclear]')), 'assignations non effacées');
});

// ============ V6 : MP3, clips, spectre ============
test('MP01', 'Export', 'Exporter en MP3 : fichier valide, de la bonne durée, relisible et audible', async () => {
  // Juste après le rechargement de ML01 : les instruments du projet rouvert se chargent encore. On attend qu'ils soient prêts, puis
  // on suit l'export par ce qu'il montre (barre d'avancement, messages) au lieu d'attendre le fichier deux minutes à l'aveugle :
  // un export qui ne démarre pas, échoue ou ne finit pas est signalé tout de suite, avec ses messages.
  await S(() => window.kh.engine.prepare());
  await S(() => { window.__toasts = []; const t = document.getElementById('toast'); new MutationObserver(() => window.__toasts.push(t.firstChild?.textContent ?? '')).observe(t, { childList: true }); });
  const job = () => S(() => ({ busy: window.kh.exportJob.busy, toasts: window.__toasts }));
  const got = page.waitForEvent('download', { timeout: 120000 }); got.catch(() => { });
  await menu('bMp3');
  await until(async () => (await job()).busy || (await job()).toasts.length > 0, 'l’export MP3 ne démarre pas au clic', 5000);
  const idle = until(async () => !(await job()).busy, 'l’export MP3 ne finit pas', 120000).then(() => Promise.race([got, sleep(3000).then(() => null)]));
  const dl = await Promise.race([got, idle]);
  expect(dl, `pas de fichier MP3 ; messages : ${JSON.stringify((await job()).toasts)}`);
  const f = path.join(TMP, 'demo.mp3'); await dl.saveAs(f);
  const b = fs.readFileSync(f); expect(dl.suggestedFilename() === 'Demo.mp3', `nom ${dl.suggestedFilename()}`);
  expect(b[0] === 0xff && (b[1] & 0xe0) === 0xe0, `en-tête MP3 invalide (${b[0].toString(16)} ${b[1].toString(16)})`); near(b.length / 1000, 18.5 * 192 / 8, 30, 'taille (192 kbit/s)');
  const r = await page.evaluate(async bytes => { const a = await window.kh.engine.ctx.decodeAudioData(new Uint8Array(bytes).buffer), d = a.getChannelData(0); let e = 0, pk = 0; for (const v of d) e += v * v; for (let ch = 0; ch < a.numberOfChannels; ch++) for (const v of a.getChannelData(ch)) pk = Math.max(pk, Math.abs(v)); return { dur: a.duration, ch: a.numberOfChannels, rms: Math.sqrt(e / d.length), pk }; }, [...b]);
  near(r.dur, 18.5, 0.2, 'durée'); expect(r.ch === 2 && r.rms > 0.02 && r.pk <= 0.98, `contenu ${JSON.stringify(r)}`);
});
test('CC01', 'Arrangement', 'Copier un clip et le coller à la tête de lecture, sur la même piste ou une autre du même type', async () => {
  await page.click(await clipSel(1, 0)); await page.keyboard.press('Control+c'); expect((await page.textContent('#toast')).includes('Clip'), 'message');
  await S(() => window.kh.engine.seek(65)); await page.keyboard.press('Control+v');
  let c = (await proj()).tracks[1].clips; expect(c.length === 2 && c[1].start === 64 && c[1].id !== c[0].id && c[1].notes.length === 20, `collage ${JSON.stringify(c.map(x => x.start))}`);
  await page.click(await headSel(2)); await S(() => window.kh.engine.seek(96)); await page.keyboard.press('Control+v');
  const p = await proj(); expect(p.tracks[2].clips.length === 2 && p.tracks[2].clips[1].start === 96, 'collage sur une autre piste instrument');
  await page.click(await headSel(0)); await page.keyboard.press('Control+v'); expect((await proj()).tracks[0].clips.length === 2 && (await proj()).tracks[1].clips.length === 3, 'un clip de notes ne doit pas atterrir sur la batterie');
  await page.click(await clipSel(1, 0)); const nb = await box('.note[data-i="0"]'); await page.mouse.click(nb.x + 8, nb.y + 8); await page.keyboard.press('Control+c');
  expect((await page.textContent('#toast')).includes('note'), 'avec une note sélectionnée, Ctrl+C doit copier la note');
});
test('SP01', 'Mixeur', 'L\'analyseur de spectre s\'anime pendant la lecture et retombe à l\'arrêt', async () => {
  await tab('mixer'); const lit = () => page.$eval('.spec', cv => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; });
  await page.keyboard.press('Space'); await sleep(900); const on = await lit(); await page.keyboard.press('Space'); await sleep(2500); const off = await lit();
  expect(on > 800, `spectre vide en lecture (${on} px)`); expect(off < on / 4, `le spectre ne retombe pas (${off} px)`);
});

// ============ V7 : effets de modulation ============
test('MOD01', 'Mixage', 'Chorus, trémolo et lo-fi : réglables et audibles au rendu', async () => {
  const r = await S(async () => {
    const wins = Array.from({ length: 32 }, (_, i) => [1 + i / 32, 1 + (i + 1) / 32]);
    const one = async f => { const p = window.qa.only(2, (p, t) => { p.bpm = 120; t.rev = 0; f(t); }), w = await window.qa.wins(p, wins), st = await window.qa.stats(p), l = w.map(x => x.l); return { swing: Math.max(...l) / Math.min(...l), rms: st.rms, hf: st.hf, bad: st.bad, peak: st.peak }; };
    return { base: await one(() => { }), trem: await one(t => { t.trem = 1; }), crush: await one(t => { t.crush = 0.9; }), chorus: await one(t => { t.chorus = 1; }) };
  });
  expect(r.trem.swing > r.base.swing * 3 && r.trem.swing > 4, `le trémolo ne module pas le niveau (${r.trem.swing.toFixed(1)} contre ${r.base.swing.toFixed(1)})`);
  expect(r.crush.hf > r.base.hf * 1.5, `le lo-fi n'ajoute pas de grain (${r.crush.hf.toFixed(4)} / ${r.base.hf.toFixed(4)})`);
  expect(Math.abs(r.chorus.rms / r.base.rms - 1) > 0.08, `le chorus n'agit pas (${(r.chorus.rms / r.base.rms).toFixed(3)})`);
  for (const k of Object.keys(r)) expect(r[k].bad === 0 && r[k].peak <= 0.97, `${k} : signal invalide`);
  await tab('mixer'); await setSlider('.strip >> nth=2', 'Chorus', 0.4); await setSlider('.strip >> nth=2', 'Trémolo', 0.6); await setSlider('.strip >> nth=2', 'Lo-fi', 0.3);
  const t = (await proj()).tracks[2]; expect(t.chorus === 0.4 && t.trem === 0.6 && t.crush === 0.3, 'réglages non enregistrés');
  await page.keyboard.press('Space'); await sleep(500); await S(() => { window.kh.S.project.bpm = 90; window.kh.commit(); }); await sleep(200);
  near(await S(() => window.kh.engine.mix.tracks.get(window.kh.S.project.tracks[2].id).tremLfo.frequency.value), 3, 0.05, 'le trémolo suit le tempo (croche à 90 BPM)');
});

// ============ V7 : accordeur ============
test('TU01', 'Accordeur', 'La détection de hauteur est juste : sinus, son riche en harmoniques, silence et bruit', async () => {
  const r = await S(() => {
    const k = window.kh, sr = 48000, mk = f => { const b = new Float32Array(2048); for (let i = 0; i < b.length; i++) b[i] = f(i / sr); return k.detectPitch(b, sr); };
    const saw = hz => t => { let v = 0; for (let h = 1; h <= 8; h++) v += Math.sin(2 * Math.PI * hz * h * t) / h; return v * 0.3; };
    return { a110: mk(t => 0.5 * Math.sin(2 * Math.PI * 110 * t)), e329: mk(t => 0.5 * Math.sin(2 * Math.PI * 329.63 * t)), a880: mk(t => 0.2 * Math.sin(2 * Math.PI * 880 * t)), saw196: mk(saw(196)), saw82: mk(saw(82.41)), silence: mk(() => 0), noise: mk(() => Math.random() - 0.5) };
  });
  for (const [k, hz] of [['a110', 110], ['e329', 329.63], ['a880', 880], ['saw196', 196], ['saw82', 82.41]]) near(1200 * Math.log2(r[k] / hz), 0, 3, `${k} : écart en cents`);
  expect(r.silence === 0 && r.noise === 0, `fausse note détectée (silence ${r.silence}, bruit ${r.noise})`);
});
test('TU02', 'Accordeur', 'Avec l\'entrée active, l\'accordeur affiche la note reçue ; il disparaît à la fermeture', async () => {
  await page.click(await headSel(4)); expect(!(await page.$('.tuner')), 'accordeur visible sans entrée'); await page.click('[data-act=inopen]');
  // L'entrée met parfois plus de 300 ms à s'ouvrir quand la machine est chargée : on attend l'accordeur jusqu'à 3 s.
  expect(await page.waitForSelector('.tuner', { timeout: 3000 }).catch(() => null), 'accordeur absent');
  const note = await page.waitForFunction(() => { const t = document.querySelector('.tnote'); return t && t.textContent !== '—' ? t.textContent + '|' + document.querySelector('.tcents').textContent : false; }, null, { timeout: 6000, polling: 30 }).then(h => h.jsonValue()).catch(() => '');
  expect(/^La4\|[+-]?\d$/.test(note), `le la à 440 Hz du micro simulé n'est pas reconnu (« ${note} »)`);
  await page.click('[data-act=inopen]'); await sleep(150); expect(!(await page.$('.tuner')), 'accordeur resté affiché');
});

// ============ V7 : visite guidée ============
const tourState = pg => pg.evaluate(() => { const s = document.querySelector('.tspot'), b = document.querySelector('.tbub'); if (!s || !b) return null; const r = s.getBoundingClientRect(), q = b.getBoundingClientRect(); return { n: b.querySelector('small').textContent, spot: [r.left, r.top, r.right, r.bottom], inView: q.left >= 0 && q.top >= 0 && q.right <= innerWidth + 1 && q.bottom <= innerHeight + 1 && r.width > 20 && r.height > 20, overlap: !(q.right < r.left || q.left > r.right || q.bottom < r.top || q.top > r.bottom), text: b.querySelector('p').textContent.length }; });
test('TR01', 'Visite guidée', 'La visite se lance depuis l\'aide, éclaire 8 zones, se parcourt au clic ou au clavier et bloque les raccourcis', async () => {
  await page.click('#bHelp'); await page.click('#bTour'); await sleep(200);
  expect(!(await page.$eval('#help', d => d.open)) && await page.$('.tour'), 'visite non lancée');
  let st = await tourState(page); expect(st.n === '1 / 8', `étape ${st.n}`);
  const tr = await box('.transport'); expect(st.spot[0] <= tr.x && st.spot[2] >= tr.x + tr.width, 'la zone éclairée ne couvre pas le transport');
  await page.keyboard.press('r'); await page.keyboard.press('l'); await page.keyboard.press('Enter').catch(() => { }); await sleep(150);
  expect(await S(() => !window.kh.engine.playing && !window.kh.engine.recording && window.kh.S.project.loop), 'les raccourcis ne sont pas bloqués pendant la visite');
  st = await tourState(page); const first = +st.n[0];
  for (let i = first + 1; i <= 8; i++) {
    if (i % 2) await page.keyboard.press('ArrowRight'); else await page.click('[data-act=tournext]'); await sleep(260);
    st = await tourState(page); expect(st && st.n === `${i} / 8`, `étape ${i} : ${st && st.n}`); expect(st.inView && st.text > 30, `étape ${i} : bulle hors écran ou vide`); expect(!st.overlap, `étape ${i} : la bulle masque la zone montrée`);
  }
  await page.click('[data-act=tourprev]'); expect((await tourState(page)).n === '7 / 8', 'retour en arrière'); await page.keyboard.press('ArrowRight');
  expect((await page.textContent('[data-act=tournext]')) === 'Terminer', 'dernier bouton'); await page.click('[data-act=tournext]'); expect(!(await page.$('.tour')), 'visite non terminée');
  await page.click('#bHelp'); await page.click('#bTour'); await sleep(150); await page.keyboard.press('Escape'); expect(!(await page.$('.tour')), 'Échap ne quitte pas la visite');
  await page.keyboard.press('Space'); await sleep(200); expect(await S(() => window.kh.engine.playing), 'après la visite, les raccourcis doivent reprendre');
});
test('TR02', 'Visite guidée', 'Sur téléphone, chaque bulle de la visite tient à l\'écran', async () => {
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); if (await pg.$('#welcome')) await pg.tap('#bWelTour'); else await pg.evaluate(() => window.kh.startTour());
    await pg.waitForSelector('.tour');
    for (let i = 1; i <= 8; i++) { await pg.waitForTimeout(260); const st = await tourState(pg); expect(st && st.n === `${i} / 8` && st.inView, `étape ${i} : ${JSON.stringify(st)}`); await pg.tap('[data-act=tournext]'); }
    expect(!(await pg.$('.tour')), 'visite non terminée');
  } finally { await ctx2.close(); }
});

// ============ V7 : version bureau ============
test('DK01', 'Version bureau', 'L\'application de bureau démarre, charge le projet, joue et produit du son, sans accès système depuis la page', async () => {
  const cp = require('child_process'), root = path.join(__dirname, '..');
  cp.execSync('npx vite build', { cwd: root, stdio: 'ignore' });
  let out = '';
  const bin = process.platform === 'linux' ? 'xvfb-run' : process.execPath;
  const args = process.platform === 'linux' ? ['-a', process.execPath, 'qa/desktop-smoke.cjs'] : ['qa/desktop-smoke.cjs'];
  try { out = cp.execFileSync(bin, args, { cwd: root, timeout: 120000, env: { ...process.env, NODE_PATH: process.env.NODE_PATH || '' } }).toString(); }
  catch (e) { out = String(e.stdout || '') + String(e.stderr || '') + String(e.message || ''); }
  expect(out.includes('Version bureau : OK'), `échec : ${out.trim().split('\n').slice(-2).join(' / ').slice(0, 300)}`);
});

// ============ V8 : arrangement ============
test('CL01', 'Arrangement', 'Rogner un clip par son bord gauche : le contenu reste à sa place, sans pouvoir dépasser le début du son', async () => {
  const before = await S(() => window.qa.wins(window.qa.only(1, (p, t) => { t.rev = 0; }), [[1.0, 1.9], [0.1, 0.9]]));
  let b = await box(await clipSel(1, 0)); await drag(b.x + 3, b.y + 40, 88, 0);
  let c = (await proj()).tracks[1].clips[0]; expect(c.start === 8 && c.len === 56 && c.offset === 8, `rognage ${JSON.stringify([c.start, c.len, c.offset])}`);
  const after = await S(async () => { const p = JSON.parse(JSON.stringify(window.kh.S.project)); p.tracks = [p.tracks[1]]; p.tracks[0].rev = 0; return window.qa.wins(p, [[1.0, 1.9], [0.1, 0.9]]); });
  near(after[0].l / before[0].l, 1, 0.1, 'la suite du clip doit sonner au même endroit qu\'avant'); expect(after[1].l < before[1].l * 0.2, 'le début rogné doit être silencieux');
  b = await box(await clipSel(1, 0)); await drag(b.x + 3, b.y + 40, -300, 0);
  c = (await proj()).tracks[1].clips[0]; expect(c.start === 0 && c.len === 64 && c.offset === 0, `retour ${JSON.stringify([c.start, c.len, c.offset])}`);
  await S(() => { const k = window.kh; window.qa.sine('qa-sine'); const t = k.S.project.tracks[4]; t.clips = [{ id: 'qa-a', name: 'Son', start: 8, len: 8, offset: 0, bufferId: 'qa-sine', gain: 1 }]; k.commit(); });
  b = await box(await clipSel(4, 0)); await drag(b.x + 3, b.y + 40, 44, 0);
  c = (await proj()).tracks[4].clips[0]; expect(c.start === 12 && c.len === 4 && Math.abs(c.offset - 0.5) < 0.001, `audio ${JSON.stringify([c.start, c.len, c.offset])}`);
  b = await box(await clipSel(4, 0)); await drag(b.x + 3, b.y + 40, -200, 0);
  c = (await proj()).tracks[4].clips[0]; expect(c.start === 8 && c.offset === 0 && c.len === 8, 'un clip audio ne peut pas commencer avant le début de son son');
});
test('CL02', 'Arrangement', 'Sélectionner plusieurs clips (Maj+clic), les déplacer, les dupliquer et les supprimer ensemble', async () => {
  await page.click(await clipSel(1, 0)); await page.click(await clipSel(2, 0), { modifiers: ['Shift'] }); await page.click(await clipSel(3, 0), { modifiers: ['Shift'] });
  near(await page.$$eval('.clip.sel', e => e.length), 3, 0, 'clips sélectionnés');
  const b = await box(await clipSel(2, 0)); await drag(b.x + 60, b.y + 40, 176, 0);
  let p = await proj(); expect([1, 2, 3].every(i => p.tracks[i].clips[0].start === 16) && p.tracks[0].clips[0].start === 0, `déplacement ${[0, 1, 2, 3].map(i => p.tracks[i].clips[0].start)}`);
  near(await page.$$eval('.clip.sel', e => e.length), 3, 0, 'sélection conservée après le déplacement');
  await page.keyboard.press('Control+d'); p = await proj();
  expect([1, 2].every(i => p.tracks[i].clips.length === 2 && p.tracks[i].clips[1].start === 80) && p.tracks[3].clips.length === 3, 'duplication du groupe');
  await page.keyboard.press('Delete'); p = await proj(); expect(p.tracks[1].clips.length === 1 && p.tracks[2].clips.length === 1 && p.tracks[3].clips.length === 2, 'suppression du groupe');
  await page.click(await clipSel(1, 0)); await page.click(await clipSel(2, 0), { modifiers: ['Shift'] }); await page.click(await clipSel(2, 0), { modifiers: ['Shift'] });
  near(await page.$$eval('.clip.sel', e => e.length), 1, 0, 'Maj+clic retire un clip de la sélection');
  await page.click(await clipSel(2, 0), { modifiers: ['Shift'] }); await page.click(await clipSel(0, 0)); near(await page.$$eval('.clip.sel', e => e.length), 1, 0, 'un clic simple revient à un seul clip');
});
test('CL03', 'Arrangement', 'Tracer la boucle dans la règle (Maj+glisser) ; un clic simple déplace toujours la tête de lecture', async () => {
  await S(() => { window.kh.S.project.loop = false; window.kh.commit(); });
  const r = await box('.ruler'), x = bar => r.x + (bar - 1) * 176 + 60;
  await page.keyboard.down('Shift'); await page.mouse.move(x(3), r.y + 12); await page.mouse.down(); await page.mouse.move(x(4), r.y + 12, { steps: 3 }); await page.mouse.move(x(5), r.y + 12, { steps: 3 }); await page.mouse.up(); await page.keyboard.up('Shift');
  const p = await proj(); expect(p.loop && p.loopStart === 2 && p.loopLen === 3, `boucle ${p.loop} ${p.loopStart}+${p.loopLen}`);
  expect(await page.$('.loopr') && await page.$eval('#loopS', e => e.value) === '3' && await page.$eval('#loopE', e => e.value) === '5', 'affichage de la boucle');
  await page.mouse.click(r.x + 11 * 32 + 2, r.y + 12); near(await S(() => window.kh.engine.pos), 32, 0, 'clic simple');
});

// ============ V8 : pads et motifs ============
test('PD01', 'Pads', 'Réglages par pad : volume, hauteur et panoramique, audibles au rendu, puis retour à l\'origine', async () => {
  await page.click('[data-view=pads]'); await page.click('.pad[data-pad="0"] [data-act=padfx]'); expect(await page.$('.padfx') && await page.$('.pad.editing[data-pad="0"]'), 'réglages non affichés');
  const kick = () => S(async () => { const p = JSON.parse(JSON.stringify(window.kh.S.project)); p.tracks = [p.tracks[0]]; const t = p.tracks[0]; t.rev = 0; t.clips = [t.clips[0]]; const c = t.clips[0]; c.len = 16; c.drums = c.drums.map((r, i) => r.map((_, s) => +(i === 0 && s % 4 === 0))); const w = (await window.qa.wins(p, [[0, 2]]))[0], b = await window.kh.renderOffline(p, false), d = b.getChannelData(0); let z = 0; for (let i = 1; i < 44100 * 0.3; i++) if (d[i - 1] < 0 && d[i] >= 0) z++; return { l: w.l, r: w.r, z }; });
  const base = await kick();
  await setSlider('.padfx', 'Volume', 0.5); const half = await kick(); near(half.l / base.l, 0.5, 0.05, 'volume du pad'); near((await proj()).tracks[0].padFx[0].vol, 0.5, 0, 'réglage enregistré');
  await setSlider('.padfx', 'Volume', 1); await setSlider('.padfx', 'Hauteur', 12); const up = await kick(); expect(up.z > base.z * 1.5, `hauteur inchangée (${base.z} → ${up.z} oscillations)`);
  await setSlider('.padfx', 'Hauteur', 0); await setSlider('.padfx', 'Pan', -1); const left = await kick(); expect(left.l > left.r * 10, 'le pad n\'est pas à gauche');
  expect(await page.$('.pad.tuned[data-pad="0"]'), 'pad réglé non repéré'); await page.click('[data-act=padtest]'); expect(await S(() => window.qa.level(200)) > 0.1, 'bouton Écouter muet');
  await page.click('[data-act=padfxreset]'); expect(!((await proj()).tracks[0].padFx || {})[0], 'réglages non remis à zéro'); near((await kick()).l / base.l, 1, 0.03, 'son d\'origine');
  await page.click('.pad[data-pad="0"] [data-act=padfx]'); expect(!(await page.$('.padfx')), 'le panneau ne se referme pas');
});
test('PT01', 'Batterie', 'Décaler le motif d\'un pas et doubler sa longueur', async () => {
  const row = async r => (await proj()).tracks[0].clips[0].drums[r].map(v => +!!v).join('');
  expect(await row(0) === '1000100010001000', 'motif de départ'); await page.click('[data-act=patright]'); expect(await row(0) === '0100010001000100', `décalage à droite ${await row(0)}`);
  await page.click('[data-act=patleft]'); await page.click('[data-act=patleft]'); expect(await row(0) === '0001000100010001', `décalage à gauche (le motif boucle) ${await row(0)}`);
  await page.click('[data-act=patright]'); await page.click('[data-act=patdouble]');
  let c = (await proj()).tracks[0].clips[0]; expect(c.patLen === 32 && (await row(0)) === '1000100010001000'.repeat(2) && c.len >= 32, 'doublement');
  near(await page.$$eval('.drow >> nth=0 >> .cell', e => e.length), 32, 0, 'cases affichées');
  await page.click('[data-act=patdouble]'); await page.click('[data-act=patdouble]'); await page.click('[data-act=patdouble]');
  c = (await proj()).tracks[0].clips[0]; expect(c.patLen === 128 && (await page.textContent('#toast')).includes('maximale'), `longueur ${c.patLen}`);
});

// ============ V8 : préréglages et notes ============
test('MP02', 'Mixeur', 'Appliquer un préréglage de mixage à une piste, l\'entendre et l\'annuler', async () => {
  await tab('mixer'); const before = (await proj()).tracks[3];
  await page.selectOption('.strip >> nth=3 >> [data-role=mixpreset]', 'vocal'); let t = (await proj()).tracks[3];
  expect(t.comp && t.eqHigh === 3 && t.eqLow === -4 && t.rev === 0.22 && t.vol === before.vol && t.pan === before.pan, `préréglage voix ${JSON.stringify([t.comp, t.eqHigh, t.eqLow, t.rev])}`);
  expect((await page.textContent('#toast')).includes('Voix') && await page.$eval('.strip >> nth=3 >> [data-role=mixpreset]', e => e.value) === '', 'message ou liste');
  await page.keyboard.press('Control+z'); t = (await proj()).tracks[3]; expect(t.rev === before.rev && t.comp === before.comp, 'annulation');
  near(await page.$$eval('.strip >> nth=0 >> [data-role=mixpreset] option', e => e.length), 7, 0, 'préréglages proposés');
  const r = await S(async () => { const k = window.kh, mk = key => window.qa.stats(window.qa.only(3, (p, t) => { t.rev = 0; t.dly = 0; Object.assign(t, k.MIX_PRESETS[key]); })); const o = {}; for (const key of Object.keys(k.MIX_PRESETS)) o[key] = await mk(key); return o; });
  for (const [key, st] of Object.entries(r)) expect(st.bad === 0 && st.rms > 0.003 && st.peak <= 0.97, `${key} : signal ${JSON.stringify(st)}`);
  expect(Math.abs(r.lofi.hf / r.neutral.hf - 1) > 0.15 && Math.abs(r.vocal.rms / r.neutral.rms - 1) > 0.05, 'les préréglages devraient changer le son');
});
test('NT01', 'Projet', 'Notes du projet : écrire sans déclencher de raccourci, retrouver le texte, le garder dans le fichier', async () => {
  await page.click('#bNotes'); expect(await page.$eval('#notes', d => d.open), 'fenêtre non ouverte');
  await page.fill('#notesText', 'Couplet 1 : la mineur'); await page.keyboard.type(' r l m'); await page.keyboard.press('Space'); await sleep(150);
  expect(await S(() => !window.kh.engine.playing && !window.kh.engine.recording), 'écrire a déclenché un raccourci'); await page.keyboard.press('Escape'); await sleep(100);
  expect((await proj()).notes === 'Couplet 1 : la mineur r l m ' && await page.$eval('#bNotes', e => e.classList.contains('on')), `notes non enregistrées (« ${(await proj()).notes} »)`);
  await page.click('#bNotes'); expect(await page.$eval('#notesText', e => e.value).then(v => v.startsWith('Couplet 1')), 'texte non retrouvé'); await page.keyboard.press('Escape');
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'notes.khm'); await dl.saveAs(f);
  await newBlank(); expect((await proj()).notes === '' && !(await page.$eval('#bNotes', e => e.classList.contains('on'))), 'un nouveau projet doit avoir des notes vides');
  await page.setInputFiles('#fProj', f); await sleep(400); expect((await proj()).notes.startsWith('Couplet 1'), 'notes perdues à la réouverture');
});

// ============ V9 : grille fine ============
/** Piste instrument seule, avec un son très bref, pour mesurer l'instant exact de chaque note. */
const blips = notes => page.evaluate(notes => { const p = window.qa.only(1, (p, t) => { p.bpm = 120; t.rev = 0; Object.assign(t.synth, { engine: 'sub', wave: 'sine', mix2: 0, cutoff: 12000, envAmt: 0, a: 0.002, d: 0.03, s: 0, r: 0.01, octave: 0, pitchEnv: 0 }); const c = t.clips[0]; c.len = 16; c.patLen = 16; c.notes = notes.map(s => ({ p: 84, s, l: 0.2, v: 1 })); }); return window.qa.onsets(p); }, notes);
const gaps = o => o.slice(1).map((t, i) => +(t - o[i]).toFixed(4));

test('GR01', 'Grille fine', 'Triples-croches : la grille 1/32 aimante au demi-pas, et les notes sonnent au bon instant', async () => {
  await page.click(await clipSel(1, 0)); await page.selectOption('[data-role=notegrid]', '32');
  await page.$eval('.pr', e => { e.scrollLeft = 0; e.scrollTop = (96 - 40) * 16 - 80; }); const g = await (await page.$('.pr-grid')).boundingBox();
  await page.mouse.click(g.x + 28 * 20.6, g.y + (96 - 40) * 16 + 8); let ns = await notesOf(); let n = ns[ns.length - 1];
  expect(n.s === 20.5 && n.p === 40, `note posée à ${n.s} (attendu 20,5)`);
  // Cas difficile : une note d'une triple-croche (14 px de large) doit rester déplaçable, sans que la poignée d'étirement prenne toute la place.
  await S(() => { const c = window.kh.S.project.tracks[1].clips[0]; c.notes[c.notes.length - 1].l = 0.5; window.kh.commit(); });
  await sleep(150); // l'éditeur vient de se redessiner : on laisse le défilement se stabiliser avant de viser la note
  await page.$eval(`.note[data-i="${ns.length - 1}"]`, e => e.scrollIntoView({ block: 'center', inline: 'center' })); await sleep(80);
  const nb = await (await page.$(`.note[data-i="${ns.length - 1}"]`)).boundingBox(); await drag(nb.x + 6, nb.y + 8, 14, 0); n = (await notesOf())[ns.length - 1]; near(n.s, 21, 0, 'déplacement d\'un demi-pas'); near(n.l, 0.5, 0, 'la note ne doit pas avoir été étirée');
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); near((await notesOf())[ns.length - 1].s, 19.5, 0, 'flèches : pas de la grille');
  const o = await blips([0, 0.5, 1, 2.5, 4]); near(o.length, 5, 0, 'notes entendues');
  for (const [i, want] of [0.0625, 0.0625, 0.1875, 0.1875].entries()) near(gaps(o)[i], want, 0.002, `écart ${i + 1} entre deux notes`);
});
test('GR02', 'Grille fine', 'Triolets : trois notes par temps, placées et jouées à intervalles égaux', async () => {
  await page.click(await clipSel(1, 0)); await page.selectOption('[data-role=notegrid]', '8t');
  await page.$eval('.pr', e => { e.scrollLeft = 0; e.scrollTop = (96 - 45) * 16 - 80; }); const g = await (await page.$('.pr-grid')).boundingBox(), y = g.y + (96 - 45) * 16 + 8;
  // Une note par ligne, pour ne pas cliquer sur la précédente ; la grille est relue à chaque fois car l'éditeur se redessine.
  for (const [i, x] of [0.3, 1.6, 2.9, 4.2].entries()) { await page.$eval('.pr', e => { e.scrollLeft = 0; e.scrollTop = (96 - 48) * 16 - 60; }); await sleep(60); const q = await (await page.$('.pr-grid')).boundingBox(); await page.mouse.click(q.x + 28 * x, q.y + (96 - 45 - i) * 16 + 8); await sleep(80); }
  const mine = (await notesOf()).filter(n => n.p >= 45 && n.p <= 48).sort((a, b) => a.p - b.p).map(n => n.s); expect(mine.map(s => s.toFixed(4)).join() === '0.0000,1.3333,2.6667,4.0000', `positions ${mine}`);
  const o = await blips([0, 1.3333, 2.6667, 4, 5.3333, 6.6667, 8]); near(o.length, 7, 0, 'notes entendues');
  for (const [i, d] of gaps(o).entries()) near(d, 1 / 6, 0.002, `écart ${i + 1} (triolet de croches à 120 BPM)`);
  await page.selectOption('[data-role=notegrid]', '16t'); await page.$eval('.pr', e => { e.scrollLeft = 0; e.scrollTop = (96 - 48) * 16 - 60; }); await sleep(60); const q2 = await (await page.$('.pr-grid')).boundingBox(); await page.mouse.click(q2.x + 28 * 9.0, q2.y + (96 - 44) * 16 + 8);
  near((await notesOf()).filter(n => n.p === 44).pop().s, 8.6667, 0.0001, 'triolet de doubles');
});
test('GR03', 'Grille fine', 'Quantifier : recaler toutes les notes ou seulement la sélection sur la grille', async () => {
  await S(() => { const c = window.kh.S.project.tracks[1].clips[0]; c.notes = [{ p: 40, s: 0.4, l: 1.8, v: 0.8 }, { p: 43, s: 1.7, l: 0.3, v: 0.8 }, { p: 47, s: 5.34, l: 2.2, v: 0.8 }]; window.kh.commit(); });
  await page.click(await clipSel(1, 0)); await page.selectOption('[data-role=notegrid]', 'free'); expect((await notesOf())[0].s === 0.4, 'choisir une grille ne doit pas déplacer les notes');
  const nb = await box('.note[data-i="2"]'); await page.mouse.click(nb.x + 5, nb.y + 8); await page.selectOption('[data-role=notegrid]', '8t'); await page.click('[data-act=quantize]');
  let ns = await notesOf(); expect(ns[0].s === 0.4 && ns[1].s === 1.7, 'seule la note sélectionnée devait bouger'); near(ns[2].s, 5.3333, 0.0001, 'note recalée sur le triolet'); near(ns[2].l, 2.6667, 0.0001, 'durée recalée');
  await page.keyboard.press('Escape'); await page.selectOption('[data-role=notegrid]', '16'); await page.click('[data-act=quantize]');
  ns = await notesOf(); expect(ns.map(n => n.s).join() === '0,2,5' && ns.map(n => n.l).join() === '2,1,3', `après quantification : ${JSON.stringify(ns.map(n => [n.s, n.l]))}`);
  expect((await page.textContent('#toast')).includes('3'), 'message'); await page.keyboard.press('Control+z'); near((await notesOf())[0].s, 0.4, 0, 'annulation');
});
test('GR04', 'Grille fine', 'Batterie en triples-croches et en triolets : les coups gardent leur place, les nouveaux sonnent au bon instant', async () => {
  const kick = async () => (await proj()).tracks[0].clips[0].drums[0].map(v => +!!v).join('');
  await page.selectOption('[data-role=res]', '2'); let c = (await proj()).tracks[0].clips[0];
  expect(c.res === 2 && c.drums[0].length === 32 && (await kick()) === '10000000'.repeat(4), `passage en 1/32 : ${await kick()}`);
  near(await page.$$eval('.drow >> nth=0 >> .cell', e => e.length), 32, 0, 'cases affichées');
  await page.click('.cell[data-r="3"][data-s="1"]'); expect((await proj()).tracks[0].clips[0].drums[3][1] === 1, 'case en triple-croche');
  const hats = (res, cells) => page.evaluate(([res, cells]) => window.qa.onsets(window.qa.only(0, (p, t) => { p.bpm = 120; t.rev = 0; const c = t.clips[0]; c.len = 16; c.patLen = 16; c.res = res; c.drums = c.drums.map((r, i) => Array.from({ length: Math.round(16 * res) }, (_, s) => +(i === 3 && cells.includes(s)))); })), [res, cells]);
  let o = await hats(2, [0, 1, 2, 3, 4]); near(o.length, 5, 0, 'charleys en 1/32'); for (const d of gaps(o)) near(d, 0.0625, 0.003, 'écart en triples-croches');
  await page.selectOption('[data-role=res]', '0.75'); c = (await proj()).tracks[0].clips[0];
  expect(c.drums[0].length === 12 && (await kick()) === '100100100100', `passage en triolets : ${await kick()}`);
  o = await hats(0.75, [0, 1, 2, 3]); for (const d of gaps(o)) near(d, 1 / 6, 0.003, 'écart en triolets de croches');
  await page.selectOption('[data-role=length]', '32'); near((await proj()).tracks[0].clips[0].drums[0].length, 24, 0, 'cases pour 2 mesures en triolets');
  await page.selectOption('[data-role=res]', '1'); c = (await proj()).tracks[0].clips[0]; expect(!c.res && c.drums[0].length === 32 && c.drums[0].slice(0, 16).map(v => +!!v).join('') === '1000100010001000', 'retour aux doubles-croches');
  await page.keyboard.press('Space'); await sleep(500); expect(await S(() => window.qa.level()) > 0.2, 'lecture');
});
test('GR05', 'Grille fine', 'Enregistrement : les notes jouées se calent sur la grille choisie, les pads sur la résolution du motif', async () => {
  await S(() => { const p = window.kh.S.project; p.bpm = 100; p.loop = false; p.tracks[1].clips = []; window.kh.S.grid = '32'; window.kh.commit(); });
  await page.click(await headSel(1)); await page.keyboard.press('r'); await sleep(400);
  for (const [n, w] of [[48, 190], [50, 230], [52, 170], [53, 260]]) { await page.evaluate(m => window.kh.noteOn(m), n); await sleep(w); await page.evaluate(m => window.kh.noteOff(m), n); await sleep(70); }
  await sleep(400); await page.keyboard.press('Space'); await sleep(700);
  const ns = (await proj()).tracks[1].clips[0].notes; near(ns.length, 4, 0, 'notes enregistrées');
  expect(ns.every(n => Number.isInteger(n.s * 2) && Number.isInteger(n.l * 2) && n.l >= 0.5), `notes hors grille 1/32 : ${JSON.stringify(ns.map(n => [n.s, n.l]))}`);
  expect(ns.some(n => !Number.isInteger(n.s) || !Number.isInteger(n.l)), 'aucune note sur un demi-pas : la grille fine ne sert à rien');
  await S(() => { const k = window.kh, p = k.S.project; p.bpm = 120; p.loop = true; p.loopStart = 0; p.loopLen = 1; k.setRes(p.tracks[0].clips[0], 2); k.kb.repeat = 1; k.commit(); });
  await page.click(await clipSel(0, 0)); await page.keyboard.press('r'); await sleep(500); await page.keyboard.down('k'); await sleep(600); await page.keyboard.up('k'); await sleep(450); await page.keyboard.press('Space'); await sleep(700);
  const row = (await proj()).tracks[0].clips[0].drums[15], idx = row.map((v, i) => (v ? i : -1)).filter(i => i >= 0);
  // La première frappe tombe où le doigt l'a jouée ; les répétitions sont calées sur les doubles-croches.
  expect(row.length === 32 && idx.length >= 3 && idx.filter(i => i % 2).length <= 1, `roulement mal rangé dans le motif en 1/32 : ${idx}`);
});
test('GR06', 'Grille fine', 'MIDI : triolets et triples-croches survivent à l\'export puis à l\'import', async () => {
  const r = await S(() => { const k = window.kh, p = k.demoProject(); p.tracks = [p.tracks[0], p.tracks[1]]; p.tracks[0].clips.length = 1; const d = p.tracks[0].clips[0]; d.len = 16; k.setRes(d, 2); d.drums = d.drums.map((row, i) => row.map((_, s) => +(i === 3 && s < 4)));
    const c = p.tracks[1].clips[0]; c.len = 16; c.patLen = 16; c.notes = [0, 0.5, 1.3333, 2.6667, 4].map((s, i) => ({ p: 60 + i, s, l: s === 0.5 ? 0.5 : 1.3333, v: 0.8 }));
    const m = k.importMidi(k.exportMidi(p).buffer); return { notes: m.tracks.find(t => t.type === 'synth').clips[0].notes.map(n => [n.s, n.l]).sort((a, b) => a[0] - b[0]), hats: m.tracks.find(t => t.type === 'drums').clips[0].drums[3].slice(0, 4), flat: k.exportMidi(p).length }; });
  for (const [i, want] of [0, 0.5, 1.3333, 2.6667, 4].entries()) near(r.notes[i][0], want, 0.02, `position de la note ${i + 1}`);
  near(r.notes[1][1], 0.5, 0.05, 'durée d\'une triple-croche'); near(r.notes[2][1], 1.3333, 0.05, 'durée d\'un triolet'); expect(r.hats[0] > 0 && r.flat > 100, 'batterie exportée');
});
