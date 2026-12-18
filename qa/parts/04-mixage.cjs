// Partie 5/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
// ============ V3 : mixage ============
test('MX01', 'Mixage', 'Sidechain : la piste « pompe » à chaque coup de kick, puis revient', async () => {
  const r = await S(async () => {
    const mk = duck => { const p = window.kh.demoProject(); p.tracks = [p.tracks[0], p.tracks[2]]; p.tracks[0].mute = true; p.tracks[0].clips.length = 1; p.tracks[1].duck = duck; p.tracks[1].rev = 0; return p; };
    const w = [[2.01, 2.07], [2.36, 2.48]]; return { off: await window.qa.wins(mk(0), w), on: await window.qa.wins(mk(0.9), w) };
  });
  expect(r.on[0].l < r.off[0].l * 0.45, `pas d'atténuation sur le kick (${r.on[0].l.toFixed(4)} / ${r.off[0].l.toFixed(4)})`);
  expect(r.on[1].l > r.off[1].l * 0.8, 'le niveau ne revient pas entre deux kicks');
  await tab('mixer'); await setSlider('.strip >> nth=2', 'Sidechain', 0.7); near((await proj()).tracks[2].duck, 0.7, 0.001, 'curseur du mixeur');
});
test('MX02', 'Mixage', 'Durée de la réverb, temps et répétitions de l\'écho : réglables et audibles', async () => {
  const r = await S(async () => {
    const one = f => window.qa.stats(window.qa.only(1, (p, t) => { t.clips[0].len = 16; f(p, t); }));
    return { short: await one((p, t) => { t.rev = 0.9; p.revSize = 0.4; }), long: await one((p, t) => { t.rev = 0.9; p.revSize = 6; }),
      fb0: await one((p, t) => { t.dly = 0.8; p.dlyFb = 0; }), fb8: await one((p, t) => { t.dly = 0.8; p.dlyFb = 0.8; }), d1: await one((p, t) => { t.dly = 0.8; p.dlySteps = 1; }), d8: await one((p, t) => { t.dly = 0.8; p.dlySteps = 8; }) };
  });
  expect(r.long.tail > r.short.tail * 5 + 1e-5, `la durée de réverb n'agit pas (${r.short.tail} → ${r.long.tail})`);
  expect(r.fb8.tail > r.fb0.tail * 5 + 1e-5, 'les répétitions de l\'écho n\'agissent pas'); expect(Math.abs(r.d1.rms - r.d8.rms) / r.d8.rms > 0.01, 'le temps d\'écho n\'agit pas');
  for (const k of Object.keys(r)) expect(r[k].bad === 0 && r[k].peak <= 0.97, `${k} : signal invalide`);
  await tab('mixer'); await setSlider('.strip.master', 'Durée', 4.5); await setSlider('.strip.master', 'Temps', 6); await setSlider('.strip.master', 'Répét.', 0.6);
  const p = await proj(); expect(p.revSize === 4.5 && p.dlySteps === 6 && p.dlyFb === 0.6, 'réglages non enregistrés');
});

// ============ V3 : pistes ============
test('TK01', 'Arrangement', 'Dupliquer une piste : copie complète, placée juste après', async () => {
  await autoOn(1, { vol: [{ s: 0, v: 0.5 }] }, '');
  await headAct(1, '.tdup'); const p = await proj(); near(p.tracks.length, 6, 0, 'pistes');
  const a = p.tracks[1], b = p.tracks[2]; expect(b.name === 'Basse 2' && b.id !== a.id && b.clips[0].id !== a.clips[0].id, 'copie mal identifiée');
  expect(b.clips[0].notes.length === a.clips[0].notes.length && b.synth.preset === a.synth.preset && b.auto.vol.length === 1, 'contenu non copié');
  expect(await S(() => window.kh.S.selTrack === window.kh.S.project.tracks[2].id), 'la copie n\'est pas sélectionnée');
});
test('TK02', 'Arrangement', 'Monter et descendre une piste', async () => {
  const names = async () => (await proj()).tracks.map(t => t.name).join();
  await headAct(1, '.tdown'); expect((await names()).startsWith('Batterie 1,Accords,Basse'), `ordre ${await names()}`);
  await headAct(2, '.tup'); expect((await names()).startsWith('Batterie 1,Basse,Accords'), 'remontée');
  const before = await names(); await headAct(0, '.tup'); await headAct(4, '.tdown'); expect(await names() === before, 'les extrémités ne doivent pas bouger');
});

