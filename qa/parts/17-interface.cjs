// Partie 18/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('UX15a', 'Interface', 'Fenêtres et menus s’ouvrent en 140 ms (fondu, léger agrandissement, voile qui s’installe) ; rien ne bouge si le système demande moins d’animations', async () => {
  const look = () => page.evaluate(() => {
    const d = document.querySelector('dialog[open]'), m = document.querySelector('details.menu[open] > .menu-list'), cs = e => (e ? getComputedStyle(e) : null);
    return { dlg: cs(d)?.animationName, dur: cs(d)?.animationDuration, veil: d ? getComputedStyle(d, '::backdrop').animationName : undefined, menu: cs(m)?.animationName, mdur: cs(m)?.animationDuration, origin: cs(m)?.transformOrigin };
  });
  await page.click('#bHelp'); let a = await look();
  expect(a.dlg === 'dlg-in' && a.dur === '0.14s' && a.veil === 'veil-in', 'ouverture d’une fenêtre : ' + JSON.stringify(a));
  // L'animation se termine : la fenêtre est nette, à sa taille, et se referme comme avant.
  await page.evaluate(() => Promise.all(document.querySelector('dialog[open]').getAnimations().map(x => x.finished)));
  const end = await page.$eval('#help', d => ({ o: getComputedStyle(d).opacity, t: getComputedStyle(d).transform })); expect(end.o === '1' && (end.t === 'none' || end.t === 'matrix(1, 0, 0, 1, 0, 0)'), 'fenêtre après l’animation : ' + JSON.stringify(end));
  await page.keyboard.press('Escape'); expect(!(await page.$eval('#help', d => d.open)), 'la fenêtre ne se referme plus');
  await page.click('#menu > summary'); a = await look();
  expect(a.menu === 'menu-in' && parseFloat(a.mdur) <= 0.14 && /^[\d.]+px 0px/.test(a.origin), 'déroulé du menu depuis son bouton : ' + JSON.stringify(a));
  expect(await page.isVisible('#bSave'), 'le menu doit rester utilisable pendant son ouverture'); await page.keyboard.press('Escape');
  await headAct(0, '.tdup'); near((await proj()).tracks.length, 6, 0, 'un choix dans un menu animé doit agir');
  await page.click(await clipSel(1, 0), { button: 'right', position: { x: 60, y: 40 } }); expect(await page.$eval('.menu-list.ctx', e => getComputedStyle(e).animationName) === 'menu-in', 'menu du clip sans déroulé'); await page.keyboard.press('Escape');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  try {
    await page.click('#bHelp'); a = await look(); expect(a.dlg === 'none' && a.veil === 'none', 'fenêtre animée malgré « moins d’animations » : ' + JSON.stringify(a)); await page.keyboard.press('Escape');
    await page.click('#menu > summary'); a = await look(); expect(a.menu === 'none', 'menu animé malgré « moins d’animations » : ' + JSON.stringify(a)); await page.keyboard.press('Escape');
  } finally { await page.emulateMedia({ reducedMotion: 'no-preference' }); }
});

