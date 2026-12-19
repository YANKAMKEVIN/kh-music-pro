// Partie 13/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('FZ06', 'Gel de piste', 'Le général (volume, égaliseur, filtre, largeur) ne s’applique qu’une fois à une piste gelée : même niveau qu’avant le gel', async () => {
  // Général à 50 %, graves et aigus du général poussés, filtre du général fermé à moitié, largeur réduite : avant le correctif,
  // la piste gelée passait deux fois par tout cela (environ 6 dB plus bas pour le seul volume).
  await S(() => { const k = window.kh, p = k.S.project; p.master = 0.5; p.mLow = 6; p.mHigh = 4; p.filter = -0.4; p.width = 0.5; p.tracks[1].vol = 0.9; k.commit(); });
  const before = await levels();
  await clickIn(await freezeBtn(1)); await page.waitForFunction(() => window.kh.S.project.tracks[1].frozen, null, { timeout: 30000 });
  const d = lvDiff(before, await levels());
  expect(d < 0.3, `le morceau gelé doit garder son niveau (écart max ${d.toFixed(2)} dB par demi-seconde)`);
  // Le rendu du gel s'arrête avant le général : changer ensuite le général change la piste gelée comme l'originale.
  await S(() => { const k = window.kh; k.S.project.master = 1; k.S.project.mLow = 0; k.commit(); });
  const frozen = await levels();
  await clickIn(await freezeBtn(1)); await page.waitForFunction(() => !window.kh.S.project.tracks[1].frozen, null, { timeout: 30000 });
  const d2 = lvDiff(frozen, await levels());
  expect(d2 < 0.3, `après un changement du général, gelé et dégelé doivent sonner pareil (écart ${d2.toFixed(2)} dB)`);
});

