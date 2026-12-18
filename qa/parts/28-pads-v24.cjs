// Partie 29/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('PK02', 'Pads (V24)', 'Source d’un pad : un instrument joue la note choisie à la place du son du kit', async () => {
  await page.click('[data-view=pads]'); await page.click('.pad[data-pad="0"] [data-act=padfx]');
  await page.selectOption('.padfx [data-role=padsrc]', 'synth');
  const f = await S(() => window.kh.S.project.tracks[0].padFx[0]); expect(f.src === 'synth' && f.synth && f.note === 60, 'source : ' + JSON.stringify(f && [f.src, f.note]));
  await page.selectOption('.padfx [data-role=padnote]', '69');
  const sel = await page.$eval('.padfx [data-role=padinst]', s => [...s.options].map(o => o.value).find(v => v === 'bass' || v === 'lead') || s.options[0].value);
  await page.selectOption('.padfx [data-role=padinst]', sel);
  const z = await page.evaluate(async () => {
    const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)); p.tracks = [p.tracks[0]]; const t = p.tracks[0]; t.rev = 0; t.dly = 0; t.clips = [t.clips[0]]; const c = t.clips[0]; c.len = 16;
    c.drums = c.drums.map((r, i) => r.map((_, s) => +(i === 0 && s === 0))); t.padFx[0].gate = 1; t.padFx[0].synth = { ...t.padFx[0].synth, engine: 'sub', wave: 'sine', mix2: 0, cutoff: 12000, envAmt: 0, reso: 0, a: 0.005, d: 0.1, s: 1, r: 0.05, pitchEnv: 0, octave: 0 };
    const b = await k.renderOffline(p, false), d = b.getChannelData(0), sr = b.sampleRate; let n = 0; for (let i = Math.floor(0.1 * sr) + 1; i < 0.4 * sr; i++) if (d[i - 1] < 0 && d[i] >= 0) n++; return n / 0.3;
  });
  near(z, 440, 15, 'le pad doit jouer un la 440');
  await page.click('[data-act=padtest]'); expect(await S(() => window.qa.level(250)) > 0.02, 'bouton Écouter muet');
  await page.selectOption('.padfx [data-role=padsrc]', 'kit'); expect(await S(() => !(window.kh.S.project.tracks[0].padFx || {})[0]), 'retour au son du kit');
});
test('PK03', 'Pads (V24)', 'Effets d’un pad : sa propre chaîne d’effets, ouverte depuis le panneau, audible seulement sur ce pad', async () => {
  await page.click('[data-view=pads]'); await page.click('.pad[data-pad="0"] [data-act=padfx]');
  await page.click('.padfx [data-act=padchain]'); await page.waitForSelector('#fx[open] [data-role=virtfx]');
  expect((await page.textContent('#fx h2')).includes('Pad 1'), 'titre : ' + await page.textContent('#fx h2'));
  expect(!(await page.$('#fx option[value^="wam:"]')), 'pas de plugin sur un pad');
  await page.selectOption('#fx [data-role=fxadd]', 'gain');
  near(await S(() => window.kh.S.project.tracks[0].padFx[0].inserts.length), 1, 0, 'effet rangé dans le pad');
  await page.evaluate(() => { const k = window.kh, g = k.S.project.tracks[0].padFx[0].inserts[0]; g.p.gain = -12; k.commit(); });
  const lvl = () => page.evaluate(async () => { const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)); p.tracks = [p.tracks[0]]; const t = p.tracks[0]; t.rev = 0; t.dly = 0; t.clips = [t.clips[0]]; const c = t.clips[0]; c.len = 16; c.drums = c.drums.map((r, i) => r.map((_, s) => +((i === 0 && s === 0) || (i === 1 && s === 8)))); return window.qa.seeded(() => window.qa.wins(p, [[0, 0.4], [1, 1.4]])); });
  const on = await lvl(); await page.evaluate(() => { const k = window.kh; k.S.project.tracks[0].padFx[0].inserts = []; k.commit(); }); const off = await lvl();
  near(20 * Math.log10(on[0].l / off[0].l), -12, 1, 'l’effet du pad 1'); near(on[1].l / off[1].l, 1, 0.03, 'le pad 2 ne doit pas changer');
  await page.keyboard.press('Escape');
});
test('PK04', 'Pads (V24)', 'Son d’un pad : début, fin, lecture à l’envers, attaque et chute', async () => {
  const kick = (setup, sample) => page.evaluate(async ([setup, sample]) => {
    const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)); p.tracks = [p.tracks[0]]; const t = p.tracks[0]; t.rev = 0; t.dly = 0; t.clips = [t.clips[0]]; const c = t.clips[0]; c.len = 16;
    if (sample) { window.qa.sine('qa-sine'); t.pads = [{ bufferId: 'qa-sine', name: 'Sinus' }]; }
    c.drums = c.drums.map((r, i) => r.map((_, s) => +(i === 0 && s === 0))); t.padFx = { 0: Object.assign({ vol: 1, tune: 0, pan: 0 }, setup) };
    return window.qa.wins(p, [[0, 0.03], [0.03, 0.15], [0.15, 0.45], [0.75, 0.95]]);
  }, [setup, sample]);
  const base = await kick({}), dec = await kick({ dec: 0.05 }), atk = await kick({ atk: 0.1 });
  const sb = await kick({}, true), rev = await kick({ rev: true }, true), part = await kick({ end: 0.25 }, true);
  expect(dec[2].l < base[2].l * 0.2, `la chute ne raccourcit pas le son (${base[2].l.toFixed(4)} → ${dec[2].l.toFixed(4)})`);
  expect(atk[0].l < base[0].l * 0.5, 'l’attaque ne adoucit pas le début');
  expect(sb[0].l > sb[3].l * 1.3 && rev[3].l > rev[0].l * 5, `à l’envers, le son doit monter (${sb[0].l.toFixed(3)} → ${sb[3].l.toFixed(3)} ; envers ${rev[0].l.toFixed(3)} → ${rev[3].l.toFixed(3)})`);
  expect(part[3].l < sb[3].l * 0.05, 'la fin choisie doit couper le son');
  await page.click('[data-view=pads]'); await page.click('.pad[data-pad="0"] [data-act=padfx]');
  expect(!(await page.$('.padfx [data-act=padrev]')), 'son synthétisé : pas de lecture à l’envers');
  await page.evaluate(() => { const k = window.kh; window.qa.sine('qa-sine'); k.S.project.tracks[0].pads = [{ bufferId: 'qa-sine', name: 'Sinus' }]; k.commit(); });
  await page.click('.padfx [data-act=padrev]'); expect(await S(() => window.kh.S.project.tracks[0].padFx[0].rev === true), 'bouton À l’envers');
  await setSlider('.padfx', 'Chute', 0.2); near(await S(() => window.kh.S.project.tracks[0].padFx[0].dec), 0.2, 0, 'curseur de chute');
  await page.click('[data-act=padfxreset]'); expect(await S(() => !(window.kh.S.project.tracks[0].padFx || {})[0]), 'réglages d’origine');
});