// ============ V18 : téléphone (audit D2 à D4) ============
/** Page de téléphone tactile prête (aide fermée). */
async function phonePage(ctx2) { const pg = await ctx2.newPage(); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg); return pg; }
const phoneCtx = () => browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
test('PH01', 'Téléphone', 'Rétablir est visible au doigt sur téléphone : annuler puis rétablir une case du séquenceur', async () => {
  const ctx2 = await phoneCtx();
  try {
    const pg = await phonePage(ctx2);
    const b = await pg.locator('#bRedo').boundingBox(); expect(b && b.x >= 0 && b.x + b.width <= 375 && b.width >= 44 && b.height >= 44, 'Rétablir absent ou trop petit : ' + JSON.stringify(b));
    const v = () => pg.evaluate(() => window.kh.S.project.tracks[0].clips[0].drums[1][2]);
    const v0 = await v(); await pg.tap('.cell[data-r="1"][data-s="2"]'); await pg.waitForTimeout(100); expect((await v()) !== v0, 'case non modifiée');
    await pg.tap('#bUndo'); expect((await v()) === v0, 'Annuler au doigt'); await pg.tap('#bRedo'); expect((await v()) !== v0, 'Rétablir au doigt');
    expect((await pg.$$eval('#top > *', l => l.filter(e => getComputedStyle(e).display !== 'none').map(e => { const r = e.getBoundingClientRect(); return r.right; }))).every(x => x <= 376), 'la barre déborde avec Rétablir');
  } finally { await ctx2.close(); }
});
test('PH02', 'Téléphone', 'Le morceau s’ouvre sur téléphone avec au moins quatre mesures visibles', async () => {
  const ctx2 = await phoneCtx();
  try {
    const pg = await phonePage(ctx2);
    const r = await pg.evaluate(() => { const arr = document.getElementById('arr'), heads = document.querySelector('.heads').getBoundingClientRect().width; return { view: arr.clientWidth - heads, bar: window.kh.S.px * window.kh.bar() }; });
    expect(r.view / r.bar >= 3.9, `mesures visibles : ${(r.view / r.bar).toFixed(1)}`);
    const big = await pg.evaluate(() => window.kh.S.px); await pg.tap('#bZoomIn'); expect(await pg.evaluate(() => window.kh.S.px) > big, 'le zoom reste réglable au doigt');
  } finally { await ctx2.close(); }
});
test('PH03', 'Téléphone', 'Séquenceur sur téléphone : 8 pas entiers à la fois, cases hautes de 44 px, glisser passe aux 8 suivants, toucher allume', async () => {
  const ctx2 = await phoneCtx();
  try {
    const pg = await phonePage(ctx2);
    const seen = () => pg.evaluate(() => { const lab = document.querySelector('.dlabel').getBoundingClientRect().right; return [...document.querySelectorAll('.cell[data-r="0"]')].filter(c => { const r = c.getBoundingClientRect(); return r.left >= lab - 1 && r.right <= innerWidth + 0.5; }).map(c => +c.dataset.s); });
    const a = await seen(); expect(a.length === 8 && a[0] === 0, 'pas visibles au départ : ' + a.join(','));
    const box = await pg.locator('.cell[data-r="0"][data-s="3"]').boundingBox(); expect(box.height >= 44 && box.width >= 34, 'case trop petite : ' + JSON.stringify(box));
    await pg.evaluate(() => document.querySelector('.dgrid').closest('.escroll').scrollBy({ left: 150 })); await pg.waitForTimeout(700);
    const b = await seen(); expect(b.length === 8 && b[0] === 8, 'après un glissé, pas visibles : ' + b.join(','));
    const v = () => pg.evaluate(() => window.kh.S.project.tracks[0].clips[0].drums[2][10]);
    const v0 = await v(); await pg.tap('.cell[data-r="2"][data-s="10"]'); await pg.waitForTimeout(100); expect((await v()) !== v0, 'toucher la case 11 ne l’allume pas');
    expect(await pg.$eval('.dlabel', e => e.textContent.includes('Kick') || e.title.includes('Kick')), 'nom du pad perdu');
  } finally { await ctx2.close(); }
});
test('PH04', 'Téléphone', 'Au doigt, tout ce qu’on touche fait au moins 44 px (barre, arrangement, pistes, éditeur, onglets, menus) et rien ne déborde', async () => {
  const ctx2 = await phoneCtx();
  try {
    const pg = await phonePage(ctx2);
    const small = () => pg.evaluate(() => [...document.querySelectorAll('#top button, #top summary, #top select, #abar button, #abar select, .heads button, .heads summary, .corner button, #tabs button, .ebar button, .ebar select, .menu-list button')]
      .filter(e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && r.top < innerHeight && r.bottom > 0 && (r.width < 43.5 || r.height < 43.5); })
      .map(e => `${e.id || e.className} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`));
    let s = await small(); expect(!s.length, 'cibles trop petites : ' + s.join(', '));
    for (const m of ['#menu', '#mTake', '.head >> nth=0 >> details.tmenu']) {
      await pg.tap(`${m} > summary`); await pg.waitForTimeout(250);   // UX15 : le menu s’ouvre en douceur (agrandissement de 0,12 s)
      s = await small(); expect(!s.length, `dans ${m}, cibles trop petites : ` + s.join(', ')); await pg.keyboard.press('Escape'); await pg.waitForTimeout(150);
    }
    expect(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'la page déborde en largeur');
    const heads = await pg.$$eval('.head .tname', l => l.slice(0, 4).map(i => i.scrollWidth <= i.clientWidth + 1)); expect(heads.every(Boolean), 'noms de pistes coupés');
  } finally { await ctx2.close(); }
});

