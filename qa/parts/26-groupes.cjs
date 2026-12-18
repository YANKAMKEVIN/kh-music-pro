// Partie 27/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('GP08', 'Groupes', 'Gros projet (14 pistes) avec groupes imbriqués : l\'export en parallèle donne le même son que l\'export d\'un seul tenant', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21, k = window.kh; v.tone('gp8', [[300, 0.02], [2000, 0.02]]);
    const p = v.proj(Array.from({ length: 14 }, (_, n) => ({ buf: 'gp8', vol: 0.3 + n * 0.03 })));
    const o = k.newBus(1), i = k.newBus(2); o.grp = i.grp = true; o.id = 'o8'; i.id = 'i8'; i.out = 'o8'; o.vol = 0.7; i.vol = 0.6; p.buses = [o, i];
    p.tracks[0].out = p.tracks[5].out = 'i8'; p.tracks[1].out = 'o8';
    const groups = k.renderGroups(p, 8);
    k.renderOpts.parallel = true; const a = await k.renderOffline(p, false); const parts = k.lastRender.parts;
    k.renderOpts.parallel = false; const b = await k.renderOffline(p, false); k.renderOpts.parallel = true;
    let m = 0; for (let c = 0; c < 2; c++) { const x = a.getChannelData(c), y = b.getChannelData(c); for (let n = 0; n < x.length; n++) m = Math.max(m, Math.abs(x[n] - y[n])); }
    const unit = groups && groups.find(g => g.tracks.some(t => t.id === p.tracks[0].id));
    return { m, parts, together: !!unit && ['v21t0', 'v21t1', 'v21t5'].every(id => unit.tracks.some(t => t.id === id)) && unit.buses.length === 2 };
  });
  expect(r.parts > 1 && r.together, 'découpage : ' + JSON.stringify(r));
  expect(r.m < 2e-4, 'écart entre les deux exports : ' + r.m);   // −74 dB : inaudible ; l'écart mesuré varie d'une machine à l'autre autour de 1e-4 (arrondis du calcul en parallèle)
});
test('CO01', 'Groupes', 'Couleurs au choix : nuancier dans le menu ⋯ d\'une piste et d\'un groupe (« aussi toutes ses pistes »), utilisable au clavier', async () => {
  const id = await S(() => window.kh.S.project.tracks[2].id);
  await clickIn(`#arr .head[data-id="${id}"] .sw[data-color="#a3e635"]`); await sleep(150);
  let p = await proj();
  expect(p.tracks[2].color === '#a3e635', 'couleur de la piste : ' + p.tracks[2].color);
  expect(await page.$eval(`#arr .head[data-id="${id}"]`, e => e.style.getPropertyValue('--c')) === '#a3e635', 'la tête doit prendre la couleur');
  const g = await S(() => { const k = window.kh, p = k.S.project; const g = k.groups.groupTrack(p.tracks[0].id); p.tracks[1].out = g.id; k.commit(); return g.id; });
  await reveal(`#arr .ghead[data-id="${g}"] [data-role=colorkids]`); await page.check(`#arr .ghead[data-id="${g}"] [data-role=colorkids]`);
  await page.focus(`#arr .ghead[data-id="${g}"] .sw[data-color="#818cf8"]`); await page.keyboard.press('Enter'); await sleep(150);
  p = await proj();
  expect(p.buses[0].color === '#818cf8' && p.tracks[0].color === '#818cf8' && p.tracks[1].color === '#818cf8' && p.tracks[2].color === '#a3e635', 'couleur du groupe et de ses pistes : ' + JSON.stringify([p.buses[0].color, p.tracks.map(t => t.color)]));
  const lbl = await page.$eval('#arr .head .sw[data-color="#f87171"]', e => e.getAttribute('aria-label'));
  expect(lbl.startsWith('Rouge'), 'nom de couleur lu par les lecteurs d\'écran : ' + lbl);
});

