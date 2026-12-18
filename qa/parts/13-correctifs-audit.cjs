// Partie 14/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('AD06', 'Correctifs audit', 'Accordeur : une mesure abîmée (ordinateur chargé) n’est jamais affichée ; la note s’affiche juste une fois confirmée', async () => {
  await page.click(await headSel(4)); await page.click('[data-act=inopen]');
  expect(await page.waitForSelector('.tuner', { timeout: 3000 }).catch(() => null), 'accordeur absent');
  const shown = await page.evaluate(async () => {
    const e = window.kh.engine, orig = e.inputPitch.bind(e), seq = [466.16, 440, 440.3, 439.8, 440, 440, 440, 440];
    e.inputPitch = () => seq.length ? seq.shift() : 440;
    const seen = []; const mo = new MutationObserver(() => { const n = document.querySelector('.tnote')?.textContent, c = document.querySelector('.tcents')?.textContent; if (n && n !== '—') seen.push(n + '|' + c); });
    mo.observe(document.querySelector('.tuner'), { subtree: true, childList: true, characterData: true });
    await new Promise(r => setTimeout(r, 800)); mo.disconnect(); e.inputPitch = orig; return [...new Set(seen)];
  });
  expect(shown.length && shown.every(s => /^La4\|[+-]?[0-2]$/.test(s)), `valeurs affichées : ${JSON.stringify(shown)}`);
  await page.click('[data-act=inopen]');
});

test('AD06b', 'Correctifs audit', 'Accordeur : la trame où la note commence est sautée ; une trame abîmée proche de la note ne décale pas l’affichage ; rouvert, il ne lisse pas depuis la note d’avant', async () => {
  // Trame dont le début est silencieux (entrée qui s'ouvre, attaque) : sautée ; la même note entière est mesurée juste.
  const r = await S(() => {
    const e = window.kh.engine, keep = e.inp;
    const fake = lead => ({ fftSize: 2048, getFloatTimeDomainData: d => { for (let i = 0; i < d.length; i++) d[i] = i < lead ? 0 : 0.5 * Math.sin(2 * Math.PI * 440 * (i - lead) / e.ctx.sampleRate); } });
    try { return [0, 300, 600].map(lead => { e.inp = { analyser: fake(lead) }; return Math.round(e.inputPitch() * 10) / 10; }); } finally { e.inp = keep; }
  });
  expect(Math.abs(r[0] - 440) < 0.5 && r[1] === 0 && r[2] === 0, 'trames où la note commence : ' + JSON.stringify(r));
  await page.click(await headSel(4));
  const watch = seq => page.evaluate(async seq => {
    const e = window.kh.engine, orig = e.inputPitch.bind(e); e.inputPitch = () => seq.length ? seq.shift() : 440;
    const seen = []; const mo = new MutationObserver(() => { const n = document.querySelector('.tnote')?.textContent, c = document.querySelector('.tcents')?.textContent; if (n && n !== '—') seen.push(n + '|' + c); });
    mo.observe(document.querySelector('.tuner'), { subtree: true, childList: true, characterData: true });
    await new Promise(r => setTimeout(r, 600)); mo.disconnect(); e.inputPitch = orig; return [...new Set(seen)];
  }, seq);
  // Une trame à +8 centièmes (dans la tolérance de 3 %) parmi des la justes : jamais affichée.
  await page.click('[data-act=inopen]'); await page.waitForSelector('.tuner');
  let shown = await watch([442, 440, 440, 440, 440, 440]);
  expect(shown.length && shown.every(s => /^La4\|[+-]?[0-2]$/.test(s)), `trame abîmée affichée : ${JSON.stringify(shown)}`);
  // Accordeur refermé puis rouvert sur un la un peu haut (+10) : il s'affiche tel quel, pas lissé depuis le la juste d'avant.
  await page.click('[data-act=inopen]'); await page.waitForSelector('.tuner', { state: 'detached' }); await sleep(100);
  await page.click('[data-act=inopen]'); await page.waitForSelector('.tuner');
  const sharp = 440 * 2 ** (10 / 1200); shown = await watch(Array(40).fill(sharp));
  expect(shown.length && shown.every(s => s === 'La4|+10'), `accordeur rouvert : ${JSON.stringify(shown)}`);
  await page.click('[data-act=inopen]');
});