// ============ Suite (21/11/2026) : automation de la tranche et de l'instrument ============
/** Piste 1 seule, synthé en dents de scie sans enveloppe de filtre, une note courte tous les 4 pas pendant 64 pas. */
async function sawSetup() {
  await S(() => { const k = window.kh, p = k.S.project, tr = p.tracks[1]; p.tracks.forEach((t, i) => { t.mute = i !== 1; }); p.loop = false; p.bpm = 120;
    Object.assign(tr.synth = k.makeSynth('lead'), { engine: 'sub', wave: 'sawtooth', mix2: 0, cutoff: 1500, reso: 0.5, envAmt: 0, a: 0.003, d: 0.1, s: 0.9, r: 0.05 }); tr.rev = 0; tr.dly = 0; tr.inserts = []; tr.auto = {};
    tr.clips = [{ id: 'scie', name: 'Scie', start: 0, len: 64, offset: 0, patLen: 64, notes: Array.from({ length: 16 }, (_, i) => ({ p: 48, s: i * 4, l: 3, v: 0.8 })) }]; k.S.selTrack = tr.id; k.commit(); });
  const tid = await S(() => window.kh.S.project.tracks[1].id);
  await tab('editor'); await page.click(`.head[data-id="${tid}"] .autob`);
  return { tid, lane: `.alane[data-auto="${tid}"]` };
}
/** Brillance d'une fenêtre : énergie des différences d'un échantillon à l'autre rapportée au niveau. */
const bright = w => w.map(x => x.hf / (x.l + 1e-9));
test('AZ01', 'Automation', 'Filtre de l’instrument automatisé : choisi dans le groupe Instrument, tracé à la souris ; les notes s’ouvrent au fil de la courbe à l’export', async () => {
  const { lane } = await sawSetup();
  const opts = await page.$$eval('[data-role=autoparam] optgroup', g => g.map(x => [x.label, [...x.querySelectorAll('option')].map(o => o.value)]));
  const strip = opts.find(o => o[0].startsWith('Tranche')), inst = opts.find(o => o[0].startsWith('Instrument'));
  expect(strip && strip[1].join() === 'set:eqLow,set:eqMid,set:eqMidF,set:eqHigh,set:compThr,set:compRatio', 'groupe Tranche : ' + JSON.stringify(opts));
  expect(inst && inst[1].join() === 'set:cutoff,set:reso', 'groupe Instrument : ' + JSON.stringify(opts));
  await page.selectOption('[data-role=autoparam]', 'set:cutoff');
  // Sans point, la courbe part de la valeur actuelle du réglage (1 500 Hz).
  const y0 = await page.$eval(`${lane} polyline`, e => +e.getAttribute('points').split(' ')[0].split(',')[1]);
  near(y0, 8 + (1 - Math.log(1500 / 80) / Math.log(12000 / 80)) * 48, 1, 'hauteur de départ de la courbe (1 500 Hz)');
  await autoPoint(lane, 0, 0); await autoPoint(lane, 63, 1);
  const pts = await S(() => window.kh.S.project.tracks[1].auto['set:cutoff']);
  expect(pts?.length === 2 && pts[0].v < 0.05 && pts[1].v > 0.95, 'courbe tracée : ' + JSON.stringify(pts));
  const b = bright(await page.evaluate(() => window.qa.wins(window.kh.S.project, [[0.05, 0.4], [3.6, 3.9], [7.55, 7.9]])));
  expect(b[1] > b[0] * 1.6 && b[2] > b[1] * 1.3, `la brillance doit monter avec la courbe : ${b.map(v => v.toFixed(3)).join(' → ')}`);
});
test('AZ02', 'Automation', 'Une note garde le filtre de son départ ; à l’arrêt, une note jouée à la main reprend le réglage fixe', async () => {
  await sawSetup();
  await S(() => { const k = window.kh, tr = k.S.project.tracks[1]; tr.clips[0].notes = [{ p: 48, s: 0, l: 30, v: 0.8 }]; tr.auto = { 'set:cutoff': [{ s: 0, v: 0 }, { s: 1, v: 1 }] }; k.commit(); });
  const held = bright(await page.evaluate(() => window.qa.wins(window.kh.S.project, [[0.3, 0.6], [2.5, 2.8]])));
  expect(Math.abs(held[1] / held[0] - 1) < 0.15, `la note tenue ne doit pas changer de timbre en route : ${held.map(v => v.toFixed(3)).join(' / ')}`);
  const sp = await S(() => { const tr = window.kh.S.project.tracks[1]; return [tr.synth.cutoff, tr.auto['set:cutoff'].length]; });
  expect(sp[0] === 1500 && sp[1] === 2, 'le réglage fixe et la courbe restent dans le projet : ' + sp);
  // À l'écoute, la lecture suit la courbe et l'arrêt rend la main au réglage fixe.
  await page.keyboard.press('Space'); await sleep(900); await page.keyboard.press('Space'); await sleep(200);
  expect(await S(() => window.kh.S.project.tracks[1].synth.cutoff) === 1500, 'la lecture ne doit pas modifier le réglage de l’instrument');
});
test('AZ03', 'Automation', 'Aigus de l’égaliseur automatisés de −15 à +15 dB : export plus brillant à la fin ; à l’arrêt, l’égaliseur revient à son réglage', async () => {
  const { lane, tid } = await sawSetup();
  await S(() => { const k = window.kh; k.S.project.tracks[1].synth.cutoff = 12000; k.commit(); });   // filtre de l'instrument ouvert : des aigus à régler
  await page.selectOption('[data-role=autoparam]', 'set:eqHigh'); await autoPoint(lane, 0, 0); await autoPoint(lane, 63, 1);
  const b = bright(await page.evaluate(() => window.qa.wins(window.kh.S.project, [[0.05, 0.4], [7.55, 7.9]])));
  expect(b[1] > b[0] * 2, `aigus automatisés : ${b.map(v => v.toFixed(3)).join(' → ')}`);
  await page.keyboard.press('Space'); await sleep(1200);
  const during = await page.evaluate(id => window.kh.engine.mix.tracks.get(id).high.gain.value, tid);
  await page.keyboard.press('Space'); await sleep(400);
  const after = await page.evaluate(id => window.kh.engine.mix.tracks.get(id).high.gain.value, tid);
  expect(during < -5, `pendant la lecture, la courbe pilote les aigus (${during.toFixed(1)} dB)`);
  expect(Math.abs(after) < 0.5, `à l’arrêt, les aigus reviennent au réglage du mixeur (0 dB, obtenu ${after.toFixed(1)})`);
});
test('AZ04', 'Automation', 'Seuil du compresseur automatisé ; la courbe voyage dans le fichier projet ; batterie sans groupe Instrument ; textes traduits', async () => {
  const { lane } = await sawSetup();
  await page.selectOption('[data-role=autoparam]', 'set:compThr'); await autoPoint(lane, 8, 0.5);
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'auto-set.khm'); await dl.saveAs(f);
  const saved = JSON.parse(fs.readFileSync(f, 'utf8')).project.tracks[1];
  expect(saved.auto?.['set:compThr']?.length === 1 && saved.autoShow === 'set:compThr', 'courbe absente du fichier');
  // Compresseur allumé, seuil de -60 à 0 dB : le son est plus fort quand le seuil remonte.
  // Compresseur allumé, seuil de -60 à 0 dB (gain de compensation compris) : le début sonne comme le seuil fixe à -60 dB, la fin comme à 0 dB.
  const w = await S(async () => { const k = window.kh, mk = (thr, auto) => { const p = JSON.parse(JSON.stringify(k.S.project)), tr = p.tracks[1]; tr.comp = true; tr.compThr = thr; tr.auto = auto; return window.qa.wins(p, [[0.05, 0.4], [7.55, 7.9]]); };
    return { auto: await mk(-24, { 'set:compThr': [{ s: 0, v: 0 }, { s: 1, v: 0 }, { s: 62, v: 1 }] }), lo: await mk(-60, {}), hi: await mk(0, {}) }; });
  expect(Math.abs(w.auto[0].l / w.lo[0].l - 1) < 0.15 && Math.abs(w.auto[1].l / w.hi[1].l - 1) < 0.15 && Math.abs(w.lo[0].l / w.hi[1].l - 1) > 0.3,
    `seuil automatisé : ${w.auto.map(x => x.l.toFixed(4)).join(' → ')} ; fixe à -60 dB ${w.lo[0].l.toFixed(4)}, à 0 dB ${w.hi[1].l.toFixed(4)}`);
  const did = await S(() => window.kh.S.project.tracks[0].id); await page.click(`.head[data-id="${did}"] .autob`);
  const dg = await page.$$eval('.ahead', a => [...a[0].querySelectorAll('optgroup')].map(x => x.label));   // la batterie est la première piste
  expect(dg.some(l => l.startsWith('Tranche')) && !dg.some(l => l.startsWith('Instrument')), 'groupes de la batterie : ' + dg.join(' | '));
  for (const [l, a, b] of [['en', 'Channel strip', 'Instrument (at'], ['es', 'Canal', 'Instrumento']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    const labels = await page.$$eval('.ahead optgroup', g => g.map(x => x.label));
    expect(labels.some(x => x.startsWith(a)) && labels.some(x => x.startsWith(b)), `groupes non traduits en ${l} : ${labels.join(' | ')}`);
  }
  await page.evaluate(() => window.kh.setLang('fr'));
});