// ============ Performance des gros projets (V17) ============
/** Projet de 40 pistes (12 batteries, 20 instruments dont 8 enregistrés, 8 audio), chacune avec 3 effets (dont 10 réverbs), 8 mesures. */
const bigPerf = {};
const BIG = () => {
  const k = window.kh, p = k.demoProject(), [dr, sy] = [p.tracks[0], p.tracks[1]];
  const ids = ['r_piano', 'r_strings', 'r_epiano', 'r_church', 'r_brass', 'r_flute', 'r_nylon', 'r_choir'];
  window.qa.sine('big-sine');
  p.name = 'Gros projet'; p.loop = false; p.countIn = false; p.tracks = [];
  for (let i = 0; i < 40; i++) {
    const kind = i < 12 ? 'drums' : i < 32 ? 'synth' : 'audio', tr = JSON.parse(JSON.stringify(kind === 'drums' ? dr : sy));
    tr.id = 'big' + i; tr.name = 'Piste ' + (i + 1); tr.type = kind; tr.auto = {}; tr.out = '';
    tr.inserts = ['eq', 'delay', i % 4 ? 'phaser' : 'reverb'].map(t => k.newInsert(t));
    if (kind === 'synth') { if (i - 12 < 8) tr.synth = k.makeSynth(ids[i - 12]); tr.clips = [{ id: 'bc' + i, name: 'c', start: 0, len: 128, offset: 0, patLen: 16, notes: [{ p: 48 + (i % 12), s: 0, l: 4, v: 0.7 }, { p: 55 + (i % 12), s: 8, l: 4, v: 0.6 }] }]; }
    if (kind === 'drums') tr.clips = tr.clips.map((c, j) => ({ ...c, id: 'bd' + i + '-' + j }));
    if (kind === 'audio') { delete tr.synth; tr.clips = Array.from({ length: 8 }, (_, j) => ({ id: `ba${i}-${j}`, name: 'son', start: j * 16, len: 8, offset: 0, bufferId: 'big-sine', gain: 0.5 })); }
    tr.vol = 0.4; p.tracks.push(tr);
  }
  k.S.project = p; k.S.selTrack = p.tracks[12].id; k.S.selClip = p.tracks[12].clips[0].id; k.resetHistory(); k.commit();
};
test('PF01', 'Performance', 'Gros projet (40 pistes, 120 effets) : mesures chiffrées de la charge, du redessin de l’écran et de l’export ; l’écran reste rapide et la lecture se mesure', async () => {
  ignoreErr = /AudioContext encountered an error/;   // carte son virtuelle de GitHub (sans vrai périphérique) saturée par le gros projet
  await S(BIG); await S(() => window.kh.engine.prepare());
  const m = {};
  m.load = await S(async () => window.kh.measureLoad(window.kh.S.project, 0, 4));
  // Redessin : médiane de neuf redessins complets. Une mesure unique dépend d'un ramasse-miettes ou d'un à-coup du serveur de
  // GitHub (mixeur mesuré de 39 à 227 ms d'une campagne à l'autre pour le même code) ; la médiane garde le coût réel de chaque
  // redessin, premier redessin du mixeur compris, avec le même seuil.
  // Trois séries de neuf, on garde la meilleure médiane : un à-coup de la machine gâche une série, pas les trois.
  const redraws = () => S(() => { const med = []; for (let k = 0; k < 3; k++) { const t = []; for (let i = 0; i < 9; i++) { const a = performance.now(); window.kh.commit(); t.push(performance.now() - a); } med.push(t.sort((x, y) => x - y)[4]); } return Math.min(...med); });
  m.redraw = await redraws();
  await tab('mixer'); m.mixer = await redraws();
  m.export = await S(async () => { const a = performance.now(); const b = await window.kh.renderOffline(window.kh.S.project, false); return { ms: performance.now() - a, sec: b.duration }; });
  // Lecture de 5 s ; pendant ce temps, un fader est glissé à la souris (le mixeur se met à jour à chaque mouvement).
  await S(() => { window.__long = []; try { new PerformanceObserver(l => l.getEntries().forEach(e => window.__long.push(e.duration))).observe({ type: 'longtask', buffered: false }); } catch { } });
  const u0 = await S(() => window.kh.engine.underruns());
  await page.click('#bPlay'); await sleep(1500);
  const f = await box('.strip >> nth=5 >> input[type=range]'); await page.mouse.move(f.x + f.width / 2, f.y + f.height / 2); await page.mouse.down();
  for (let i = 0; i < 20; i++) { await page.mouse.move(f.x + f.width / 2 + (i % 2 ? 30 : -30), f.y + f.height / 2 + (i % 2 ? -25 : 25)); await sleep(60); }
  await page.mouse.up(); await sleep(2000);
  m.play = await S(u0 => ({ ...window.kh.engine.perf, underruns: window.kh.engine.underruns() === null ? null : window.kh.engine.underruns() - (u0 ?? 0), longest: Math.max(0, ...window.__long), longTasks: window.__long.length }), u0);
  await page.click('#bStop');
  bigPerf.full = m;
  console.log('        gros projet :', JSON.stringify({ charge: +(m.load.ratio * 100).toFixed(1) + ' % d’un cœur', redessin: +m.redraw.toFixed(1) + ' ms', mixeur: +m.mixer.toFixed(1) + ' ms', export: `${(m.export.ms / 1000).toFixed(1)} s pour ${m.export.sec.toFixed(1)} s`, lecture: m.play }));
  expect(m.load.tracks === 40 && m.load.inserts === 120, `projet : ${m.load.tracks} pistes, ${m.load.inserts} effets`);
  expect(m.redraw < 150 && m.mixer < 200, `redessin trop lent : arrangement ${m.redraw.toFixed(0)} ms, mixeur ${m.mixer.toFixed(0)} ms`);
  expect(m.play.steps > 20, 'la lecture n’a pas avancé');
});
test('PF03', 'Performance', 'Gros projet allégé par le gel : les 32 pistes d’instruments gelées d’un clic chacune, la charge chute, la lecture ne prend plus de retard', async () => {
  ignoreErr = /AudioContext encountered an error/;
  await S(BIG); await S(() => window.kh.engine.prepare());
  // Meilleure de deux mesures : un pic de charge passager de la machine ne fausse pas la comparaison.
  const best = () => S(async () => Math.min((await window.kh.measureLoad(window.kh.S.project, 0, 4)).ratio, (await window.kh.measureLoad(window.kh.S.project, 0, 4)).ratio));
  const before = await best();
  for (let i = 0; i < 32; i++) {
    const id = await S(() => window.kh.S.project.tracks.find(t => t.type !== 'audio' && !t.frozen)?.id);
    await clickIn(`.head[data-id=\"${id}\"] [data-act=freeze]`);
    await page.waitForFunction(id => window.kh.S.project.tracks.find(t => t.id === id)?.frozen, id, { timeout: 60000 });
  }
  const after = await best();
  const u0 = await S(() => window.kh.engine.underruns());
  await page.click('#bPlay'); await sleep(4000);
  const play = await S(u0 => ({ ...window.kh.engine.perf, underruns: window.kh.engine.underruns() === null ? null : window.kh.engine.underruns() - (u0 ?? 0), lvl: window.kh.engine.level('master') }), u0);
  await page.click('#bStop');
  bigPerf.frozen = { before, after, play };
  fs.writeFileSync(path.join(__dirname, 'perf-gros-projet.json'), JSON.stringify({ date: new Date().toISOString().slice(0, 10), machine: `${os.cpus()[0]?.model} (${os.cpus().length} cœurs)`, ...bigPerf }, null, 1) + '\n');
  console.log('        après gel :', JSON.stringify({ avant: +(before * 100).toFixed(1) + ' %', après: +(after * 100).toFixed(1) + ' %', lecture: play }));
  // Critère relatif : la charge absolue dépend de la machine et de ce qui tourne à côté (mesures dans qa/perf-gros-projet.json).
  // Sur une machine au calme la charge baisse de 55 à 70 % ; sous forte charge extérieure la mesure varie beaucoup : on exige au moins 10 %.
  expect(after < before * 0.9, `la charge ne baisse pas assez : ${(before * 100).toFixed(0)} % → ${(after * 100).toFixed(0)} %`);
  expect(play.late === 0, `notes programmées en retard après gel : ${play.late} sur ${play.steps}`);
  expect(play.lvl > 0.01, 'le projet gelé doit toujours sonner');
});
test('PF02', 'Performance', 'Indicateur de charge du mixeur : un clic mesure et affiche la charge, les pistes et les effets ; traduit en anglais et en espagnol', async () => {
  await S(BIG); await tab('mixer');
  await page.click('[data-act=load]'); await page.waitForFunction(() => /%/.test(document.querySelector('[data-role=load]')?.textContent ?? ''), null, { timeout: 120000 });
  const txt = await page.textContent('[data-role=load]'), cls = await page.getAttribute('[data-role=load]', 'class');
  expect(/\d+ % d.un cœur \(40 pistes, 120 effets\)/.test(txt) && /\b(ok|warn|high)\b/.test(cls), `affichage : « ${txt} » (${cls})`);
  for (const [l, w] of [['en', 'Load'], ['es', 'Carga']]) { await page.evaluate(l => window.kh.setLang(l), l); expect((await page.textContent('[data-act=load]')).includes(w), `bouton en ${l}`); }
});