// ============ V3 : passerelles (MIDI, pistes séparées) ============
test('E01', 'Passerelles', 'Exporter en MIDI : fichier standard, relu avec les bonnes notes et le bon tempo', async () => {
  await S(() => { window.kh.S.project.bpm = 97; window.kh.commit(); });
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bMidiOut')]); const f = path.join(TMP, 'demo.mid'); await dl.saveAs(f);
  const b = fs.readFileSync(f); expect(dl.suggestedFilename() === 'Demo.mid' && b.toString('ascii', 0, 4) === 'MThd' && b.readUInt16BE(8) === 1 && b.readUInt16BE(12) === 480, 'en-tête MIDI invalide');
  near(b.readUInt16BE(10), 5, 0, 'pistes du fichier (tempo + 4)');
  const r = await page.evaluate(bytes => { const m = window.kh.importMidi(new Uint8Array(bytes).buffer); return { bpm: m.bpm, tracks: m.tracks.map(t => ({ type: t.type, name: t.name, n: t.clips[0].notes ? t.clips[0].notes.length : t.clips[0].drums.flat().filter(Boolean).length, len: t.clips[0].len, first: t.clips[0].notes && t.clips[0].notes[0] })) }; }, [...b]);
  near(r.bpm, 97, 0, 'tempo'); expect(r.tracks.map(t => t.type).join() === 'drums,synth,synth,synth', `types ${r.tracks.map(t => t.type)}`);
  expect(r.tracks[1].name === 'Basse' && r.tracks[1].n === 20 && r.tracks[1].first.p === 33 && r.tracks[1].first.l === 2, `basse ${JSON.stringify(r.tracks[1])}`);
  near(r.tracks[0].len, 128, 0, 'durée de la batterie'); near(r.tracks[3].n, 16 + 24, 0, 'notes de la mélodie (2 clips)');
});
test('E02', 'Passerelles', 'Importer un fichier MIDI : pistes, motif de batterie et tempo retrouvés, et jouables', async () => {
  const bytes = await S(() => { window.kh.S.project.bpm = 97; return [...window.kh.exportMidi(window.kh.S.project)]; });
  const f = path.join(TMP, 'in.mid'); fs.writeFileSync(f, Buffer.from(bytes));
  await newBlank(); const [fc] = await Promise.all([page.waitForEvent('filechooser'), menu('bMidiIn')]); await fc.setFiles(f); await sleep(500);
  const p = await proj(); near(p.tracks.length, 7, 0, 'pistes'); near(p.bpm, 97, 0, 'tempo repris du fichier');
  const d = p.tracks[3]; expect(d.type === 'drums' && d.clips[0].drums[0].slice(0, 16).map(v => +!!v).join('') === '1000100010001000', 'motif de kick');
  expect((await page.textContent('#toast')).includes('4'), 'message'); expect(await page.$('.dgrid, .pads'), 'éditeur non affiché');
  const st = await S(() => window.qa.stats(window.kh.S.project)); expect(st.rms > 0.01 && st.bad === 0, 'projet importé inaudible');
});
test('E03', 'Passerelles', 'Un fichier MIDI illisible est refusé avec un message clair', async () => {
  await page.setInputFiles('#fMidi', TONE); await sleep(300);
  expect((await page.textContent('#toast')).includes('illisible'), 'pas de message'); near((await proj()).tracks.length, 5, 0, 'pistes inchangées');
});
test('E04', 'Passerelles', 'Exporter les pistes séparées : une archive ZIP valide, un WAV par piste, tous de même durée', async () => {
  await S(() => { const p = window.kh.S.project; p.tracks.forEach(t => { t.clips = t.clips.slice(0, 1); t.clips.forEach(c => { c.len = 16; }); }); window.kh.commit(); });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), menu('bStems')]); const f = path.join(TMP, 'stems.zip'); await dl.saveAs(f);
  expect(dl.suggestedFilename() === 'Demo_stems.zip', `nom ${dl.suggestedFilename()}`);
  const out = JSON.parse(require('child_process').execFileSync('python3', ['-c', 'import zipfile,json,sys\nz=zipfile.ZipFile(sys.argv[1])\nprint(json.dumps({"bad":z.testzip(),"files":[[i.filename,i.file_size,z.read(i)[:4].decode("latin1")] for i in z.infolist()]}))', f]).toString());
  expect(out.bad === null, `archive corrompue (${out.bad})`); near(out.files.length, 4, 0, 'fichiers');
  expect(out.files[0][0] === '01_Batterie_1.wav' && out.files[3][0] === '04_Melodie.wav', `noms ${out.files.map(x => x[0])}`);
  expect(out.files.every(x => x[2] === 'RIFF' && x[1] === out.files[0][1] && x[1] > 100000), 'WAV invalides ou de durées différentes');
});