test('VU01', 'Vumètres', 'Vumètres RMS : pendant la lecture, la barre RMS monte sous la crête, sur les pistes et le général ; elle retombe à l\'arrêt', async () => {
  await tab('mixer'); await page.keyboard.press('Space'); await sleep(1500);
  const r = await S(() => { const k = window.kh, id = k.S.project.tracks[0].id; const m = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(() => k.engine.level('master')); return { rms: k.engine.rms('master'), pk: Math.max(...m), tr: k.engine.rms(id), bar: document.querySelector('.strip.master .mrms')?.style.transform }; });
  await page.keyboard.press('Space'); await sleep(1500);
  const after = await S(() => { window.kh.engine.level('master'); return window.kh.engine.rms('master'); });
  expect(r.rms > 0.3 && r.rms < r.pk && r.tr > 0.2, 'RMS : ' + JSON.stringify(r));
  expect(/scaleY\(0\.[1-9]/.test(r.bar || ''), 'barre RMS non dessinée : ' + r.bar);
  expect(after < r.rms - 0.2, 'la barre RMS doit retomber : ' + after);
});
test('VU02', 'Vumètres', 'Volume perçu en direct : M, S, I et crête s\'affichent pendant la lecture ; l\'intégré repart de zéro à chaque lecture', async () => {
  await tab('mixer'); await page.keyboard.press('Space'); await sleep(3500);
  const txt = await page.$$eval('.loud [data-loud] b', e => e.map(x => x.textContent));
  const l = await S(() => window.kh.engine.loudness());
  await page.keyboard.press('Space'); await sleep(200); await page.keyboard.press('Space'); await sleep(150);
  const fresh = await S(() => window.kh.engine.loudness()); await page.keyboard.press('Space');
  expect(txt.length === 4 && txt.every(x => /^[-+]?\d+\.\d$/.test(x)), 'afficheur : ' + txt);
  expect(l.m > -40 && l.m < 0 && l.i > -40 && l.i < 0 && l.peak <= 0.5, 'mesures : ' + JSON.stringify(l));
  expect(!Number.isFinite(fresh.i) || fresh.i === null, 'l\'intégré doit repartir de zéro : ' + JSON.stringify(fresh));
});
test('VU03', 'Vumètres', 'Justesse du LUFS en direct : un son constant en boucle mesure le même volume que l\'analyse de l\'export (à 0,5 LU près)', async () => {
  await v21();
  const off = await S(async () => {
    const v = window.v21, k = window.kh; v.tone('vu3', [[1000, 0.2], [150, 0.1]]);
    const p = v.proj([{ buf: 'vu3' }]); p.loop = true; p.loopStart = 0; p.loopLen = 1; p.countIn = false; k.S.project = p; k.commit();
    const b = await k.renderOffline(JSON.parse(JSON.stringify(p)), false); const c = new AudioBuffer({ length: 70000, numberOfChannels: 2, sampleRate: b.sampleRate }); for (let ch = 0; ch < 2; ch++) c.copyToChannel(b.getChannelData(ch).subarray(8000, 78000), ch);
    return k.lufs(c);
  });
  await S(() => window.kh.engine.play()); await sleep(4500);
  const l = await S(() => window.kh.engine.loudness()); await S(() => window.kh.engine.stop());
  near(l.s, off, 0.5, 'court terme en direct face à l\'analyse hors-ligne');
});
test('VU04', 'Mixage de pro', 'Trois langues : effets de studio, groupes, couleurs et volume perçu traduits en anglais et en espagnol', async () => {
  await S(() => window.kh.setLang('en'));
  await S(() => window.kh.showRack(window.kh.S.project.tracks[0].id)); await page.waitForSelector('#fx[open]');
  const en = await page.$$eval('#fx [data-role=profx] option', o => o.map(x => x.textContent));
  await page.keyboard.press('Escape'); await tab('mixer');
  const loudEn = await page.textContent('.loud .sect');
  await S(() => window.kh.setLang('es')); await tab('mixer');
  const loudEs = await page.textContent('.loud .sect');
  await S(() => window.kh.setLang('fr'));
  expect(en.includes('8-band EQ') && en.includes('Limiter') && en.includes('Utility'), 'anglais : ' + en);
  expect(loudEn === 'Loudness (LUFS)' && loudEs === 'Sonoridad (LUFS)', 'volume perçu : ' + loudEn + ' / ' + loudEs);
});


// ============ V22 — Effets de studio : saturation et amplis, convolution, échos, ensemble, flanger (SF), chaîne du général et assistant de mastering (MS), latence compensée (LC) ============
/** Fichier WAV mono 16 bits (pour charger une réponse impulsionnelle). */
function wavBuf(samples, sr = 44100) {
  const n = samples.length, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  return b;
}

test('SF01', 'Effets de studio', 'Menu « Couleurs et espaces » : six effets ; saturation ajoutée au menu avec son modèle, son baffle et ses réglages ; choisir un ampli allume le baffle', async () => {
  await addFx(1, 'amp');
  const list = await page.$$eval('#fx [data-role=studiofx] option', o => o.map(x => x.value));
  expect(['amp', 'convo', 'tape', 'pingpong', 'ensemble', 'flanger'].every(v => list.includes(v)), 'menu : ' + list);
  const ins = (await proj()).tracks[1].inserts.find(i => i.type === 'amp');
  expect(ins && ins.p.model === 1 && ins.p.cab === 0, 'réglages par défaut : ' + JSON.stringify(ins && ins.p));
  expect(await page.$('#fx [data-studio=amp] [data-role=studiochoice][data-k=model]') && await page.$('#fx [data-studio=amp] [data-k=cab][role=switch]') && (await page.$$('#fx [data-studio=amp] .sl')).length >= 6, 'carte incomplète');
  await page.selectOption('#fx [data-studio=amp] [data-role=studiochoice][data-k=model]', '5'); await sleep(150);
  let p = (await proj()).tracks[1].inserts.find(i => i.type === 'amp').p;
  expect(p.model === 5 && p.cab === 1, 'ampli crunch avec son baffle : ' + JSON.stringify([p.model, p.cab]));
  expect((await page.getAttribute('#fx [data-studio=amp] [data-k=cab][role=switch]', 'aria-checked')) === 'true', 'interrupteur du baffle');
  await page.click('#fx [data-studio=amp] [data-k=cab][role=switch]'); await sleep(100);
  p = (await proj()).tracks[1].inserts.find(i => i.type === 'amp').p;
  expect(p.cab === 0, 'baffle éteint au clic');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  expect((await proj()).tracks[1].inserts.find(i => i.type === 'amp').p.model === 1, 'Ctrl+Z revient au modèle d\'origine');
});
test('SF02', 'Effets de studio', 'Saturation au rendu : le gain ajoute des harmoniques sans faire bondir le volume ; la lampe ajoute des harmoniques paires, la pédale overdrive surtout impaires', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21; v.tone('sf2', [[220, 0.25]]);
    const dry = await v.render(v.proj([{ buf: 'sf2' }]));
    const tube = await v.render(v.proj([{ buf: 'sf2', ins: [['amp', { model: 1, drive: 24 }]] }]));
    const od = await v.render(v.proj([{ buf: 'sf2', ins: [['amp', { model: 2, drive: 24 }]] }]));
    const clean = await v.render(v.proj([{ buf: 'sf2', ins: [['amp', { model: 4, drive: 0 }]] }]));
    const h = (b, n) => 20 * Math.log10(v.at(b, 220 * n) / v.at(b, 220));
    return { lvl: 20 * Math.log10(v.rms(tube) / v.rms(dry)), lvlOd: 20 * Math.log10(v.rms(od) / v.rms(dry)), t2: h(tube, 2), t3: h(tube, 3), o2: h(od, 2), o3: h(od, 3), c3: h(clean, 3), d3: h(dry, 3) };
  });
  expect(Math.abs(r.lvl) < 1.5 && Math.abs(r.lvlOd) < 1.5, 'niveau compensé : ' + [r.lvl, r.lvlOd].map(x => x.toFixed(2)));
  expect(r.t2 > -30 && r.o3 > -25 && r.o2 < -50, 'harmoniques : ' + JSON.stringify(r));
  expect(r.c3 < -35, 'ampli clair sans gain : presque propre (' + r.c3.toFixed(1) + ' dB)');
});
test('SF03', 'Effets de studio', 'Baffle d\'ampli : les aigus au-dessus de 5 kHz tombent de plus de 15 dB, les médiums restent ; égaliseur d\'ampli (aigus +12 dB) mesuré', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21; v.tone('sf3', [[700, 0.05], [9000, 0.05]]);
    const off = await v.render(v.proj([{ buf: 'sf3', ins: [['amp', { model: 4, drive: 0, cab: 0 }]] }]));
    const on = await v.render(v.proj([{ buf: 'sf3', ins: [['amp', { model: 4, drive: 0, cab: 1 }]] }]));
    const tr = await v.render(v.proj([{ buf: 'sf3', ins: [['amp', { model: 4, drive: 0, cab: 0, treble: 12 }]] }]));
    const d = (a, b, f) => 20 * Math.log10(v.at(a, f) / v.at(b, f));
    return { hi: d(on, off, 9000), mid: d(on, off, 700), tr: d(tr, off, 9000) };
  });
  expect(r.hi < -15 && Math.abs(r.mid) < 4, 'baffle : ' + JSON.stringify(r));
  near(r.tr, 12, 1.5, 'aigus de l\'ampli');
});
test('SF04', 'Effets de studio', 'Réverbération à convolution : queue qui dure selon l\'espace (cathédrale > salle > pièce), pré-délai respecté, mélange 0 % = son sec', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21; v.click('sf4');
    const tail = b => v.rms(b, 0.9, 1.0) / (v.rms(b, 0.11, 0.2) + 1e-12);
    const mk = (ir, ex = {}) => v.render(v.proj([{ buf: 'sf4', ins: [['convo', { ir, mix: 1, pre: 0, ...ex }]] }]));
    const room = await mk(0), hall = await mk(2), cath = await mk(5), pre = await mk(2, { pre: 100 });
    const dry = await v.render(v.proj([{ buf: 'sf4' }])), zero = await v.render(v.proj([{ buf: 'sf4', ins: [['convo', { mix: 0 }]] }]));
    let m = 0; for (let c = 0; c < 2; c++) { const x = dry.getChannelData(c), y = zero.getChannelData(c); for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - y[i])); }
    return { room: tail(room), hall: tail(hall), cath: tail(cath), onset: v.onset(pre, 0.0005), dryOnset: v.onset(dry), m };
  });
  expect(r.cath > r.hall && r.hall > r.room * 3, 'queues : ' + JSON.stringify(r));
  expect(r.onset - r.dryOnset >= 4410 * 0.98, 'pré-délai de 100 ms : ' + (r.onset - r.dryOnset));
  expect(r.m < 1e-6, 'mélange 0 % : ' + r.m);
});
test('SF05', 'Effets de studio', 'Charger une réponse impulsionnelle (fichier WAV) : la réverbération prend ce son (écho net à 200 ms), son nom s\'affiche, gardée après rechargement, ✕ revient à l\'espace intégré', async () => {
  await addFx(1, 'convo');
  const ir = new Array(44100 * 0.3).fill(0); ir[0] = 0.0; ir[Math.round(44100 * 0.2)] = 0.9;
  await page.setInputFiles('#fx [data-studio=convo] [data-role=irfile]', { name: 'echo-200ms.wav', mimeType: 'audio/wav', buffer: wavBuf(ir) });
  await page.waitForSelector('#fx [data-role=irname]');
  expect((await page.textContent('#fx [data-role=irname]')).includes('echo-200ms'), 'nom affiché');
  let ins = (await proj()).tracks[1].inserts.find(i => i.type === 'convo');
  expect(ins.buf && ins.name === 'echo-200ms', 'réponse enregistrée dans le projet : ' + JSON.stringify([ins.buf, ins.name]));
  await page.keyboard.press('Escape');
  await v21();
  const r = await page.evaluate(async (id) => {
    const v = window.v21; v.click('sf5');
    const p = v.proj([{ buf: 'sf5', ins: [['convo', { mix: 1, pre: 0, lowcut: 20, highcut: 20000 }]] }]); p.tracks[0].inserts[0].buf = id;
    const b = await v.render(p), d = b.getChannelData(0); let pk = 0, at = 0; for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > pk) { pk = Math.abs(d[i]); at = i; }
    return { at, dry: v.onset(await v.render(v.proj([{ buf: 'sf5' }]))) };
  }, ins.buf);
  expect(Math.abs(r.at - (r.dry + 8820)) < 3, 'écho de la réponse chargée à 200 ms du son : ' + JSON.stringify(r));
  await sleep(800); await page.reload(); await page.waitForSelector('.clip'); await settle(page);
  ins = (await proj()).tracks[1].inserts.find(i => i.type === 'convo');
  expect(ins && ins.buf && await page.evaluate(id => window.kh.buffers.has(id), ins.buf), 'réponse gardée après rechargement');
  await S(() => window.kh.showRack(window.kh.S.project.tracks[1].id)); await page.waitForSelector('#fx[open]');
  await page.click('#fx [data-act=irclear]'); await sleep(150);
  ins = (await proj()).tracks[1].inserts.find(i => i.type === 'convo');
  expect(!ins.buf && !(await page.$('#fx [data-role=irname]')), 'retour à l\'espace intégré');
  await page.keyboard.press('Escape');
});
test('SF06', 'Effets de studio', 'Écho à bande : répétitions calées sur le tempo, chacune plus faible et plus sourde (usure) ; pleurage à 0 = temps exact', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21; v.click('sf6');
    const b = await v.render(v.proj([{ buf: 'sf6', ins: [['tape', { time: 4, fb: 0.5, wow: 0, age: 0.7, mix: 1 }]] }]));
    const d = b.getChannelData(0), T = 0.5 * 44100, o = v.onset(await v.render(v.proj([{ buf: 'sf6' }])));   // 4 doubles-croches à 120 BPM = 0,5 s
    const win = (c) => { let m = 0, at = 0; for (let i = Math.round(c - 200); i < c + 200; i++) if (Math.abs(d[i]) > m) { m = Math.abs(d[i]); at = i; } return [m, at - o]; };
    const e1 = win(o + T), e2 = win(o + 2 * T);
    return { e1, e2, ratio: e2[0] / e1[0] };
  });
  expect(Math.abs(r.e1[1] - 22050) < 8 && Math.abs(r.e2[1] - 44100) < 8, 'temps des répétitions (à l\'échantillon près, sans dérive) : ' + JSON.stringify(r));
  expect(r.ratio < 0.6 && r.ratio > 0.1, 'chaque répétition plus faible : ' + r.ratio.toFixed(2));
});
test('SF07', 'Effets de studio', 'Écho ping-pong : la première répétition part à gauche, la deuxième à droite ; largeur 0 = au centre', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21; v.click('sf7');
    const b = await v.render(v.proj([{ buf: 'sf7', ins: [['pingpong', { time: 4, fb: 0.6, width: 1, mix: 1, tone: 16000 }]] }]));
    const c = await v.render(v.proj([{ buf: 'sf7', ins: [['pingpong', { time: 4, fb: 0.6, width: 0, mix: 1, tone: 16000 }]] }]));
    const pk = (buf, ch, at) => { const d = buf.getChannelData(ch); let m = 0; for (let i = at - 300; i < at + 300; i++) m = Math.max(m, Math.abs(d[i])); return m; };
    const T = 22050, e1 = 4410 + T, e2 = 4410 + 2 * T;
    return { l1: pk(b, 0, e1), r1: pk(b, 1, e1), l2: pk(b, 0, e2), r2: pk(b, 1, e2), cl: pk(c, 0, e1), cr: pk(c, 1, e1) };
  });
  expect(r.l1 > 10 * r.r1 && r.r2 > 10 * r.l2, 'gauche puis droite : ' + JSON.stringify(r));
  expect(Math.abs(r.cl - r.cr) < 0.05 * r.cl, 'largeur 0 au centre');
});
test('SF08', 'Effets de studio', 'Chorus d\'ensemble : un son mono s\'ouvre en stéréo (gauche et droite différentes) ; flanger : creux du filtre en peigne, réinjection négative différente de positive, son toujours borné', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21, sr = 44100, k = window.kh, b0 = new AudioBuffer({ length: sr * 2, numberOfChannels: 1, sampleRate: sr }), d0 = b0.getChannelData(0);
    let s = 7; for (let i = 0; i < d0.length; i++) { s = (s * 16807) % 2147483647; d0[i] = (s / 2147483647 * 2 - 1) * 0.2; } k.buffers.set('sf8', b0);
    const en = await v.render(v.proj([{ buf: 'sf8', ins: [['ensemble', { mix: 1, spread: 1, depth: 1 }]] }]));
    const L = en.getChannelData(0), R = en.getChannelData(1); let lr = 0, ll = 0, rr = 0; for (let i = 8820; i < 70000; i++) { lr += L[i] * R[i]; ll += L[i] * L[i]; rr += R[i] * R[i]; }
    const fp = await v.render(v.proj([{ buf: 'sf8', ins: [['flanger', { fb: 0.8, rate: 0.02, depth: 0, delay: 2, mix: 1 }]] }]));
    const fn = await v.render(v.proj([{ buf: 'sf8', ins: [['flanger', { fb: -0.8, rate: 0.02, depth: 0, delay: 2, mix: 1 }]] }]));
    // Retard de 2 ms, tout en effet : réinjection +0,8 → pics à 500 Hz et ses multiples, creux entre eux (750 Hz) ; -0,8 → l'inverse.
    const g = (b, f) => v.at(b, f, 0.2, 1.8);
    return { corr: lr / Math.sqrt(ll * rr), peakDip: 20 * Math.log10(g(fp, 1000) / g(fp, 750)), neg: 20 * Math.log10(g(fn, 750) / g(fn, 1000)), pk: Math.max(v.peak(fp), v.peak(fn)) };
  });
  expect(r.corr < 0.9, 'stéréo de l\'ensemble : corrélation ' + r.corr.toFixed(2));
  expect(r.peakDip > 6 && r.neg > 6, 'peigne du flanger : ' + JSON.stringify(r));
  expect(r.pk < 2, 'son borné : ' + r.pk);
});
test('SF09', 'Effets de studio', 'Automation : le gain de la saturation et le mélange de l\'écho à bande suivent leur courbe au rendu', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21; v.tone('sf9', [[220, 0.25]]);
    const p = v.proj([{ buf: 'sf9', ins: [['amp', { model: 2, drive: 0 }]] }]), t = p.tracks[0], id = t.inserts[0].id;
    t.auto = { [`ins:${id}:drive`]: [{ s: 0, v: 0 }, { s: 7.9, v: 0 }, { s: 8, v: 1 }, { s: 16, v: 1 }] };
    const b = await v.render(p), h3 = (t0, t1) => 20 * Math.log10(v.at(b, 660, t0, t1) / v.at(b, 220, t0, t1));
    return { before: h3(0.2, 0.9), after: h3(1.2, 1.9) };
  });
  expect(r.after - r.before > 15, 'harmonique 3 avant / après : ' + JSON.stringify(r));
});
test('SF10', 'Effets de studio', 'Trois langues : effets de studio V22, espaces et modèles traduits ; au doigt, les listes font 44 px', async () => {
  await S(() => window.kh.setLang('en'));
  await addFx(1, 'convo');
  const en = await page.$$eval('#fx [data-role=studiofx] option', o => o.map(x => x.textContent));
  const ir = await page.$$eval('#fx [data-studio=convo] [data-k=ir] option', o => o.map(x => x.textContent));
  await page.keyboard.press('Escape');
  await S(() => window.kh.setLang('es'));
  await S(() => window.kh.showRack(window.kh.S.project.tracks[1].id)); await page.waitForSelector('#fx[open]');
  const es = await page.$$eval('#fx [data-role=studiofx] option', o => o.map(x => x.textContent));
  await page.keyboard.press('Escape'); await S(() => window.kh.setLang('fr'));
  expect(en.includes('Convolution reverb') && en.includes('Tape echo') && ir.includes('Cathedral'), 'anglais : ' + en + ' / ' + ir);
  expect(es.includes('Reverb de convolución') && es.includes('Eco de cinta'), 'espagnol : ' + es);
});