test('PF04', 'Performance', 'Écran très dense (téléphone 3×) : les aperçus des clips sont nets à 2× au plus, à la même taille affichée, et toujours dessinés', async () => {
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(BASE); await pg.waitForSelector('.clip canvas'); await settle(pg); await closeWelcome(pg);
    const cv = await pg.$eval('.clip canvas', c => { const r = c.getBoundingClientRect(), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return { w: c.width, h: c.height, cw: r.width, ch: r.height, n }; });
    const ratio = cv.w / cv.cw;
    expect(ratio > 1.9 && ratio < 2.1, `densité du canvas : ${ratio.toFixed(2)} (attendu 2, plafond)`);
    // Hauteur dessinée : 50 px CSS (TRACK_H - 34 dans arr.ts), à la même densité que la largeur.
    expect(Math.abs(cv.h / 50 - ratio) < 0.1, `hauteur et largeur à la même densité (${JSON.stringify(cv)})`);
    expect(cv.n > 0, 'aperçu du clip vide');
    expect(!errs.length, 'erreur : ' + errs[0]);
  } finally { await ctx2.close(); }
});
test('PF05', 'Performance', 'Onglet caché : une lecture continue ; sans rien qui joue, le moteur audio se met en veille puis se réveille au retour', async () => {
  const ctx2 = await browser.newContext({ locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg);
    // Simule le passage en arrière-plan (Playwright garde la page visible).
    const hide = v => pg.evaluate(v => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, v);
    await pg.evaluate(async () => { await window.kh.engine.ctx.resume(); window.kh.engine.play(); });
    await hide('hidden'); await pg.waitForTimeout(31500);
    const st = await pg.evaluate(() => ({ playing: window.kh.engine.playing, state: window.kh.engine.ctx.state }));
    expect(st.playing && st.state === 'running', `la lecture volontaire doit continuer onglet caché (${JSON.stringify(st)})`);
    await pg.evaluate(() => window.kh.engine.stop());
    await hide('visible'); await hide('hidden'); await pg.waitForTimeout(31500);
    const idle = await pg.evaluate(() => window.kh.engine.ctx.state);
    expect(idle === 'suspended', `onglet caché sans lecture : moteur en veille attendu (${idle})`);
    await hide('visible'); await pg.waitForTimeout(300);
    expect(await pg.evaluate(() => window.kh.engine.ctx.state) === 'running', 'le moteur doit se réveiller au retour sur l’onglet');
  } finally { await ctx2.close(); }
});