// ============ V3 : projet, robustesse, application installable ============
test('P06', 'Projet', 'Un projet de la V2 s\'ouvre dans la V3 avec les nouveaux réglages par défaut', async () => {
  const data = await S(() => { const p = JSON.parse(JSON.stringify(window.kh.demoProject())); for (const k of ['revSize', 'dlySteps', 'dlyFb', 'key', 'scale', 'markers', 'notes', 'target', 'width']) delete p[k]; delete p.buses; delete p.punch; delete p.tempos; delete p.sig; delete p.liveQ; delete p.exp; p.tracks.forEach(t => { delete t.duck; delete t.chorus; delete t.trem; delete t.crush; delete t.out; delete t.inserts; delete t.eqMidF; delete t.compThr; delete t.compRatio; }); return JSON.stringify({ format: 'kh-music-pro', version: 1, project: p, buffers: {} }); });
  const f = path.join(TMP, 'v2.khm'); fs.writeFileSync(f, data); await page.setInputFiles('#fProj', f); await sleep(400);
  const p = await proj(); expect(p.revSize === 2.4 && p.dlySteps === 3 && p.dlyFb === 0.38 && p.scale === 'off' && p.key === 0 && p.tracks.every(t => t.duck === 0 && t.chorus === 0 && t.trem === 0 && t.crush === 0 && t.out === '' && Array.isArray(t.inserts) && t.eqMidF === 1000 && t.compThr === -24 && t.compRatio === 4) && Array.isArray(p.buses) && p.punch === false && Array.isArray(p.tempos) && p.sig === 4 && p.liveQ === 0 && Array.isArray(p.markers) && p.exp && p.exp.range === 'all' && p.exp.bits === 16 && p.exp.rate === 44100 && p.exp.tail === true, 'valeurs par défaut absentes');
  const a = await S(() => window.qa.stats(window.kh.S.project)), b = await S(() => window.qa.stats(window.kh.demoProject())); near(a.rms / b.rms, 1, 0.08, 'le projet doit sonner comme avant'); // la réverb est tirée au hasard à chaque rendu
});
test('X10', 'Robustesse', 'Automation, sidechain et accords pendant la lecture en boucle, puis suppression à chaud', async () => {
  await S(() => { const p = window.kh.S.project; p.bpm = 200; p.loop = true; p.loopStart = 0; p.loopLen = 1; p.scale = 'pentaMin'; p.tracks[2].duck = 1; window.kh.kb.chord = 4; });
  await autoOn(1, { vol: [{ s: 0, v: 0 }, { s: 16, v: 1 }], pan: [{ s: 4, v: -1 }, { s: 12, v: 1 }], filter: [{ s: 0, v: 0.8 }, { s: 16, v: -0.8 }] });
  await page.keyboard.press('Space'); await sleep(1500);
  await page.click(await headSel(3)); await S(() => { window.kh.noteOn(127); window.kh.noteOn(0); window.kh.noteOff(127); window.kh.noteOff(0); });
  const b = await box('.alane'); await page.mouse.click(b.x + 88, b.y + 30); await page.click('[data-act=autoclear]');
  await headAct(1, '.del'); await sleep(500);
  const r = await S(async () => ({ p: window.kh.engine.playing, l: await window.qa.level() })); expect(r.p && r.l > 0.1, 'la lecture s\'est interrompue');
});
test('W01', 'Application', 'Version construite : installable (manifeste) et utilisable hors-ligne après une première visite', async () => {
  const cp = require('child_process'), root = path.join(__dirname, '..');
  cp.execSync('npx vite build', { cwd: root, stdio: 'ignore' });
  const srv = cp.spawn('npx', ['vite', 'preview', '--port', '4199', '--strictPort'], { cwd: root, stdio: 'ignore', detached: true });
  const ctx2 = await browser.newContext({ viewport: { width: 1300, height: 800 }, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); let up = false;
    for (let i = 0; i < 40 && !up; i++) { try { await pg.goto('http://localhost:4199/'); up = true; } catch { await sleep(300); } }
    expect(up, 'le serveur de la version construite ne démarre pas'); await pg.waitForSelector('.clip');
    const m = await pg.evaluate(async () => { const href = document.querySelector('link[rel=manifest]').href, j = await (await fetch(href)).json(); await navigator.serviceWorker.ready; return { name: j.name, display: j.display, icons: j.icons.length }; });
    expect(m.name === 'KH Music Pro' && m.display === 'standalone' && m.icons > 0, 'manifeste incomplet');
    await pg.evaluate(async () => { const k = window.kh; k.S.project.tracks[1].synth = k.makeSynth('r_drawbar'); k.commit(); await k.engine.prepare(); });
    await until(() => pg.evaluate(async () => { const names = (await caches.keys()).filter(n => n.startsWith('kh-music-pro-')); if (names.length !== 1) return false; const c = await caches.open(names[0]); return (await c.keys()).filter(r => r.url.includes('/banks/drawbar_organ/')).length === 25; }), 'Les 25 notes ne sont pas encore dans le cache hors ligne');
    await sleep(1500); await ctx2.setOffline(true); await pg.reload(); await pg.waitForSelector('.clip', { timeout: 8000 });
    expect(await pg.evaluate(() => !!window.kh && document.querySelectorAll('.head').length === 5 && getComputedStyle(document.body).display === 'grid'), 'application incomplète hors-ligne');
    const offline = await pg.evaluate(async () => { const k = window.kh; const p = JSON.parse(JSON.stringify(k.S.project)); p.tracks = [p.tracks[1]]; const b = await k.renderOffline(p, false), d = b.getChannelData(0); return { id: p.tracks[0].synth.preset, rms: Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length) }; });
    expect(offline.id === 'r_drawbar' && offline.rms > 0.005, `nouvel instrument muet hors-ligne : ${JSON.stringify(offline)}`);
    await pg.click('.head >> nth=1 >> .ticon'); await pg.click('[data-act=sound-browser]'); await pg.fill('[data-role=sound-search]', 'tirettes');
    await pg.click('[data-sound="r_drawbar"] [data-act=sound-preview]');
    await until(() => pg.$eval('.sound-status', e => e.textContent.startsWith('Préécoute')), 'préécoute indisponible hors ligne');
    await until(() => pg.evaluate(() => { const a = window.kh.engine.mix.analyser, d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); return d.some(x => Math.abs(x) > 0.001); }), 'préécoute muette hors ligne');
    await pg.keyboard.press('Escape');
  } finally { await ctx2.close(); try { process.kill(-srv.pid); } catch { /* déjà arrêté */ } }
});

// ============ V4 : tempo et hauteur des sons ============
const toneClip = () => S(() => { const k = window.kh, b = new AudioBuffer({ length: 44100, numberOfChannels: 1, sampleRate: 44100 }), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.sin(2 * Math.PI * 220 * i / 44100) * 0.5; k.buffers.set('qa-220', b); const t = k.S.project.tracks[4]; t.clips = [{ id: 'qa-clip', name: 'Son', start: 0, len: 8, offset: 0, bufferId: 'qa-220', gain: 1 }]; k.S.selTrack = t.id; k.S.selClip = 'qa-clip'; k.commit(); });
/** Durée, fréquence (passages par zéro) et régularité du niveau du son du clip de test. */
const clipSound = () => S(() => { const k = window.kh, c = k.S.project.tracks[4].clips[0], b = k.buffers.get(c.bufferId), d = b.getChannelData(0), sr = b.sampleRate, i0 = Math.floor(d.length * 0.2), i1 = Math.floor(d.length * 0.8); let z = 0, lo = 9, hi = 0; for (let i = i0 + 1; i < i1; i++) if (d[i - 1] < 0 && d[i] >= 0) z++; const blk = Math.floor(sr * 0.05); for (let i = i0; i + blk < i1; i += blk) { let e = 0; for (let j = 0; j < blk; j++) e += d[i + j] ** 2; e = Math.sqrt(e / blk); lo = Math.min(lo, e); hi = Math.max(hi, e); } return { dur: b.duration, freq: z / ((i1 - i0) / sr), lo, hi, len: c.len, id: c.bufferId }; });