const smp24 = () => page.evaluate(() => {
  const k = window.kh, sr = 44100, b = new AudioBuffer({ length: sr * 2, numberOfChannels: 1, sampleRate: sr }), d = b.getChannelData(0);
  [0, 0.5, 1, 1.5].forEach((at, j) => { const f = [220, 330, 440, 660][j]; for (let i = 0; i < sr * 0.4; i++) d[Math.floor(at * sr) + i] = Math.sin(2 * Math.PI * f * i / sr) * 0.6 * Math.exp(-i / (sr * 0.08)); });
  k.buffers.set('qa-smp24', b);
  const t = k.S.project.tracks[1]; Object.assign(t.synth, { engine: 'sampler', bufferId: 'qa-smp24', sampleName: 'Quatre coups', root: 60, octave: 0, cutoff: 12000, envAmt: 0, reso: 0, a: 0.002, d: 0.1, s: 1, r: 0.02 });
  k.S.selTrack = t.id; k.S.selClip = t.clips[0].id; k.S.synthOpen = true; k.commit();
});
/** Rendu de la piste sampler : notes données, fréquence (passages par zéro) et niveau par fenêtre. */
const smpRender = (notes, wins, bpm = 120) => page.evaluate(async ([notes, wins, bpm]) => {
  const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)); p.bpm = bpm; p.tracks = [p.tracks[1]]; const t = p.tracks[0]; t.rev = 0; t.dly = 0; t.inserts = []; t.clips = [t.clips[0]]; const c = t.clips[0]; c.len = 32; c.patLen = 32; c.offset = 0; c.notes = notes;
  const b = await k.renderOffline(p, false), d = b.getChannelData(0), sr = b.sampleRate;
  return wins.map(([a, z]) => { let n = 0, q = 0; const i0 = Math.floor(a * sr), i1 = Math.min(d.length, Math.floor(z * sr)); for (let i = i0 + 1; i < i1; i++) { if (d[i - 1] < 0 && d[i] >= 0) n++; q += d[i] * d[i]; } return { f: n / (z - a), l: Math.sqrt(q / Math.max(1, i1 - i0)) }; });
}, [notes, wins, bpm]);

test('SM01', 'Sampler', 'Forme d’onde affichée ; glisser dessus place le début et la fin ; la portion choisie est la seule jouée', async () => {
  await smp24(); await page.waitForSelector('[data-role=smpwave]');
  const w = await box('[data-role=smpwave]');
  await page.mouse.move(w.x + 2, w.y + 30); await page.mouse.down(); await page.mouse.move(w.x + w.width * 0.5, w.y + 30, { steps: 4 }); await page.mouse.up();
  near(await S(() => window.kh.S.project.tracks[1].synth.smpStart), 0.5, 0.02, 'début placé au milieu');
  await page.mouse.move(w.x + w.width - 2, w.y + 30); await page.mouse.down(); await page.mouse.move(w.x + w.width * 0.75, w.y + 30, { steps: 4 }); await page.mouse.up();
  near(await S(() => window.kh.S.project.tracks[1].synth.smpEnd), 0.75, 0.02, 'fin placée aux trois quarts');
  // La portion 0,5 à 0,75 = le troisième coup (440 Hz) seulement.
  const r = await smpRender([{ p: 60, s: 0, l: 8, v: 1 }], [[0.02, 0.2], [0.55, 0.9]]);
  near(r[0].f, 440, 20, 'la note doit commencer au troisième coup'); expect(r[1].l < r[0].l * 0.05, 'le son dépasse la fin choisie');
  await page.keyboard.press('Control+z'); near(await S(() => window.kh.S.project.tracks[1].synth.smpEnd ?? 1), 1, 0, 'Annuler remet la fin');
  // Au clavier : les curseurs Début et Fin.
  await setSlider('.smpfull', 'Début', 0.25); near(await S(() => window.kh.S.project.tracks[1].synth.smpStart), 0.25, 0, 'curseur Début');
});
test('SM02', 'Sampler', 'Tranches : ÷4 découpe le son, une tranche par touche à partir de la note d’origine, sans transposer', async () => {
  await smp24(); await page.waitForSelector('[data-act=slice4]');
  await page.click('[data-act=slice4]');
  const sp = await S(() => window.kh.S.project.tracks[1].synth); expect(sp.smpMode === 'slice' && sp.slices.length === 4, 'découpage : ' + JSON.stringify([sp.smpMode, sp.slices]));
  expect((await page.textContent('[data-role=slicemap]')).includes('4'), 'nombre de tranches affiché');
  expect(await page.$eval('[data-role=smpmode]', s => s.value) === 'slice', 'mode Tranches sélectionné');
  const r = await smpRender([60, 61, 62, 63, 64].map((p, i) => ({ p, s: i * 4, l: 2, v: 1 })), [0, 1, 2, 3, 4].map(i => [i * 0.5 + 0.02, i * 0.5 + 0.2]));
  [220, 330, 440, 660].forEach((f, i) => near(r[i].f, f, 20, `tranche ${i + 1}`));
  expect(r[4].l < 0.005, 'une touche au-delà des tranches doit rester muette');
  await page.click('[data-act=slice8]'); near(await S(() => window.kh.S.project.tracks[1].synth.slices.length), 8, 0, '÷8');
});
test('SM03', 'Sampler', 'Découper aux attaques : une tranche par coup du son', async () => {
  await smp24(); await page.click('[data-act=slicehit]');
  const sl = await S(() => window.kh.S.project.tracks[1].synth.slices);
  expect(sl.length === 4, 'tranches trouvées : ' + JSON.stringify(sl));
  [0, 0.25, 0.5, 0.75].forEach((x, i) => near(sl[i], x, 0.02, `attaque ${i + 1}`));
});
test('SM04', 'Sampler', 'Lecture à l’envers, coup unique et boucle', async () => {
  await smp24(); await page.waitForSelector('[data-act=smprev]');
  await page.evaluate(() => { const k = window.kh, sp = k.S.project.tracks[1].synth; sp.smpStart = 0; sp.smpEnd = 0.25; k.commit(); });
  const fwd = await smpRender([{ p: 60, s: 0, l: 4, v: 1 }], [[0, 0.1], [0.35, 0.45]]);
  await page.click('[data-act=smprev]'); expect(await S(() => window.kh.S.project.tracks[1].synth.smpRev === true), 'bouton À l’envers');
  const rev = await smpRender([{ p: 60, s: 0, l: 4, v: 1 }], [[0, 0.1], [0.35, 0.45]]);
  expect(fwd[0].l > fwd[1].l * 3 && rev[1].l > rev[0].l * 3, `à l’envers, le son doit monter (${rev[0].l.toFixed(3)} → ${rev[1].l.toFixed(3)})`);
  await page.click('[data-act=smprev]');
  await page.click('[data-act=smploop]'); expect(await S(() => window.kh.S.project.tracks[1].synth.smpLoop === true), 'bouton Boucle');
  const loop = await smpRender([{ p: 60, s: 0, l: 8, v: 1 }], [[0.52, 0.6]]);
  expect(loop[0].l > 0.05, 'la boucle doit relancer la portion tant que la note est tenue');
  await page.selectOption('[data-role=smpmode]', 'oneshot'); expect(!(await page.$('[data-act=smploop]')), 'pas de boucle en coup unique');
  const one = await smpRender([{ p: 60, s: 0, l: 0.25, v: 1 }], [[0.1, 0.2]]);
  expect(one[0].l > 0.05, 'le coup unique va au bout de sa portion même si la note est courte');
});
test('SM05', 'Sampler', 'Suivre le tempo : le son se resserre quand le morceau va plus vite, sans changer de hauteur', async () => {
  await smp24(); await page.click('[data-act=smpwarp]');
  expect(await S(() => window.kh.S.project.tracks[1].synth.smpWarp === true && window.kh.S.project.tracks[1].synth.smpBpm === 120), 'warp activé à 120 BPM');
  await page.selectOption('[data-role=smpmode]', 'oneshot');
  const end = async bpm => { const r = await smpRender([{ p: 60, s: 0, l: 1, v: 1 }], Array.from({ length: 30 }, (_, i) => [i * 0.1, i * 0.1 + 0.1]), bpm); let last = 0; r.forEach((x, i) => { if (x.l > 0.004) last = i; }); return { last: last * 0.1, f: r[1].f }; };
  const a = await end(120), b = await end(240);
  expect(b.last < a.last * 0.7, `à 240 BPM le son doit durer moins longtemps (${a.last} s → ${b.last} s)`);
  near(b.f, 220, 25, 'la hauteur ne doit pas changer');
  await setSlider('.smpfull', "Tempo d'origine du son", 100); near(await S(() => window.kh.S.project.tracks[1].synth.smpBpm), 100, 0, 'tempo d’origine');
});