// ============ Fenêtre graphique des plugins du Mac (V17) ============
async function auRack(opts = {}) {
  await page.evaluate(o => { window.qa.fakeNative(o); }, opts);
  await tab('mixer'); await page.click('.strip >> nth=1 >> [data-act=rack]');
  await page.selectOption('[data-role=fxadd]', 'au:aufx:lpas:appl'); await page.waitForSelector('#fx [data-au=params] input[type=range]', { timeout: 5000 });
}
test('AW01', 'Plugins du Mac', 'Fenêtre du plugin : un clic l’ouvre ; un réglage changé dans la fenêtre est recopié dans le projet, affiché, annulable', async () => {
  await auRack();
  await page.click('#fx [data-act=auwindow]'); await sleep(200);
  const id = await S(() => window.khNative.calls.find(c => c[0] === 'uiOpen')?.[1]);
  expect(id, 'la fenêtre du plugin n’a pas été demandée au module natif');
  const p0 = await sleep(400).then(() => S(() => window.khNative.pumps));
  expect(p0 > 3, `les clics du Mac doivent être distribués à la fenêtre (${p0})`);
  // Dans la fenêtre, l'utilisateur tourne le bouton de coupure : le plugin a changé de valeur.
  await S(() => { window.khNative.vals[0] = 1234; });
  await page.waitForFunction(() => window.kh.S.project.tracks[1].inserts[0].p['0'] === 1234, null, { timeout: 3000 });
  await sleep(500);
  expect((await page.textContent('#fx [data-addr="0"]')).includes('1.23 kHz'), `le curseur doit suivre la fenêtre : ${await page.textContent('#fx [data-addr="0"]')}`);
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await sleep(150);
  expect(await S(() => window.kh.S.project.tracks[1].inserts[0].p['0']) !== 1234, 'Ctrl+Z doit annuler le réglage fait dans la fenêtre');
  // Fenêtre fermée par son bouton : le suivi s'arrête.
  await S(() => { window.khNative.ui = {}; }); await sleep(200); const n1 = await S(() => window.khNative.pumps); await sleep(400);
  expect(await S(() => window.khNative.pumps) === n1, 'le suivi doit s’arrêter quand la fenêtre est fermée');
});
test('AW02', 'Plugins du Mac', 'Pendant la lecture d’une automation de ce plugin, les valeurs de la courbe ne sont pas recopiées dans le projet', async () => {
  await auRack(); const ins = await S(() => window.kh.S.project.tracks[1].inserts[0].id);
  await page.evaluate(i => { const k = window.kh, tr = k.S.project.tracks[1]; tr.auto = { [`ins:${i}:0`]: [{ s: 0, v: 0 }, { s: 16, v: 1 }] }; k.commit(); }, ins);
  await page.click('#fx [data-act=auwindow]'); await page.keyboard.press('Escape');
  await page.click('#bPlay'); await sleep(1500); await page.click('#bStop'); await sleep(500);
  const p = await S(() => window.kh.S.project.tracks[1].inserts[0].p);
  expect(p['0'] === undefined || p['0'] === 6900, `une valeur de la courbe a été recopiée dans le réglage fixe : ${JSON.stringify(p)}`);
});
test('AW03', 'Plugins du Mac', 'Module natif plus ancien (sans fenêtre) : pas de bouton ; au clavier, le bouton s’atteint et s’active avec Entrée ; traduit', async () => {
  await auRack({ noUi: true });
  expect(!(await page.$('#fx [data-act=auwindow]')), 'bouton affiché alors que le module ne sait pas ouvrir de fenêtre');
  await page.keyboard.press('Escape'); await S(() => { window.kh.S.project.tracks[1].inserts = []; window.kh.commit(); });
  await auRack();
  await page.focus('#fx [data-act=auwindow]'); await page.keyboard.press('Enter'); await sleep(200);
  expect(await S(() => window.khNative.calls.some(c => c[0] === 'uiOpen')), 'Entrée n’ouvre pas la fenêtre');
  for (const [l, w] of [['en', 'Plugin window'], ['es', 'Ventana del plugin']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await S(() => window.kh.showRack(window.kh.S.project.tracks[1].id)); await page.waitForSelector('#fx [data-act=auwindow]');
    expect((await page.textContent('#fx [data-act=auwindow]')).includes(w), `bouton en ${l}`);
  }
});

// ============ V18 : barre du haut en trois groupes, menus, barre d'arrangement, téléphone ============
/** Lignes occupées par les groupes de la barre (regroupés par leur centre vertical). */
const topRows = pg => pg.$$eval('#top > *', els => {
  const mids = els.filter(e => getComputedStyle(e).display !== 'none').map(e => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; }).sort((a, b) => a - b);
  return mids.reduce((rows, m) => (rows.length && m - rows[rows.length - 1] < 24 ? rows : [...rows, m]), []);   // centres à moins de 24 px = même ligne
});
test('TB01', 'Barre du haut', 'Ordinateur : projet, jeu et sortie tiennent sur une seule ligne ; la barre d’arrangement est juste au-dessus des pistes', async () => {
  for (const w of [1500, 1440]) {
    await page.setViewportSize({ width: w, height: 900 }); await sleep(150);
    const rows = await topRows(page); expect(rows.length === 1, `barre sur ${rows.length} lignes à ${w} px`);
  }
  await page.setViewportSize({ width: 1500, height: 900 });
  const order = await page.$$eval('#top > *', els => els.map(e => e.className.split(' ').pop()));
  expect(JSON.stringify(order) === JSON.stringify(['brand', 'proj', 'transport', 'display', 'play', 'more']), 'ordre des groupes : ' + order.join(','));
  const ab = await page.$eval('#abar', e => e.getBoundingClientRect().bottom), ar = await page.$eval('#arr', e => e.getBoundingClientRect().top);
  expect(Math.abs(ab - ar) < 2, `barre d’arrangement non collée aux pistes (${ab} / ${ar})`);
  for (const id of ['snap', 'bZoomIn', 'bZoomOut', 'bTempoAdd', 'bMark', 'bNotes']) expect(await page.$(`#abar #${id}`), id + ' absent de la barre d’arrangement');
  for (const id of ['bStop', 'bPlay', 'bRec', 'pos', 'time', 'bpm', 'bTap', 'sig', 'bMetro', 'bLoop', 'bExport', 'bHelp', 'pname', 'bUndo']) expect(await page.isVisible('#' + id), id + ' devrait être visible sans ouvrir de menu');
});
test('TB02', 'Barre du haut', 'Menus à la souris : un clic ouvre, un clic ailleurs ou un choix referme ; un seul menu ouvert à la fois', async () => {
  await page.click('#mTake > summary'); expect(await page.isVisible('#bCount') && await page.isVisible('#loopS'), 'Prise : décompte et boucle non visibles');
  await page.click('#mSettings > summary'); await sleep(50);
  expect(!(await page.$eval('#mTake', d => d.open)) && await page.isVisible('#bAudio') && await page.isVisible('#lang'), 'ouvrir Réglages doit fermer Prise');
  await page.mouse.click(700, 600); await sleep(50); expect(!(await page.$eval('#mSettings', d => d.open)), 'un clic ailleurs doit refermer le menu');
  const before = (await proj()).punch; await page.click('#mTake > summary'); await page.click('#bPunch');
  expect((await proj()).punch !== before && await page.$eval('#mTake', d => d.open), 'Punch doit basculer sans refermer Prise (on peut régler plusieurs options)');
  await page.click('#bPunch'); await page.mouse.click(700, 600);
  await page.click('#mExport > summary'); expect(await page.isVisible('#bMp3') && await page.isVisible('#bStems') && await page.isVisible('#bMidiOut'), 'formats d’export absents');
  await page.click('#mExport > summary'); expect(!(await page.$eval('#mExport', d => d.open)), 'second clic doit refermer');
  await menu('bVersions'); await page.waitForSelector('#lib[open]'); expect(!(await page.$eval('#menu', d => d.open)), 'un choix dans le menu doit le refermer'); await page.keyboard.press('Escape');
});
test('TB03', 'Barre du haut', 'Menus au clavier seul : Tab jusqu’à « Prise », Entrée ouvre, Espace règle le décompte, Échap referme et rend le focus', async () => {
  await page.focus('#bLoop'); await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.parentElement?.id) === 'mTake', 'Tab après la boucle doit mener au menu Prise');
  await page.keyboard.press('Enter'); expect(await page.$eval('#mTake', d => d.open), 'Entrée n’ouvre pas');
  await page.keyboard.press('Tab'); expect(await page.evaluate(() => document.activeElement?.id) === 'bCount', 'Tab doit entrer dans le menu');
  const c = (await proj()).countIn; await page.keyboard.press('Space'); expect((await proj()).countIn !== c, 'Espace ne règle pas le décompte');
  await page.keyboard.press('Escape');
  expect(!(await page.$eval('#mTake', d => d.open)) && await page.evaluate(() => document.activeElement?.parentElement?.id) === 'mTake', 'Échap doit refermer et rendre le focus au bouton Prise');
  await clickIn('#bCount');
  expect(await page.$eval('#mSettings > summary', e => e.getAttribute('aria-label')).then(l => /MIDI/.test(l)), 'le bouton ⚙ doit avoir un nom parlant');
  expect(await page.$eval('#mTake > summary', e => !e.hasAttribute('aria-label') && e.textContent.includes('Prise')), 'le mot visible « Prise » doit rester son nom');
});
test('TB04', 'Barre du haut', 'Le bouton Boucle affiche sa plage et la suit quand on la change dans « Prise » ; les raccourcis ne changent pas', async () => {
  await S(() => { const p = window.kh.S.project; p.loopStart = 0; p.loopLen = 4; p.loop = false; window.kh.commit(); });
  expect((await page.textContent('#bLoop')).replace(/\s/g, '') === '⟲1→4', 'plage affichée : ' + await page.textContent('#bLoop'));
  await reveal('#loopS'); await page.fill('#loopS', '3'); await page.keyboard.press('Tab'); await page.fill('#loopE', '6'); await page.keyboard.press('Tab');
  expect((await page.textContent('#bLoop')).replace(/\s/g, '') === '⟲3→6' && /3.*6/.test(await page.getAttribute('#bLoop', 'aria-label')), 'plage non suivie');
  await page.keyboard.press('Escape'); await page.mouse.click(700, 600);
  await page.keyboard.press('l'); expect((await proj()).loop && await page.getAttribute('#bLoop', 'aria-pressed') === 'true', 'L ne bascule plus la boucle');
  await page.keyboard.press('m'); const m = (await proj()).metronome; await page.click('#bMetro'); expect((await proj()).metronome !== m, 'bouton du métronome');
  await page.keyboard.press('l'); await page.keyboard.press('m');
  await S(() => { const p = window.kh.S.project; p.loopStart = 0; p.loopLen = 4; p.metronome = false; window.kh.commit(); });
});
test('TB05', 'Barre du haut', 'Téléphone : barre sans débordement, transport et tempo visibles, tout le reste au doigt par ☰, Projet et Prise', async () => {
  const ctx2 = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); pg.on('dialog', d => d.accept('Titre au doigt')); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg);
    await closeWelcome(pg);
    expect(await pg.$eval('#top', e => e.scrollWidth <= e.clientWidth + 1), 'la barre déborde sur téléphone');
    for (const id of ['bPlay', 'bStop', 'bRec', 'pos', 'bpm', 'bMetro', 'bLoop', 'bUndo']) {
      const b = await pg.locator('#' + id).boundingBox(); expect(b && b.x >= 0 && b.x + b.width <= 375, `${id} hors écran : ${JSON.stringify(b)}`);
    }
    expect((await topRows(pg)).length <= 2, 'la barre doit tenir sur deux lignes');
    expect(!(await pg.isVisible('#bExport')), 'Exporter doit être rangé dans ☰');
    await pg.tap('#more > summary'); expect(await pg.isVisible('#bExport') && await pg.isVisible('#bHelp'), '☰ n’affiche pas export et aide');
    const panel = await pg.locator('#more > .grp.out').boundingBox(); expect(panel.x >= 0 && panel.x + panel.width <= 375, 'panneau ☰ hors écran');
    await pg.tap('#mSettings > summary'); expect(await pg.isVisible('#bAudio'), 'réglages inaccessibles depuis ☰');
    const ls = await pg.locator('#mSettings .menu-list').boundingBox(); expect(ls.x >= 0 && ls.x + ls.width <= 375, 'liste des réglages hors écran');
    await pg.tap('#tabs [data-tab=editor]'); expect(!(await pg.$eval('#more', d => d.open)) && !(await pg.$eval('#mSettings', d => d.open)), 'toucher ailleurs doit refermer ☰ et les réglages');
    await pg.tap('#menu > summary'); expect(await pg.isVisible('#bRename'), 'Renommer absent du menu Projet sur téléphone');
    await pg.tap('#bRename'); await answer('Titre au doigt', pg);
    expect(await pg.evaluate(() => window.kh.S.project.name) === 'Titre au doigt', 'renommer au doigt ne marche pas');
    await pg.tap('#mTake > summary'); expect(await pg.isVisible('#bPunch'), 'Prise inaccessible au doigt');
    await pg.screenshot({ path: path.join(__dirname, 'shots/v18-phone.png') });
  } finally { await ctx2.close(); }
});
test('TB06', 'Barre du haut', 'Écran moyen (1100 px) : la barre passe proprement sur deux lignes, rien n’est coupé ni caché', async () => {
  await page.setViewportSize({ width: 1100, height: 800 }); await sleep(150);
  try {
    expect(await page.$eval('#top', e => e.scrollWidth <= e.clientWidth + 1), 'débordement à 1100 px');
    for (const id of ['bPlay', 'bpm', 'bLoop', 'bExport', 'bHelp', 'pname']) {
      const b = await page.locator('#' + id).boundingBox(); expect(b && b.x >= 0 && b.x + b.width <= 1100, `${id} coupé : ${JSON.stringify(b)}`);
    }
    expect((await topRows(page)).length <= 2, 'plus de deux lignes à 1100 px');
  } finally { await page.setViewportSize({ width: 1500, height: 900 }); }
});
test('TB07', 'Barre du haut', 'Nouveaux menus et bulles traduits en anglais et en espagnol', async () => {
  for (const [l, take, more] of [['en', 'Take', 'More controls'], ['es', 'Toma', 'Más controles']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    expect((await page.textContent('#mTake > summary')).includes(take) && (await page.getAttribute('#more > summary', 'aria-label')) === more, `menus non traduits en ${l}`);
    expect(!/Prise|Réglages|Outils/.test((await page.getAttribute('#mSettings > summary', 'aria-label')) + (await page.getAttribute('#abar', 'aria-label'))), `du français subsiste en ${l}`);
  }
  await page.evaluate(() => window.kh.setLang('fr'));
});


// ============ Correctifs de l'audit de novembre 2026 (docs/audit-2026-11.md) ============
test('TB08', 'Barre du haut', 'Ajout de pistes dans la barre d’arrangement (maquette V18) : les trois boutons y sont, devant la grille, et ajoutent la piste choisie ; le coin des pistes n’en a plus ; au doigt aussi', async () => {
  const order = await page.$$eval('#abar > *', els => els.map(e => e.matches('.addtr') ? 'add' : e.querySelector('#snap') ? 'snap' : e.id || e.tagName));
  expect(order[0] === 'add' && order[1] === 'snap', 'les boutons d’ajout doivent ouvrir la barre d’arrangement : ' + order.join(','));
  expect((await page.$$eval('#abar .addtr .add', l => l.map(e => e.dataset.add).join())) === 'drums,synth,audio', 'les trois types de piste');
  expect(await page.getAttribute('#abar .addtr', 'role') === 'group' && !!(await page.getAttribute('#abar .addtr', 'aria-label')), 'groupe sans nom accessible');
  expect(!(await page.$('.corner .add')) && !(await page.$('.corner button')), 'le coin des pistes ne doit plus avoir de bouton d’ajout');
  expect((await page.textContent('.corner')).trim() === 'Pistes', 'le coin des pistes affiche « Pistes »');
  expect((await page.getAttribute('#abar [data-add=synth]', 'title')).includes('Instrument'), 'bulle du bouton');
  const n = (await proj()).tracks.length;
  await page.click('#abar [data-add=synth]');
  await until(async () => (await proj()).tracks.length === n + 1, 'le bouton de la barre d’arrangement n’ajoute pas de piste', 3000);
  const p = await proj(); expect(p.tracks[p.tracks.length - 1].type === 'synth', 'type de la piste ajoutée : ' + p.tracks[p.tracks.length - 1].type);
  expect(await page.$$eval('.head', l => l.length) === n + 1, 'la nouvelle piste n’apparaît pas dans les têtes');
  await page.keyboard.press('Control+z'); await until(async () => (await proj()).tracks.length === n, 'Annuler doit retirer la piste ajoutée', 3000);
  const ctx2 = await phoneCtx();
  try {
    const pg = await phonePage(ctx2);
    const m = await pg.evaluate(() => document.querySelectorAll('#abar .add').length); expect(m === 3, 'au doigt, boutons d’ajout absents : ' + m);
    const k = await pg.evaluate(() => window.kh.S.project.tracks.length);
    await pg.tap('#abar [data-add=drums]'); await pg.waitForTimeout(200);
    const after = await pg.evaluate(() => window.kh.S.project.tracks.map(t => t.type));
    expect(after.length === k + 1 && after[after.length - 1] === 'drums', 'au doigt, la batterie n’est pas ajoutée');
    expect(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'la page déborde en largeur');
  } finally { await ctx2.close(); }
});
test('AD01', 'Correctifs audit', 'Séquenceur au clavier : une seule case atteinte par Tab, les flèches, Début et Fin passent d’une case à l’autre, Entrée allume, le focus survit au redessin', async () => {
  const cells = await page.$$eval('.dgrid .cell', els => ({ n: els.length, tab: els.filter(e => e.tabIndex === 0).length }));
  expect(cells.n === 256 && cells.tab === 1, `cases atteignables par Tab : ${cells.tab} sur ${cells.n}`);
  expect(await page.getAttribute('.dgrid', 'role') === 'group' && (await page.getAttribute('.dgrid', 'aria-label')).includes('flèches'), 'grille sans nom pour le lecteur d’écran');
  await page.keyboard.press('Tab'); await page.focus('.dgrid .cell[tabindex="0"]');
  const at = () => page.evaluate(() => { const a = document.activeElement; return a.classList.contains('cell') ? a.dataset.r + ',' + a.dataset.s : 'hors grille'; });
  expect(await at() === '0,0', `départ ${await at()}`);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowDown');
  expect(await at() === '1,2', `après →→↓ : ${await at()}`);
  await page.keyboard.press('End'); expect(await at() === '1,15', `Fin : ${await at()}`);
  await page.keyboard.press('ArrowRight'); expect(await at() === '1,15', 'la flèche sort de la grille');
  await page.keyboard.press('Home'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); expect(await at() === '0,0', `Début puis ↑ : ${await at()}`);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter'); await sleep(150);
  expect((await proj()).tracks[0].clips[0].drums[1][1] === 1, 'Entrée n’allume pas la case');
  expect(await at() === '1,1', `focus perdu après le redessin : ${await at()}`);
  expect(await S(() => window.kh.engine.playing) === false, 'une flèche ou Entrée a lancé la lecture');
  await page.keyboard.press('Tab');
  expect(await at() === 'hors grille', 'Tab ne quitte pas la grille en un appui');
  await page.keyboard.press('Shift+Tab'); expect(await at() === '1,1', `Maj+Tab ne revient pas sur la dernière case : ${await at()}`);
});
test('AD02', 'Correctifs audit', 'Lettres des touches : celles du vrai clavier quand le navigateur les donne (QWERTY en français, AZERTY en anglais), sinon d’après la langue', async () => {
  const label = () => page.$eval('.drow:nth-child(9) .dlabel kbd', e => e.textContent);   // pad 9 = touche physique « A » d'un QWERTY
  const qwerty = { KeyA: 'a', KeyQ: 'q', KeyW: 'w', KeyZ: 'z', KeyS: 's' }, azerty = { KeyA: 'q', KeyQ: 'a', KeyW: 'z', KeyZ: 'w', KeyS: 's' };
  try {
    await S(() => window.kh.setKeyboardLayout(null)); expect(await label() === 'Q', 'sans disposition connue, le français suppose un AZERTY');
    await page.evaluate(m => window.kh.setKeyboardLayout(m), qwerty); expect(await label() === 'A', `clavier QWERTY en français : ${await label()}`);
    await page.evaluate(() => window.kh.setLang('en')); await page.evaluate(m => window.kh.setKeyboardLayout(m), azerty);
    expect(await label() === 'Q', `clavier AZERTY en anglais : ${await label()}`);
    expect((await page.textContent('#help')).includes('Q'), 'l’aide ne reprend pas les vraies lettres');
  } finally { await S(() => { window.kh.setKeyboardLayout(null); window.kh.setLang('fr'); }); }
});
test('AD03', 'Correctifs audit', 'Une prise jouée sur trois mesures reste un seul clip, annulé d’un coup ; une seconde prise fait un clip à elle', async () => {
  await S(() => { const p = window.kh.S.project; p.loop = false; p.bpm = 240; p.tracks[1].clips = []; window.kh.commit(); window.kh.engine.seek(0); });
  await page.click(await headSel(1)); await page.keyboard.press('r'); await sleep(150);
  expect(await S(() => window.kh.engine.recording === 'midi'), 'enregistrement non démarré');
  await S(() => window.kh.noteOn(48)); await sleep(150); await S(() => window.kh.noteOff(48));
  await page.waitForFunction(() => window.kh.engine.currentStep() >= 34, null, { timeout: 5000 });   // milieu de la mesure 3 (une mesure dure 1 s à 240)
  await S(() => window.kh.noteOn(55)); await sleep(150); await S(() => window.kh.noteOff(55)); await sleep(400);
  await page.keyboard.press('Space'); await sleep(500);
  let c = (await proj()).tracks[1].clips;
  expect(c.length === 1 && c[0].start === 0 && c[0].len === 48 && c[0].notes.length === 2, `prise en ${c.length} clip(s) : ${JSON.stringify(c.map(x => [x.start, x.len, x.notes.length]))}`);
  const s2 = c[0].notes.find(n => n.p === 55).s; expect(s2 >= 32 && s2 < 48, `seconde note mal placée (${s2})`);
  // Seconde prise plus loin : clip à part, la première n'est pas allongée.
  await S(() => window.kh.engine.seek(96)); await page.keyboard.press('r'); await sleep(150);
  await S(() => window.kh.noteOn(50)); await sleep(150); await S(() => window.kh.noteOff(50)); await sleep(400);
  await page.keyboard.press('Space'); await sleep(500);
  c = (await proj()).tracks[1].clips.sort((a, b) => a.start - b.start);
  expect(c.length === 2 && c[0].len === 48 && c[1].start === 96, `seconde prise : ${JSON.stringify(c.map(x => [x.start, x.len]))}`);
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  expect((await proj()).tracks[1].clips.length === 0, 'les deux prises ne s’annulent pas en deux appuis');
});
test('AD04', 'Correctifs audit', 'Tempo au centième : 93,5 BPM gardé (champ, changement de tempo, fichier MIDI) ; une saisie vide ou nulle garde le tempo', async () => {
  await page.fill('#bpm', '93.5'); await page.keyboard.press('Tab'); await sleep(100);
  expect((await proj()).bpm === 93.5 && await page.inputValue('#bpm') === '93.5', `tempo ${(await proj()).bpm}`);
  for (const v of ['', '0']) { await page.fill('#bpm', v); await page.keyboard.press('Tab'); await sleep(80); expect((await proj()).bpm === 93.5 && await page.inputValue('#bpm') === '93.5', `« ${v} » a changé le tempo`); }
  await page.fill('#bpm', '300'); await page.keyboard.press('Tab'); await sleep(80); expect((await proj()).bpm === 240, 'tempo non borné à 240');
  await page.keyboard.press('Control+z'); expect((await proj()).bpm === 93.5, 'annulation');
  await S(() => window.kh.engine.seek(32)); await clickIn('#bTempoAdd'); await answer('87,25'); await sleep(80);
  const tp = (await proj()).tempos; expect(tp.length === 1 && tp[0].bpm === 87.25, `changement de tempo : ${JSON.stringify(tp)}`);
  const back = await S(() => { const k = window.kh, m = k.exportMidi(k.S.project), r = k.importMidi(m.buffer.slice(m.byteOffset, m.byteOffset + m.byteLength)); return { bpm: r.bpm, t: r.tempos.map(x => x.bpm) }; });
  expect(back.bpm === 93.5 && back.t[0] === 87.25, `MIDI aller-retour : ${JSON.stringify(back)}`);
});
test('AD05', 'Correctifs audit', 'Sauvegarde impossible (espace plein, stockage bloqué) : bandeau qui reste, bouton « Enregistrer en fichier », message de retour ; traduit', async () => {
  const fail = name => page.evaluate(n => { window.__put = window.__put || IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new DOMException('plein', n); }; }, name);
  const heal = () => page.evaluate(() => { if (window.__put) IDBObjectStore.prototype.put = window.__put; });
  try {
    await fail('QuotaExceededError'); await S(() => { window.kh.S.project.name = 'Plein'; window.kh.commit(); });
    await page.waitForSelector('#saveAlert', { timeout: 3000 });
    expect(await page.getAttribute('#saveAlert', 'role') === 'alert' && (await page.textContent('#saveAlert')).includes('plein'), 'bandeau absent ou sans le mot « plein »');
    const b = await page.locator('#saveAlert [data-act=savefile]').boundingBox(); expect(b.height >= 44, `bouton trop petit au doigt (${b.height} px)`);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 3000 }), page.click('#saveAlert [data-act=savefile]')]);
    expect(dl.suggestedFilename().endsWith('.khm'), `fichier proposé : ${dl.suggestedFilename()}`);
    await sleep(1000); expect(await page.isVisible('#saveAlert'), 'le bandeau a disparu alors que la sauvegarde échoue toujours');
    await fail('UnknownError'); await S(() => { window.kh.S.project.name = 'Bloqué'; window.kh.commit(); }); await sleep(900);
    expect((await page.textContent('#saveAlert')).includes('bloqué'), 'stockage bloqué : message non adapté');
    await heal(); await S(() => { window.kh.S.project.name = 'Rétabli'; window.kh.commit(); }); await sleep(900);
    expect(!(await page.$('#saveAlert')) && (await page.textContent('#toast')).includes('rétablie'), 'bandeau resté ou retour non annoncé');
    for (const [l, w] of [['en', 'out of space'], ['es', 'no tiene espacio']]) {
      await page.evaluate(l => window.kh.setLang(l), l); await fail('QuotaExceededError'); await S(() => { window.kh.S.project.name = 'x' + Math.random(); window.kh.commit(); }); await sleep(900);
      expect((await page.textContent('#saveAlert')).includes(w), `bandeau non traduit en ${l}`);
      await heal(); await S(() => { window.kh.S.project.name = 'y' + Math.random(); window.kh.commit(); }); await sleep(900);
    }
  } finally { await heal(); await page.evaluate(() => { document.getElementById('saveAlert')?.remove(); window.kh.setLang('fr'); }); }
});