test('ST01', 'Tempo et hauteur', 'Étirer un son à 200 % : deux fois plus long, même hauteur, niveau régulier', async () => {
  await toneClip(); await setSlider('.editor', 'Durée', 200); await page.click('[data-act=stretch]'); await sleep(300);
  const r = await clipSound(); near(r.dur, 2, 0.02, 'durée'); near(r.freq, 220, 4, 'hauteur conservée'); near(r.len, 16, 0, 'durée du clip en pas');
  expect(r.lo > 0.3 && r.hi < 0.4, `niveau irrégulier (${r.lo.toFixed(3)} – ${r.hi.toFixed(3)}, attendu ≈ 0,354)`);
  expect((await page.textContent('#toast')).includes('recalculé'), 'pas de message');
  await page.keyboard.press('Control+z'); expect((await clipSound()).id === 'qa-220', 'annulation');
});
test('ST02', 'Tempo et hauteur', 'Transposer un son d\'une octave ou d\'une quinte : même durée, nouvelle hauteur', async () => {
  await toneClip(); await setSlider('.editor', 'Hauteur', 12); await page.click('[data-act=stretch]'); await sleep(300);
  let r = await clipSound(); near(r.dur, 1, 0.02, 'durée conservée'); near(r.freq, 440, 8, 'octave au-dessus'); expect(r.lo > 0.28 && r.hi < 0.42, `niveau irrégulier (${r.lo.toFixed(3)} – ${r.hi.toFixed(3)})`);
  await setSlider('.editor', 'Hauteur', -5); await page.click('[data-act=stretch]'); await sleep(300);
  r = await clipSound(); near(r.dur, 1, 0.02, 'durée conservée (2)'); near(r.freq, 440 * Math.pow(2, -5 / 12), 8, 'quarte en dessous');
});
test('ST03', 'Tempo et hauteur', 'Indiquer le BPM du son le cale sur le tempo du projet', async () => {
  await toneClip(); await S(() => { window.kh.S.project.bpm = 120; window.kh.commit(); });
  await page.fill('[data-role=srcbpm]', '90'); await page.keyboard.press('Tab');
  near(await S(() => window.kh.S.stretch.pct), 75, 0, 'durée proposée');
  await page.click('[data-act=stretch]'); await sleep(300);
  const r = await clipSound(); near(r.dur, 0.75, 0.02, 'durée'); near(r.freq, 220, 4, 'hauteur conservée'); near(r.len, 6, 0, 'pas');
  await page.click('[data-act=stretch]'); expect((await clipSound()).id === r.id, 'sans réglage, « Appliquer » ne doit rien faire');
});

// ============ V4 : entrée audio ============
const waitLevel = (id, min, ms = 3000) => page.evaluate(async ([id, min, ms]) => { for (let i = 0; i < 40; i++) window.kh.engine.level(id); /* purge la mémoire du vumètre */ const end = performance.now() + ms; let m = 0; while (performance.now() < end) { m = Math.max(m, window.kh.engine.level(id)); if (m > min) return m; await new Promise(r => setTimeout(r, 30)); } return m; }, [id, min, ms]);

test('IN01', 'Entrée audio', 'Activer l\'entrée : liste des micros, vumètre d\'entrée, puis fermeture', async () => {
  await page.click(await headSel(4)); expect(await page.$('.inbar'), 'panneau d\'entrée absent');
  await page.click('[data-act=inopen]');
  await until(() => S(() => !!window.kh.engine.inp), 'entrée non ouverte', 5000); await sleep(150);   // (l'ouverture du micro peut prendre plus de 0,4 s sur une machine chargée) expect(await page.getAttribute('[data-act=inopen]', 'aria-pressed') === 'true', 'état du bouton');
  expect(await page.$$eval('[data-role=indev] option', e => e.length) >= 2, 'aucun micro listé');
  const lvl = await waitLevel('input', 0.2); expect(lvl > 0.2, `vumètre d'entrée inactif (${lvl})`);
  await page.click('[data-act=inopen]'); await sleep(150); expect(await S(() => !window.kh.engine.inp), 'entrée non fermée');
  expect(await page.$eval('[data-act=inmon]', e => e.disabled), 'l\'écoute devrait être indisponible');
});
test('IN02', 'Entrée audio', 'Écoute de contrôle et gain d\'entrée', async () => {
  await page.click(await headSel(4)); await page.click('[data-act=inopen]'); await sleep(400);
  const quiet = await waitLevel('master', 0.5, 1300); expect(quiet < 0.05, `l'entrée s'entend sans écoute (${quiet})`);
  await page.click('[data-act=inmon]'); const on = await waitLevel('master', 0.2); expect(on > 0.2, `écoute inaudible (${on})`);
  await setSlider('.inbar', 'Gain d\'entrée', 0); await sleep(1300);
  const zero = await waitLevel('input', 0.5, 1300); expect(zero < 0.05, `le gain à zéro laisse passer le signal (${zero})`);
});
test('IN03', 'Entrée audio', 'Enregistrer avec l\'entrée déjà ouverte : la prise est faite et l\'entrée reste disponible', async () => {
  await page.click(await headSel(4)); await page.click('[data-act=inopen]'); await sleep(400);
  await page.keyboard.press('r'); await sleep(1600); await page.keyboard.press('Space'); await sleep(700);
  const r = await S(() => { const k = window.kh, c = k.S.project.tracks[4].clips[0], b = c && k.buffers.get(c.bufferId); let pk = 0; if (b) for (const v of b.getChannelData(0)) pk = Math.max(pk, Math.abs(v)); return { clip: !!c, pk, open: !!k.engine.inp }; });
  expect(r.clip && r.pk > 0.05, `prise absente ou silencieuse (${r.pk})`); expect(r.open, 'l\'entrée a été refermée');
  await page.click(await headSel(4)); await page.click('[data-act=inopen]'); await sleep(150); await page.keyboard.press('r'); await sleep(1200); await page.keyboard.press('Space'); await sleep(600);
  expect(await S(() => !window.kh.engine.inp && window.kh.S.project.tracks[4].clips.length === 2), 'sans entrée ouverte, le micro doit être libéré après la prise');
});

// ============ V4 : arpégiateur ============
const spyArp = () => S(() => { const e = window.kh.engine; window.qaLog = []; if (!e.playAt0) e.playAt0 = e.playAt.bind(e); e.playAt = (tr, m, t, d, v) => { window.qaLog.push([m, t]); e.playAt0(tr, m, t, d, v); }; });