test('MG01', 'Modulateurs', 'LFO sur le volume, calé sur le tempo : le son monte et descend une fois par mesure', async () => {
  await S(() => window.kh.showRack(window.kh.S.project.tracks[1].id)); await page.waitForSelector('#fx [data-act=modlfo]');
  await page.click('#fx [data-act=modlfo]');
  const m = await S(() => window.kh.S.project.tracks[1].mods[0]); expect(m && m.kind === 'lfo' && m.target === 'vol' && m.sync, 'LFO : ' + JSON.stringify(m));
  near(await page.$$eval('#fx .modrow', e => e.length), 1, 0, 'LFO affiché');
  await setSlider('#fx .modrow', 'Intensité', 1);
  const w = await tone24('tr.mods = JSON.parse(JSON.stringify(k.S.project.tracks[1].mods));', Array.from({ length: 8 }, (_, i) => [i * 0.25, i * 0.25 + 0.25]), 16);
  const lv = w.map(x => x.l), hi = Math.max(...lv), lo = Math.min(...lv);
  expect(hi > lo * 3, 'le volume ne varie pas : ' + lv.map(x => x.toFixed(3)));
  const gap = Math.abs(lv.indexOf(hi) - lv.indexOf(lo)); expect(gap >= 3 && gap <= 5, `une mesure = un cycle (haut et bas à ${gap} fenêtres d’écart)`);
  // Coupé : plus aucune variation.
  await page.click('#fx .modrow [data-act=modon]');
  const off = await tone24('tr.mods = JSON.parse(JSON.stringify(k.S.project.tracks[1].mods));', [[0.5, 1], [1, 1.5]], 16);
  near(off[0].l / off[1].l, 1, 0.03, 'un modulateur coupé ne doit rien changer');
});
test('MG02', 'Modulateurs', 'LFO sur le panoramique et sur le réglage d’un effet ; libre ou calé sur le tempo', async () => {
  const w = await tone24('const m = k.v24.mods.newMod("lfo", "pan"); m.amt = 1; m.shape = "square"; m.div = 16; tr.mods = [m];', [[0.1, 0.9], [1.1, 1.9]], 16);
  expect(((w[0].l > w[0].r * 3 && w[1].r > w[1].l * 3) || (w[0].r > w[0].l * 3 && w[1].l > w[1].r * 3)), 'le son doit passer d’un côté à l’autre : ' + JSON.stringify(w.map(x => [x.l.toFixed(3), x.r.toFixed(3)])));
  const f = await tone24('const g = k.newInsert("gain"); tr.inserts = [g]; const m = k.v24.mods.newMod("lfo", "ins:" + g.id + ":gain"); m.amt = 1; m.shape = "square"; tr.mods = [m];', [[0.1, 0.9], [1.1, 1.9]], 16);
  expect(Math.abs(20 * Math.log10(f[0].l / f[1].l)) > 6, 'le réglage de l’effet ne bouge pas');
  await page.evaluate(() => { const k = window.kh, tr = k.S.project.tracks[1], g = k.newInsert('gain'); tr.inserts = [g]; tr.mods = [k.v24.mods.newMod('lfo', 'vol')]; k.commit(); k.showRack(tr.id); });
  const opts = await page.$$eval('#fx [data-role=modtarget] option', o => o.map(x => x.value));
  expect(opts.includes('vol') && opts.includes('pan') && opts.includes('filter') && opts.some(v => v.startsWith('ins:')), 'cibles : ' + opts);
  await page.click('#fx [data-act=modsync]'); expect(await page.$('#fx .modrow .sl'), 'réglage de vitesse');
  expect(await S(() => window.kh.S.project.tracks[1].mods[0].sync === false), 'LFO libre');
  await page.selectOption('#fx [data-role=modshape]', 'saw'); expect(await S(() => window.kh.S.project.tracks[1].mods[0].shape === 'saw'), 'forme');
});
test('MG03', 'Modulateurs', 'Enveloppe : repart à chaque note ; supprimer l’effet visé retire le modulateur', async () => {
  const notes = [0, 8].map(s => ({ p: 57, s, l: 6, v: 1 }));
  const w = await tone24('const g = k.newInsert("gain"); tr.inserts = [g]; g.p.gain = -24; const m = k.v24.mods.newMod("env", "ins:" + g.id + ":gain"); m.amt = 0.8; m.a = 0.005; m.d = 0.3; m.s = 0; tr.mods = [m];', [[0.02, 0.12], [0.6, 0.7], [1.02, 1.12], [1.6, 1.7]], 16, notes);
  expect(w[0].l > w[1].l * 2 && w[2].l > w[3].l * 2, 'l’enveloppe doit repartir à chaque note : ' + w.map(x => x.l.toFixed(3)));
  await page.evaluate(() => { const k = window.kh, tr = k.S.project.tracks[1], g = k.newInsert('gain'); tr.inserts = [g]; tr.mods = [k.v24.mods.newMod('env', 'ins:' + g.id + ':gain')]; k.commit(); k.showRack(tr.id); });
  expect(await page.$('#fx .modrow[data-kind=env]'), 'enveloppe affichée');
  await page.click('#fx .fxcard [data-act=fxdel]');
  await sleep(100);
  expect(await S(() => !window.kh.S.project.tracks[1].mods), 'le modulateur de l’effet supprimé doit disparaître');
});
test('MG04', 'Modulateurs', 'La modulation joue aussi en direct : lecture et vue Session sans erreur', async () => {
  await page.evaluate(() => { const k = window.kh, tr = k.S.project.tracks[1], m = k.v24.mods.newMod('lfo', 'filter'); m.amt = 1; tr.mods = [m]; k.commit(); });
  await S(async () => { await window.kh.engine.ctx.resume(); await window.kh.engine.play(); }); await sleep(900);
  expect(await S(() => window.qa.level(200)) > 0.01, 'lecture muette'); await S(() => window.kh.engine.stop());
  await tab('live'); await page.click('.lcell >> nth=1'); await sleep(900); await S(() => window.kh.engine.stop());
  expect(await S(() => window.kh.S.project.tracks[1].mods.length === 1), 'modulateur perdu');
});