// ============ Suite (21/11/2026) : fondu enchaîné sur un clip qui suit le tempo ============
test('CF05', 'Fondus enchaînés', 'Clips qui suivent le tempo (joués plus vite que leur tempo d’origine) : le premier continue en s’effaçant pendant le fondu enchaîné', async () => {
  await twoClips();
  await S(() => { const k = window.kh, cl = k.S.project.tracks.find(t => t.type === 'audio').clips; for (const c of cl) { c.warp = true; c.srcBpm = 96; } k.commit(); });
  const before = await toneIn(330, 2.02, 2.1);
  await S(() => { const k = window.kh; k.S.project.tracks.find(t => t.type === 'audio').clips[1].xfade = 2; k.commit(); });
  const a1 = await toneIn(330, 2.02, 2.1), b1 = await toneIn(440, 2.02, 2.1), a2 = await toneIn(330, 2.3, 2.4), b2 = await toneIn(440, 2.3, 2.4);
  expect(before < 0.02, 'sans fondu, le premier clip doit s’arrêter net : ' + before);
  expect(a1 > 0.15 && b1 > 0.08, `pendant le fondu, les deux sons se mêlent : ${a1.toFixed(3)} / ${b1.toFixed(3)}`);
  expect(a2 < 0.02 && b2 > 0.3, `après le fondu, seul le second reste : ${a2.toFixed(3)} / ${b2.toFixed(3)}`);
});