test('AR01', 'Arpégiateur', 'Les notes tenues sont égrenées dans l\'ordre, au tempo, et s\'arrêtent au relâchement', async () => {
  await S(() => { window.kh.S.project.bpm = 120; window.kh.commit(); });
  await page.click(await headSel(3)); await page.selectOption('[data-role=arp]', 'up'); await page.selectOption('[data-role=arprate]', '1'); await spyArp();
  await S(() => { for (const n of [64, 60, 67]) window.kh.noteOn(n); }); await sleep(900);
  const lvl = await S(() => window.qa.level(200)); await S(() => { for (const n of [64, 60, 67]) window.kh.noteOff(n); });
  const log = await S(() => window.qaLog.slice()); await sleep(400); const after = await S(() => window.qaLog.length);
  expect(log.slice(0, 6).map(x => x[0]).join() === '60,64,67,60,64,67', `ordre ${log.map(x => x[0])}`);
  near(log[4][1] - log[0][1], 0.5, 0.01, 'quatre doubles-croches à 120 BPM'); expect(lvl > 0.1, 'arpège inaudible'); near(after, log.length, 0, 'l\'arpège continue après le relâchement');
  near(await S(() => window.kh.engine.voices.size), 0, 0, 'aucune note tenue en parallèle');
});
test('AR02', 'Arpégiateur', 'Modes descendant et aller-retour, avec un accord à un doigt', async () => {
  await page.click(await headSel(3)); await page.selectOption('[data-role=arp]', 'updown'); await page.selectOption('[data-role=arprate]', '1'); await page.selectOption('[data-role=chord]', '3'); await spyArp();
  await S(() => window.kh.noteOn(60)); await sleep(800); await S(() => window.kh.noteOff(60));
  let seq = (await S(() => window.qaLog.slice())).map(x => x[0]); expect(seq.slice(0, 5).join() === '60,64,67,64,60', `aller-retour ${seq}`);
  await page.selectOption('[data-role=arp]', 'down'); await spyArp(); await S(() => window.kh.noteOn(60)); await sleep(500); await S(() => window.kh.noteOff(60));
  seq = (await S(() => window.qaLog.slice())).map(x => x[0]); expect(seq.slice(0, 3).join() === '67,64,60', `descendant ${seq}`);
});
test('AR03', 'Arpégiateur', 'En enregistrement, l\'arpège est calé sur la grille et écrit dans le clip', async () => {
  await S(() => { const p = window.kh.S.project; p.bpm = 120; p.loop = false; p.tracks[1].clips = []; window.kh.commit(); });
  await page.click(await headSel(1)); await page.selectOption('[data-role=arp]', 'up'); await page.selectOption('[data-role=arprate]', '2');
  await page.keyboard.press('r'); await sleep(400); await S(() => { window.kh.noteOn(48); window.kh.noteOn(55); }); await sleep(1300);
  await S(() => { window.kh.noteOff(48); window.kh.noteOff(55); }); await sleep(450); await page.keyboard.press('Space'); await sleep(700);
  const ns = (await proj()).tracks[1].clips[0].notes.slice().sort((a, b) => a.s - b.s);
  expect(ns.length >= 4 && ns.length <= 7, `${ns.length} notes enregistrées`); expect(ns.every(n => n.s % 2 === 0 && n.l <= 2), `notes hors grille ${JSON.stringify(ns)}`);
  expect(ns.every((n, i) => n.p === (i % 2 ? 55 : 48)) && ns.every((n, i) => !i || n.s === ns[i - 1].s + 2), `alternance ${ns.map(n => n.s + ':' + n.p)}`);
});

// ============ V4 : repères ============
test('MK01', 'Repères', 'Poser des repères, y sauter, les renommer et les supprimer', async () => {
  await page.click('#bMark'); await S(() => window.kh.engine.seek(70)); await page.click('#bMark');
  let m = (await proj()).markers; expect(m.length === 2 && m[0].s === 0 && m[1].s === 64 && m[1].name === 'Repère 2', `repères ${JSON.stringify(m)}`);
  await page.click('#bMark'); expect((await proj()).markers.length === 2 && (await page.textContent('#toast')).includes('déjà'), 'doublon accepté');
  await page.click('.mark >> nth=0'); near(await S(() => window.kh.engine.pos), 0, 0, 'saut au premier repère');
  await page.click('.mark >> nth=1'); near(await S(() => window.kh.engine.pos), 64, 0, 'saut au second repère');
  await page.dblclick('.mark >> nth=1'); await answer('Refrain');
  expect((await proj()).markers[1].name === 'Refrain' && (await page.textContent('.mark >> nth=1')).includes('Refrain'), 'renommage');
  await page.click('.mark >> nth=0', { button: 'right' }); m = (await proj()).markers; expect(m.length === 1 && m[0].name === 'Refrain', 'suppression');
  await page.keyboard.press('Control+z'); near((await proj()).markers.length, 2, 0, 'annulation');
});