test('V24L', 'Racks', 'Trois langues et accès au doigt : rack, pads, sampler et modulateurs', async () => {
  for (const [l, a, b, c] of [['en', 'Chains', 'Modulators', 'Play mode'], ['es', 'Cadenas', 'Moduladores', 'Modo de juego'], ['fr', 'Chaînes', 'Modulateurs', 'Mode de jeu']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await rackOn('parallel');
    const txt = await page.textContent('#fx'); expect(txt.includes(a) && txt.includes(b), `rack (${l})`);
    await page.keyboard.press('Escape'); await smp24();
    expect((await page.textContent('.smpfull')).includes(c), `sampler (${l})`);
  }
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg);
    await pg.evaluate(() => { const k = window.kh, tr = k.S.project.tracks[1]; tr.inserts = [k.v24.racks.RACK_PRESETS.parallel()]; tr.mods = [k.v24.mods.newMod('lfo', 'vol')]; k.commit(); k.showRack(tr.id); });
    await pg.waitForSelector('#fx .rchain'); await pg.waitForTimeout(450);
    const small = await pg.$$eval('#fx .rchain button, #fx .macro button, #fx .modrow button, #fx .mlinkrow button', e => e.filter(b => b.offsetParent && (b.getBoundingClientRect().height < 43.5 || b.getBoundingClientRect().width < 43.5)).map(b => b.textContent));
    expect(!small.length, 'boutons trop petits au doigt : ' + small.slice(0, 5));
  } finally { await ctx2.close(); }
});


// ============ V25 : synthés et bibliothèque ============
/** Rendu d'une piste d'instrument avec le son `id` (réglages modifiés par `src`), notes données ; mesures par fenêtre. */
const syn25 = (id, src, notes, wins) => page.evaluate(async ([id, src, notes, wins]) => {
  const k = window.kh, p = window.qa.only(1, (p, tr) => { p.bpm = 120; tr.rev = 0; tr.dly = 0; tr.synth = k.makeSynth(id); (new Function('sp', 'tr', src))(tr.synth, tr); const c = tr.clips[0]; c.len = 32; c.patLen = 32; c.offset = 0; c.notes = notes; });
  const b = await k.renderOffline(p, false), L = b.getChannelData(0), R = b.getChannelData(1), sr = b.sampleRate;
  return wins.map(([a, z]) => {
    const i0 = Math.floor(a * sr), i1 = Math.min(L.length, Math.floor(z * sr)); let e = 0, hf = 0, zc = 0, bad = 0, er = 0;
    for (let i = i0 + 1; i < i1; i++) { if (!Number.isFinite(L[i])) bad++; e += L[i] * L[i]; er += R[i] * R[i]; hf += (L[i] - L[i - 1]) ** 2; if (L[i - 1] < 0 && L[i] >= 0) zc++; }
    const n = Math.max(1, i1 - i0); return { l: Math.sqrt(e / n), r: Math.sqrt(er / n), hf: Math.sqrt(hf / n) / Math.max(1e-9, Math.sqrt(e / n)), zc: zc / (z - a), bad };
  });
}, [id, src, notes, wins]);
/** Fréquence dominante (en Hz) d'un rendu, par autocorrélation sur une fenêtre. */
const pitch25 = (id, src, midi) => page.evaluate(async ([id, src, midi]) => {
  const k = window.kh, p = window.qa.only(1, (p, tr) => { p.bpm = 120; tr.rev = 0; tr.dly = 0; tr.synth = k.makeSynth(id); (new Function('sp', 'tr', src))(tr.synth, tr); const c = tr.clips[0]; c.len = 16; c.notes = [{ p: midi, s: 0, l: 8, v: 0.9 }]; });
  const b = await k.renderOffline(p, false), d = b.getChannelData(0), sr = b.sampleRate, i0 = Math.floor(0.3 * sr), N = Math.floor(0.2 * sr);
  let best = 0, lag = 0; for (let L = Math.floor(sr / 1000); L < sr / 40; L++) { let s = 0; for (let i = 0; i < N; i++) s += d[i0 + i] * d[i0 + i + L]; if (s > best) { best = s; lag = L; } }
  return sr / lag;
}, [id, src, midi]);
const editor25 = id => page.evaluate(id => { const k = window.kh, t = k.S.project.tracks[1]; t.synth = k.makeSynth(id); k.S.selTrack = t.id; k.S.selClip = t.clips[0].id; k.S.synthOpen = true; k.S.tab = 'editor'; k.commit(); }, id);

