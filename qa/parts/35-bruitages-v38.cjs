// Partie 36/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('NZ02', 'Bruitages (V38)', 'Les 9 bruitages sonnent proprement et à l’identique d’un rendu à l’autre ; la bande suit la note jouée', async () => {
  const r = await S(async () => {
    const k = window.kh, ids = Object.keys(k.PRESETS).filter(x => k.PRESETS[x].cat === 'noise'), out = { ids, st: {} };
    for (const id of ids) {
      const mk = () => window.qa.only(1, (p, t) => { t.rev = 0; t.synth = k.makeSynth(id); const c = t.clips[0]; c.len = 64; c.patLen = 64; c.notes = [48, 60, 72].map((n, i) => ({ p: n, s: i * 20, l: 16, v: 0.9 })); });
      const a = await k.renderOffline(mk(), false), b = await k.renderOffline(mk(), false); let diff = 0; const x = a.getChannelData(0), y = b.getChannelData(0); for (let i = 0; i < x.length; i++) diff = Math.max(diff, Math.abs(x[i] - y[i]));
      out.st[id] = { ...(await window.qa.stats(mk())), diff };
    }
    return out;
  });
  expect(r.ids.join() === 'nz_breath,nz_wind,nz_whoosh,nz_rain,nz_surf,nz_fire,nz_step,nz_riser,nz_hit', 'bruitages : ' + r.ids);
  for (const [id, s] of Object.entries(r.st)) { expect(s.bad === 0 && s.peak > 0.15 && s.peak <= 0.97, `${id} : ${JSON.stringify(s)}`); expect(s.diff < 1e-3, `${id} : deux rendus diffèrent à plus de −60 dB, seuil d’AD07 et XP06 (${s.diff})`); }
  const one = n => [{ p: n, s: 0, l: 8, v: 0.9 }], src = tr => `sp.nzColor = 'white'; sp.nzTrack = ${tr}; sp.nzWidth = 0.05; sp.nzSweep = 0; sp.cutoff = 18000; sp.envAmt = 0; sp.a = 0.005; sp.s = 1;`;
  const lo = await syn25('nz_wind', src(1), one(48), [[0.3, 1.5]]), hi = await syn25('nz_wind', src(1), one(84), [[0.3, 1.5]]);
  expect(hi[0].zc > lo[0].zc * 3, `bande sur la note : ${lo[0].zc.toFixed(0)} → ${hi[0].zc.toFixed(0)} passages par zéro par seconde (3 octaves plus haut)`);
  const lo0 = await syn25('nz_wind', src(0), one(48), [[0.3, 1.5]]), hi0 = await syn25('nz_wind', src(0), one(84), [[0.3, 1.5]]);
  near(hi0[0].zc / lo0[0].zc, 1, 0.25, 'sans bande, la note ne change pas le bruit');
});
test('NZ03', 'Bruitages (V38)', 'Balayage à l’attaque : la bande part de haut (élan d’arme) ou de bas, puis glisse vers la note dans le temps réglé', async () => {
  const one = [{ p: 60, s: 0, l: 16, v: 0.9 }], src = sw => `sp.nzColor = 'white'; sp.nzTrack = 1; sp.nzWidth = 0.05; sp.nzSweep = ${sw}; sp.nzSweepT = 1; sp.cutoff = 18000; sp.envAmt = 0; sp.a = 0.005; sp.s = 1;`;
  const up = await syn25('nz_whoosh', src(36), one, [[0.03, 0.12], [1.4, 1.9]]);
  expect(up[0].zc > up[1].zc * 3, `départ 3 octaves au-dessus : ${up[0].zc.toFixed(0)} puis ${up[1].zc.toFixed(0)}`);
  const dn = await syn25('nz_whoosh', src(-24), one, [[0.03, 0.12], [1.4, 1.9]]);
  expect(dn[0].zc < dn[1].zc / 2, `départ 2 octaves en dessous : ${dn[0].zc.toFixed(0)} puis ${dn[1].zc.toFixed(0)}`);
});
test('NZ04', 'Bruitages (V38)', 'Éditeur du bruit : couleur au doigt et au clavier, curseurs bande, largeur et balayage ; bruitages rangés et nommés dans les trois langues', async () => {
  await editor25('nz_wind'); await page.waitForSelector('[data-role=nzcolor]');
  await page.click('[data-role=nzcolor] [data-v=brown]'); expect(await S(() => window.kh.S.project.tracks[1].synth.nzColor) === 'brown', 'couleur au clic');
  expect(await page.getAttribute('[data-role=nzcolor] [data-v=brown]', 'aria-pressed') === 'true', 'bouton enfoncé annoncé');
  await page.focus('[data-role=nzcolor] [data-v=pink]'); await page.keyboard.press('Enter'); expect(await S(() => window.kh.S.project.tracks[1].synth.nzColor) === 'pink', 'couleur au clavier');
  await setSlider('.engbox', 'Bande sur la note', 0.3); near(await S(() => window.kh.S.project.tracks[1].synth.nzTrack), 0.3, 0, 'bande');
  await setSlider('.engbox', 'Balayage à l\'attaque', 12); near(await S(() => window.kh.S.project.tracks[1].synth.nzSweep), 12, 0, 'balayage');
  await setSlider('.engbox', 'Niveau du bruit', 6); near(await S(() => window.kh.S.project.tracks[1].synth.nzGain), 6, 0, 'niveau du bruit');
  const h = await page.$eval('[data-role=nzcolor] [data-v=white]', e => e.getBoundingClientRect().height); expect(h >= 24, 'bouton de couleur trop petit : ' + h);
  for (const [l, cat] of [['fr', 'Bruitages'], ['en', 'Sound effects'], ['es', 'Efectos de sonido']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await editor25('nz_wind');
    const g = await page.$$eval('[data-role=preset] optgroup', (gs, cat) => { const x = gs.find(g => g.label === cat); return x ? [...x.querySelectorAll('option')].map(o => o.textContent) : null; }, cat);
    expect(g && g.length === 9 && g.every(t => !t.startsWith('ins.')), `${l} : bruitages ${JSON.stringify(g)}`);
  }
  await page.evaluate(() => window.kh.setLang('fr'));
});

// ---- Instruments africains et saxophone ténor (VCSL, domaine public) ----
const AFRO = [['r_abalafon', 'abalafon', [61, 63, 65, 70, 72, 77, 84, 89]], ['r_akalimba', 'akalimba', [59, 63, 66, 68, 71, 73, 78, 81, 85]],
  ['r_ambira', 'ambira', [48, 51, 56, 61, 64, 66, 71, 76, 80, 85]], ['r_osaxtenor', 'osaxtenor', [46, 52, 55, 60, 67, 72, 79, 84]]];
test('AF01', 'Instruments africains (V38)', 'Balafon, kalimba, mbira et saxophone ténor sont dans le menu Son, rangés et nommés dans les trois langues ; crédits et licence', async () => {
  for (const [l, fam, wind] of [['fr', 'Instruments africains enregistrés', 'Bois enregistrés'], ['en', 'Sampled African instruments', null], ['es', 'Instrumentos africanos muestreados', null]]) {
    await page.evaluate(l => window.kh.setLang(l), l); await page.click(await headSel(1));
    const opts = await page.$$eval('[data-role=preset] option', (os, ids) => ids.map(id => { const o = os.find(o => o.value === id); return o && { text: o.textContent, group: o.parentElement.label }; }), AFRO.map(a => a[0]));
    expect(opts.every(o => o && !o.text.startsWith('ins.')), `${l} : ${JSON.stringify(opts)}`);
    expect(opts.slice(0, 3).every(o => o.group === fam), `${l} : famille ${JSON.stringify(opts.map(o => o.group))}`);
    if (wind) expect(opts[3].group === wind && /ténor/.test(opts[3].text), 'saxophone ténor : ' + JSON.stringify(opts[3]));
  }
  await page.evaluate(() => window.kh.setLang('fr'));
  await page.click(await headSel(1)); await page.selectOption('[data-role=preset]', 'r_abalafon'); expect(await S(() => window.kh.engine.prepare()), 'balafon chargé');
  expect((await proj()).tracks[1].synth.bank === 'abalafon', 'banque appliquée');
  const fs = require('fs'), P = require('path'), cr = fs.readFileSync(P.join(__dirname, '../public/banks/CREDITS.txt'), 'utf8');
  expect(/Versilian Community Sample Library/.test(cr) && /dfcf4a4918771eee884b96ad4493de82ef84daf6/.test(cr), 'crédits VCSL V38');
  for (const [, b] of AFRO) expect(/CC0/.test(fs.readFileSync(P.join(__dirname, '../public/banks', b, 'SOURCE-LICENSE'), 'utf8')), 'licence ' + b);
});
test('AF02', 'Instruments africains (V38)', 'Chaque instrument couvre tout le clavier à toutes les forces ; le balafon a trois nuances enregistrées ; chaque fichier n’est téléchargé qu’une fois', async () => {
  const r = await page.evaluate(async AFRO => {
    const b = window.kh.banks, out = [];
    for (const [, bank, keys] of AFRO) {
      b.forgetBank(bank); performance.clearResourceTimings(); await b.loadBank(bank);
      const files = new Set(performance.getEntriesByType('resource').map(e => e.name).filter(n => n.includes('/banks/' + bank + '/')).map(n => n.split('/').pop()));
      const unique = new Set(b.EXPRESSIVE[bank].samples.map(s => s.file.split('/').pop()));
      let gaps = 0; for (let m = 24; m <= 100; m++) for (const v of [0.1, 0.5, 0.75, 1]) { const x = b.sampleFor(bank, m, v); if (!x || !Number.isFinite(x.rate) || x.rate <= 0) gaps++; }
      out.push({ bank, gaps, layers: new Set([0.1, 0.6, 0.95].map(v => b.sampleFor(bank, keys[4], v).s.buf)).size, fetched: files.size, unique: unique.size });
    }
    return out;
  }, AFRO);
  expect(r.every(x => !x.gaps && x.fetched === x.unique), JSON.stringify(r)); near(r[0].layers, 3, 0, 'nuances du balafon');
});
test('AF03', 'Instruments africains (V38)', 'Justesse : chaque instrument joue la note demandée à moins de 15 cents (20 pour le saxophone et son vibrato), notes enregistrées et transposées', async () => {
  const off = [];
  for (const [id, , notes] of AFRO) for (const midi of notes) {
    const p = await realProj(id, [{ p: midi, s: 0, l: 8, v: 0.8 }]);
    // Pic du spectre autour de la note (±70 cents, pas de 2 cents), 80 à 600 ms après l'attaque : percussions sans période nette.
    const c = await page.evaluate(async ([p, midi, held]) => {
      const k = window.kh, b = await k.renderOffline(p, false), x = b.getChannelData(0), sr = b.sampleRate, a = Math.floor(sr * (held ? 0.3 : 0.08)), n = Math.floor(sr * (held ? 0.8 : 0.5)), f0 = 440 * 2 ** ((midi - 69) / 12);
      let best = -1, at = 0; for (let ct = -70; ct <= 70; ct += 2) { const w = 2 * Math.PI * f0 * 2 ** (ct / 1200) / sr; let re = 0, im = 0; for (let i = 0; i < n; i++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n); re += x[a + i] * h * Math.cos(w * i); im += x[a + i] * h * Math.sin(w * i); } const e = re * re + im * im; if (e > best) { best = e; at = ct; } }
      return at;
    }, [p, midi, id === 'r_osaxtenor']);
    if (Math.abs(c) > (id === 'r_osaxtenor' ? 20 : 15)) off.push(`${id} ${midi} : ${c} cents`);
  }
  expect(!off.length, 'fausses notes : ' + off.join(' ; '));
});
test('AF04', 'Instruments africains (V38)', 'Jeu : balafon plus fort et plus brillant frappé fort ; kalimba et mbira résonnent puis s’éteignent ; saxophone tenu 10 s sans trou puis arrêté au relâchement', async () => {
  const soft = await syn25('r_abalafon', '', [{ p: 72, s: 0, l: 4, v: 0.25 }], [[0.01, 0.25]]), loud = await syn25('r_abalafon', '', [{ p: 72, s: 0, l: 4, v: 1 }], [[0.01, 0.25]]);
  expect(loud[0].l > soft[0].l * 1.5, `nuances du balafon : ${soft[0].l.toFixed(4)} → ${loud[0].l.toFixed(4)}`); expect(Math.abs(loud[0].hf - soft[0].hf) / soft[0].hf > 0.03, 'frappé fort, le timbre doit changer (autre enregistrement)');
  for (const id of ['r_akalimba', 'r_ambira']) {
    const w = await syn25(id, '', [{ p: 71, s: 0, l: 32, v: 0.9 }], [[0.02, 0.3], [1, 1.3], [3.5, 3.9]]);
    expect(w[1].l > w[0].l * 0.01 && w[2].l < w[1].l && w.every(x => !x.bad), `${id} : ${w.map(x => x.l.toFixed(4))}`);
  }
  // Note de 10 s, plus longue que l'enregistrement (8 s) : la portion tenue boucle.
  const sx = await page.evaluate(p => window.qa.wins(p, [[0.5, 1], [3, 3.5], [6, 6.5], [8.5, 9.5], [11, 12]]), await realProj('r_osaxtenor', [{ p: 60, s: 0, l: 80, v: 0.8 }], 96));
  expect(sx.slice(1, 4).every(x => x.l > sx[0].l * 0.4), 'le saxophone doit tenir la note : ' + sx.map(x => x.l.toFixed(4)));
  expect(sx[4].l < sx[0].l * 0.05, 'le saxophone doit s’arrêter au relâchement (10 s) : ' + sx[4].l.toFixed(4));
});