test('MS01', 'Chaîne du général', 'Bouton « Effets du général » : la chaîne s\'ouvre, un effet ajouté traite tout le morceau (+6 dB mesurés), son nombre s\'affiche ; Ctrl+Z le retire', async () => {
  await tab('mixer'); await page.click('.strip.master [data-act=masterfx]'); await page.waitForSelector('#fx[open]');
  expect((await page.textContent('#fx h2')).includes('Général') && await page.$('#fx [data-role=masterfx]'), 'titre et explication de la chaîne du général');
  await page.selectOption('#fx [data-role=fxadd]', 'gain'); await sleep(150);
  await S(() => { const m = window.kh.S.project.mstrip; m.inserts[0].p.gain = 6; window.kh.commit(); });
  await page.keyboard.press('Escape'); await sleep(100);
  expect((await page.textContent('.strip.master [data-act=masterfx]')).includes('(1)'), 'nombre d\'effets');
  await v21();
  const r = await S(async () => {
    const v = window.v21, k = window.kh; v.tone('ms1', [[440, 0.05]]);
    const p = v.proj([{ buf: 'ms1' }]), a = await v.render(p); p.mstrip = structuredClone(k.S.project.mstrip); const b = await v.render(p);
    return 20 * Math.log10(v.rms(b) / v.rms(a));
  });
  near(r, 6, 0.3, 'gain du général');
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  expect(!((await proj()).mstrip?.inserts.length), 'Ctrl+Z retire l\'effet');
});
test('MS02', 'Chaîne du général', 'Chaîne du général gardée après rechargement ; l\'export en parallèle (14 pistes) l\'applique une seule fois, au même son que l\'export d\'un seul tenant', async () => {
  await S(() => { const k = window.kh, m = k.master.masterStrip(k.S.project), c = k.newInsert('glue'); c.p.thr = -30; m.inserts = [c, k.newInsert('limiter')]; k.commit(); });
  await sleep(800); await page.reload(); await page.waitForSelector('.clip'); await settle(page);
  expect(((await proj()).mstrip?.inserts ?? []).map(i => i.type).join() === 'glue,limiter', 'chaîne gardée');
  await v21();
  const r = await S(async () => {
    const v = window.v21, k = window.kh; v.tone('ms2', [[300, 0.03], [2000, 0.03]]);
    const p = v.proj(Array.from({ length: 14 }, (_, n) => ({ buf: 'ms2', vol: 0.3 + n * 0.03 }))); p.mstrip = structuredClone(k.S.project.mstrip);
    k.renderOpts.parallel = true; const a = await k.renderOffline(p, false), parts = k.lastRender.parts;
    k.renderOpts.parallel = false; const b = await k.renderOffline(p, false); k.renderOpts.parallel = true;
    p.mstrip.inserts = []; const c = await k.renderOffline(p, false);
    let m = 0; for (let ch = 0; ch < 2; ch++) { const x = a.getChannelData(ch), y = b.getChannelData(ch); for (let n = 0; n < x.length; n++) m = Math.max(m, Math.abs(x[n] - y[n])); }
    return { m, parts, diff: 20 * Math.log10(v.rms(b) / v.rms(c)) };
  });
  expect(r.parts > 1 && r.m < 1e-3, 'parallèle = d\'un seul tenant : ' + JSON.stringify(r));
  expect(Math.abs(r.diff) > 1, 'la chaîne agit : ' + r.diff);
});
test('MS03', 'Assistant de mastering', 'Assistant : un morceau trop faible (-30 LUFS) est amené à -14 LUFS à 1 LU près, crêtes sous -1 dBFS ; « Appliquer » pose la chaîne et le niveau d\'export ; Ctrl+Z revient', async () => {
  await v21();
  await S(() => { const v = window.v21, k = window.kh; v.tone('ms3', [[110, 0.02], [440, 0.012], [3000, 0.004]], 6); const p = v.proj([{ buf: 'ms3' }]); p.tracks[0].clips[0].len = 48; p.target = 0; k.S.project = p; k.commit(); });
  await tab('mixer'); await page.click('.strip.master [data-act=mastering]'); await page.waitForSelector('#master[open]');
  expect((await page.inputValue('#master [data-role=matarget]')) === '-14', 'cible streaming par défaut');
  await page.click('#master [data-act=marun]'); await page.waitForSelector('#master [data-act=maapply]', { timeout: 120000 });
  const txt = await page.$$eval('#master [data-row] td', t => t.map(x => x.textContent));
  const after = parseFloat(txt[2]), peak = parseFloat(txt[5]), before = parseFloat(txt[1]);
  expect(before < -25 && Math.abs(after + 14) <= 1 && peak <= -0.9, 'résultat affiché : ' + txt);
  expect((await page.$$('#master [data-role=maplan] li')).length === 6, 'plan détaillé');
  await page.click('#master [data-act=maapply]'); await sleep(200);
  let p = await proj();
  expect(p.mstrip.inserts.map(i => i.type).join() === 'peq,glue,limiter' && p.target === -14 && !(await page.$('#master[open]')), 'chaîne appliquée : ' + JSON.stringify([p.mstrip.inserts.map(i => i.type), p.target]));
  const l = await S(async () => { const k = window.kh, b = await k.renderOffline(k.S.project, false); return k.lufs(b); });
  near(l, -14, 1, 'export après mastering (LUFS)');
  await page.keyboard.press('Control+z');
  p = await proj();
  expect(!(p.mstrip?.inserts.length) && p.target === 0, 'Ctrl+Z revient');
});
test('MS04', 'Assistant de mastering', 'Assistant : un mix trop chargé en graves reçoit des graves baissés ; cible « Club » plus forte que « Streaming » ; au clavier (Tab, Entrée), sans souris', async () => {
  await v21();
  await S(() => { const v = window.v21, k = window.kh; v.tone('ms4', [[60, 0.2], [150, 0.2], [1000, 0.01], [4000, 0.003]], 6); const p = v.proj([{ buf: 'ms4' }]); p.tracks[0].clips[0].len = 48; k.S.project = p; k.commit(); });
  const res = await S(async () => { const k = window.kh, a = await k.master.runMastering(k.S.project, -14), b = await k.master.runMastering(k.S.project, -9); return { eq: a.plan.eq, a: a.after.lufs, b: b.after.lufs }; });
  expect(res.eq[0] < 0 || res.eq[1] < 0, 'graves baissés : ' + res.eq);
  expect(res.b > res.a + 3, 'club plus fort : ' + JSON.stringify(res));
  await S(() => window.kh.master.openMastering()); await page.waitForSelector('#master[open]');
  expect(await page.evaluate(() => document.activeElement?.dataset.role) === 'matarget', 'le focus est sur la cible');
  await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
  await page.waitForSelector('#master [data-act=maapply]', { timeout: 120000 });
  expect(await page.evaluate(() => document.activeElement?.dataset.act) === 'maapply', 'le focus va sur « Appliquer »');
  await page.keyboard.press('Enter'); await sleep(200);
  expect(((await proj()).mstrip?.inserts.length) === 3, 'appliqué au clavier');
});