test('WV01', 'Synthés (V25)', 'Wavetable : la position change le timbre, le balayage le fait bouger pendant la note, la forme est dessinée', async () => {
  const one = [{ p: 57, s: 0, l: 8, v: 0.9 }];
  const sine = await syn25('wt_morph', 'sp.wtPos = 0; sp.wtEnv = 0; sp.uni = 1; sp.cutoff = 12000; sp.envAmt = 0;', one, [[0.3, 0.9]]);
  const sq = await syn25('wt_morph', 'sp.wtPos = 1; sp.wtEnv = 0; sp.uni = 1; sp.cutoff = 12000; sp.envAmt = 0;', one, [[0.3, 0.9]]);
  expect(sq[0].hf > sine[0].hf * 3, `la position 100 % (carré) doit être plus riche que 0 % (sinus) : ${sine[0].hf.toFixed(3)} → ${sq[0].hf.toFixed(3)}`);
  const sweep = await syn25('wt_morph', 'sp.wtPos = 0; sp.wtEnv = 1; sp.uni = 1; sp.cutoff = 12000; sp.envAmt = 0; sp.d = 1.5;', one, [[0.02, 0.1], [1.6, 1.9]]);
  expect(sweep[0].hf > sweep[1].hf * 2, 'le balayage doit partir brillant et revenir au sinus');
  near(await pitch25('wt_sync', '', 57), 220, 6, 'hauteur juste');
  await editor25('wt_morph'); await page.waitForSelector('[data-role=wtview]');
  await page.selectOption('[data-role=wttable]', 'vocal'); expect(await S(() => window.kh.S.project.tracks[1].synth.wtTable === 'vocal'), 'table choisie');
  await setSlider('.engbox', 'Position', 0.8); near(await S(() => window.kh.S.project.tracks[1].synth.wtPos), 0.8, 0, 'position');
  expect(await page.$eval('[data-role=wtview]', c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n > 300; }), 'forme d’onde non dessinée');
});
test('WV02', 'Synthés (V25)', 'Unisson : plusieurs voix désaccordées, étalées en stéréo ; une seule voix reste au centre', async () => {
  const one = [{ p: 57, s: 0, l: 8, v: 0.9 }];
  const mono = await syn25('wt_morph', 'sp.uni = 1; sp.spread = 0; sp.wtEnv = 0;', one, [[0.3, 1.5]]);
  const wide = await syn25('wt_morph', 'sp.uni = 5; sp.spread = 40; sp.wtEnv = 0;', one, [[0.3, 1.5]]);
  near(mono[0].l / mono[0].r, 1, 0.02, 'une voix : centrée');
  const lr = await page.evaluate(async () => { const k = window.kh, p = window.qa.only(1, (p, tr) => { tr.rev = 0; tr.dly = 0; tr.synth = { ...k.makeSynth('wt_morph'), uni: 5, spread: 40, wtEnv: 0 }; const c = tr.clips[0]; c.len = 16; c.notes = [{ p: 57, s: 0, l: 8, v: 0.9 }]; }); const b = await k.renderOffline(p, false), L = b.getChannelData(0), R = b.getChannelData(1); let d = 0, s = 0; for (let i = 20000; i < 60000; i++) { d += (L[i] - R[i]) ** 2; s += (L[i] + R[i]) ** 2; } return Math.sqrt(d / s); });
  expect(lr > 0.1, 'l’unisson doit élargir la stéréo (' + lr.toFixed(3) + ')');
  expect(wide[0].bad === 0 && wide[0].l > 0.01, 'unisson muet ou invalide');
});
test('GN01', 'Synthés (V25)', 'Granulaire : la note joue un nuage de grains à la bonne hauteur ; la densité et la taille se règlent', async () => {
  near(await pitch25('gr_voice', 'sp.grJit = 0; sp.grSpray = 0;', 57), 220, 8, 'hauteur des grains');
  const r = await syn25('gr_cloud', '', [{ p: 60, s: 0, l: 8, v: 0.9 }], [[0.8, 1.8], [4.5, 5]]);
  expect(r[0].l > 0.01 && r[0].bad === 0, 'nuage muet'); expect(r[1].l < r[0].l * 0.2, 'le nuage doit s’arrêter après la note et sa relâche');
  await editor25('gr_cloud'); await page.waitForSelector('[data-role=grsrc]');
  await page.selectOption('[data-role=grsrc]', 'glass'); expect(await S(() => window.kh.S.project.tracks[1].synth.grSrc === 'glass'), 'source des grains');
  await setSlider('.engbox', 'Densité', 80); near(await S(() => window.kh.S.project.tracks[1].synth.grDens), 80, 0, 'densité');
  await setSlider('.engbox', 'Taille des grains', 40); near(await S(() => window.kh.S.project.tracks[1].synth.grSize), 40, 0, 'taille');
  // Jeu en direct : une note tenue continue de produire des grains, puis s'arrête au relâchement.
  // Les réglages ci-dessus font écouter le son : on attend le silence avant de jouer.
  await S(() => window.kh.engine.ctx.resume());
  await until(async () => await S(() => window.qa.level(150)) < 0.005, 'les préécoutes des réglages ne s’arrêtent pas', 8000);
  await page.evaluate(() => window.kh.noteOn(60)); await sleep(900);
  const held = await S(() => window.qa.level(300)); await page.evaluate(() => window.kh.noteOff(60)); 
  // Le vumètre redescend à chaque lecture : levelAt le vide avant de mesurer.
  const after = await levelAt(2600, 300);
  expect(held > 0.01 && after < held * 0.2, `note tenue : ${held.toFixed(3)} puis ${after.toFixed(3)} après relâchement`);
});
test('GN02', 'Synthés (V25)', 'Granulaire sur son propre son : charger un fichier le découpe en grains', async () => {
  await editor25('gr_cloud'); await page.waitForSelector('[data-act=grload]');
  await pick('[data-act=grload]', TONE); await until(() => S(() => window.kh.S.project.tracks[1].synth.grSrc === 'sample' && !!window.kh.S.project.tracks[1].synth.bufferId), 'son non chargé');
  expect((await page.textContent('.engbox')).includes('qa-tone'), 'nom du son affiché');
  const r = await page.evaluate(async () => { const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)); p.tracks = [p.tracks[1]]; const t = p.tracks[0]; t.rev = 0; t.dly = 0; t.clips = [t.clips[0]]; t.clips[0].notes = [{ p: 69, s: 0, l: 8, v: 0.9 }]; return (await window.qa.wins(p, [[0.5, 1.5]]))[0]; });
  expect(r.l > 0.005, 'grains du son chargé muets');
});
test('PM01', 'Synthés (V25)', 'Modélisation physique : la matière change les harmoniques, la résonance la durée, le maillet la brillance', async () => {
  const n = [{ p: 60, s: 0, l: 1, v: 0.9 }];
  const short = await syn25('ph_marimba', 'sp.phDecay = 0.3; sp.r = 3;', n, [[0.02, 0.1], [0.8, 1.2]]);
  const long = await syn25('ph_marimba', 'sp.phDecay = 4; sp.r = 3;', n, [[0.02, 0.1], [0.8, 1.2]]);
  expect(long[1].l > short[1].l * 3, `la résonance doit allonger le son (${short[1].l.toFixed(4)} → ${long[1].l.toFixed(4)})`);
  const soft = await syn25('ph_bar', 'sp.phHard = 0.05; sp.phNoise = 0;', n, [[0.02, 0.3]]), hard = await syn25('ph_bar', 'sp.phHard = 1; sp.phNoise = 0;', n, [[0.02, 0.3]]);
  expect(hard[0].hf > soft[0].hf * 1.5, 'un maillet dur doit être plus brillant');
  near(await pitch25('ph_string', 'sp.phNoise = 0;', 57), 220, 8, 'la corde frappée joue la bonne note');
  await editor25('ph_marimba'); await page.selectOption('[data-role=phmat]', 'glass'); expect(await S(() => window.kh.S.project.tracks[1].synth.phMat === 'glass'), 'matière');
  for (const m of ['wood', 'metal', 'glass', 'bell', 'skin', 'string']) { const r = await syn25('ph_marimba', `sp.phMat = '${m}';`, n, [[0, 1]]); expect(r[0].bad === 0 && r[0].l > 0.003, 'matière muette : ' + m); }
});
test('OG01', 'Synthés (V25)', 'Orgue à tirettes : chaque tirette ajoute son harmonique, percussion, cabine tournante', async () => {
  const n = [{ p: 57, s: 0, l: 8, v: 0.9 }];
  const eight = await syn25('org_soft', "sp.dbar = [0, 0, 8, 0, 0, 0, 0, 0, 0]; sp.orgLes = 0; sp.orgClick = 0; sp.orgPerc = 0;", n, [[0.3, 1.3]]);
  const full = await syn25('org_soft', "sp.dbar = [0, 0, 8, 8, 8, 8, 8, 8, 8]; sp.orgLes = 0; sp.orgClick = 0; sp.orgPerc = 0;", n, [[0.3, 1.3]]);
  expect(full[0].hf > eight[0].hf * 2, 'les tirettes aiguës doivent enrichir le son');
  near(eight[0].zc, 220, 8, 'la tirette 8\' joue la note');
  const sub = await syn25('org_soft', "sp.dbar = [8, 0, 0, 0, 0, 0, 0, 0, 0]; sp.orgLes = 0; sp.orgClick = 0;", n, [[0.3, 1.3]]); near(sub[0].zc, 110, 5, 'la tirette 16\' sonne une octave plus bas');
  const perc = await syn25('org_soft', "sp.dbar = [0, 0, 8, 0, 0, 0, 0, 0, 0]; sp.orgLes = 0; sp.orgClick = 0; sp.orgPerc = 3;", n, [[0.005, 0.06], [0.8, 1]]);
  expect(perc[0].hf > perc[1].hf * 1.5, 'la percussion doit ajouter une attaque');
  await editor25('org_jazz'); await page.waitForSelector('[data-role=drawbars]');
  near(await page.$$eval('[data-role=drawbars] input', e => e.length), 9, 0, 'neuf tirettes');
  await page.$eval('[data-role=drawbars] [data-bar="8"]', el => { el.value = '6'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
  near(await S(() => window.kh.S.project.tracks[1].synth.dbar[8]), 6, 0, 'tirette 1\'');
  await page.click('[data-role=orgles] [data-v="2"]'); near(await S(() => window.kh.S.project.tracks[1].synth.orgLes), 2, 0, 'cabine rapide');
  await page.click('[data-role=orgperc] [data-v="0"]'); near(await S(() => window.kh.S.project.tracks[1].synth.orgPerc), 0, 0, 'percussion coupée');
  // Au clavier : comme sur un vrai orgue, on tire la tirette vers le bas pour monter son volume (flèche bas).
  await page.focus('[data-role=drawbars] [data-bar="3"]'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  near(await S(() => window.kh.S.project.tracks[1].synth.dbar[3]), 2, 0, 'tirette au clavier');
});
test('PL01', 'Synthés (V25)', 'Piano à lames : jouer fort fait grogner le son, la cloche marque l’attaque, le tremolo fait varier le volume', async () => {
  const soft = await syn25('ep_tine', 'sp.epBark = 0.9;', [{ p: 57, s: 0, l: 4, v: 0.25 }], [[0.02, 0.2]]);
  const loud = await syn25('ep_tine', 'sp.epBark = 0.9;', [{ p: 57, s: 0, l: 4, v: 1 }], [[0.02, 0.2]]);
  expect(loud[0].hf > soft[0].hf * 1.3, 'une note forte doit être plus brillante qu’une note douce');
  near(await pitch25('ep_tine', 'sp.epBell = 0;', 57), 220, 6, 'hauteur juste');
  const tr = await syn25('ep_trem', 'sp.epTrem = 1; sp.d = 8; sp.s = 1;', [{ p: 57, s: 0, l: 16, v: 0.8 }], Array.from({ length: 10 }, (_, i) => [0.5 + i * 0.05, 0.55 + i * 0.05]));
  const lv = tr.map(x => x.l); expect(Math.max(...lv) > Math.min(...lv) * 1.8, 'le tremolo doit faire varier le volume : ' + lv.map(x => x.toFixed(3)));
  await editor25('ep_tine'); await setSlider('.engbox', 'Grognement', 0.7); near(await S(() => window.kh.S.project.tracks[1].synth.epBark), 0.7, 0, 'curseur grognement');
});
test('MV01', 'Synthés (V25)', 'Modulateur sur la coupure de l’instrument : le timbre s’ouvre et se ferme en rythme', async () => {
  await page.evaluate(() => { const k = window.kh, tr = k.S.project.tracks[1]; tr.synth = k.makeSynth('bass'); tr.mods = [k.v24.mods.newMod('lfo', 'filter')]; k.commit(); k.showRack(tr.id); });
  const opts = await page.$$eval('#fx [data-role=modtarget] option', o => o.map(x => x.value)); expect(opts.includes('syn:cut') && opts.includes('syn:pitch'), 'cibles de l’instrument : ' + opts);
  await page.selectOption('#fx [data-role=modtarget]', 'syn:cut'); await page.keyboard.press('Escape');
  const w = await syn25('lead', 'sp.cutoff = 800; sp.reso = 1; sp.envAmt = 0; tr.mods = [{ id: "m", kind: "lfo", target: "syn:cut", amt: 1, shape: "square", sync: true, div: 16, on: true }];', [{ p: 45, s: 0, l: 16, v: 0.9 }], [[0.1, 0.9], [1.1, 1.9]]);
  const ratio = Math.max(w[0].hf, w[1].hf) / Math.min(w[0].hf, w[1].hf);
  expect(ratio > 1.5, `la coupure doit changer avec le LFO (brillance ×${ratio.toFixed(2)})`);
  const vib = await page.evaluate(async () => { const k = window.kh, p = window.qa.only(1, (p, tr) => { p.bpm = 120; tr.rev = 0; tr.dly = 0; tr.synth = { ...k.makeSynth('flute'), engine: 'sub', wave: 'sine', mix2: 0, cutoff: 12000, envAmt: 0, a: 0.005, s: 1 }; tr.mods = [{ id: 'v', kind: 'lfo', target: 'syn:pitch', amt: 1, shape: 'square', sync: true, div: 16, on: true }]; const c = tr.clips[0]; c.len = 16; c.notes = [{ p: 57, s: 0, l: 16, v: 0.9 }]; }); const b = await k.renderOffline(p, false), d = b.getChannelData(0), sr = b.sampleRate; const zc = (a, z) => { let n = 0; for (let i = Math.floor(a * sr) + 1; i < z * sr; i++) if (d[i - 1] < 0 && d[i] >= 0) n++; return n / (z - a); }; return [zc(0.2, 0.9), zc(1.2, 1.9)]; });
  near(Math.max(...vib) / Math.min(...vib), 4, 0.25, 'la hauteur doit sauter de deux octaves (± 1 octave)');
});
test('BL01', 'Boucles', 'Bibliothèque : chercher par sorte, genre et ambiance ; écouter au tempo du morceau sans toucher au projet', async () => {
  const before = JSON.stringify(await proj());
  await page.click('#bLoops'); await page.waitForSelector('#loops[open]');
  const all = await page.$$eval('#loops [data-loop]', e => e.length); expect(all >= 24, 'boucles affichées : ' + all);
  await page.click('#loops [data-tag=trap]'); const trap = await page.$$eval('#loops li[data-loop]', e => e.map(x => x.dataset.loop)); expect(trap.length >= 2 && trap.includes('dr_trap') && trap.includes('bs_808'), 'genre trap : ' + trap);
  await page.click('#loops [data-tag=trap]'); await page.selectOption('#loops [data-role=loop-kind]', 'bass');
  expect(await page.$$eval('#loops li[data-loop]', e => e.every(x => x.dataset.loop.startsWith('bs_'))), 'sorte Basse');
  await page.selectOption('#loops [data-role=loop-kind]', ''); await page.fill('#loops [data-role=loop-search]', 'reveur');
  expect(await page.$$eval('#loops li[data-loop]', e => e.length) >= 2, 'recherche par ambiance sans accents');
  await page.fill('#loops [data-role=loop-search]', 'zzz'); expect(await page.$('#loops .sound-empty'), 'état vide');
  await page.fill('#loops [data-role=loop-search]', 'house');
  await page.click('#loops li[data-loop="dr_house"] [data-act=loop-preview]');
  await until(() => page.$eval('#loops .sound-status', e => e.textContent.includes('Beat house')), 'préécoute non lancée');
  expect(await S(() => window.qa.level(300)) > 0.02, 'préécoute muette');
  expect(JSON.stringify(await proj()) === before && await S(() => !window.kh.engine.playing), 'la préécoute a changé le projet ou lancé la lecture');
  await page.click('#loops [data-act=loop-stop]'); expect(await levelAt(250, 200) < 0.005, 'préécoute non arrêtée');
  await page.keyboard.press('Escape'); await page.waitForSelector('#loops', { state: 'detached' });
  expect(await page.evaluate(() => document.activeElement && document.activeElement.id === 'bLoops'), 'le focus revient au bouton Boucles');
});
test('BL02', 'Boucles', 'Ajouter une boucle : nouvelle piste à la mesure de la tête de lecture, transposée dans la tonalité, modifiable et annulable', async () => {
  await page.evaluate(() => { const k = window.kh; k.S.project.key = 2; k.S.project.scale = 'minor'; k.engine.pos = 37; k.commit(); });
  const n0 = await S(() => window.kh.S.project.tracks.length);
  await page.click('#bLoops'); await page.click('#loops li[data-loop="bs_house"] [data-act=loop-add]');
  await page.waitForSelector('#loops', { state: 'detached' });
  const r = await S(() => { const p = window.kh.S.project, t = p.tracks[p.tracks.length - 1]; return { n: p.tracks.length, name: t.name, preset: t.synth && t.synth.preset, start: t.clips[0].start, len: t.clips[0].len, first: t.clips[0].notes[0].p, sel: window.kh.S.selTrack === t.id }; });
  expect(r.n === n0 + 1 && r.name === 'Basse house' && r.preset === 'bass' && r.sel, 'piste : ' + JSON.stringify(r));
  near(r.start, 32, 0, 'posée à la mesure de la tête de lecture'); near(r.len, 32, 0, 'deux mesures');
  near(r.first, 48 + 9 - 12 + 5, 0, 'la mineur → ré mineur (+5)');
  // Une batterie arrive sur une piste de batterie avec son kit ; Annuler la retire.
  await page.click('#bLoops'); await page.click('#loops [data-act=loop-key]'); await page.click('#loops li[data-loop="dr_trap"] [data-act=loop-add]');
  const d = await S(() => { const p = window.kh.S.project, t = p.tracks[p.tracks.length - 1]; return [t.type, t.kit, t.clips[0].drums[3].filter(Boolean).length]; });
  expect(d[0] === 'drums' && d[1] === 'tight' && d[2] > 10, 'batterie : ' + d);
  await page.keyboard.press('Control+z'); near(await S(() => window.kh.S.project.tracks.length), n0 + 1, 0, 'Annuler retire la boucle');
  const st = await page.evaluate(async () => { const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)); return window.qa.stats(p); }); expect(st.bad === 0, 'rendu invalide');
});
test('BL03', 'Boucles', 'Chaque boucle sonne : rendu non muet et sans valeur invalide', async () => {
  const r = await page.evaluate(async () => { const k = window.kh, out = []; for (const l of k.v25.loops.LOOPS) { const p = k.demoProject(); p.tracks = [k.v25.loops.loopTrack(l, 1, 0, 0)]; p.tracks[0].rev = 0; p.tracks[0].dly = 0; const st = await window.qa.stats(p); if (st.bad || st.peak < 0.01) out.push(l.id + ':' + st.peak.toFixed(3)); } return out; });
  expect(!r.length, 'boucles muettes ou invalides : ' + r);
});
test('SX01', 'Navigateur de sons', 'Tags de caractère : filtrer par plusieurs tags, chercher par tag, sons semblables', async () => {
  await soundsOpen();
  await page.click('#sounds [data-tag=low]'); const low = await page.$$eval('#sounds [data-sound]', e => e.map(x => x.dataset.sound));
  expect(low.length >= 4 && low.includes('sub808') && !low.includes('bell'), 'tag grave : ' + low);
  await page.click('#sounds [data-tag=acoustic]'); const both = await page.$$eval('#sounds [data-sound]', e => e.map(x => x.dataset.sound));
  expect(both.length < low.length && both.every(x => low.includes(x)), 'deux tags à la fois');
  await page.click('#sounds [data-tag=low]'); await page.click('#sounds [data-tag=acoustic]');
  await page.fill('[data-role=sound-search]', 'percussif'); expect(await page.$(soundRow('ph_marimba')), 'recherche par tag');
  await page.fill('[data-role=sound-search]', '');
  await page.click(soundRow('ph_marimba') + ' [data-act=sound-similar]');
  expect((await page.textContent('#sounds .sound-like')).includes('Marimba (bois)'), 'bandeau « semblables à »');
  const near12 = await page.$$eval('#sounds [data-sound]', e => e.map(x => x.dataset.sound)); expect(near12.length === 12 && !near12.includes('ph_marimba'), 'sons semblables : ' + near12);
  expect(await page.$eval('#sounds .sound-tags', e => e.hidden), 'les tags se masquent en mode « semblables »');
  expect((await page.textContent('#sounds [data-sound] small')).includes('ressemblance'), 'ressemblance affichée');
  await page.click('#sounds [data-act=sound-unlike]'); expect(await page.$$eval('#sounds [data-sound]', e => e.length) === 121, 'retour à tous les sons');
  await page.click(soundRow('org_jazz') + ' [data-act=sound-use]'); expect(await S(() => window.kh.S.project.tracks[1].synth.preset === 'org_jazz'), 'choisir un son de la V25');
});
test('V25L', 'Synthés (V25)', 'Trois langues et accès au doigt : réglages des synthés, boucles et tags', async () => {
  for (const [l, a, b, c] of [['en', 'Drawbars', 'Loop library', 'bright'], ['es', 'Tiradores', 'Biblioteca de loops', 'brillante'], ['fr', 'Tirettes', 'Bibliothèque de boucles', 'brillant']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await editor25('org_jazz');
    expect((await page.$eval('[data-role=drawbars]', e => e.getAttribute('aria-label'))) === a, `tirettes (${l})`);
    await page.click('#bLoops'); expect((await page.textContent('#loops h2')) === b, `boucles (${l})`); expect(!/loop\.|loopk\.|genre\.|mood\.|loops\./.test(await page.innerText('#loops')), `texte manquant (${l})`); await page.keyboard.press('Escape');
    await soundsOpen(); expect((await page.innerText('#sounds .sound-tags')).includes(c), `tags (${l})`); expect(!/tag\./.test(await page.innerText('#sounds')), `tag manquant (${l})`); await closeSounds();
    for (const id of ['wt_morph', 'gr_cloud', 'ph_bell', 'ep_tine']) { await editor25(id); expect(!/syn\.|wt\.|gr\.|ph\.|org\./.test(await page.innerText('.engbox')), `réglages ${id} (${l})`); }
  }
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg);
    await pg.evaluate(() => { const k = window.kh, t = k.S.project.tracks[1]; t.synth = k.makeSynth('org_jazz'); k.S.selTrack = t.id; k.S.selClip = t.clips[0].id; k.S.synthOpen = true; k.S.tab = 'editor'; k.commit(); });
    await pg.waitForSelector('[data-role=drawbars]');
    const small = await pg.$$eval('.engbox button, .engbox select, [data-role=drawbars] input', e => e.filter(b => b.offsetParent && (b.getBoundingClientRect().height < 43.5 || b.getBoundingClientRect().width < 43.5)).map(b => b.outerHTML.slice(0, 60)));
    expect(!small.length, 'commandes trop petites au doigt : ' + small.slice(0, 3));
    await pg.evaluate(() => document.getElementById('bLoops').click()); await pg.waitForSelector('#loops[open]'); await pg.waitForTimeout(450);
    const tiny = await pg.$$eval('#loops button, #loops select, #loops input', e => e.filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.5).map(b => b.textContent.slice(0, 20)));
    expect(!tiny.length, 'boucles : commandes trop petites : ' + tiny.slice(0, 3));
  } finally { await ctx2.close(); }
});

// ============ Accompagnement (V26) ============
const bandOpen = async () => { await clickIn('#bBand'); await page.waitForSelector('#band[open]'); };
const chordsOf = () => S(() => (window.kh.S.project.chords || []).map(c => c.s + ':' + window.kh.v26.chordLabel(c)));