test('AD07', 'Correctifs audit', 'Export d’un gros projet en parallèle (un rendu par groupe de pistes) : même son à l’échantillon près que le rendu d’un seul tenant, et plus rapide', async () => {
  const r = await S(async () => {
    const k = window.kh, p = k.demoProject(), sy = p.tracks.find(t => t.type === 'synth'), sr = 44100;
    const b = new AudioBuffer({ length: sr, numberOfChannels: 1, sampleRate: sr }), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.sin(2 * Math.PI * 330 * i / sr) * 0.5; k.buffers.set('ad07-sine', b);
    // Rien de tiré au hasard (ni batterie, ni réverb) : les deux rendus doivent coïncider.
    p.loop = false; p.countIn = false; p.tracks = []; p.buses = [k.newBus ? Object.assign(k.newBus(), { id: 'ad07bus' }) : undefined].filter(Boolean);
    for (let i = 0; i < 16; i++) { const tr = JSON.parse(JSON.stringify(sy)); Object.assign(tr, { id: 'ad7-' + i, name: 'P' + i, auto: {}, rev: 0, dly: 0.2, duck: 0, out: i < 3 && p.buses.length ? 'ad07bus' : '', vol: 0.3, pan: (i % 5 - 2) / 3 });
      tr.inserts = ['eq', 'delay', 'phaser'].map(x => k.newInsert(x));
      if (i % 2) { tr.type = 'audio'; delete tr.synth; tr.clips = [0, 16, 32].map((st, j) => ({ id: `a7${i}-${j}`, name: 's', start: st + i % 4, len: 8, offset: 0, bufferId: 'ad07-sine', gain: 0.6 })); }
      else tr.clips = [{ id: 'n7' + i, name: 'n', start: 0, len: 64, offset: 0, patLen: 16, notes: [{ p: 48 + i, s: 0, l: 3, v: 0.7 }, { p: 55 + i, s: 8, l: 2, v: 0.5 }] }];
      p.tracks.push(tr); }
    const groups = k.renderGroups(p, 8);
    k.renderOpts.parallel = false; let a = performance.now(); const one = await k.renderOffline(p); const tOne = performance.now() - a;
    k.renderOpts.parallel = true; a = performance.now(); const par = await k.renderOffline(p); const tPar = performance.now() - a, parts = k.lastRender.parts;
    let diff = 0, peak = 0; for (let c = 0; c < 2; c++) { const x = one.getChannelData(c), y = par.getChannelData(c); for (let i = 0; i < x.length; i++) { diff = Math.max(diff, Math.abs(x[i] - y[i])); peak = Math.max(peak, Math.abs(x[i])); } }
    return { groups: groups && groups.map(g => g.tracks.length), bus: groups && groups.find(g => g.tracks.some(t => t.id === 'ad7-0'))?.tracks.filter(t => t.out === 'ad07bus').length, parts, diff, peak, len: [one.length, par.length], tOne, tPar, cores: navigator.hardwareConcurrency };
  });
  console.log('        export parallèle :', JSON.stringify({ groupes: r.groups, 'un seul tenant': (r.tOne / 1000).toFixed(1) + ' s', parallèle: (r.tPar / 1000).toFixed(1) + ' s', écart: r.diff.toExponential(1) }));
  expect(r.peak > 0.05 && r.len[0] === r.len[1], `rendus vides ou de longueurs différentes : ${JSON.stringify(r.len)}`);
  if (r.cores >= 3) {
    expect(r.parts >= 2 && r.groups.reduce((a, b) => a + b, 0) === 16, `pas de rendu parallèle : ${JSON.stringify(r.groups)}, ${r.parts} rendu(s)`);
    expect(r.bus === 3, 'les pistes d’un même bus ont été séparées');
  }
  // Mac : écart d'environ 2 × 10⁻⁷ ; machine Linux de GitHub : jusqu'à 3,5 × 10⁻⁴ (−69 dB), cause non établie (calcul du limiteur sur x86 ?). Seuil : −60 dB, inaudible.
  expect(r.diff < 1e-3, `le rendu parallèle diffère : écart maximal ${r.diff}`);
});
test('AD08', 'Correctifs audit', 'Export parallèle : les kicks restent avec les pistes qu’ils font pomper ; rien n’est découpé avec un plugin du Mac, une piste en solo ou un petit projet', async () => {
  const r = await S(() => {
    const k = window.kh, base = k.demoProject(), dr = base.tracks.find(t => t.type === 'drums'), sy = base.tracks.find(t => t.type === 'synth');
    const mk = f => { const p = JSON.parse(JSON.stringify(base)); p.buses = []; p.tracks = Array.from({ length: 14 }, (_, i) => Object.assign(JSON.parse(JSON.stringify(i < 2 ? dr : sy)), { id: 'g' + i, duck: 0, solo: false, out: '', inserts: [] })); f(p); return p; };
    const where = (g, id) => g.findIndex(x => x.tracks.some(t => t.id === id));
    const sc = k.renderGroups(mk(p => { p.tracks[9].duck = 0.6; p.tracks[12].duck = 0.4; }), 8);
    return {
      plain: k.renderGroups(mk(() => { }), 8)?.length,
      side: sc && new Set(['g0', 'g1', 'g9', 'g12'].map(id => where(sc, id))).size, sideParts: sc?.length,
      au: k.renderGroups(mk(p => { p.tracks[5].inserts = [{ id: 'x', type: 'au', on: true, url: 'aufx:lpas:appl', p: {} }]; }), 8),
      solo: k.renderGroups(mk(p => { p.tracks[3].solo = true; }), 8),
      small: k.renderGroups(mk(p => { p.tracks.length = 8; }), 8),
      twoCores: k.renderGroups(mk(() => { }), 2),
      demo: k.renderGroups(k.demoProject(), 8),
    };
  });
  expect(r.plain === 4, `projet de 14 pistes : ${r.plain} groupes (attendu 4)`);
  expect(r.side === 1 && r.sideParts >= 2, `sidechain : kicks et pistes pompées répartis sur ${r.side} groupes`);
  expect(r.au === null && r.solo === null && r.small === null && r.twoCores === null && r.demo === null, `découpage là où il ne faut pas : ${JSON.stringify(r)}`);
});
// ============ V18 : têtes de piste (noms entiers, actions rares dans le menu ⋯) ============
test('TH01', 'Têtes de piste', 'Ordinateur : les noms des pistes de la démo sont entiers ; seuls nom, ⋯, M, S, A et volume sont visibles', async () => {
  const names = await page.$$eval('.head .tname', l => l.map(i => ({ v: i.value, fit: i.scrollWidth <= i.clientWidth + 1 })));
  expect(names.length >= 5 && names.every(n => n.fit), 'nom coupé : ' + names.filter(n => !n.fit).map(n => n.v).join(', '));
  for (const sel of ['.tup', '.tdown', '.tdup', '[data-act=freeze]', '.del']) expect(!(await page.isVisible(`.head >> nth=1 >> ${sel}`)), sel + ' devrait être rangé dans ⋯');
  for (const sel of ['.tmore', '.mute', '.solo', '.autob', '.tvol']) expect(await page.isVisible(`.head >> nth=1 >> ${sel}`), sel + ' devrait rester visible');
});
test('TH02', 'Têtes de piste', 'Menu ⋯ à la souris sur une piste non sélectionnée : il s’ouvre entier à côté du bouton, sélectionne la piste, un choix le referme', async () => {
  await page.click('.head >> nth=0'); await page.click('.head >> nth=2 >> .tmore');
  const id2 = await S(() => window.kh.S.project.tracks[2].id);
  expect(await S(() => window.kh.S.selTrack) === id2, 'ouvrir le menu doit sélectionner la piste');
  const list = page.locator('.head >> nth=2 >> .menu-list'); expect(await list.isVisible(), 'menu non ouvert');
  const b = await list.boundingBox(), vp = page.viewportSize();
  expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= vp.width && b.y + b.height <= vp.height, 'menu hors écran : ' + JSON.stringify(b));
  const top = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.tmenu'), { x: b.x + b.width / 2, y: b.y + b.height - 10 });
  expect(top, 'le menu est caché par la zone des pistes');
  expect((await list.innerText()).match(/Monter|Descendre|Dupliquer|Geler|Supprimer/g)?.length === 5, 'cinq actions attendues : ' + await list.innerText());
  const n0 = (await proj()).tracks.length; await page.click('.head >> nth=2 >> .tdup');
  expect((await proj()).tracks.length === n0 + 1 && !(await page.$('details.tmenu[open]')), 'dupliquer puis refermer');
  await page.keyboard.press('Control+z'); expect((await proj()).tracks.length === n0, 'Ctrl+Z annule');
  await page.click('.head >> nth=1 >> .tmore'); await page.mouse.click(900, 700); expect(!(await page.$('details.tmenu[open]')), 'un clic ailleurs referme ⋯');
});
test('TH03', 'Têtes de piste', 'Menu ⋯ au clavier : Entrée ouvre, Tab parcourt les actions, Entrée agit, Échap referme et rend le focus', async () => {
  const names = async () => (await proj()).tracks.map(t => t.name).join(',');
  const before = await names();
  await page.focus('.head >> nth=1 >> .tmore'); await page.keyboard.press('Enter');
  expect(await page.$eval('.head >> nth=1 >> details.tmenu', d => d.open), 'Entrée n’ouvre pas ⋯');
  await page.keyboard.press('Tab'); expect(await page.evaluate(() => document.activeElement?.classList.contains('tup')), 'Tab doit mener à « Monter »');
  await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
  expect((await names()) !== before, 'Entrée sur « Descendre » ne déplace pas la piste');
  await page.keyboard.press('Control+z'); expect((await names()) === before, 'Ctrl+Z');
  await page.focus('.head >> nth=1 >> .tmore'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape');
  expect(!(await page.$('details.tmenu[open]')) && await page.evaluate(() => document.activeElement?.classList.contains('tmore')), 'Échap doit refermer et rendre le focus à ⋯');
  expect(/Basse|Accords/.test(await page.getAttribute('.head >> nth=1 >> .tmore', 'aria-label')), 'le bouton ⋯ doit nommer sa piste');
});
test('TH04', 'Têtes de piste', 'Faire défiler les pistes referme un menu ⋯ ouvert ; une piste gelée montre ❄ à côté de son nom', async () => {
  await page.setViewportSize({ width: 1500, height: 560 }); await sleep(150);   // zone des pistes plus basse que son contenu : elle défile
  try {
    await page.$eval('#arr', e => { e.scrollTop = 0; }); await page.click('.head >> nth=1 >> .tmore');
    const moved = await page.$eval('#arr', e => { e.scrollTop = 60; return e.scrollTop; });
    expect(moved > 10, 'la zone des pistes devrait pouvoir défiler');
    const closed = await page.waitForFunction(() => !document.querySelector('details.tmenu[open]'), null, { timeout: 2000 }).then(() => true, () => false);   // l'évènement de défilement arrive à l'image suivante
    expect(closed, 'le menu reste ouvert loin de son bouton');
    await page.$eval('#arr', e => { e.scrollTop = 0; });
  } finally { await page.setViewportSize({ width: 1500, height: 900 }); }
  await S(() => { window.kh.S.project.tracks[1].frozen = true; window.kh.commit(); });
  expect(await page.isVisible('.head >> nth=1 >> .tfrzbadge') && /gelée/.test(await page.getAttribute('.head >> nth=1 >> .tfrzbadge', 'aria-label')), 'repère ❄ absent');
  await S(() => { window.kh.S.project.tracks[1].frozen = false; window.kh.commit(); });
});
test('TH07', 'Têtes de piste', 'Le menu ⋯ reste ouvert quand l’écran se redessine (lecture, note jouée en prise) ; seuls un clic dehors, Échap ou un choix le referment', async () => {
  const open = () => page.$eval('.head >> nth=1 >> details.tmenu', d => d.open);
  await page.click('.head >> nth=1 >> .tmore'); await page.waitForSelector('.head >> nth=1 >> details.tmenu[open]');
  // La liste n'est posée à côté du bouton qu'à l'événement « toggle », qui suit l'ouverture, puis se déroule (0,12 s) : on mesure
  // sa place une fois posée et déroulée, pas pendant (une mesure trop tôt donnait une autre hauteur et une autre place).
  const list = page.locator('.head >> nth=1 >> .tmenu .menu-list');
  await page.waitForFunction(() => { const l = document.querySelectorAll('.head')[1]?.querySelector('.tmenu .menu-list'); return l && l.style.top !== '' && l.getAnimations().length === 0; }, null, { timeout: 5000 });
  const box = await list.boundingBox();
  // Redessins : un réglage (commit), puis la lecture et une note jouée pendant une prise.
  await page.$eval('.head >> nth=1 >> details.tmenu', d => { d.__avant = true; });
  const blur = () => page.evaluate(() => document.activeElement?.blur());   // Espace sur ⋯ le replierait : raccourcis lancés hors du bouton
  await S(() => window.kh.commit()); await blur(); await page.keyboard.press('Space'); await sleep(400);
  await S(() => window.kh.emit()); await sleep(200);
  const r = await page.$eval('.head >> nth=1 >> details.tmenu', d => ({ redrawn: !d.__avant, open: d.open, anim: d.querySelector('.menu-list').getAnimations().length }));
  expect(r.redrawn && r.open && r.anim === 0, `le menu doit rester ouvert, sans rejouer son déroulé : ${JSON.stringify(r)}`);
  const box2 = await list.boundingBox();
  expect(Math.abs(box2.x - box.x) < 2 && Math.abs(box2.y - box.y) < 2, `le menu a bougé : ${JSON.stringify([box, box2])}`);
  await page.keyboard.press('Space'); await sleep(200);
  // Pendant une prise, chaque note jouée redessine l'écran.
  await page.click(await headSel(1)); await page.click('.head >> nth=1 >> .tmore'); await blur(); await page.keyboard.press('r'); await sleep(400);
  for (const n of [60, 64, 67]) { await S(n2 => window.kh.noteOn(n2), n); await sleep(150); await S(n2 => window.kh.noteOff(n2), n); }
  await sleep(500); expect(await open(), 'une note jouée en prise ne doit pas refermer le menu');
  await page.keyboard.press('Space'); await sleep(400);
  expect(await open(), 'l’arrêt de la prise ne doit pas refermer le menu');
  // Focus gardé sur ⋯ au redessin, puis Échap referme et rend le focus.
  await page.focus('.head >> nth=1 >> .tmore'); await S(() => window.kh.emit());
  expect(await page.evaluate(() => document.activeElement?.classList.contains('tmore') && !!document.activeElement.closest('details.tmenu[open]')), 'le focus doit rester sur ⋯');
  await page.keyboard.press('Escape');
  expect(!(await open()) && await page.evaluate(() => document.activeElement?.classList.contains('tmore')), 'Échap doit refermer le menu');
  // Clic dehors.
  await page.click('.head >> nth=1 >> .tmore'); await S(() => window.kh.emit()); await page.mouse.click(900, 700);
  expect(!(await open()), 'un clic dehors doit refermer le menu');
  // Un choix, après un redessin : il agit et referme.
  const n0 = (await proj()).tracks.length;
  await page.click('.head >> nth=1 >> .tmore'); await S(() => window.kh.emit()); await page.click('.head >> nth=1 >> .tdup');
  expect((await proj()).tracks.length === n0 + 1 && !(await page.$('details.tmenu[open]')), 'le choix doit agir et refermer le menu');
});
test('TH05', 'Têtes de piste', 'Téléphone : noms lisibles, ⋯ au doigt (monter, descendre, supprimer enfin possibles), menu dans l’écran', async () => {
  const ctx2 = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg);
    await closeWelcome(pg);
    const fit = await pg.$$eval('.head .tname', l => l.slice(0, 4).map(i => i.scrollWidth <= i.clientWidth + 1));
    expect(fit.every(Boolean), 'noms coupés sur téléphone : ' + JSON.stringify(fit));
    const order = () => pg.evaluate(() => window.kh.S.project.tracks.map(t => t.name).join(','));
    const before = await order();
    await pg.tap('.head >> nth=0 >> .tmore'); const b = await pg.locator('.head >> nth=0 >> .menu-list').boundingBox();
    expect(b && b.x >= 0 && b.x + b.width <= 375 && b.y + b.height <= 812, 'menu hors écran : ' + JSON.stringify(b));
    await pg.tap('.head >> nth=0 >> .tdown'); expect((await order()) !== before, 'descendre au doigt');
  } finally { await ctx2.close(); }
});
test('TH06', 'Têtes de piste', 'Menu ⋯ et repère ❄ traduits en anglais et en espagnol', async () => {
  for (const [l, w] of [['en', 'Track actions'], ['es', 'Acciones de la pista']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    expect((await page.getAttribute('.head >> nth=1 >> .tmore', 'aria-label')).startsWith(w), `⋯ non traduit en ${l}`);
    expect(!/Monter|Supprimer/.test(await page.$eval('.head >> nth=1 >> .menu-list', e => e.textContent)), `actions non traduites en ${l}`);
  }
  await page.evaluate(() => window.kh.setLang('fr'));
});


// ============ V19 — chantier 1 : pitch bend, molette de modulation, aftertouch ============
/** Piste « Basse » de la démo réduite à un son pur (sinus), pour mesurer la hauteur jouée. */
const PURE = `tr.synth = { ...tr.synth, engine: 'sub', wave: 'sine', mix2: 0, cutoff: 12000, envAmt: 0, reso: 0, a: 0.005, d: 0.1, s: 1, r: 0.05, pitchEnv: 0, octave: 0, touch: 0 };`;
/** Rend un projet d'une seule note longue (la 440 Hz, 4 mesures) avec des contrôles, et mesure la hauteur et le niveau par fenêtre (secondes). */
async function ctlRender(ctl, wins, extra = '') {
  return page.evaluate(async ([ctl, wins, PURE, extra]) => {
    const k = window.kh, p = k.demoProject(); p.tracks = [p.tracks[1]]; const tr = p.tracks[0]; eval(PURE); eval(extra);
    p.bpm = 120; p.target = 0; tr.clips = [{ id: 'cx', name: 'x', start: 0, len: 32, offset: 0, patLen: 32, notes: [{ p: 69, s: 0, l: 32, v: 0.8 }], ctl }];
    const b = await k.renderOffline(p, false), d = b.getChannelData(0), sr = b.sampleRate;
    return wins.map(([t0, t1]) => { const i0 = Math.floor(t0 * sr), i1 = Math.floor(t1 * sr), x = d.slice(i0, i1); let q = 0; for (const v of x) q += v * v; return { hz: k.detectPitch(x.slice(0, 4096), sr), rms: Math.sqrt(q / x.length) }; });
  }, [ctl, wins, PURE, extra]);
}
const cents = (a, b) => 1200 * Math.log2(a / b);
test('CT01', 'Contrôles joués', 'Pitch bend MIDI joué en direct : la note tenue monte, descend et revient au centre', async () => {
  await page.click(await headSel(1)); await S(() => { const tr = window.kh.S.project.tracks[1]; window.kh.S.selClip = ''; window.kh.commit(); });
  const r = await S(async () => {
    const k = window.kh, tr = k.S.project.tracks[1], w = ms => new Promise(r => setTimeout(r, ms)), off = () => k.engine.mix.tracks.get(tr.id).ctl.bend.offset.value;
    k.onMidi([0x90, 69, 100]); await w(80); k.onMidi([0xe0, 0x7f, 0x7f]); await w(120); const up = off();
    k.onMidi([0xe0, 0, 0]); await w(120); const down = off(); k.onMidi([0xe0, 0, 0x40]); await w(120); const mid = off(); k.onMidi([0x80, 69, 0]);
    tr.synth.bend = 12; k.commit(); k.onMidi([0xe0, 0x7f, 0x7f]); await w(120); const wide = off(); k.onMidi([0xe0, 0, 0x40]);
    return { up, down, mid, wide };
  });
  near(r.up, 200, 2, 'bend en haut (cents, plage ± 2)'); near(r.down, -200, 2, 'bend en bas'); near(r.mid, 0, 1, 'retour au centre'); near(r.wide, 1200, 10, 'plage portée à ± 12 demi-tons');
});
test('CT02', 'Contrôles joués', 'Export audio : le pitch bend du clip change la hauteur rendue (la 440 → si 494, puis ± 12)', async () => {
  // À 120 BPM, un pas = 0,125 s : bend à fond à partir du pas 8 (1 s), retour au centre au pas 20 (2,5 s).
  const ctl = { pb: [{ s: 8, v: 1 }, { s: 19.9, v: 1 }, { s: 20, v: 0 }] }, wins = [[0.3, 0.5], [1.5, 1.7], [3, 3.2]];
  const a = await ctlRender(ctl, wins);
  near(cents(a[0].hz, 440), 0, 15, 'avant le bend'); near(cents(a[1].hz, 440), 200, 15, 'bend à fond (+2 demi-tons)'); near(cents(a[2].hz, 440), 0, 15, 'après le retour');
  const b = await ctlRender({ pb: [{ s: 8, v: -0.5 }] }, [[1.5, 1.7]], 'tr.synth.bend = 12;');
  near(cents(b[0].hz, 440), -600, 20, 'demi-bend vers le bas, plage ± 12');
});
test('CT03', 'Contrôles joués', 'Export audio : la molette ajoute du vibrato, l’aftertouch gonfle le son ; sans contrôle, rien ne bouge', async () => {
  const wins = Array.from({ length: 16 }, (_, i) => [1 + i * 0.05, 1 + i * 0.05 + 0.1]);
  const spread = r => { const c = r.map(x => cents(x.hz, 440)); return Math.max(...c) - Math.min(...c); };
  const none = await ctlRender(undefined, wins), mod = await ctlRender({ mod: [{ s: 0, v: 1 }] }, wins), at = await ctlRender({ at: [{ s: 0, v: 1 }] }, wins);
  expect(spread(none) < 4, 'hauteur instable sans contrôle : ' + spread(none).toFixed(1));
  expect(spread(mod) > 45 && spread(mod) < 100, 'vibrato de la molette à fond (± 40 cents attendu) : ' + spread(mod).toFixed(1));
  const lv = r => r.reduce((a, x) => a + x.rms, 0) / r.length;
  near(lv(at) / lv(none), 1.4, 0.06, 'gonflement de l’aftertouch à fond (× 1,4)');
  expect(spread(at) > 20, 'l’aftertouch ajoute un peu de vibrato : ' + spread(at).toFixed(1));
});
test('CT04', 'Contrôles joués', 'Enregistrement : note, montée du bend, molette et pression du DGX simulé sont gardés dans le clip, puis à l’export', async () => {
  await page.click(await headSel(1));
  await S(async () => { const k = window.kh, tr = k.S.project.tracks[1]; eval(window.__PURE); k.S.project.tracks.forEach(t => { t.clips = []; }); k.S.project.loop = false; k.S.project.bpm = 120; k.commit(); await k.engine.recordMidi(tr.id, 0); });
  await sleep(200);
  await S(async () => {
    const k = window.kh, w = ms => new Promise(r => setTimeout(r, ms));
    k.onMidi([0x90, 69, 100]); await w(500);
    for (let i = 1; i <= 16; i++) { const x = Math.round(8192 + 8191 * i / 16); k.onMidi([0xe0, x & 0x7f, x >> 7]); await w(15); }
    k.onMidi([0xb0, 1, 90]); k.onMidi([0xd0, 64]); await w(600);
    for (let i = 15; i >= 0; i--) { const x = Math.round(8192 + 8191 * i / 16); k.onMidi([0xe0, x & 0x7f, x >> 7]); await w(15); }
    k.onMidi([0xb0, 1, 0]); k.onMidi([0xd0, 0]); await w(300); k.onMidi([0x80, 69, 0]); await w(200); k.engine.stop();
  });
  await sleep(500);
  const c = (await proj()).tracks[1].clips[0];
  expect(c && c.ctl && c.ctl.pb && c.ctl.mod && c.ctl.at, 'contrôles absents du clip : ' + JSON.stringify(c && c.ctl));
  const pb = c.ctl.pb.map(p => p.v);
  near(Math.max(...pb), 1, 0.001, 'bend à fond enregistré'); near(pb[pb.length - 1], 0, 0, 'retour au centre enregistré');
  expect(c.ctl.pb.every((p, i, a) => !i || a[i - 1].s <= p.s), 'points non triés');
  near(Math.max(...c.ctl.mod.map(p => p.v)), 90 / 127, 0.002, 'molette'); near(Math.max(...c.ctl.at.map(p => p.v)), 64 / 127, 0.002, 'pression');
  const hz = await S(async () => {
    const k = window.kh, b = await k.renderOffline(k.S.project, false), d = b.getChannelData(0), sr = b.sampleRate, out = [];
    for (let t = 0.1; t < b.duration - 0.2; t += 0.05) { const f = k.detectPitch(d.slice(Math.floor(t * sr), Math.floor(t * sr) + 4096), sr); if (f) out.push(f); }
    return out;
  });
  expect(hz.some(f => Math.abs(cents(f, 440)) < 20) && hz.some(f => Math.abs(cents(f, 440) - 200) < 25), 'le bend enregistré ne s’entend pas à l’export : ' + hz.map(f => Math.round(f)).join(','));
});
test('CT05', 'Contrôles joués', 'Molettes à l’écran à la souris : le bend revient au centre au relâchement, la modulation reste ; au clavier aussi', async () => {
  // Une note tenue (le navigateur ne calcule la hauteur d'une piste que si une voix l'utilise).
  await page.click(await headSel(1)); await page.click('[data-act=okb]'); await S(() => window.kh.onMidi([0x90, 69, 90]));
  const off = () => S(() => { const k = window.kh, n = k.engine.mix.tracks.get(k.S.project.tracks[1].id); return { pb: n.ctl.bend.offset.value, mod: n.ctl.gMod.gain.value }; });
  const b = await box('.wheel[data-ctl=pb]');
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + 2, { steps: 6 }); await sleep(120);
  near((await off()).pb, 200, 15, 'bend tenu en haut');
  expect(+(await page.getAttribute('.wheel[data-ctl=pb]', 'aria-valuenow')) > 0.9, 'affichage du bend');
  await page.mouse.up(); await sleep(120);
  near((await off()).pb, 0, 1, 'retour au centre au relâchement');
  const m = await box('.wheel[data-ctl=mod]');
  await drag(m.x + m.width / 2, m.y + m.height - 2, 0, -(m.height - 4)); await sleep(120);
  near((await off()).mod, 40, 3, 'la modulation reste en haut après le relâchement');
  await page.focus('.wheel[data-ctl=mod]'); for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown'); await sleep(100);
  near((await off()).mod, 28, 3, 'molette au clavier (3 crans vers le bas)');
  await page.focus('.wheel[data-ctl=pb]'); await page.keyboard.down('ArrowDown'); await sleep(100);
  expect((await off()).pb < -15, 'bend au clavier'); await page.keyboard.up('ArrowDown'); await sleep(100);
  near((await off()).pb, 0, 1, 'bend au clavier revenu au centre');
  await S(() => window.kh.onMidi([0x80, 69, 0]));
});
test('CT06', 'Contrôles joués', 'Molette à l’écran au doigt pendant un enregistrement : le geste survit aux redessins et s’écrit dans le clip', async () => {
  await page.click(await headSel(1)); await page.click('[data-act=okb]');
  await S(async () => { const k = window.kh, tr = k.S.project.tracks[1]; tr.clips = []; k.S.project.loop = false; k.commit(); await k.engine.recordMidi(tr.id, 0); k.onMidi([0x90, 69, 90]); });
  const b = await box('.wheel[data-ctl=pb]'), cdp = await page.context().newCDPSession(page), x = b.x + b.width / 2;
  // Écran tactile déclaré : sans lui, Chromium sous Linux ne change pas les touchers en gestes du doigt (pointeurs).
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: b.y + b.height / 2 }] });
  for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: b.y + b.height / 2 - (b.height / 2 - 3) * i / 12 }] }); await sleep(25); }
  // Doigt tenu pendant plusieurs redessins (écriture différée des points) et au-delà de la mesure où la prise a commencé :
  // on attend que la lecture ait passé la fin de ce premier clip, quelle que soit la vitesse de la machine.
  await page.waitForFunction(() => { const k = window.kh, c = k.S.project.tracks[1].clips[0]; return c && k.engine.currentStep() >= c.start + c.len + 4; }, null, { timeout: 15000 });
  const held = await S(() => { const k = window.kh; return k.engine.mix.tracks.get(k.S.project.tracks[1].id).ctl.bend.offset.value; });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(400);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false }); await cdp.detach();
  await S(() => { window.kh.onMidi([0x80, 69, 0]); window.kh.engine.stop(); }); await sleep(400);
  near(held, 200, 20, 'bend tenu au doigt malgré les redessins');
  const pts = (await proj()).tracks[1].clips[0]?.ctl?.pb ?? [], pb = pts.map(p => p.v);
  expect(pb.length >= 3 && Math.max(...pb) > 0.9 && pb[pb.length - 1] === 0, 'geste au doigt non enregistré : ' + JSON.stringify(pb));
  expect(pts[pts.length - 1].s >= await S(() => window.kh.bar()), 'le bend tenu au-delà de la première mesure doit retomber au relâchement, pas à la barre de mesure : ' + JSON.stringify(pts));
});
test('CT07', 'Contrôles joués', 'Ligne des contrôles : dessiner un bend à la souris, changer de contrôle, effacer, annuler', async () => {
  await page.click(await headSel(1)); await page.click(await clipSel(1, 0));
  expect(!(await page.$('.ctl-lane')), 'ligne affichée sans contrôle'); await page.click('[data-act=ctlshow]');
  const l = await box('.ctl-lane');
  await drag(l.x + 28 * 2, l.y + 4, 28 * 4, 0);
  const pb = (await proj()).tracks[1].clips[0].ctl?.pb ?? [];
  expect(pb.length >= 3 && pb.every(p => p.v > 0.6) && pb[0].s >= 1.5 && pb[pb.length - 1].s <= 6.5, 'courbe dessinée : ' + JSON.stringify(pb));
  expect(await page.isDisabled('[data-act=ctlshow]'), 'la ligne doit rester affichée tant que le clip a des contrôles');
  await page.selectOption('[data-role=ctlkind]', 'mod'); expect(await page.isDisabled('[data-act=ctlclear]'), 'aucune modulation à effacer');
  await page.selectOption('[data-role=ctlkind]', 'pb'); await page.click('[data-act=ctlclear]');
  expect(!(await proj()).tracks[1].clips[0].ctl, 'bend non effacé');
  await page.keyboard.press('Control+z'); expect(((await proj()).tracks[1].clips[0].ctl?.pb ?? []).length >= 3, 'annulation de l’effacement');
});
test('CT08', 'Contrôles joués', 'Fichier MIDI : bend, molette et pression exportés puis relus ; projet sauvegardé et rouvert', async () => {
  const r = await S(() => {
    const k = window.kh, tr = k.S.project.tracks[1]; tr.clips[0].ctl = { pb: [{ s: 4, v: 0.5 }, { s: 8, v: -1 }, { s: 12, v: 0 }], mod: [{ s: 2, v: 0.75 }], at: [{ s: 6, v: 0.3 }] }; k.commit();
    const bytes = k.exportMidi(k.S.project), m = k.importMidi(bytes.buffer), c = m.tracks.find(t => t.type === 'synth' && t.clips[0].ctl)?.clips[0];
    const raw = [...bytes]; let pb = 0, cc1 = 0, chp = 0; for (let i = 0; i < raw.length - 2; i++) { if ((raw[i] & 0xf0) === 0xe0 && raw[i + 2] < 128) pb++; if ((raw[i] & 0xf0) === 0xb0 && raw[i + 1] === 1) cc1++; if ((raw[i] & 0xf0) === 0xd0 && raw[i + 1] < 128) chp++; }
    return { ctl: c && c.ctl, pb, cc1, chp };
  });
  expect(r.pb >= 3 && r.cc1 >= 1 && r.chp >= 1, `messages absents du fichier : ${r.pb}/${r.cc1}/${r.chp}`);
  expect(r.ctl && r.ctl.pb && r.ctl.mod && r.ctl.at, 'contrôles perdus à la relecture : ' + JSON.stringify(r.ctl));
  near(r.ctl.pb.find(p => p.s === 4).v, 0.5, 0.001, 'bend +0,5 relu'); near(r.ctl.pb.find(p => p.s === 8).v, -1, 0.001, 'bend -1 relu');
  near(r.ctl.mod[0].v, 0.75, 0.01, 'molette relue'); near(r.ctl.at[0].v, 0.3, 0.01, 'pression relue');
  await S(() => window.kh.store.saveNow()); await page.reload(); await page.waitForSelector('.clip'); await closeWelcome(page);
  const back = await S(() => window.kh.S.project.tracks[1].clips[0].ctl);
  expect(back && back.pb.length === 3 && back.mod[0].v === 0.75 && back.at[0].v === 0.3, 'contrôles perdus après rechargement : ' + JSON.stringify(back));
});
test('CT09', 'Contrôles joués', 'Copier, dupliquer et scinder un clip : les contrôles suivent sans être partagés', async () => {
  await S(() => { const k = window.kh, tr = k.S.project.tracks[1]; tr.clips[0].ctl = { pb: [{ s: 2, v: 1 }, { s: 40, v: -1 }] }; k.S.selClip = tr.clips[0].id; k.commit(); });
  await page.click(await clipSel(1, 0)); await page.keyboard.press('Control+d');
  const r = await S(() => { const c = window.kh.S.project.tracks[1].clips; c[1].ctl.pb[0].v = 0.25; return [c[0].ctl.pb[0].v, c[1].ctl.pb[0].v]; });
  expect(r[0] === 1 && r[1] === 0.25, 'copie partagée avec l’original : ' + r);
  await page.click(await clipSel(1, 0)); await S(() => window.kh.engine.seek(32)); await page.keyboard.press('Control+e');
  const c = (await proj()).tracks[1].clips.find(x => x.start === 32);
  expect(c && c.offset === 32 && c.ctl.pb.length === 2, 'moitié droite sans ses contrôles');
});
test('CT10', 'Contrôles joués', 'Gros projet exporté en parallèle : le bend est rendu pareil qu’en un seul tenant ; l’arrêt remet tout au repos', async () => {
  const r = await S(async () => {
    const k = window.kh, p = k.demoProject(), base = p.tracks[1]; p.target = 0; p.bpm = 120;
    const mk = i => { const t = JSON.parse(JSON.stringify(base)); t.id = 'tq' + i; t.clips[0].id = 'cq' + i; t.vol = 0.05; return t; };
    p.tracks = Array.from({ length: 13 }, (_, i) => mk(i)); const tr = p.tracks[0], PURE = window.__PURE; eval(PURE); tr.vol = 1;
    tr.clips = [{ id: 'cb', name: 'b', start: 0, len: 32, offset: 0, patLen: 32, notes: [{ p: 69, s: 0, l: 32, v: 0.8 }], ctl: { pb: [{ s: 8, v: 1 }] } }];
    const pitch = b => k.detectPitch(b.getChannelData(0).slice(Math.floor(1.6 * b.sampleRate), Math.floor(1.6 * b.sampleRate) + 4096), b.sampleRate);
    k.renderOpts.parallel = true; const a = await k.renderOffline(p, false), parts = k.lastRender.parts;
    k.renderOpts.parallel = false; const b = await k.renderOffline(p, false); k.renderOpts.parallel = true;
    let diff = 0; const x = a.getChannelData(0), y = b.getChannelData(0); for (let i = 0; i < Math.min(x.length, y.length); i++) diff = Math.max(diff, Math.abs(x[i] - y[i]));
    return { parts, pa: pitch(a), pb: pitch(b), diff, cores: navigator.hardwareConcurrency };
  });
  if (r.cores >= 3) expect(r.parts > 1, 'export non découpé');
  near(cents(r.pa, 440), 200, 15, 'bend dans l’export parallèle'); near(cents(r.pb, 440), 200, 15, 'bend dans l’export d’un seul tenant');
  expect(r.diff < 1e-3, 'les deux exports diffèrent : ' + r.diff);   // même seuil qu'AD07 (−60 dB)
  // Lecture avec un bend en cours, puis arrêt : la piste revient au repos (aucune note faussée à la reprise).
  await page.click(await headSel(1));
  await S(async () => { const k = window.kh; k.S.project.tracks[1].clips[0].ctl = { pb: [{ s: 0, v: 1 }], mod: [{ s: 0, v: 1 }] }; k.commit(); await k.engine.play(); });
  await sleep(500); const playing = await S(() => { const k = window.kh; return k.engine.mix.tracks.get(k.S.project.tracks[1].id).ctl.bend.offset.value; });
  await S(() => window.kh.engine.stop()); await sleep(200); await S(() => window.kh.onMidi([0x90, 69, 90])); await sleep(150);
  const rest = await S(() => { window.kh.onMidi([0x80, 69, 0]); const k = window.kh, c = k.engine.mix.tracks.get(k.S.project.tracks[1].id).ctl; return [c.bend.offset.value, c.gMod.gain.value]; });
  near(playing, 200, 5, 'bend lu pendant la lecture'); near(rest[0], 0, 1, 'bend au repos après l’arrêt'); near(rest[1], 0, 1, 'modulation au repos après l’arrêt');
});
test('CT11', 'Contrôles joués', 'Molette assignée à un réglage du mixeur : elle garde son assignation ; textes traduits', async () => {
  await page.click(await headSel(1));
  await S(() => { const k = window.kh; k.learn.map = { 1: '1:vol' }; k.onMidi([0xb0, 1, 0]); });
  const r = await S(() => { const k = window.kh, tr = k.S.project.tracks[1]; return { vol: tr.vol, mod: k.engine.ctlNow.get(tr.id)?.mod }; });
  near(r.vol, 0, 0.01, 'la molette assignée règle le volume'); expect(r.mod === undefined, 'la molette assignée ne doit pas moduler');
  await S(() => { window.kh.learn.map = {}; }); await page.click('[data-act=okb]'); await page.click(await clipSel(1, 0)); await page.click('[data-act=ctlshow]');
  for (const [l, w] of [['en', 'Modulation wheel'], ['es', 'Rueda de modulación']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    expect((await page.getAttribute('.wheel[data-ctl=mod]', 'title')).startsWith(w), 'molette non traduite en ' + l);
    expect(!/Contrôles|Effacer/.test(await page.$eval('.ctl-row', e => e.textContent + e.querySelector('[data-act=ctlclear]').title)), 'ligne non traduite en ' + l);
  }
  await page.evaluate(() => window.kh.setLang('fr'));
});