// ============ V4 : téléphone ============
test('MB01', 'Téléphone', 'Écran de téléphone tactile : mise en page compacte, lecture, séquenceur, pads, menu et onglets au doigt', async () => {
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg);
    const lay = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, top: document.getElementById('top').offsetHeight, topScroll: document.getElementById('top').scrollWidth, panel: document.getElementById('panel').clientHeight, arr: document.getElementById('arr').clientHeight, lane: document.querySelector('.lanes').getBoundingClientRect().left }));
    expect(lay.sw <= lay.iw + 1, `la page déborde en largeur (${lay.sw} > ${lay.iw})`); expect(lay.top <= 120 && lay.topScroll <= lay.iw + 1, `barre supérieure non compacte ou qui déborde (${lay.top} px, ${lay.topScroll} px de large)`);   // V18 : deux lignes sans défilement
    expect(lay.panel > 250 && lay.arr > 180 && lay.lane <= 160,   // V18 : colonne des pistes à 156 px pour des boutons M, S, A de 44 px
    `zones mal réparties (${JSON.stringify(lay)})`);
    await pg.tap('#bPlay'); await pg.waitForTimeout(500); expect(await pg.evaluate(() => window.kh.engine.playing && window.kh.engine.currentStep() > 1), 'la lecture ne démarre pas au doigt');
    await pg.tap('#bPlay'); expect(await pg.evaluate(() => !window.kh.engine.playing), 'la lecture ne s\'arrête pas');
    await pg.tap('.cell[data-r="1"][data-s="1"]'); await pg.waitForTimeout(100); expect(await pg.evaluate(() => window.kh.S.project.tracks[0].clips[0].drums[1][1] === 1), 'case non activée au doigt');
    await pg.tap('[data-view=pads]'); await pg.tap('.pad[data-pad="5"]'); expect(await pg.$eval('.pad[data-pad="5"]', e => e.classList.contains('hit')), 'pad sans réaction');
    const pads = await pg.$eval('.pads', e => { const r = e.getBoundingClientRect(); return r.right; }); expect(pads <= 390, `les pads débordent (${pads})`);
    await pg.selectOption('[data-role=padpick]', '5'); expect(await pg.$('.padfx') && await pg.$('[data-act=padfxload]'), 'réglages du pad inaccessibles au doigt');
    await pg.$eval('#menu', e => e.scrollIntoView({ inline: 'center' })); await pg.tap('#menu summary'); const b = await (await pg.$('#bSave')).boundingBox();
    expect(b && b.x >= 0 && b.x + b.width <= 390 && b.y > 0 && b.y < 844, `menu hors écran (${JSON.stringify(b)})`); await pg.tap('#menu summary');
    await pg.tap('#tabs [data-tab=mixer]'); expect(await pg.$('.mixer'), 'mixeur'); await pg.tap('#tabs [data-tab=live]'); await pg.tap('.lcell[data-clip] >> nth=0'); await pg.waitForTimeout(300);
    expect(await pg.evaluate(() => window.kh.engine.mode === 'live' && window.kh.engine.playing), 'le mode Live ne se lance pas au doigt'); await pg.evaluate(() => window.kh.engine.stop());
    expect(!errs.length, 'erreur : ' + errs[0]);
  } finally { await ctx2.close(); }
});
test('MB02', 'Téléphone', 'Au doigt : déplacer un clip et dessiner une courbe d\'automation', async () => {
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg);
    const cdp = await ctx2.newCDPSession(pg);
    const swipe = async (x, y, dx, dy) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 5, y: y + dy * i / 5 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pg.waitForTimeout(150); };
    await pg.evaluate(() => { const k = window.kh; k.S.project.tracks[1].clips[0].len = 16; k.S.project.tracks[1].autoShow = 'vol'; k.commit(); });
    const c = await (await pg.$('.lane >> nth=1 >> .clip')).boundingBox(), px = await pg.evaluate(() => window.kh.S.px);   // V18 : zoom de départ adapté au téléphone
    await swipe(c.x + Math.min(40, c.width / 2), c.y + 40, 8 * px, 0);
    expect(await pg.evaluate(() => window.kh.S.project.tracks[1].clips[0].start) === 8, 'clip non déplacé au doigt');
    // V18 : pistes plus hautes au doigt, le couloir peut être sous la zone visible ; on fait défiler les pistes verticalement seulement
    await pg.evaluate(() => { const a = document.querySelector('.alane'), arr = document.getElementById('arr'); arr.scrollTop += a.getBoundingClientRect().top - arr.getBoundingClientRect().top - 60; arr.scrollLeft = 0; }); await pg.waitForTimeout(100);
    const a = await (await pg.$('.alane')).boundingBox(), lx = await pg.evaluate(() => document.querySelector('.heads').getBoundingClientRect().right);
    await pg.touchscreen.tap(lx + 30, a.y + 20); await pg.waitForTimeout(100);
    expect(await pg.evaluate(() => (window.kh.S.project.tracks[1].auto.vol || []).length) === 1, 'point d\'automation non posé au doigt');
  } finally { await ctx2.close(); }
});

// ============ V5 : clavier à l'écran ============
test('OK01', 'Clavier à l\'écran', 'Afficher le clavier, jouer une touche à la souris, glisser vers une autre, changer d\'octave', async () => {
  await page.click(await headSel(3)); expect(!(await page.$('.okb')), 'le clavier devrait être masqué par défaut sur ordinateur');
  await page.click('[data-act=okb]'); near(await page.$$eval('.okb .wk', e => e.length), 15, 0, 'touches blanches'); near(await page.$$eval('.okb .bk', e => e.length), 10, 0, 'touches noires');
  const k = await box('.wk[data-m="60"]'), k2 = await box('.wk[data-m="62"]'), keys = () => S(() => [...window.kh.engine.voices.keys()].map(x => +x.split(':')[1]));
  await page.mouse.move(k.x + k.width / 2, k.y + k.height - 10); await page.mouse.down(); await sleep(150);
  expect((await keys()).join() === '60' && await page.$eval('.wk[data-m="60"]', e => e.classList.contains('on')), `touche non jouée (${await keys()})`);
  expect(await S(() => window.qa.level(200)) > 0.1, 'aucun son');
  await page.mouse.move(k2.x + k2.width / 2, k2.y + k2.height - 10, { steps: 3 }); await sleep(80); expect((await keys()).join() === '62', `glissé (${await keys()})`);
  await page.mouse.up(); await sleep(60); near((await keys()).length, 0, 0, 'note relâchée');
  const bk = await box('.bk[data-m="61"]'); await page.mouse.move(bk.x + bk.width / 2, bk.y + 10); await page.mouse.down(); await sleep(60); expect((await keys()).join() === '61', 'touche noire'); await page.mouse.up();
  await page.click('[data-act=octup]'); expect(await page.$('.wk[data-m="72"]') && !(await page.$('.wk[data-m="48"]')), 'octave non décalée');
});
test('OK02', 'Clavier à l\'écran', 'Sur écran tactile : clavier affiché d\'office, accord à deux doigts', async () => {
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg);
    await pg.tap('.head >> nth=1 >> .tname'); expect(await pg.$('.okb'), 'clavier absent sur écran tactile');
    const a = await (await pg.$('.wk[data-m="48"]')).boundingBox(), b = await (await pg.$('.wk[data-m="55"]')).boundingBox(), cdp = await ctx2.newCDPSession(pg);
    const pt = (r, id) => ({ x: r.x + r.width / 2, y: r.y + r.height - 12, id });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(a, 1), pt(b, 2)] }); await pg.waitForTimeout(200);
    const n = await pg.evaluate(() => [...window.kh.engine.voices.keys()].map(x => +x.split(':')[1]).sort((x, y) => x - y).join());
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pg.waitForTimeout(100);
    expect(n === '48,55', `notes jouées : ${n}`); expect(await pg.evaluate(() => window.kh.engine.voices.size) === 0, 'notes non relâchées');
    const wk = await pg.$eval('.wk', e => e.getBoundingClientRect().width); expect(wk >= 32, `touches trop étroites pour le doigt (${wk} px)`);
  } finally { await ctx2.close(); }
});