// ============ Suite (21/11/2026) : mesures en 6/8 et signatures composées ============
/** Clics du métronome joués (instant, accent) : le moteur est épié le temps de `fn`. */
async function spyClicks(fn) {
  await S(() => { const e = window.kh.engine; window.__clicks = []; e.__click ??= e.click; e.click = (t, acc) => { window.__clicks.push([t, acc]); return e.__click.call(e, t, acc); }; });
  try { await fn(); return await S(() => window.__clicks.slice()); } finally { await S(() => { const e = window.kh.engine; if (e.__click) { e.click = e.__click; delete e.__click; } }); }
}
test('SG02', 'Signature', 'Passer en 6/8 à la souris : mesure de 12 pas en deux temps d’une noire pointée (règle, lignes de temps, compteur, séquenceur)', async () => {
  const labels = await page.$$eval('#sig option', o => o.map(x => x.textContent));
  expect(['2/4', '3/4', '4/4', '6/8', '9/8', '12/8', '5/8', '7/8'].every(l => labels.includes(l)), 'signatures proposées : ' + labels.join(' '));
  await page.selectOption('#sig', '6/8');
  const p = await proj(); expect(p.sig === 6 && p.den === 8 && await S(() => window.kh.bar()) === 12, `signature : ${p.sig}/${p.den}, ${await S(() => window.kh.bar())} pas`);
  const r = await box('.ruler'), x2 = await page.$eval('.ruler span >> nth=1', e => e.getBoundingClientRect().left); near(x2 - r.x, 12 * 11, 1, 'position de la mesure 2 dans la règle');
  expect(await page.$eval('.lanes', e => e.style.getPropertyValue('--beat')) === '66px', 'lignes de temps toutes les noires pointées (6 pas)');
  await S(() => { window.kh.engine.seek(9); }); await sleep(150);
  expect((await page.textContent('#pos')).trim() === '1.2.4', 'compteur au pas 9 en 6/8 : ' + await page.textContent('#pos'));
  await page.click(await clipSel(0, 0));
  const alt = await page.$$eval('.cell[data-r="0"]', l => l.slice(0, 12).map(c => c.classList.contains('alt') ? 1 : 0).join(''));
  expect(alt === '000000111111', 'séquenceur : cases du second temps marquées : ' + alt);
  await page.selectOption('#sig', '4'); const q = await proj(); expect(q.sig === 4 && q.den === 4 && await S(() => window.kh.bar()) === 16, 'retour en 4/4');
});
test('SG03', 'Signature', 'Métronome en 6/8 : deux clics par mesure, le premier accentué ; décompte de deux clics ; en 3/4, trois clics de décompte', async () => {
  await S(() => { const p = window.kh.S.project; p.sig = 6; p.den = 8; p.bpm = 120; p.metronome = true; p.countIn = false; p.loop = true; p.loopStart = 0; p.loopLen = 2; window.kh.commit(); });
  const c = await spyClicks(async () => { await page.keyboard.press('Space'); await sleep(2300); await page.keyboard.press('Space'); });
  expect(c.length >= 4, `clics joués : ${c.length}`);
  const gaps = c.slice(1).map((x, i) => x[0] - c[i][0]);
  expect(gaps.every(g => Math.abs(g - 0.75) < 0.01), 'écart entre clics (noire pointée à 120 = 0,75 s) : ' + gaps.map(g => g.toFixed(3)).join(' '));
  expect(c.every((x, i) => x[1] === (i % 2 === 0)), 'accent sur le premier temps de chaque mesure : ' + c.map(x => x[1] ? 'A' : '.').join(''));
  const pre = async (sig, den) => { await S(() => { window.kh.engine.stop(); window.kh.engine.stop(); }); await page.evaluate(([a, b]) => { const p = window.kh.S.project; p.sig = a; p.den = b; p.metronome = false; p.countIn = true; p.loop = false; window.kh.commit(); }, [sig, den]);
    const k = await spyClicks(async () => { await page.click('#bRec'); await sleep(300); }); await S(() => { window.kh.engine.stop(); }); return k.length; };   // les clics du décompte sont programmés dès le départ
  expect(await pre(6, 8) === 2, 'décompte en 6/8 : deux clics');
  expect(await pre(3, 4) === 3, 'décompte en 3/4 : trois clics');
});
test('SG04', 'Signature', '12/8, 9/8, 7/8 et 5/8 : longueur de mesure, temps, boucle d’une mesure à l’écoute', async () => {
  const r = await S(() => { const k = window.kh, out = {}; for (const [n, d] of [[12, 8], [9, 8], [7, 8], [5, 8], [5, 4]]) { k.S.project.sig = n; k.S.project.den = d; k.commit(); out[`${n}/${d}`] = k.bar(); } return out; });
  expect(JSON.stringify(r) === JSON.stringify({ '12/8': 24, '9/8': 18, '7/8': 14, '5/8': 10, '5/4': 20 }), 'pas par mesure : ' + JSON.stringify(r));
  await S(() => { const p = window.kh.S.project; p.sig = 7; p.den = 8; p.bpm = 240; p.loop = true; p.loopStart = 0; p.loopLen = 1; window.kh.commit(); });
  await page.keyboard.press('Space'); await sleep(1500); const st = await S(() => window.kh.engine.currentStep()); await page.keyboard.press('Space');
  expect(st < 14, `la boucle d’une mesure de 7/8 doit faire 14 pas (position ${st.toFixed(1)})`);
  expect(await page.$eval('#sig', e => e.value) === '7/8', 'menu de la signature');
});
test('SG05', 'Signature', '6/8 dans le fichier MIDI exporté, dans le fichier projet ; un ancien projet s’ouvre en x/4', async () => {
  await page.selectOption('#sig', '6/8');
  const mid = await S(() => Array.from(window.kh.exportMidi(window.kh.S.project)));
  const i = mid.findIndex((b, j) => b === 0xff && mid[j + 1] === 0x58);
  expect(i > 0 && mid.slice(i + 2, i + 7).join() === '4,6,3,36,8', 'signature MIDI : ' + mid.slice(i, i + 7).join());
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'sig68.khm'); await dl.saveAs(f);
  const saved = JSON.parse(fs.readFileSync(f, 'utf8')); expect(saved.project.sig === 6 && saved.project.den === 8, 'signature absente du fichier');
  delete saved.project.den; saved.project.sig = 3; const g = path.join(TMP, 'old-sig.khm'); fs.writeFileSync(g, JSON.stringify(saved));
  await page.setInputFiles('#fProj', g); await sleep(400);
  const p = await proj(); expect(p.sig === 3 && p.den === 4 && await S(() => window.kh.bar()) === 12 && await page.$eval('#sig', e => e.value) === '3', `ancien projet : ${p.sig}/${p.den}`);
});

test('SG06', 'Signature', 'Import MIDI : un projet vide prend la signature du fichier (6/8, 12/8, 7/4) ; un projet déjà commencé garde la sienne ; signature inconnue ignorée', async () => {
  // Fichier en 6/8 : une note de 20 pas sur la piste d'instrument.
  const bytes = await S(() => { const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)); p.sig = 6; p.den = 8; p.tracks = [p.tracks[1]]; p.tracks[0].clips = [{ id: 'm', name: 'm', start: 0, len: 24, offset: 0, patLen: 24, notes: [{ p: 60, s: 0, l: 20, v: 0.8 }] }]; return Array.from(k.exportMidi(p)); });
  const f = path.join(TMP, 'six-huit.mid'); fs.writeFileSync(f, Buffer.from(bytes));
  // Projet déjà commencé (4/4) : signature gardée, clip compté en mesures de 16 pas.
  await page.setInputFiles('#fMidi', f); await sleep(300);
  let r = await S(() => { const p = window.kh.S.project, c = p.tracks[p.tracks.length - 1].clips[0]; return { sig: p.sig, den: p.den, len: c.len }; });
  expect(r.sig === 4 && r.den === 4 && r.len === 32, 'projet commencé : ' + JSON.stringify(r));
  // Projet vide : il passe en 6/8, le clip se compte en mesures de 12 pas.
  await S(() => { const k = window.kh; k.S.project.tracks.forEach(t => { t.clips = []; }); k.commit(); });
  await page.setInputFiles('#fMidi', f); await sleep(300);
  r = await S(() => { const p = window.kh.S.project, c = p.tracks[p.tracks.length - 1].clips[0]; return { sig: p.sig, den: p.den, len: c.len, bar: window.kh.bar() }; });
  expect(r.sig === 6 && r.den === 8 && r.bar === 12 && r.len === 24, 'projet vide : ' + JSON.stringify(r));
  expect(await page.$eval('#sig', e => e.value) === '6/8', 'le menu de la signature doit suivre');
  await page.keyboard.press('Control+z'); expect(await S(() => window.kh.S.project.den) === 4, 'Annuler doit rendre la signature d’avant');
  // Autres signatures lues directement ; une signature que l'application ne connaît pas (11/8) est ignorée.
  const sigs = await S(() => { const k = window.kh, mk = (sig, den) => { const p = JSON.parse(JSON.stringify(k.S.project)); p.sig = sig; p.den = den; p.tracks = [p.tracks[1]]; p.tracks[0].clips = [{ id: 'm', name: 'm', start: 0, len: 16, offset: 0, patLen: 16, notes: [{ p: 60, s: 0, l: 4, v: 0.8 }] }]; return k.exportMidi(p); };
    const odd = mk(4, 4), i = odd.findIndex((b, j) => b === 0xff && odd[j + 1] === 0x58); odd[i + 3] = 11; odd[i + 4] = 3;
    return [k.importMidi(mk(12, 8).buffer, true).sig, k.importMidi(mk(7, 4).buffer, true).sig, k.importMidi(odd.buffer, true).sig]; });
  expect(JSON.stringify(sigs) === JSON.stringify([{ sig: 12, den: 8 }, { sig: 7, den: 4 }, null]), 'signatures lues : ' + JSON.stringify(sigs));
});