test('LC01', 'Latence compensée', 'Envoi depuis une piste avec limiteur vers un bus : le retour du bus et une piste directe restent calés à l\'échantillon près', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21, k = window.kh; v.click('lc1');
    const p = v.proj([{ buf: 'lc1', ins: [['limiter', { ceil: 0 }]] }, { buf: 'lc1', pan: 1 }]);
    const bus = k.newBus(1); bus.id = 'lcb'; bus.pan = -1; p.buses = [bus];
    p.tracks[0].vol = 0; p.tracks[0].sends = [{ id: 's1', bus: 'lcb', amt: 1, pre: true }];
    const b = await v.render(p), on = ch => { const d = b.getChannelData(ch); for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > 0.01) return i; return -1; };
    return { l: on(0), r: on(1), pdc: k.lastRender.pdc };
  });
  expect(r.l > 0 && r.l === r.r, 'envoi et piste directe calés : ' + JSON.stringify(r));
});
test('LC02', 'Latence compensée', 'Limiteur dans la chaîne du général : l\'export commence à l\'heure ; le mixeur affiche la latence compensée', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21, k = window.kh; v.click('lc2');
    const p = v.proj([{ buf: 'lc2' }]), a = await v.render(p);
    p.mstrip = k.master.masterStrip(structuredClone(p)); p.mstrip.inserts = [k.newInsert('limiter')]; p.mstrip.inserts[0].p.ceil = 0;
    const b = await v.render(p);
    return { a: v.onset(a), b: v.onset(b), pdc: k.lastRender.pdc };
  });
  expect(r.a === r.b && r.pdc > 0.001, 'export à l\'heure : ' + JSON.stringify(r));
  await S(() => { const k = window.kh, m = k.master.masterStrip(k.S.project); m.inserts = [k.newInsert('limiter')]; k.commit(); });
  await tab('mixer'); await sleep(200); await S(() => window.kh.commit()); await sleep(100);
  const txt = await page.textContent('.strip.master [data-role=pdc]');
  expect(/1[.,]5 ms/.test(txt), 'latence affichée : ' + txt);
});
test('LC03', 'Latence compensée', 'Gros projet en parallèle avec des limiteurs dans plusieurs groupes de rendu : même son, calé, que l\'export d\'un seul tenant', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21, k = window.kh; v.click('lc3');
    const p = v.proj(Array.from({ length: 14 }, (_, n) => ({ buf: 'lc3', vol: 0.05, ins: n % 3 === 0 ? [['limiter', { ceil: 0 }]] : [] })));
    k.renderOpts.parallel = true; const a = await k.renderOffline(p, false), parts = k.lastRender.parts;
    k.renderOpts.parallel = false; const b = await k.renderOffline(p, false); k.renderOpts.parallel = true;
    let m = 0; for (let c = 0; c < 2; c++) { const x = a.getChannelData(c), y = b.getChannelData(c); for (let n = 0; n < x.length; n++) m = Math.max(m, Math.abs(x[n] - y[n])); }
    return { m, parts, oa: v.onset(a), ob: v.onset(b) };
  });
  expect(r.parts > 1 && r.m < 1e-3 && r.oa === r.ob, 'parallèle calé : ' + JSON.stringify(r));
});