// ============ V5 : sélection de notes ============
const notesOf = async (ti = 1) => (await proj()).tracks[ti].clips[0].notes;
test('SN01', 'Piano roll', 'Sélectionner plusieurs notes au rectangle (Maj+glisser) et les déplacer ensemble', async () => {
  await page.click(await clipSel(1, 0)); const before = await notesOf();
  await page.$eval('.pr', e => { e.scrollLeft = 0; }); const g = await (await page.$('.pr-grid')).boundingBox(), y = p => g.y + (96 - p) * 16 + 8;
  await page.keyboard.down('Shift'); await page.mouse.move(g.x + 2, y(36)); await page.mouse.down(); await page.mouse.move(g.x + 28 * 16 - 6, y(30), { steps: 4 }); await page.mouse.up(); await page.keyboard.up('Shift');
  near(await page.$$eval('.note.sel', e => e.length), 5, 0, 'notes sélectionnées (1re mesure)');
  near((await notesOf()).length, before.length, 0, 'le rectangle ne doit pas créer de note');
  const nb = await box('.note[data-i="1"]'); await drag(nb.x + 8, nb.y + 8, 56, -16);
  const after = await notesOf();
  expect(after.slice(0, 5).every((n, i) => n.s === before[i].s + 2 && n.p === before[i].p + 1), `groupe mal déplacé ${JSON.stringify(after.slice(0, 5))}`);
  expect(after.slice(5).every((n, i) => n.s === before[i + 5].s && n.p === before[i + 5].p), 'des notes hors sélection ont bougé');
  near(await page.$$eval('.note.sel', e => e.length), 5, 0, 'la sélection est conservée');
});
test('SN02', 'Piano roll', 'Tout sélectionner, copier, coller à la tête de lecture, supprimer la sélection', async () => {
  await page.click(await clipSel(1, 0)); await page.keyboard.press('Control+a'); near(await page.$$eval('.note.sel', e => e.length), 20, 0, 'tout sélectionner');
  await page.keyboard.press('Control+c'); expect((await page.textContent('#toast')).includes('20'), 'message de copie');
  await S(() => window.kh.engine.seek(32)); await page.keyboard.press('Control+v');
  let ns = await notesOf(); near(ns.length, 30, 0, 'notes après collage (seules celles qui tiennent dans le clip)');
  expect(ns.slice(20).every(n => n.s >= 32 && n.s + n.l <= 64) && ns[20].s === 32 && ns[20].p === 33, `collage mal placé ${JSON.stringify(ns.slice(20, 23))}`);
  near(await page.$$eval('.note.sel', e => e.length), 10, 0, 'les notes collées sont sélectionnées');
  await page.keyboard.press('Delete'); ns = await notesOf(); near(ns.length, 20, 0, 'suppression de la sélection'); near((await proj()).tracks[1].clips.length, 1, 0, 'le clip ne doit pas être supprimé');
  await page.keyboard.press('Control+z'); near((await notesOf()).length, 30, 0, 'annulation');
});
test('SN03', 'Piano roll', 'Flèches : déplacer et transposer la sélection ; sans sélection, Suppr supprime toujours le clip', async () => {
  await page.click(await clipSel(1, 0)); const a = (await notesOf())[0];
  const nb = await box('.note[data-i="0"]'); await page.mouse.click(nb.x + 8, nb.y + 8); near((await notesOf()).length, 20, 0, 'un clic sur une note ne doit rien créer');
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('Shift+ArrowUp'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  let n = (await notesOf())[0]; expect(n.p === a.p + 13 && n.s === a.s + 2, `note ${JSON.stringify(n)}`);
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); n = (await notesOf())[0]; near(n.s, 0, 0, 'une note ne sort pas du clip par la gauche');
  await page.keyboard.press('Escape'); near(await page.$$eval('.note.sel', e => e.length), 0, 0, 'Échap vide la sélection');
  await page.keyboard.press('Delete'); near((await proj()).tracks[1].clips.length, 0, 0, 'clip supprimé');
});

// ============ V5 : répétition de notes ============
test('NR01', 'Pads', 'Répétition de notes : un pad maintenu roule au tempo, puis s\'arrête au relâchement', async () => {
  await S(() => { window.kh.S.project.bpm = 120; window.kh.commit(); });
  await page.click('[data-view=pads]'); await page.selectOption('[data-role=repeat]', '1');
  await S(() => { const e = window.kh.engine; window.qaLog = []; if (!e.padAt0) e.padAt0 = e.padAt.bind(e); e.padAt = (tr, row, t, v) => { window.qaLog.push([row, t]); e.padAt0(tr, row, t, v); }; });
  const b = await box('.pad[data-pad="3"]'); await page.mouse.move(b.x + 20, b.y + 45); await page.mouse.down(); await sleep(700); await page.mouse.up();
  const log = await S(() => window.qaLog.slice()); await sleep(400); const after = await S(() => window.qaLog.length);
  expect(log.length >= 4 && log.every(x => x[0] === 3), `répétitions ${JSON.stringify(log.map(x => x[0]))}`); near(log[3][1] - log[1][1], 0.25, 0.01, 'deux doubles-croches à 120 BPM');
  near(after, log.length, 0, 'le roulement continue après le relâchement');
  await page.selectOption('[data-role=repeat]', '0'); await S(() => { window.qaLog = []; }); await page.mouse.down(); await sleep(400); await page.mouse.up();
  near(await S(() => window.qaLog.length), 0, 0, 'sans répétition, un seul coup');
});
test('NR02', 'Pads', 'Un roulement joué pendant l\'enregistrement est écrit sur la grille', async () => {
  await S(() => { const p = window.kh.S.project; p.bpm = 120; p.loop = true; p.loopStart = 0; p.loopLen = 1; window.kh.kb.repeat = 1; window.kh.commit(); });
  await page.click(await clipSel(0, 0)); await page.keyboard.press('r'); await sleep(500);
  await page.keyboard.down('k'); await sleep(650); await page.keyboard.up('k'); await sleep(500); await page.keyboard.press('Space'); await sleep(700);
  const row = (await proj()).tracks[0].clips[0].drums[15].map(v => +!!v), hits = row.reduce((a, b) => a + b, 0);
  expect(hits >= 4 && hits <= 8, `${hits} frappes (${row.join('')})`); expect(/1111/.test(row.join('') + row.join('')), `frappes non consécutives (${row.join('')})`);
});