test('AZ05', 'Automation', 'Fréquence du médium et taux du compresseur automatisés dans la tranche fixe : à l’écoute, à l’export, à l’arrêt ; conversion en chaîne et retour sans perte', async () => {
  const { lane, tid } = await sawSetup();
  await S(() => { const k = window.kh, tr = k.S.project.tracks[1]; tr.synth.cutoff = 12000; tr.eqMid = 12; k.commit(); });
  await page.selectOption('[data-role=autoparam]', 'set:eqMidF'); await autoPoint(lane, 0, 0); await autoPoint(lane, 63, 1);
  expect(await S(() => window.kh.S.project.tracks[1].auto['set:eqMidF']?.length) === 2, 'courbe de fréquence non tracée');
  // Médium poussé de 12 dB qui monte de 200 Hz à 8 kHz : le son s'éclaircit au fil de la courbe.
  const b = bright(await page.evaluate(() => window.qa.wins(window.kh.S.project, [[0.05, 0.4], [7.55, 7.9]])));
  expect(b[1] > b[0] * 1.3, `fréquence du médium automatisée : ${b.map(v => v.toFixed(3)).join(' → ')}`);
  await page.keyboard.press('Space'); await sleep(1200);
  const f1 = await page.evaluate(id => window.kh.engine.mix.tracks.get(id).mid.frequency.value, tid); await sleep(1500);
  const f2 = await page.evaluate(id => window.kh.engine.mix.tracks.get(id).mid.frequency.value, tid);
  await page.keyboard.press('Space'); await sleep(400);
  const f3 = await page.evaluate(id => window.kh.engine.mix.tracks.get(id).mid.frequency.value, tid);
  expect(f1 < 600 && f2 > f1 * 1.5, `à l’écoute, la fréquence suit la courbe : ${Math.round(f1)} → ${Math.round(f2)} Hz`);
  expect(Math.abs(f3 - 1000) < 20, `à l’arrêt, la fréquence revient au réglage du mixeur (1 000 Hz, obtenu ${Math.round(f3)})`);
  // Taux du compresseur de 1:1 à 20:1, seuil à -40 dB : le début sonne comme le taux fixe à 1:1, la fin comme à 20:1.
  const w = await S(async () => { const k = window.kh, mk = (ratio, auto) => { const p = JSON.parse(JSON.stringify(k.S.project)), tr = p.tracks[1]; tr.eqMid = 0; tr.comp = true; tr.compThr = -40; tr.compRatio = ratio; tr.auto = auto; return window.qa.wins(p, [[0.05, 0.4], [7.55, 7.9]]); };
    return { auto: await mk(4, { 'set:compRatio': [{ s: 0, v: 0 }, { s: 1, v: 0 }, { s: 62, v: 1 }] }), lo: await mk(1, {}), hi: await mk(20, {}) }; });
  expect(Math.abs(w.auto[0].l / w.lo[0].l - 1) < 0.15 && Math.abs(w.auto[1].l / w.hi[1].l - 1) < 0.15 && Math.abs(w.lo[0].l / w.hi[1].l - 1) > 0.2,
    `taux automatisé : ${w.auto.map(x => x.l.toFixed(4)).join(' → ')} ; fixe à 1:1 ${w.lo[0].l.toFixed(4)}, à 20:1 ${w.hi[1].l.toFixed(4)}`);
  // Conversion en chaîne : les deux courbes passent aux effets, le son ne change pas ; retour à la tranche fixe permis et sans perte.
  const r = await S(async () => {
    const k = window.kh, tr = k.S.project.tracks[1];
    tr.comp = true; tr.compThr = -30; tr.auto['set:compRatio'] = [{ s: 0, v: 0.1 }, { s: 63, v: 0.9 }]; k.commit();
    const before = JSON.stringify(tr.auto), w0 = await window.qa.wins(k.S.project, [[0.05, 0.4], [3.6, 3.9], [7.55, 7.9]]);
    k.chain.stripToChain(tr); k.commit();
    const eq = tr.inserts.find(i => i.type === 'eq3'), cp = tr.inserts.find(i => i.type === 'comp');
    const moved = !!(eq && cp && tr.auto[`ins:${eq.id}:freq`]?.length === 2 && tr.auto[`ins:${cp.id}:ratio`]?.length === 2 && !tr.auto['set:eqMidF'] && !tr.auto['set:compRatio']);
    const w1 = await window.qa.wins(k.S.project, [[0.05, 0.4], [3.6, 3.9], [7.55, 7.9]]);
    const can = k.chain.canRevert(tr), back = k.chain.chainToStrip(tr); k.commit();
    return { moved, can, back, same: JSON.stringify(tr.auto) === before, strip: tr.strip, w0: w0.map(x => x.l), w1: w1.map(x => x.l) };
  });
  expect(r.moved, 'les courbes doivent passer aux effets de la chaîne');
  expect(r.w0.every((x, i) => Math.abs(r.w1[i] / x - 1) < 0.01), `la conversion ne doit pas changer le son : ${r.w0.map(v => v.toFixed(4))} / ${r.w1.map(v => v.toFixed(4))}`);
  expect(r.can && r.back && r.same && r.strip === 'fixe', 'retour à la tranche fixe : ' + JSON.stringify([r.can, r.back, r.same, r.strip]));
  // Libellés traduits.
  for (const [l, a, c] of [['en', 'Mid freq.', 'Ratio'], ['es', 'Frec. med.', 'Ratio']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    const labels = await page.$$eval('.ahead option', o => o.map(x => x.textContent.replace(/\s*•$/, '')));   // « • » : réglage qui a une courbe
    expect(labels.includes(a) && labels.includes(c), `libellés en ${l} : ${labels.join(' | ')}`);
  }
  await page.evaluate(() => window.kh.setLang('fr'));
});

// ============ Suite (21/11/2026) : clips enregistrés à la volée dans le Live ============
/** Live à 240 BPM (une mesure = 1 s), prises d'une mesure ; renvoie l'identifiant de la piste d'instrument (piste 1). */
async function liveRecSetup(len = '1') {
  await S(() => { const p = window.kh.S.project; p.bpm = 240; p.metronome = false; window.kh.commit(); }); await tab('live');
  await page.selectOption('[data-role=livelen]', len);
  return S(() => window.kh.S.project.tracks[1].id);
}
const takeState = () => S(() => { const r = window.kh.engine.liveRec; return r ? { from: r.from, clipId: r.clipId } : null; });
test('LR01', 'Live', 'Enregistrer un clip à la volée : ● sur une piste, la prise part à la mesure, les notes jouées s’y rangent, puis le clip tourne en boucle', async () => {
  const tid = await liveRecSetup('1'), n0 = await S(() => window.kh.S.project.tracks[1].slots.filter(Boolean).length);
  expect(await S(() => window.kh.S.project.liveLen) === 1, 'longueur de prise non enregistrée');
  await page.click(`.lrec[data-rec="${tid}"]`);
  expect(await S(() => window.kh.engine.playing && window.kh.engine.mode === 'live'), 'le Live doit démarrer');
  await until(async () => (await takeState())?.from != null, 'la prise ne part pas');
  const st = await takeState();
  await until(() => page.$(`.lrec[data-rec="${tid}"].on`), 'bouton non allumé pendant la prise', 3000);
  expect(await page.$(`.lcell.recording[data-clip="${st.clipId}"]`), 'le clip qui se remplit n’est pas montré dans la grille');
  // Une note jouée environ un quart de mesure après le départ (4 pas à 240 BPM).
  await until(() => S(() => window.kh.engine.currentStep() - window.kh.engine.liveRec.from >= 3.6), 'position', 3000);
  await S(() => window.kh.noteOn(64, 0.9)); await sleep(200); await S(() => window.kh.noteOff(64));
  await until(async () => !(await takeState()), 'la prise ne se termine pas', 4000); await sleep(150);
  const r = await S(() => { const k = window.kh, tr = k.S.project.tracks[1], c = tr.slots.filter(Boolean)[tr.slots.filter(Boolean).length - 1]; return { n: tr.slots.filter(Boolean).length, c, act: k.engine.liveActive.get(tr.id)?.clipId }; });
  expect(r.n === n0 + 1 && r.c.len === 16 && r.c.patLen === 16, `clip créé : ${JSON.stringify([r.n, r.c.len])}`);
  expect(r.c.notes.length === 1 && r.c.notes[0].p === 64 && Math.abs(r.c.notes[0].s - 4) <= 1 && r.c.notes[0].l >= 1, 'note enregistrée : ' + JSON.stringify(r.c.notes));
  expect(r.act === r.c.id, 'le clip enregistré doit tourner aussitôt');
  await until(() => page.$(`.lcell.playing[data-clip="${r.c.id}"]`), 'le clip enregistré n’est pas marqué en lecture', 3000);
  await page.click('[data-act=stopall]'); await sleep(200);
  await page.keyboard.press('Control+z'); expect(await S(() => window.kh.S.project.tracks[1].slots.filter(Boolean).length) === n0, 'Annuler doit retirer la prise');
});
test('LR02', 'Live', 'Batterie : les pads joués pendant la prise remplissent le motif ; le clip enregistré sonne en boucle et se range dans la grille', async () => {
  await liveRecSetup('2');
  const did = await S(() => window.kh.S.project.tracks[0].id);
  await page.click(`.lrec[data-rec="${did}"]`); await until(async () => (await takeState())?.from != null, 'la prise ne part pas');
  await until(() => S(() => window.kh.engine.currentStep() - window.kh.engine.liveRec.from >= 0.5), 'position', 3000);
  await S(() => window.kh.padHit(0, 1)); await sleep(500); await S(() => window.kh.padHit(1, 0.6));
  await until(async () => !(await takeState()), 'la prise ne se termine pas', 5000);
  const c = await S(() => { const tr = window.kh.S.project.tracks[0]; return tr.slots.filter(Boolean)[tr.slots.filter(Boolean).length - 1]; });
  expect(c.len === 32 && c.drums[0].filter(Boolean).length === 1 && c.drums[1].filter(Boolean).length === 1, 'motif enregistré : ' + JSON.stringify([c.len, c.drums[0].filter(Boolean), c.drums[1].filter(Boolean)]));
  const k0 = c.drums[0].findIndex(Boolean), k1 = c.drums[1].findIndex(Boolean);
  expect(k0 <= 2 && k1 >= 6 && k1 <= 12 && Math.abs(c.drums[1][k1] - 0.6) < 0.01, `places et nuance des coups : kick ${k0}, caisse ${k1}`);
  const lv = await S(() => window.qa.level(1500)); expect(lv > 0.02, 'le clip enregistré doit sonner en boucle : ' + lv);
  await page.click('[data-act=stopall]'); await sleep(150);
  expect(await page.$(`.lcell[data-clip="${c.id}"]`), 'le clip enregistré doit être dans la grille de la vue Session');
  expect(!(await page.$(`.clip[data-id="${c.id}"]`)), 'la prise ne doit pas aller dans l’arrangement (V23 : grille séparée)');
});
test('LR03', 'Live', 'Un second appui abandonne la prise (rien n’est gardé, la musique continue) ; Arrêter pendant une prise garde ce qui a été joué', async () => {
  const tid = await liveRecSetup('4'), n0 = await S(() => window.kh.S.project.tracks[1].slots.filter(Boolean).length);
  await page.click('.lcell[data-clip] >> nth=0'); await sleep(300);
  await page.click(`.lrec[data-rec="${tid}"]`); await until(async () => (await takeState())?.from != null, 'la prise ne part pas');
  await page.click(`.lrec[data-rec="${tid}"]`); await sleep(200);
  expect(!(await takeState()) && await S(() => window.kh.S.project.tracks[1].slots.filter(Boolean).length) === n0, 'prise non abandonnée');
  expect(await S(() => window.kh.engine.playing && window.kh.engine.liveActive.size > 0), 'la musique doit continuer');
  expect(!(await page.$(`.lrec.on, .lrec.armed`)), 'bouton encore allumé');
  // Arrêter tout pendant une prise : ce qui a été joué est gardé (et annulable).
  await page.click(`.lrec[data-rec="${tid}"]`); await until(async () => (await takeState())?.from != null, 'la prise ne part pas');
  await until(() => S(() => window.kh.engine.currentStep() >= window.kh.engine.liveRec.from + 0.5), 'la prise n’a pas commencé à l’écoute', 3000);
  await S(() => window.kh.noteOn(67)); await sleep(150); await S(() => window.kh.noteOff(67));
  await page.click('[data-act=stopall]'); await sleep(200);
  const tr = await S(() => window.kh.S.project.tracks[1]);
  expect(tr.slots.filter(Boolean).length === n0 + 1 && tr.slots.filter(Boolean)[tr.slots.filter(Boolean).length - 1].notes.length === 1, 'la prise arrêtée doit garder sa note');
  // Une prise arrêtée sans rien jouer ne laisse pas de clip vide.
  await page.click(`.lrec[data-rec="${tid}"]`); await until(async () => (await takeState())?.from != null, 'la prise ne part pas');
  await page.click('[data-act=stopall]'); await sleep(200);
  expect(await S(() => window.kh.S.project.tracks[1].slots.filter(Boolean).length) === n0 + 1, 'clip vide laissé par une prise arrêtée');
});
test('LR04', 'Live', 'Au clavier : ● se déclenche avec Entrée ; une piste audio n’a pas de bouton ; longueur gardée dans le fichier ; textes traduits', async () => {
  const tid = await liveRecSetup('8');
  const aid = await S(() => window.kh.S.project.tracks.find(t => t.type === 'audio')?.id);
  if (aid) expect(!(await page.$(`.lrec[data-rec="${aid}"]`)), 'une piste audio ne doit pas proposer la prise à la volée');
  await page.focus(`.lrec[data-rec="${tid}"]`); await page.keyboard.press('Enter');
  await until(async () => (await takeState()) !== null, 'Entrée ne lance pas la prise', 3000);
  expect(await S(() => window.kh.engine.liveRec.bars) === 8 && await S(() => window.kh.S.selTrack) === tid, 'longueur ou piste jouée');
  expect(await page.getAttribute(`.lrec[data-rec="${tid}"]`, 'aria-pressed') === 'true', 'état lu par les lecteurs d’écran');
  await page.click('[data-act=stopall]'); await sleep(150);
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'livelen.khm'); await dl.saveAs(f);
  const saved = JSON.parse(fs.readFileSync(f, 'utf8')); expect(saved.project.liveLen === 8, 'longueur absente du fichier');
  delete saved.project.liveLen; const g = path.join(TMP, 'old-live.khm'); fs.writeFileSync(g, JSON.stringify(saved));
  await page.setInputFiles('#fProj', g); await sleep(400); expect(await S(() => window.kh.S.project.liveLen) === 2, 'valeur par défaut d’un ancien projet');
  for (const [l, w, row] of [['en', 'Record', 'Record'], ['es', 'Grabar', 'Grabar']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await tab('live');
    expect((await page.textContent('.lrec >> nth=0')).includes(w) && (await page.textContent('.lrecl')) === row, 'non traduit en ' + l);
  }
  await page.evaluate(() => window.kh.setLang('fr'));
});