// ============ V23 : vue Session et Live Loops ============
const slotId = (ti, si) => page.evaluate(([a, b]) => window.kh.S.project.tracks[a].slots[b]?.id ?? null, [ti, si]);
const slotCellSel = async (ti, si) => `.lcell[data-clip="${await slotId(ti, si)}"]`;
const liveOn = () => S(() => { const e = window.kh.engine, o = {}; for (const [k, v] of e.liveActive) o[k] = v; return o; });
const sessionAt = bpm => S(() => { const p = window.kh.S.project; p.bpm = 240; p.metronome = false; p.liveQ = 0; window.kh.commit(); });
test('SE01', 'Vue Session', 'Grille à part de l’arrangement : créée depuis l’arrangement à la première ouverture, clips copiés (modifier l’un ne touche pas l’autre)', async () => {
  await tab('live');
  const r = await S(() => { const p = window.kh.S.project; return { sc: p.scenes.length, max: Math.max(...p.tracks.map(t => t.clips.length)), lens: p.tracks.map(t => t.slots.length), same: p.tracks.some(t => t.slots.some(c => c && t.clips.some(x => x.id === c.id))), names: p.tracks[0].slots.map(c => c && c.name) }; });
  expect(r.sc === r.max + 2 && r.lens.every(n => n === r.sc), 'scènes créées : ' + JSON.stringify(r));
  expect(!r.same, 'la grille et l’arrangement ne doivent pas partager un clip');
  expect(r.names[0] === 'Beat' && r.names[1] === 'Break' && r.names[2] === null, 'ordre des clips : ' + JSON.stringify(r.names));
  near(await page.$$eval('.lscene[data-scene]', e => e.length), r.sc, 0, 'lignes de scène affichées');
  // Modifier le clip de la grille (motif) ne touche pas l’arrangement.
  await S(() => { const t = window.kh.S.project.tracks[0]; t.slots[0].drums[0][3] = 1; window.kh.commit(); });
  expect(await S(() => window.kh.S.project.tracks[0].clips[0].drums[0][3] !== 1), 'l’arrangement a changé avec la grille');
  // L’export (l’arrangement) ignore la grille : même durée qu’avant.
  const d = await S(async () => { const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)), a = await k.renderOffline(p); p.tracks.forEach(t => { t.slots = t.slots.map(() => null); }); const b = await k.renderOffline(p); return [a.length, b.length]; });
  expect(d[0] === d[1], 'la grille change la durée de l’export : ' + d);
});
test('SE02', 'Vue Session', 'Case vide : ＋ crée un motif vide de la longueur des prises (instrument), annulable ; ⋯ ouvre ses réglages', async () => {
  await tab('live'); await page.selectOption('[data-role=livelen]', '2');
  const tid = await S(() => window.kh.S.project.tracks[1].id), n = await S(() => window.kh.S.project.tracks[1].slots.findIndex(c => !c));
  await page.click(`.lempty[data-etrack="${tid}"][data-slot="${n}"]`);
  const c = await page.evaluate(([i]) => window.kh.S.project.tracks[1].slots[i], [n]);
  expect(c && c.len === 32 && c.patLen === 32 && c.notes.length === 0, 'clip créé : ' + JSON.stringify(c && [c.len, c.notes]));
  expect(await page.$(`.lcell[data-clip="${c.id}"]`), 'la case ne montre pas le nouveau clip');
  await page.click(`[data-slotset="${c.id}"]`); await page.waitForSelector('#slot[open]');
  expect((await page.textContent('#slot h2')).includes('scène ' + (n + 1)), 'titre des réglages');
  await page.click('#slot [data-act=close]'); await sleep(80);
  await page.keyboard.press('Control+z'); expect(await page.evaluate(i => window.kh.S.project.tracks[1].slots[i], n) === null, 'Annuler doit vider la case');
});