// ============ V5 : finition ============
test('MA01', 'Finition', 'Égaliseur et largeur stéréo du général : réglables et audibles', async () => {
  const r = await S(async () => {
    const one = f => window.qa.wins(window.qa.only(1, (p, t) => { t.clips[0].len = 16; t.rev = 0; t.pan = -1; f(p, t); }), [[0, 2]]);
    return { base: (await one(() => { }))[0], mono: (await one(p => { p.width = 0; }))[0], bright: (await one((p, t) => { t.synth.cutoff = 9000; }))[0], hi: (await one((p, t) => { t.synth.cutoff = 9000; p.mHigh = -12; }))[0], lo: (await one(p => { p.mLow = -12; }))[0] };
  });
  expect(r.base.l > r.base.r * 20, 'référence : la piste devrait être à gauche'); near(r.mono.l / r.mono.r, 1, 0.02, 'largeur 0 : les deux canaux doivent être identiques');
  expect(r.hi.hf < r.bright.hf * 0.6, `l'égaliseur aigu n'agit pas (${r.hi.hf.toFixed(4)} / ${r.bright.hf.toFixed(4)})`); expect(r.lo.l < r.base.l * 0.75, 'l\'égaliseur grave n\'agit pas');
  await tab('mixer'); await setSlider('.strip.master', 'Aigus', 3); await setSlider('.strip.master', 'Graves', -2); await setSlider('.strip.master', 'Largeur', 1.5);
  const p = await proj(); expect(p.mHigh === 3 && p.mLow === -2 && p.width === 1.5, 'réglages non enregistrés');
});
test('MA02', 'Finition', 'La mesure LUFS est juste sur des signaux de référence', async () => {
  const r = await S(() => {
    const mk = (amp, ch, sr) => { const b = new AudioBuffer({ length: sr * 4, numberOfChannels: ch, sampleRate: sr }); for (let c = 0; c < ch; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = amp * Math.sin(2 * Math.PI * 997 * i / sr); } return window.kh.lufs(b); };
    return { st20: mk(0.1, 2, 48000), st20b: mk(0.1, 2, 44100), mono: mk(1, 1, 48000), silent: mk(0, 2, 44100) };
  });
  near(r.st20, -20, 0.15, 'sinus stéréo à −20 dB (48 kHz)'); near(r.st20b, -20, 0.15, 'sinus stéréo à −20 dB (44,1 kHz)'); near(r.mono, -3.01, 0.15, 'sinus mono pleine échelle');
  expect(r.silent === -Infinity || r.silent === null, `silence : ${r.silent}`);
});
test('MA03', 'Finition', 'Export au niveau streaming : le morceau sort à −14 LUFS sans saturer ; le bouton Mesurer l\'affiche', async () => {
  await tab('mixer'); await page.selectOption('[data-role=target]', '-14'); near((await proj()).target, -14, 0, 'cible enregistrée');
  await page.click('[data-act=analyze]'); await page.waitForFunction(() => /LUFS/.test(document.querySelector('.lufs').textContent), null, { timeout: 60000 });
  const txt = await page.textContent('.lufs'), m = txt.replace(/−/g, '-').match(/(-?[\d.]+) LUFS.*?(-?[\d.]+) dB/); expect(m, `résultat illisible : ${txt}`);
  near(+m[1], -14, 0.6, 'volume mesuré'); expect(+m[2] <= -0.2, `crête trop haute (${m[2]} dB)`);
  const r = await S(async () => { const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)), out = {}; for (const tg of [0, -9, -23]) { p.target = tg; const b = await k.renderOffline(p); let pk = 0; for (const v of b.getChannelData(0)) pk = Math.max(pk, Math.abs(v)); out[tg] = { l: k.lufs(b), pk }; } return out; });
  near(r[-23].l, -23, 0.6, 'cible −23'); expect(r[-9].l > -11.5 && r[-9].pk <= 0.967, `cible −9 : ${r[-9].l.toFixed(1)} LUFS, crête ${r[-9].pk.toFixed(3)}`); expect(r[0].pk <= 0.967, 'crêtes non protégées');
});

// ============ V5 : projets et modèles ============
const libOpen = () => menu('bLib'), libCount = () => page.$$eval('#lib .plist li', e => e.length);
test('LB01', 'Projets', 'Nouveau projet depuis un modèle ; le précédent reste dans « Mes projets » et se rouvre', async () => {
  await S(() => { window.kh.S.project.name = 'Mon morceau QA'; window.kh.commit(); }); await sleep(700);
  await menu('bNew'); expect(await page.$eval('#lib', d => d.open), 'fenêtre non ouverte'); near(await page.$$eval('#lib .tpl', e => e.length), 5, 0, 'modèles');
  expect(await page.$$eval('#lib button', els => els.every(e => e.textContent.trim() || e.getAttribute('aria-label'))), 'bouton sans nom dans la fenêtre');
  await page.click('[data-tpl=trap]'); await sleep(200); let p = await proj();
  expect(!(await page.$eval('#lib', d => d.open)) && p.name === 'Trap' && p.bpm === 140 && p.tracks.length === 4 && p.scale === 'minor', `modèle mal créé (${p.name}, ${p.bpm})`);
  expect(await page.$('.dgrid'), 'éditeur non affiché'); await sleep(700);
  await libOpen(); expect(await page.$eval('#lib .plist li.cur strong', e => e.textContent) === 'Trap', 'projet courant non repéré');
  await page.click('#lib .plist li:has-text("Mon morceau QA") [data-act=libopen]'); await sleep(300); p = await proj();
  expect(p.name === 'Mon morceau QA' && p.tracks.length === 5 && p.bpm === 120, 'ancien projet mal rouvert');
  await page.keyboard.press('Control+z'); expect((await proj()).name === 'Mon morceau QA', 'l\'annulation ne doit pas ramener l\'autre projet');
});