// ---- V39 : kora modélisée et djembés enregistrés (freesound, CC0) ----
test('AF05', 'Kora et djembé (V39)', 'La kora est dans le menu Son (instruments africains) et le kit « Djembés » dans la liste des kits, nommés dans les trois langues ; seize pads nommés ; crédits et licences', async () => {
  for (const [l, fam, re] of [['fr', 'Instruments africains enregistrés', /Kora/], ['en', 'Sampled African instruments', /Kora/], ['es', 'Instrumentos africanos muestreados', /Kora/]]) {
    await page.evaluate(l => window.kh.setLang(l), l); await page.click(await headSel(1));
    const o = await page.$eval('[data-role=preset] option[value=r_akora]', o => ({ text: o.textContent, group: o.parentElement.label }));
    expect(re.test(o.text) && o.group === fam, `${l} : ${JSON.stringify(o)}`);
    await page.click(await headSel(0));
    const kit = await page.$eval('[data-role=kit] option[value=djembe]', o => o.textContent);
    expect(/[Dd]jemb/.test(kit) && !kit.startsWith('kit.'), `${l} : kit ${kit}`);
    await page.selectOption('[data-role=kit]', 'djembe'); expect(await S(() => window.kh.engine.prepare()), 'djembés chargés');
    await page.click('[data-view=pads]');
    const names = await page.$$eval('.pad-name', es => es.map(e => e.textContent));
    expect(names.length === 16 && names.every(x => x && !x.startsWith('djb.')) && new Set(names).size === 16, `${l} : ${names}`);
  }
  await page.evaluate(() => window.kh.setLang('fr'));
  const fs = require('fs'), P = require('path'), B = P.join(__dirname, '../public/banks'), cr = fs.readFileSync(P.join(B, 'CREDITS.txt'), 'utf8');
  expect(/Djembé V39/.test(cr) && /Kora V39/.test(cr) && /freesound/.test(cr), 'crédits V39');
  expect(/CC0/.test(fs.readFileSync(P.join(B, 'adjembe/SOURCE-LICENSE'), 'utf8')), 'licence du djembé');
  expect((fs.readFileSync(P.join(B, 'adjembe/SOURCE-README.md'), 'utf8').match(/freesound\.org\/people\//g) || []).length === 82, 'les 82 frappes sont listées avec leur adresse');
  expect(/aucun enregistrement/.test(fs.readFileSync(P.join(B, 'akora/SOURCE-LICENSE'), 'utf8')), 'kora : calculée');
});
test('AF06', 'Kora et djembé (V39)', 'Kora : tout le clavier à toutes les forces, trois nuances, deux pincements qui alternent ; justesse à moins de 10 cents sur 12 notes enregistrées et transposées', async () => {
  const r = await page.evaluate(async () => {
    const b = window.kh.banks; await b.loadBank('akora'); let gaps = 0;
    for (let m = 24; m <= 100; m++) for (const v of [0.1, 0.5, 0.8, 1]) { const x = b.sampleFor('akora', m, v); if (!x || !Number.isFinite(x.rate) || x.rate <= 0) gaps++; }
    const layers = new Set([0.2, 0.6, 0.95].map(v => b.sampleFor('akora', 62, v).s.buf)).size;
    const turns = new Set([0, 1].map(t => b.sampleFor('akora', 62, 0.6, t).s.buf)).size;
    return { gaps, layers, turns };
  });
  expect(!r.gaps && r.layers === 3 && r.turns === 2, JSON.stringify(r));
  const off = [];
  for (const midi of [41, 43, 48, 53, 57, 60, 62, 65, 69, 72, 77, 83]) {
    const p = await realProj('r_akora', [{ p: midi, s: 0, l: 8, v: 0.8 }]);
    const c = await page.evaluate(async ([p, midi]) => {
      const b = await window.kh.renderOffline(p, false), x = b.getChannelData(0), sr = b.sampleRate, a = Math.floor(sr * 0.08), n = Math.floor(sr * 0.6), f0 = 440 * 2 ** ((midi - 69) / 12);
      let best = -1, at = 0; for (let ct = -60; ct <= 60; ct += 2) { const w = 2 * Math.PI * f0 * 2 ** (ct / 1200) / sr; let re = 0, im = 0; for (let i = 0; i < n; i++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n); re += x[a + i] * h * Math.cos(w * i); im += x[a + i] * h * Math.sin(w * i); } const e = re * re + im * im; if (e > best) { best = e; at = ct; } }
      return at;
    }, [p, midi]);
    if (Math.abs(c) > 10) off.push(`${midi} : ${c} cents`);
  }
  expect(!off.length, 'kora fausse : ' + off.join(' ; '));
});
test('AF07', 'Kora et djembé (V39)', 'Kora jouée : plus forte et plus brillante pincée fort ; la note résonne puis s’éteint ; les graves résonnent plus longtemps que les aigus ; rien au-delà de 0 dB', async () => {
  const soft = await syn25('r_akora', '', [{ p: 60, s: 0, l: 8, v: 0.25 }], [[0.01, 0.3]]), loud = await syn25('r_akora', '', [{ p: 60, s: 0, l: 8, v: 1 }], [[0.01, 0.3]]);
  expect(loud[0].l > soft[0].l * 1.5 && loud[0].hf > soft[0].hf * 1.03, `nuances : ${soft[0].l.toFixed(4)}/${soft[0].hf.toFixed(3)} → ${loud[0].l.toFixed(4)}/${loud[0].hf.toFixed(3)}`);
  const ring = async midi => { const w = await syn25('r_akora', '', [{ p: midi, s: 0, l: 32, v: 0.8 }], [[0.05, 0.25], [1.2, 1.4]]); expect(w.every(x => !x.bad), 'valeurs invalides'); return w[1].l / w[0].l; };
  const low = await ring(43), high = await ring(79);
  expect(low > 0.05 && low < 1 && high < low, `résonance : grave ${low.toFixed(3)}, aigu ${high.toFixed(3)}`);
  const st = await page.evaluate(p => window.qa.stats(p), await realProj('r_akora', [{ p: 48, s: 0, l: 4, v: 1 }, { p: 55, s: 0, l: 4, v: 1 }, { p: 60, s: 0, l: 4, v: 1 }, { p: 64, s: 0, l: 4, v: 1 }]));
  expect(!st.bad && st.peak < 1 && st.rms > 0.005, 'accord de kora : ' + JSON.stringify(st));
});
test('AF08', 'Kora et djembé (V39)', 'Djembés : les seize pads sonnent à toutes les forces ; la basse est plus grave que le claqué ; les frappes répétées alternent leurs variantes ; pas de pompage de la grosse caisse', async () => {
  const r = await S(async () => {
    const k = window.kh; await k.banks.loadBank('adjembe'); const bad = [], cen = {};
    for (let row = 0; row < 16; row++) {
      for (const v of [0.1, 0.5, 1]) if (!k.banks.expressiveSample('adjembe', row, v)) bad.push('pad ' + row + ' force ' + v);
      const p = window.qa.only(0, (p, tr) => { tr.kit = 'djembe'; tr.rev = 0; tr.dly = 0; const c = tr.clips[0]; c.len = 16; c.drums = c.drums.map((r, i) => r.map((_, s) => i === row && s === 0 ? 1 : 0)); });
      const x = await window.qa.stats(p); if (x.bad || x.rms < 0.0005 || x.peak > 0.97) bad.push({ row, ...x });
      if (row === 0 || row === 2) { const b = await k.renderOffline(p, false), d = b.getChannelData(0); let e = 0, hf = 0; for (let i = 1; i < Math.min(d.length, 9000); i++) { e += d[i] * d[i]; hf += (d[i] - d[i - 1]) ** 2; } cen[row] = Math.sqrt(hf / e); }
    }
    const t0 = k.banks.expressiveSample('adjembe', 4, 0.9, 0).s.buf, t1 = k.banks.expressiveSample('adjembe', 4, 0.9, 1).s.buf;
    return { bad, cen, alt: t0 !== t1 };
  });
  expect(!r.bad.length && r.alt, JSON.stringify(r));
  expect(r.cen[0] < r.cen[2], `basse (${r.cen[0].toFixed(3)}) plus sombre que le claqué (${r.cen[2].toFixed(3)})`);
  const kick = await page.evaluate(() => { const m = window.kh.v39.handKit; return m ? [m('djembe'), m('studio')] : null; });
  expect(kick && kick[0] === true && kick[1] === false, 'kit à la main : ' + JSON.stringify(kick));
});

// ============ V39 : articulations au choix sur une même piste ============
test('AT01', 'Articulations (V39)', 'Piano roll d’une piste de cordes : la liste « Articulation » change les notes choisies (lettre sur la note), puis les prochaines notes ; absente sur un piano ; nommée dans les trois langues', async () => {
  await page.evaluate(() => { const k = window.kh, tr = k.S.project.tracks[1]; tr.synth = k.makeSynth('r_ostrings'); tr.art = undefined; k.commit(); });
  await page.click(await clipSel(1, 0));
  const opts = await page.$$eval('[data-role=art] option', os => os.map(o => o.textContent));
  expect(opts.length === 4 && /Tenu/.test(opts[0]) && /Staccato/.test(opts[1]) && /Pizzicato/.test(opts[2]) && /Trémolo/.test(opts[3]), 'articulations des cordes : ' + opts);
  expect(/0/.test(opts[2]), 'chaque articulation rappelle sa touche d’interrupteur : ' + opts[2]);
  await page.keyboard.press('Control+a');
  const n = (await notesOf()).length; expect(n > 0, 'notes dans le clip');
  await page.selectOption('[data-role=art]', '2');
  let ns = await notesOf(); expect(ns.every(x => x.art === 2), 'toutes les notes choisies passent en pizzicato');
  expect(await page.$$eval('.note.art[data-art=P]', e => e.length) === n, 'la lettre P marque chaque note en pizzicato');
  expect((await proj()).tracks[1].art === 2, 'la piste garde le pizzicato pour les prochaines notes');
  await page.keyboard.press('Escape');
  await page.selectOption('[data-role=art]', '0');
  ns = await notesOf(); expect(ns.every(x => x.art === 2) && !(await proj()).tracks[1].art, 'sans sélection, seule la piste change');
  await page.keyboard.press('Control+a'); await page.selectOption('[data-role=art]', '0');
  ns = await notesOf(); expect(ns.every(x => !x.art) && !(await page.$$('.note.art')).length, 'retour au son tenu, plus de lettre');
  for (const [l, label, pz] of [['en', 'Articulation', 'Pizzicato'], ['es', 'Articulación', 'Pizzicato']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    const lab = await page.$eval('[data-role=art]', s => s.getAttribute('aria-label')), o = await page.$$eval('[data-role=art] option', os => os.map(o => o.textContent));
    expect(lab === label && o.every(x => !x.startsWith('art.')) && o[2].includes(pz), `${l} : ${lab} ${o}`);
  }
  await page.evaluate(() => window.kh.setLang('fr'));
  await page.evaluate(() => { const k = window.kh; k.S.project.tracks[1].synth = k.makeSynth('r_piano'); k.commit(); });
  expect(!(await page.$('[data-role=art]')), 'pas d’articulations sur un piano');
});
test('AT02', 'Articulations (V39)', 'Au clavier, do 0 à ré♯ 0 changent l’articulation des cordes sans jouer ni écrire de note ; les notes jouées ensuite la gardent (capture) ; un piano joue ces touches normalement', async () => {
  const r = await page.evaluate(async () => {
    const k = window.kh, tr = k.S.project.tracks[1]; tr.synth = k.makeSynth('r_ostrings'); tr.art = undefined; k.S.selTrack = tr.id; k.commit();
    const before = JSON.stringify(tr.clips.map(c => c.notes));
    k.v28.capLog.clear(); k.noteOn(12 + 3, 0.8); const art3 = tr.art, voices3 = k.v28.capLog.ev.length; k.noteOff(12 + 3);
    k.noteOn(12 + 1, 0.8); const art1 = tr.art; k.noteOff(12 + 1);
    k.noteOn(12, 0.8); const art0 = tr.art; k.noteOff(12);
    k.noteOn(12 + 2, 0.8); k.noteOff(12 + 2);
    const same = before === JSON.stringify(tr.clips.map(c => c.notes));
    const art2 = tr.art;
    tr.synth = k.makeSynth('r_piano'); tr.art = undefined; k.commit();
    k.v28.capLog.clear(); k.noteOn(12 + 2, 0.8); const piano = { art: tr.art, played: k.v28.capLog.ev.map(e => e.p) }; k.noteOff(12 + 2);
    return { art3, voices3, art1, art0: art0 ?? null, art2, same, piano };
  });
  expect(r.art3 === 3 && r.art1 === 1 && r.art0 === null && r.art2 === 2, 'interrupteurs : ' + JSON.stringify(r));
  expect(r.voices3 === 0 && r.same, 'un interrupteur ne joue ni n’écrit de note : ' + JSON.stringify(r));
  expect(!r.piano.art && r.piano.played.join() === '14', 'le piano joue ses touches graves : ' + JSON.stringify(r.piano));
  const cap = await page.evaluate(() => { const k = window.kh, tr = k.S.project.tracks[1]; tr.synth = k.makeSynth('r_ostrings'); tr.art = 2; k.commit(); k.v28.capLog.clear(); k.noteOn(60, 0.8); k.noteOff(60); const a = k.v28.capLog.ev.map(e => e.art); tr.art = undefined; k.commit(); return a; });
  expect(cap.length === 1 && cap[0] === 2, 'la capture après coup garde l’articulation : ' + cap);
});
test('AT03', 'Articulations (V39)', 'Au rendu : une même piste de cordes joue tenu, staccato et pizzicato note par note ; le pizzicato s’éteint, le tenu dure ; les banques nécessaires se chargent seules', async () => {
  const run = async art => page.evaluate(async p => {
    const b = await window.kh.renderOffline(p, false), x = b.getChannelData(0), sr = b.sampleRate;
    const rms = (t0, t1) => { let s = 0; const a = Math.floor(t0 * sr), z = Math.floor(t1 * sr); for (let i = a; i < z; i++) s += x[i] * x[i]; return Math.sqrt(s / (z - a)); };
    let bad = 0; for (let i = 0; i < x.length; i++) if (!Number.isFinite(x[i])) bad++;
    return { early: rms(0.05, 0.25), late: rms(1.2, 1.7), bad };
  }, await realProj('r_ostrings', [{ p: 60, s: 0, l: 16, v: 0.8, ...(art ? { art } : {}) }]));
  const sus = await run(0), pizz = await run(2), stac = await run(1);
  for (const [n, r] of [['tenu', sus], ['pizzicato', pizz], ['staccato', stac]]) expect(r.bad === 0 && r.early > 0.005, `${n} audible et propre : ${JSON.stringify(r)}`);
  expect(sus.late / sus.early > 0.3, 'le tenu dure : ' + JSON.stringify(sus));
  expect(pizz.late / pizz.early < sus.late / sus.early / 3, `le pizzicato s’éteint : ${JSON.stringify(pizz)} / ${JSON.stringify(sus)}`);
  const banks = await page.evaluate(() => { const k = window.kh, p = window.qa.only(1, (p, t) => { t.synth = k.makeSynth('r_otrumpet'); t.clips[0].notes = [{ p: 60, s: 0, l: 4, v: 0.8, art: 2 }]; }); return k.v39.art.artBanks(p.tracks[0]); });
  expect(banks.join() === 'otrumpetmute', 'la sourdine est chargée avec le projet : ' + banks);
});

// ============ V39 : faders VCA ============
test('VC01', 'Faders VCA (V39)', 'Mixeur : créer un VCA, y rattacher deux pistes depuis leur tranche, régler, couper, reporter dans les faders puis supprimer ; nommé dans les trois langues', async () => {
  await tab('mixer'); expect(!(await page.$('[data-role=vca]')), 'sans VCA, pas de choix de VCA dans les tranches');
  await page.click('[data-act=vcaadd]'); let p = await proj();
  expect(p.vcas?.length === 1 && p.vcas[0].name === 'VCA 1' && p.vcas[0].vol === 1 && await page.$('.strip.vca'), 'VCA créé : ' + JSON.stringify(p.vcas));
  const id = p.vcas[0].id, vols = p.tracks.map(t => t.vol);
  near(await page.$$eval('.strip:not(.vca):not(.master) [data-role=vca]', e => e.length), p.tracks.length, 0, 'choix du VCA sur chaque piste');
  await page.selectOption('.strip >> nth=0 >> [data-role=vca]', id); await page.selectOption('.strip >> nth=1 >> [data-role=vca]', id);
  p = await proj(); expect(p.tracks[0].vca === id && p.tracks[1].vca === id && !p.tracks[2].vca, 'appartenances : ' + p.tracks.map(t => t.vca));
  expect(/2 tranche/.test(await page.textContent('[data-role=vcacount]')), 'compte des tranches');
  await page.$eval('[data-role=vcavol]', e => { e.value = '0.5'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(150);
  const g = await page.evaluate(() => { const k = window.kh, p = k.S.project; return p.tracks.map(t => ({ g: k.engine.mix.tracks.get(t.id)?.fader.gain.value, v: t.vol, mute: t.mute, solo: p.tracks.some(x => x.solo) })); });
  near(g[0].g, g[0].v * 0.5, 0.02, 'piste 1 suit le VCA'); near(g[1].g, g[1].v * 0.5, 0.02, 'piste 2 suit le VCA');
  if (!g[2].mute && !g[2].solo) near(g[2].g, g[2].v, 0.02, 'piste 3 hors VCA inchangée');
  p = await proj(); expect(p.tracks.every((t, i) => t.vol === vols[i]), 'les faders des pistes ne bougent pas');
  await page.click('[data-act=vcamute]'); await page.waitForTimeout(150);
  near(await page.evaluate(() => window.kh.engine.mix.tracks.get(window.kh.S.project.tracks[0].id).fader.gain.value), 0, 0.01, 'VCA coupé');
  await page.click('[data-act=vcamute]');
  await page.click('[data-act=vcacommit]'); p = await proj();
  expect(p.vcas[0].vol === 1 && Math.abs(p.tracks[0].vol - vols[0] * 0.5) < 0.002 && Math.abs(p.tracks[1].vol - vols[1] * 0.5) < 0.002 && p.tracks[2].vol === vols[2], 'report dans les faders : ' + p.tracks.map(t => t.vol));
  for (const [l, add] of [['en', 'VCA'], ['es', 'VCA']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    const tip = await page.getAttribute('[data-act=vcaadd]', 'title'), none = await page.$eval('[data-role=vca] option', o => o.textContent);
    expect(tip && !tip.startsWith('vca.') && /VCA/.test(none) && !none.startsWith('vca.') && (await page.textContent('[data-act=vcaadd]')).includes(add), `${l} : ${tip} / ${none}`);
  }
  await page.evaluate(() => window.kh.setLang('fr'));
  await page.click('[data-act=vcadel]'); p = await proj();
  expect(!p.vcas && p.tracks.every(t => !t.vca) && !(await page.$('.strip.vca')) && !(await page.$('[data-role=vca]')), 'VCA supprimé, pistes libérées');
});
test('VC02', 'Faders VCA (V39)', 'Au rendu : un VCA à 50 % baisse ses pistes de 6 dB, coupé il les fait taire, les autres pistes ne changent pas ; annuler revient en arrière', async () => {
  const solo = 'p.tracks.forEach((t, i) => { if (i !== 1 && i !== 2) t.mute = true; });';
  const ref = await mixStats(solo), half = await mixStats(solo + 'const v = k.v39.vca.addVca(p, [p.tracks[1], p.tracks[2]]); v.vol = 0.5;');
  const muted = await mixStats(solo + 'const v = k.v39.vca.addVca(p, [p.tracks[1], p.tracks[2]]); v.mute = true;');
  const other = await mixStats(solo + 'const v = k.v39.vca.addVca(p, [p.tracks[0], p.tracks[3]]); v.vol = 0.2;');
  near(20 * Math.log10(half.rms / ref.rms), -6.02, 0.6, 'VCA à 50 % (dB)');
  expect(muted.rms < ref.rms * 0.01, `VCA coupé : ${muted.rms} / ${ref.rms}`);
  near(other.rms / ref.rms, 1, 0.01, 'un VCA sur des pistes muettes ne change rien aux autres');
  await tab('mixer'); await page.click('[data-act=vcaadd]'); expect((await proj()).vcas?.length === 1, 'VCA créé');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  expect(!(await proj()).vcas?.length && !(await page.$('.strip.vca')), 'annuler retire le VCA');
});

// ============ V39 : capture audio après coup ============
test('CA01', 'Capture audio (V39)', 'Entrée audio ouverte, sans enregistrer : « Capturer » fait un clip audio de ce que le micro vient d’entendre (son juste, durée), annulable', async () => {
  await S(async () => { const k = window.kh, e = k.engine; e.stop(); e.seek(0); k.v28.capLog.clear(); k.S.selTrack = k.S.project.tracks[4].id; k.S.project.tracks[4].clips = []; k.commit(); await e.openInput(''); e.setInput(1, false); });
  await sleep(1600);
  const n0 = (await proj()).tracks.length;
  await page.click('#bCapture'); await sleep(200);
  const r = await S(() => {
    const k = window.kh, p = k.S.project, tr = p.tracks[4], c = tr.clips[0], b = c && k.buffers.get(c.bufferId);
    if (!b) return { none: true, tracks: p.tracks.length };
    const d = b.getChannelData(0), i0 = Math.floor(b.sampleRate * 0.5);
    return { name: c.name, start: c.start, dur: b.duration, hz: k.detectPitch(d.slice(i0, i0 + 4096), b.sampleRate), tracks: p.tracks.length, sel: k.S.selClip === c.id, rec: !!k.engine.recording };
  });
  expect(!r.none && r.tracks === n0, 'clip sur la piste audio choisie : ' + JSON.stringify(r));
  expect(/Capture audio/.test(r.name) && r.sel && !r.rec, 'clip « Capture audio » choisi, sans lancer l’enregistrement : ' + JSON.stringify(r));
  expect(r.dur > 1.2 && r.dur < 3, 'la durée entendue : ' + r.dur);
  near(r.hz, 440, 8, 'le son du micro (440 Hz)');
  expect(/capturées/.test(await page.textContent('#toast')), 'message de fin');
  await page.keyboard.press('Control+z'); expect(!(await proj()).tracks[4].clips.length, 'annulable');
  await S(() => window.kh.engine.closeInput());
});
test('CA02', 'Capture audio (V39)', 'Des notes jouées pendant que le micro entend un son continu sont capturées en notes ; un micro muet ne donne rien ; la mémoire disparaît à la fermeture de l’entrée', async () => {
  await S(async () => { const k = window.kh, e = k.engine; e.stop(); e.seek(0); k.v28.capLog.clear(); await e.openInput(''); e.setInput(1, false); });
  await sleep(700);
  await S(() => { const k = window.kh; k.S.selTrack = k.S.project.tracks[1].id; k.commit(); });
  await page.evaluate(() => window.kh.onMidi([0x90, 72, 100])); await sleep(150); await page.evaluate(() => window.kh.onMidi([0x80, 72, 0])); await sleep(80);
  const n0 = (await proj()).tracks.length;
  await page.keyboard.press('Shift+R'); await sleep(150);
  let p = await proj(); const last = p.tracks.find(t => t.clips.some(c => c.name === 'Capture'));
  expect(last && last.clips.some(c => c.notes?.some(n => n.p === 72)), 'la note jouée après le micro est capturée en notes');
  expect(p.tracks.every(t => !t.clips.some(c => /Capture audio/.test(c.name))), 'pas de clip audio');
  // Micro muet : la mémoire n'entend que du silence.
  await S(() => { window.kh.engine.setInput(0, false); window.kh.v28.capLog.clear(); });
  await sleep(300); await S(() => window.kh.engine.ring.clear()); await sleep(400);
  const before = JSON.stringify((await proj()).tracks.map(t => t.clips.length));
  await S(() => window.kh.v39.captureAudio()); await sleep(100);
  expect(/silence/.test(await page.textContent('#toast')) && JSON.stringify((await proj()).tracks.map(t => t.clips.length)) === before, 'rien capturé d’un micro muet');
  const closed = await S(() => { const e = window.kh.engine; e.closeInput(); return e.ring === undefined; });
  expect(closed, 'la mémoire disparaît avec l’entrée');
  expect(n0 > 0, 'projet');
});
test('CA03', 'Capture audio (V39)', 'Chanté pendant la lecture : le clip capturé tombe à l’endroit du morceau où le son a été entendu', async () => {
  await S(async () => { const k = window.kh, e = k.engine; e.stop(); e.seek(0); k.S.project.loop = false; k.S.project.bpm = 120; k.S.selTrack = k.S.project.tracks[4].id; k.S.project.tracks[4].clips = []; k.commit(); await e.openInput(''); e.setInput(0, false); });
  await sleep(300); await S(() => window.kh.engine.ring.clear());
  await S(() => window.kh.engine.play()); await sleep(1500);
  const at = await S(() => { const e = window.kh.engine; e.setInput(1, false); return e.currentStep(); });
  await sleep(900); await S(() => window.kh.engine.setInput(0, false)); await sleep(400);
  await S(() => window.kh.v39.captureAudio()); await S(() => window.kh.engine.stop());
  const c = (await proj()).tracks[4].clips[0];
  expect(c, 'clip capturé');
  // Le clip commence au pas entier avant l'avance de 0,25 s (2 pas à 120 BPM) ; on tolère les latences du navigateur.
  near(c.start, Math.floor(at - 2), 2, `placé dans le morceau (son entendu au pas ${at.toFixed(2)})`);
  expect(c.start > 4, 'pas à la tête de lecture du départ');
  await S(() => window.kh.engine.closeInput());
});

test('QE01', 'Qualité du moteur', 'Réglages audio : le mode économe se règle, se retient, allège les voix en direct et laisse l’export au son complet', async () => {
  await clickIn('#bAudio'); expect(await page.$eval('#audio', d => d.open), 'fenêtre non ouverte');
  expect(await page.getAttribute('[data-act=eco]', 'aria-checked') === 'false', 'le son d’origine doit être le réglage par défaut');
  await page.click('[data-act=eco]');
  expect(await page.getAttribute('[data-act=eco]', 'aria-checked') === 'true' && await S(() => localStorage.getItem('kh-quality')) === 'eco', 'mode économe non retenu');
  const r = await S(async () => {
    const { Mix } = await import('/src/audio/graph.ts'); const { playWavetable } = await import('/src/audio/synths.ts');
    const count = (live) => { const c = new OfflineAudioContext(2, 4410, 44100); let n = 0; const mix = new Mix(c, live); const o = mix.reg.bind(mix); mix.reg = (x) => { n++; return o(x); }; playWavetable(mix, c.destination, { a: 0.01, d: 0.2, s: 0.5, r: 0.2, wtTable: 'basic', wtPos: 0.2, uni: 7, spread: 20 }, 220, 0); return n; };
    return { direct: count(true), export: count(false) };
  });
  expect(r.direct * 7 === r.export * 3 && r.direct < r.export, `oscillateurs en direct ${r.direct}, à l’export ${r.export} (rapport attendu 3 sur 7)`);
  await page.click('[data-act=eco]'); expect(await S(() => localStorage.getItem('kh-quality')) === 'normal', 'retour au son normal non retenu');
  await page.keyboard.press('Escape');
});
test('AY01', 'Accessibilité', 'Audit automatique (axe, WCAG 2.1 AA) : aucune violation sur la vue principale, les trois onglets et les fenêtres principales', async () => {
  const axeSrc = require('fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
  const audit = async () => { await page.evaluate(axeSrc); return page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] })).violations.map(v => `${v.id} (${v.nodes.length}) ${v.nodes[0].target.join(' ')}`)); };
  const bad = [];
  const check = async (nom) => { const v = await audit(); if (v.length) bad.push(`${nom} : ${v.join(' ; ')}`); };
  await check('vue principale');
  for (const tab of ['editor', 'mixer', 'live']) { await page.click(`[data-tab=${tab}]`); await sleep(250); await check('onglet ' + tab); }
  await page.click('[data-tab=editor]');
  for (const sel of ['#bAudio', '#bHelp', '#bLoops', '#bBand', '#bNotes']) {
    await clickIn(sel); await sleep(250);
    if (await page.$('dialog[open]')) await check('fenêtre ' + sel);
    await page.keyboard.press('Escape'); await sleep(150);
  }
  expect(bad.length === 0, 'violations d’accessibilité : ' + bad.join(' | '));
});
