// Partie 23/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('VX12', 'Analyse', 'Textes des deux analyses traduits (anglais, espagnol)', async () => {
  await vxLoad({ dur: 8, voice: [vxSong(7, 7)], beat: [120] }); await vxRunA('vx-tempo'); await vxRunA('vx-melody');
  for (const [l, title, mel, apply] of [['en', 'Tempo and key', 'Vocals → notes', 'Apply tempo to the song'], ['es', 'Tempo y tonalidad', 'Voz → notas', 'Aplicar el tempo a la canción']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await menu('bAnalyze');
    expect((await page.textContent('[data-an="vx-tempo"] h3')) === title && (await page.textContent('[data-an="vx-melody"] h3')) === mel, `titres en ${l}`);
    expect((await page.textContent('#vxApplyTempo')) === apply, `bouton en ${l}`);
    expect(!/vx\./.test(await page.textContent('#analyze')), `clé de texte non traduite en ${l}`);
    await page.keyboard.press('Escape');
  }
  await page.evaluate(() => window.kh.setLang('fr'));
});

// ============ V20 — Familles d'instruments (INF ; « IN » était déjà pris par l'entrée audio) ============
/**
 * Son de test rendu par l'appli elle-même : une piste par son (clé de PRESETS, ou « drums:<kit> »), 4 mesures à 100 BPM.
 * Les basses jouent la fondamentale, les claviers, nappes et cordes des accords tenus, les autres une mélodie en arpèges.
 * `stems` : chaque groupe (voix, batterie, basse, reste) est aussi rendu seul et donné comme piste séparée, comme le ferait l'analyse ST.
 */
async function inLoad(sounds, opts = {}) {
  await page.evaluate(async ([sounds, opts]) => {
    const kh = window.kh, demo = kh.demoProject(), dr = demo.tracks[0], syn = demo.tracks[1], bars = opts.bars || 4;
    const chords = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
    const group = s => s.startsWith('drums:') ? 'drums' : /choir/.test(s) ? 'vocals' : /bass/i.test(kh.PRESETS[s].cat) || ['r_contrabass', 'sub808', 'reese'].includes(s) ? 'bass' : 'other';
    const track = (s, k) => {
      if (s.startsWith('drums:')) { const t = structuredClone(dr); t.id = 'd' + k; t.kit = s.slice(6); t.clips = [structuredClone(dr.clips[0])]; t.clips[0].len = bars * 16; return t; }
      const t = structuredClone(syn), cat = kh.PRESETS[s].cat, notes = []; t.id = 's' + k; t.synth = kh.makeSynth(s); t.vol = 0.8;
      for (let bar = 0; bar < bars; bar++) {
        const c = chords[bar % 4];
        if (group(s) === 'bass' || s === 'r_cello') for (let q = 0; q < 4; q++) notes.push({ p: c[0] - 24 + (q % 2 ? 7 : 0), s: bar * 16 + q * 4, l: 3.5, v: 0.85 });
        else if (/pad|strings|keys|organ|realKeys/i.test(cat)) { for (const n of c) notes.push({ p: n, s: bar * 16, l: 8, v: 0.75 }); for (const n of c) notes.push({ p: n + 12 * (bar % 2), s: bar * 16 + 8, l: 8, v: 0.7 }); for (let q = 0; q < 4; q++) notes.push({ p: c[q % 3] + 12, s: bar * 16 + q * 4 + 2, l: 2, v: 0.7 }); }
        else for (let q = 0; q < 8; q++) notes.push({ p: c[q % 3] + 12 * ((q >> 2) % 2), s: bar * 16 + q * 2, l: 1.8, v: 0.8 });
      }
      t.clips = [{ id: 'c' + k, name: s, start: 0, len: bars * 16, offset: 0, patLen: bars * 16, notes }];
      return t;
    };
    const proj = list => { const p = structuredClone(demo); p.bpm = 100; p.loop = false; p.tracks = list.map(([s, k]) => track(s, k)); return p; };
    for (const s of sounds) { const ps = kh.PRESETS[s]; if (ps && ps.p.bank) await kh.banks.loadBank(ps.p.bank); }
    const all = sounds.map((s, k) => [s, k]);
    const full = await kh.renderOffline(proj(all), true);
    const stems = {};
    if (opts.stems) for (const g of ['vocals', 'drums', 'bass', 'other']) { const part = all.filter(([s]) => group(s) === g); if (part.length) stems[g] = await kh.renderOffline(proj(part), false); }
    kh.analysis.loadSource(opts.name || sounds.join('+') + '.wav', full);
    if (opts.stems) kh.analysis.AN.result.stems = stems;
  }, [sounds, opts]);
}
const inQa = () => S(() => window.kh.analysis.analyzers().find(a => a.id === 'instruments').qa);
const inFound = () => S(() => (window.kh.analysis.AN.result.instruments || []).map(f => ({ family: f.family, preset: f.preset, score: f.score, presence: f.presence })));
async function inRun(sounds, opts) { await inLoad(sounds, opts); await S(() => window.kh.analysis.runAnalyzer('instruments')); return inFound(); }
/** Familles acceptées pour chaque son de l'appli (la première est la bonne ; les suivantes sont des voisines admises). */
const IN_EXPECT = { r_piano: 'piano|epiano', r_salamander: 'piano|epiano', r_honky: 'piano|epiano', r_epiano: 'epiano|piano', r_wurli: 'epiano|piano', epiano: 'epiano|piano', r_clavinet: 'epiano|piano|aguitar',
  r_drawbar: 'organ|piano|epiano', r_church: 'organ|piano', organ: 'organ|piano|epiano|synth', r_nylon: 'aguitar', r_steel: 'aguitar', guitar: 'aguitar', r_eguitar: 'eguitar|aguitar', r_overdrive: 'eguitar|aguitar',
  r_ebass: 'bass', r_abass: 'bass', r_slap: 'bass', r_fashionbass: 'bass', bass: 'bass|synth', sub808: 'bass|synth', reese: 'bass|synth', r_contrabass: 'bass|strings',
  r_strings: 'strings', r_violin: 'strings', r_cello: 'strings|bass', strings: 'strings|synth', r_brass: 'brass', r_trumpet: 'brass', r_trombone: 'brass', brass: 'brass|synth',
  r_sax: 'wind', r_flute: 'wind', flute: 'wind|synth', r_choir: 'voice', r_synthchoir: 'voice|synth', r_marimba: 'mallet', r_vibes: 'mallet', r_steelpan: 'mallet',
  pad: 'synth', supersaw: 'synth', lead: 'synth', square: 'synth', pluck: 'synth|aguitar', r_air: 'synth' };
const inExp = s => s.startsWith('drums:') ? ['drums'] : IN_EXPECT[s].split('|');
/** Taux de familles retrouvées (rappel) et de familles annoncées à raison (précision) sur une liste de sons. */
async function inCampaign(sets, opts = {}) {
  let hit = 0, want = 0, bad = 0, said = 0; const misses = [];
  for (const s of sets) {
    const found = (await inRun(s, opts)).map(f => f.family), alts = s.map(inExp);
    const h = alts.filter(a => a.some(x => found.includes(x))).length, b = found.filter(f => !alts.some(a => a.includes(f)));
    hit += h; want += alts.length; bad += b.length; said += found.length;
    if (h < alts.length || b.length) misses.push(`${s.join('+')}→${found.join(',') || '∅'}`);
  }
  return { recall: hit / want, precision: (said - bad) / Math.max(1, said), misses };
}
const IN_SINGLE = ['r_piano', 'r_salamander', 'r_epiano', 'r_wurli', 'r_drawbar', 'r_church', 'r_nylon', 'r_eguitar', 'r_ebass', 'r_abass', 'r_slap', 'r_contrabass', 'r_violin', 'r_cello', 'r_brass', 'r_trumpet', 'r_trombone', 'r_sax', 'r_flute', 'r_choir', 'r_marimba', 'r_vibes', 'r_steelpan', 'drums:studio', 'drums:acoustic', 'drums:electro', 'drums:percussion', 'pad', 'supersaw', 'lead', 'reese', 'epiano', 'brass', 'guitar'].map(s => [s]);
const IN_MIX = [['r_piano', 'r_ebass', 'drums:studio'], ['r_eguitar', 'r_ebass', 'drums:studio'], ['r_strings', 'r_brass'], ['r_epiano', 'r_abass', 'drums:studio'], ['r_sax', 'r_piano', 'r_contrabass'], ['r_drawbar', 'r_ebass', 'drums:studio'],
  ['supersaw', 'sub808', 'drums:electro'], ['pad', 'lead', 'bass', 'drums:electro'], ['r_flute', 'r_strings'], ['r_nylon', 'r_violin'], ['r_marimba', 'r_ebass', 'drums:percussion'], ['r_trumpet', 'r_piano', 'r_ebass', 'drums:studio'],
  ['r_cello', 'r_piano'], ['r_choir', 'r_strings', 'r_church'], ['r_sax', 'r_ebass', 'drums:studio'], ['r_brass', 'r_fashionbass', 'drums:studio'], ['r_vibes', 'r_contrabass', 'drums:studio'], ['r_church', 'r_choir'], ['r_nylon', 'r_flute'], ['r_choir', 'r_piano', 'r_ebass', 'drums:studio']];

test('INF01', 'Analyse', 'Familles d\'instruments : au clic, le modèle se charge depuis le site, l\'avancement s\'affiche, le piano est reconnu, avec l\'avertissement « famille, pas modèle exact »', async () => {
  const hosts = new Set(); const onReq = r => { const u = new URL(r.url()); if (/^https?:$/.test(u.protocol)) hosts.add(u.host); }; page.on('request', onReq);
  try {
    await menu('bAnalyze'); await page.waitForSelector('#analyze[open]');
    expect((await page.textContent('[data-an="instruments"] h3')).includes('Familles d\'instruments'), 'ligne « Familles d\'instruments » attendue');
    expect(await page.$eval('[data-an="instruments"] [data-role="run"]', b => b.disabled), 'Lancer désactivé tant qu\'aucun son n\'est chargé');
    await inLoad(['r_piano'], { bars: 8 });
    await page.click('[data-an="instruments"] [data-role="run"]');
    await page.waitForSelector('[data-an="instruments"] .xprog');
    await page.waitForSelector('#inFound', { timeout: 60000 });
    const fam = await page.$$eval('#inFound .in-item', li => li.map(x => x.dataset.family));
    expect(fam.includes('piano') || fam.includes('epiano'), 'piano attendu : ' + fam);
    expect((await page.textContent('#inFamilyOnly')).includes('pas le modèle exact'), 'avertissement famille attendu');
    expect((await page.textContent('#inFound')).includes('Son le plus proche'), 'son le plus proche affiché');
    const q = await inQa(); expect(q.last.backend.includes('worker'), 'calcul dans un Worker attendu : ' + q.last.backend);
    expect(q.last.backend.startsWith('wasm'), 'moteur WebAssembly attendu : ' + q.last.backend);
    const own = new URL(BASE).host; expect([...hosts].every(h => h === own), 'aucun appel réseau vers un tiers : ' + [...hosts].join(', '));
  } finally { page.off('request', onReq); }
  await page.keyboard.press('Escape');
});
test('INF02', 'Analyse', 'Instruments de l\'appli joués seuls (34 sons enregistrés et synthés) : au moins 85 % des familles retrouvées, 75 % d\'annonces justes (mesuré : 100 % et 84 %)', async () => {
  const r = await inCampaign(IN_SINGLE);
  console.log(`        INF02 seuls : rappel ${(r.recall * 100).toFixed(0)} %, précision ${(r.precision * 100).toFixed(0)} % ; écarts : ${r.misses.join(' ; ')}`);
  expect(r.recall >= 0.85, `rappel ${r.recall.toFixed(2)} < 0,85`);
  expect(r.precision >= 0.75, `précision ${r.precision.toFixed(2)} < 0,75`);
});
test('INF03', 'Analyse', 'Mélanges de 2 à 4 instruments de l\'appli, sans pistes séparées : au moins 45 % des familles retrouvées, 70 % d\'annonces justes (mesuré : 54 % et 93 %)', async () => {
  const r = await inCampaign(IN_MIX);
  console.log(`        INF03 mélanges : rappel ${(r.recall * 100).toFixed(0)} %, précision ${(r.precision * 100).toFixed(0)} % ; écarts : ${r.misses.join(' ; ')}`);
  expect(r.recall >= 0.45, `rappel ${r.recall.toFixed(2)} < 0,45`);
  expect(r.precision >= 0.7, `précision ${r.precision.toFixed(2)} < 0,70`);
});
test('INF04', 'Analyse', 'Mêmes mélanges avec les pistes séparées (voix, batterie, basse, reste) : chaque piste est classée à part : au moins 70 % retrouvées, 70 % d\'annonces justes (mesuré : 77 % et 96 %)', async () => {
  const r = await inCampaign(IN_MIX, { stems: true });
  console.log(`        INF04 avec pistes : rappel ${(r.recall * 100).toFixed(0)} %, précision ${(r.precision * 100).toFixed(0)} % ; écarts : ${r.misses.join(' ; ')}`);
  expect(r.recall >= 0.7, `rappel ${r.recall.toFixed(2)} < 0,70`);
  expect(r.precision >= 0.7, `précision ${r.precision.toFixed(2)} < 0,70`);
});
test('INF05', 'Analyse', '« Créer une piste » à la souris et au clavier : piste d\'instrument avec le son conseillé, piste de batterie avec son kit ; Ctrl+Z les retire', async () => {
  await menu('bAnalyze'); await inLoad(['r_trumpet', 'drums:studio'], { stems: true });
  await page.click('[data-an="instruments"] [data-role="run"]'); await page.waitForSelector('#inFound', { timeout: 60000 });
  const found = await inFound();
  expect(found.some(f => f.family === 'brass') && found.some(f => f.family === 'drums'), 'cuivres et batterie attendus : ' + JSON.stringify(found));
  const n0 = await S(() => window.kh.S.project.tracks.length);
  const btn = '#inFound [data-family="brass"] [data-role="in-create"]';
  expect(await page.$eval(btn, b => b.offsetHeight >= 44), 'bouton trop petit pour le doigt');
  expect((await page.getAttribute(btn, 'aria-label')).includes('Cuivres'), 'nom accessible du bouton');
  await page.click(btn);
  let tr = await S(() => { const p = window.kh.S.project, t = p.tracks[p.tracks.length - 1]; return { n: p.tracks.length, type: t.type, preset: t.synth && t.synth.preset, name: t.name, sel: window.kh.S.selTrack === t.id }; });
  const brass = found.find(f => f.family === 'brass').preset;
  expect(tr.n === n0 + 1 && tr.type === 'synth' && tr.preset === brass && tr.name === 'Cuivres' && tr.sel, 'piste de cuivres : ' + JSON.stringify(tr));
  expect((await page.textContent('#toast')).includes('Cuivres'), 'message de confirmation');
  await page.focus('#inFound [data-family="drums"] [data-role="in-create"]'); await page.keyboard.press('Enter');
  tr = await S(() => { const p = window.kh.S.project, t = p.tracks[p.tracks.length - 1]; return { n: p.tracks.length, type: t.type, kit: t.kit, name: t.name }; });
  expect(tr.n === n0 + 2 && tr.type === 'drums' && tr.kit === 'studio' && tr.name === 'Batterie', 'piste de batterie au clavier : ' + JSON.stringify(tr));
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  expect(await S(() => window.kh.S.project.tracks.length) === n0, 'Ctrl+Z retire les pistes créées');
});
test('INF06', 'Analyse', 'Les parties trouvées par les autres analyses (basse, piano, mélodie) reçoivent le son de la famille entendue, sans écraser un son déjà choisi', async () => {
  await S(() => window.kh.analysis.registerAnalyzer({ id: 'qa-parts', order: 0, title: () => 'Parties factices', help: () => '', run: async ctx => {
    ctx.result.bpm = 100;
    ctx.result.parts.push({ id: 'b', kind: 'bass', name: 'Basse', notes: [{ t: 0, d: 0.5, midi: 36, vel: 0.8 }] }, { id: 'k', kind: 'piano', name: 'Piano', notes: [{ t: 0, d: 1, midi: 60, vel: 0.8 }] },
      { id: 'm', kind: 'melody', name: 'Mélodie', notes: [{ t: 0, d: 0.5, midi: 72, vel: 0.8 }] }, { id: 'x', kind: 'bass', name: 'Basse choisie', preset: 'sub808', notes: [{ t: 0, d: 0.5, midi: 36, vel: 0.8 }] });
  } }));
  await menu('bAnalyze'); await inLoad(['r_epiano', 'r_ebass'], { stems: true });
  await page.click('[data-an="instruments"] [data-role="run"]'); await page.waitForSelector('#inFound', { timeout: 60000 });
  await page.click('[data-an="qa-parts"] [data-role="run"]'); await page.waitForSelector('#anParts [data-part="b"]');
  const parts = await S(() => Object.fromEntries(window.kh.analysis.AN.result.parts.map(p => [p.id, p.preset])));
  const found = await inFound(), pre = id => (found.find(f => f.family === id) || {}).preset;
  expect(parts.b === pre('bass') && parts.b, 'basse → son de la famille basse : ' + JSON.stringify(parts) + JSON.stringify(found));
  expect(parts.k && [pre('piano'), pre('epiano'), pre('organ')].includes(parts.k), 'piano → son de la famille clavier : ' + JSON.stringify(parts));
  expect(parts.m && parts.m === found.find(f => !['bass', 'drums', 'voice'].includes(f.family) && !f.preset.startsWith('drums:')).preset, 'mélodie → instrument mélodique le plus sûr : ' + JSON.stringify(parts));
  expect(parts.x === 'sub808', 'un son déjà choisi est gardé');
  await page.click('#anParts [data-part="b"] button');
  expect(await S(() => { const p = window.kh.S.project; return p.tracks[p.tracks.length - 1].synth.preset; }) === parts.b, 'la piste ajoutée prend ce son');
  await page.keyboard.press('Escape');
});
test('INF07', 'Analyse', 'Un morceau d\'une minute est analysé en entier en moins de 40 s ; « Annuler » l\'arrête sans message d\'erreur, et l\'analyse relancée aboutit', async () => {
  await menu('bAnalyze'); await inLoad(['r_piano', 'r_ebass', 'drums:studio'], { bars: 24 });
  expect(await S(() => window.kh.analysis.AN.source.buffer.duration) > 55, 'son d\'au moins 55 s');
  await page.click('[data-an="instruments"] [data-role="run"]');
  await until(async () => Number(await page.getAttribute('[data-an="instruments"] .xprog', 'aria-valuenow').catch(() => 0)) >= 15, 'l\'avancement doit progresser', 30000);
  await page.click('[data-an="instruments"] button:has-text("Annuler")');
  await page.waitForSelector('[data-an="instruments"] [data-role="run"]');
  expect(!(await page.$('#inFound')) && !(await page.textContent('#toast')).includes('échoué'), 'annulé sans résultat ni message d\'échec');
  const t0 = Date.now(); await page.click('[data-an="instruments"] [data-role="run"]');
  await page.waitForSelector('#inFound, #inNone', { timeout: 60000 });
  const sec = (Date.now() - t0) / 1000; console.log(`        INF07 : 60 s de son analysées en ${sec.toFixed(1)} s`);
  expect(sec < 40, `analyse trop lente : ${sec.toFixed(1)} s`);
  expect((await inFound()).some(f => f.family === 'drums'), 'batterie retrouvée sur le morceau entier');
  await page.keyboard.press('Escape');
});
test('INF08', 'Analyse', 'Un silence ne fait inventer aucun instrument : message « aucune famille reconnue »', async () => {
  await menu('bAnalyze');
  await S(() => { const ctx = window.kh.engine.ctx; window.kh.analysis.loadSource('silence.wav', ctx.createBuffer(2, ctx.sampleRate * 5, ctx.sampleRate)); });
  await page.click('[data-an="instruments"] [data-role="run"]'); await page.waitForSelector('#inNone', { timeout: 60000 });
  expect((await page.textContent('#inNone')).includes('Aucune famille'), 'message attendu');
  await page.keyboard.press('Escape');
});
test('INF09', 'Analyse', 'Familles d\'instruments en anglais et en espagnol : titres, familles, avertissement, son conseillé et bouton traduits', async () => {
  await inLoad(['r_violin']); await S(() => window.kh.analysis.runAnalyzer('instruments'));
  for (const [l, title, fam, warn, btn] of [['en', 'Instrument families', 'Strings', 'not the exact instrument', 'Create a track'], ['es', 'Familias de instrumentos', 'Cuerdas', 'no el modelo exacto', 'Crear una pista']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await menu('bAnalyze');
    const txt = await page.textContent('[data-an="instruments"]');
    for (const w of [title, fam, warn, btn]) expect(txt.includes(w), `« ${w} » attendu en ${l}`);
    await page.keyboard.press('Escape');
  }
  await page.evaluate(() => window.kh.setLang('fr'));
});
test('INF10', 'Analyse', 'Familles d\'instruments sur téléphone (375 px) : liste lisible, bouton pleine largeur au doigt, pas de défilement de côté', async () => {
  await page.setViewportSize({ width: 375, height: 812 });
  try {
    await menu('bAnalyze'); await inLoad(['r_flute', 'r_nylon']);
    await page.click('[data-an="instruments"] [data-role="run"]'); await page.waitForSelector('#inFound', { timeout: 60000 });
    const m = await page.$eval('#analyze', d => { const b = d.querySelector('.in-item button').getBoundingClientRect(), li = d.querySelector('.in-item').getBoundingClientRect(); return { over: d.scrollWidth - d.clientWidth, bh: b.height, bw: b.width, lw: li.width }; });
    expect(m.over <= 1, 'défilement de côté : ' + m.over);
    expect(m.bh >= 44 && m.bw >= m.lw * 0.8, 'bouton au doigt : ' + JSON.stringify(m));
  } finally { await page.setViewportSize({ width: 1500, height: 900 }); }
  await page.keyboard.press('Escape');
});
test('INF11', 'Analyse', 'Sans Worker (repli sur le fil principal), le résultat est le même qu\'avec le Worker', async () => {
  const q = () => S(() => window.kh.analysis.analyzers().find(a => a.id === 'instruments').qa);
  const a = await inRun(['r_brass', 'r_ebass']);
  await page.evaluate(() => window.kh.analysis.analyzers().find(a => a.id === 'instruments').qa.setForceMain(true));
  try {
    const b = await inRun(['r_brass', 'r_ebass']);
    expect((await q()).last.backend.includes('main'), 'calcul sur le fil principal attendu');
    expect(JSON.stringify(a.map(f => f.family)) === JSON.stringify(b.map(f => f.family)), `mêmes familles : ${a.map(f => f.family)} / ${b.map(f => f.family)}`);
    for (let i = 0; i < a.length; i++) near(b[i].score, a[i].score, 0.02, 'même confiance');
  } finally { await page.evaluate(() => window.kh.analysis.analyzers().find(a => a.id === 'instruments').qa.setForceMain(false)); }
});
test('INF12', 'Analyse', 'Le modèle introuvable donne un message clair, et l\'analyse marche dès qu\'il revient', async () => {
  await page.route('**/models/yamnet/model.json', r => r.abort()); ignoreErr = /ERR_FAILED/;
  await S(() => window.kh.analysis.analyzers().find(a => a.id === 'instruments').qa.forgetModel());
  try {
    await menu('bAnalyze'); await inLoad(['r_sax']);
    await page.click('[data-an="instruments"] [data-role="run"]');
    await until(async () => (await page.textContent('#toast')).includes('modèle d\'analyse n\'a pas pu être chargé'), 'message de modèle absent', 15000);
  } finally { await page.unroute('**/models/yamnet/model.json'); }
  await page.click('[data-an="instruments"] [data-role="run"]'); await page.waitForSelector('#inFound', { timeout: 60000 });
  expect((await inFound()).some(f => f.family === 'wind'), 'saxophone → bois');
  await page.keyboard.press('Escape');
});

// ============ V20 — Séparation des pistes (SEP) ============
// Mélanges fabriqués (qa/stems-mix.cjs) dont on connaît chaque source : voix synthétique au centre, batterie, basse au centre,
// accompagnement à gauche et à droite. On mesure le gain de séparation : rapport source / erreur de la piste séparée, moins le même
// rapport si l'on rendait le mélange entier (en dB). Mesures du 23/11/2026 (Chromium, 48 kHz, mélange stéréo de 10 s) notées dans
// docs/v20-du-son-a-la-sequence.md ; les seuils sont pris 2 à 3 dB en dessous.
const { stemsMix, stemScore } = require('./stems-mix.cjs');
const ST_FN = `window.__stemsMix = ${stemsMix}; window.__stemScore = ${stemScore}; 0`;
const stQa = () => S(() => window.kh.analysis.analyzers().find(a => a.id === 'stems').qa);
/** Prépare un mélange connu et le charge dans la fenêtre (ouverte). opts : ceux de stemsMix, plus sr (taux du son), monoCh (un seul canal), name. */
async function stLoad(opts = {}) {
  await page.evaluate(ST_FN);
  await page.evaluate(opts => {
    const k = window.kh, q = k.analysis.analyzers().find(a => a.id === 'stems').qa;
    Object.assign(q, { mem: undefined, budget: undefined, mainThread: false, chunkSec: undefined, maxSec: undefined, ep: 'auto' }); q.stopListening();
    q.setMode(opts.mode || 'fast');   // cas SEP01-22 : traitement du signal ; les cas Demucs demandent mode: 'best'
    const sr = opts.sr || k.engine.ctx.sampleRate, m = window.__stemsMix(sr, opts);
    if (opts.monoCh) {   // un seul canal : moyenne gauche/droite, pour le mélange comme pour chaque source
      const down = a => { const x = new Float32Array(a[0].length); for (let i = 0; i < x.length; i++) x[i] = (a[0][i] + a[1][i]) / 2; return [x]; };
      m.mix = down(m.mix); for (const s in m.src) m.src[s] = down(m.src[s]);
    }
    window.__st = m; const ts = document.getElementById('toast'); if (ts) ts.textContent = '';
    const b = k.engine.ctx.createBuffer(m.mix.length, m.mix[0].length, sr); m.mix.forEach((x, c) => b.copyToChannel(x, c));
    k.analysis.loadSource(opts.name || 'mélange.wav', b);
  }, opts);
}
/** Lance la séparation par un vrai clic et attend la vue des pistes. */
async function stRun(timeout = 60000) {
  await clickIn('[data-an="stems"] [data-role="run"]');
  await page.waitForSelector('#stView', { timeout });
}
/** Gains de séparation de chaque piste face aux sources connues. */
const stScores = () => S(() => {
  const st = window.kh.analysis.AN.result.stems, m = window.__st, out = {};
  for (const s of ['vocals', 'drums', 'bass', 'other']) {
    const b = st[s], e = Array.from({ length: b.numberOfChannels }, (_, c) => Float32Array.from(b.getChannelData(c)));
    // Demucs à six pistes : les « autres instruments » du mélange de test se répartissent entre autres, guitare et piano
    if (s === 'other') for (const x of ['guitar', 'piano']) if (st[x]) e.forEach((d, c) => { const g = st[x].getChannelData(c); for (let i = 0; i < d.length; i++) d[i] += g[i]; });
    out[s] = window.__stemScore(m.src[s], e, m.mix, b.sampleRate);
  }
  return out;
});
/** Énergie de chaque piste séparée par rapport au mélange (dB). */
const stEnergy = () => S(() => {
  const st = window.kh.analysis.AN.result.stems, m = window.__st, en = a => a.reduce((s, x) => s + x.reduce((y, v) => y + v * v, 0), 0), M = en(m.mix) + 1e-12, out = {};
  for (const s in st) out[s] = +(10 * Math.log10(en(Array.from({ length: st[s].numberOfChannels }, (_, c) => st[s].getChannelData(c))) / M + 1e-12)).toFixed(1);
  return out;
});
/** Crête instantanée de la sortie (sans la retombée lente de l'indicateur de niveau). */
const stPeak = () => S(() => { const a = window.kh.engine.mix.analyser, b = new Float32Array(a.fftSize); a.getFloatTimeDomainData(b); return b.reduce((m, v) => Math.max(m, Math.abs(v)), 0); });
const stLog = (what, v) => console.log(`        ${what} : ${JSON.stringify(v)}`);
async function stOpen() { await menu('bAnalyze'); await page.waitForSelector('#analyze[open]'); }

test('SEP01', 'Analyse', 'Séparer les pistes : la ligne est là avec son aide, son bouton Lancer est grisé sans son, actif avec un son', async () => {
  await stOpen();
  expect((await page.textContent('[data-an="stems"] h3')).includes('Séparer les pistes'), 'titre de la ligne');
  expect((await page.textContent('[data-an="stems"] .tip')).includes('voix, batterie, basse'), 'aide');
  expect(await page.$eval('[data-an="stems"] [data-role="run"]', b => b.disabled), 'Lancer doit être grisé sans son');
  await stLoad({ dur: 2 });
  expect(!(await page.$eval('[data-an="stems"] [data-role="run"]', b => b.disabled)), 'Lancer doit être actif avec un son');
  await page.keyboard.press('Escape');
});
test('SEP02', 'Analyse', 'Mélange stéréo connu : quatre pistes au taux du son, la voix, la batterie, la basse et les autres sont séparées (gains mesurés)', async () => {
  await stOpen(); await stLoad({ dur: 10 }); await stRun();
  const info = await S(() => { const a = window.kh.analysis.AN, st = a.result.stems, s = a.source.buffer; return Object.fromEntries(Object.entries(st).map(([k, b]) => [k, b.sampleRate === s.sampleRate && b.length === s.length && b.numberOfChannels === 2])); });
  expect(Object.keys(info).length === 4 && Object.values(info).every(Boolean), 'pistes de même taux, longueur et canaux que le son : ' + JSON.stringify(info));
  const sc = await stScores(); stLog('gains SEP02', sc);
  expect(sc.vocals.gain >= 17 && sc.vocals.corr >= 0.88, 'voix mal séparée ' + JSON.stringify(sc.vocals));
  expect(sc.drums.gain >= 6.5 && sc.drums.corr >= 0.7, 'batterie mal séparée ' + JSON.stringify(sc.drums));
  expect(sc.bass.gain >= 3.5 && sc.bass.corr >= 0.85, 'basse mal séparée ' + JSON.stringify(sc.bass));
  expect(sc.other.gain >= 11 && sc.other.corr >= 0.85, 'autres mal séparés ' + JSON.stringify(sc.other));
  expect((await page.$$('#stView [data-stem]')).length === 4, 'quatre lignes dans la vue');
  expect((await page.textContent('[data-an="stems"] .lufs')).includes('Terminé'), 'état Terminé');
  await page.keyboard.press('Escape');
});
test('SEP03', 'Analyse', 'Rien ne se perd : les quatre pistes additionnées redonnent exactement le son d\'origine', async () => {
  await stOpen(); await stLoad({ dur: 9.3, seed: 3 }); await stRun();
  const err = await S(() => { const st = window.kh.analysis.AN.result.stems, x = window.__st.mix; let e = 0; for (let c = 0; c < 2; c++) { const p = ['vocals', 'drums', 'bass', 'other'].map(s => st[s].getChannelData(c)); for (let i = 0; i < x[c].length; i++) e = Math.max(e, Math.abs(p[0][i] + p[1][i] + p[2][i] + p[3][i] - x[c][i])); } return e; });
  expect(err < 1e-4, `écart à l'original ${err}`);
  await page.keyboard.press('Escape');
});
test('SEP04', 'Analyse', 'Une partie absente du mélange donne une piste presque vide (sans voix, sans batterie, sans basse)', async () => {
  await stOpen();
  const res = {};
  for (const [abs, opt, max] of [['vocals', { voice: 0 }, -18], ['drums', { drums: 0 }, -13], ['bass', { bass: 0 }, -7]]) {
    await stLoad({ dur: 6, ...opt }); await stRun();
    const e = await stEnergy(); res[abs] = e[abs];
    expect(e[abs] <= max, `piste « ${abs} » trop pleine sans cette partie : ${e[abs]} dB (seuil ${max})`);
  }
  stLog('énergie des pistes absentes (dB / mélange)', res);
  await page.keyboard.press('Escape');
});
test('SEP05', 'Analyse', 'Son mono : pistes mono, la batterie et la basse restent séparées ; la voix garde les autres instruments (limite connue)', async () => {
  await stOpen(); await stLoad({ dur: 8, monoCh: true }); await stRun();
  expect(await S(() => Object.values(window.kh.analysis.AN.result.stems).every(b => b.numberOfChannels === 1)), 'pistes mono attendues');
  const sc = await stScores(); stLog('gains SEP05 (mono)', sc);
  expect(sc.drums.gain >= 6 && sc.bass.gain >= 3, 'batterie ou basse mal séparées en mono ' + JSON.stringify(sc));
  expect(sc.vocals.corr >= 0.5, 'la voix doit rester dominante dans sa piste ' + JSON.stringify(sc.vocals));
  expect((await page.textContent('#stView')).includes('son mono'), 'la limite du mono est expliquée');
  await page.keyboard.press('Escape');
});
test('SEP06', 'Analyse', 'Son à 44,1 kHz dans un moteur à un autre taux : les pistes gardent le taux du son source', async () => {
  await stOpen();
  const sr0 = await S(() => window.kh.engine.ctx.sampleRate), sr = sr0 === 44100 ? 48000 : 44100;
  await stLoad({ dur: 4, sr }); await stRun();
  const rates = await S(() => Object.values(window.kh.analysis.AN.result.stems).map(b => b.sampleRate));
  expect(rates.every(r => r === sr), `taux ${rates} au lieu de ${sr}`);
  const sc = await stScores(); expect(sc.vocals.gain >= 15 && sc.drums.gain >= 6, 'séparation à ' + sr + ' Hz ' + JSON.stringify(sc));
  await page.keyboard.press('Escape');
});
test('SEP07', 'Analyse', 'Sons très courts et longueurs quelconques : pas de panne, pistes de la même longueur que le son', async () => {
  await stOpen();
  for (const dur of [0.05, 0.4, 8.017]) {
    await stLoad({ dur }); await stRun();
    const ok = await S(() => { const a = window.kh.analysis.AN; return Object.values(a.result.stems).every(b => b.length === a.source.buffer.length && b.getChannelData(0).every(Number.isFinite)); });
    expect(ok, `longueur ou valeurs incorrectes pour ${dur} s`);
  }
  await page.keyboard.press('Escape');
});
test('SEP08', 'Analyse', 'Silence : la séparation aboutit et les quatre pistes sont annoncées « presque vides »', async () => {
  await stOpen(); await stLoad({ dur: 3, voice: 0, drums: 0, bass: 0, other: 0 }); await stRun();
  expect((await page.$$('#stView [data-stem]')).length === 4, 'quatre lignes');
  const txt = await page.$$eval('#stView [data-stem]', rs => rs.map(r => r.textContent));
  expect(txt.every(x => x.includes('presque vide')), 'pistes vides annoncées : ' + txt.join(' | '));
  await page.keyboard.press('Escape');
});
test('SEP09', 'Analyse', 'L\'avancement progresse par morceaux pendant le calcul, puis la barre laisse place à « Terminé »', async () => {
  await stOpen(); await stLoad({ dur: 24 });
  await S(() => { window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.chunkSec = 2; });
  await page.evaluate(() => { window.__stp = new Set(); window.__sto = new MutationObserver(() => { const b = document.querySelector('[data-an="stems"] .xprog'); if (b) window.__stp.add(b.getAttribute('aria-valuenow')); }); window.__sto.observe(document.getElementById('analyze'), { subtree: true, attributes: true, childList: true }); });
  await stRun();
  const seen = await S(() => { window.__sto.disconnect(); return [...window.__stp].filter(Boolean).map(Number); });
  expect(seen.filter(v => v > 0 && v < 100).length >= 3, 'avancement intermédiaire attendu : ' + seen.join(','));
  expect(!(await page.$('[data-an="stems"] .xprog')), 'la barre disparaît à la fin');
  await page.keyboard.press('Escape');
});
test('SEP10', 'Analyse', 'Annuler arrête le calcul (pas de pistes, pas de message d\'erreur) ; relancer ensuite aboutit', async () => {
  await stOpen(); await stLoad({ dur: 40 });
  await S(() => { window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.chunkSec = 1.5; });
  const runs0 = (await stQa()).runs;
  await clickIn('[data-an="stems"] [data-role="run"]');
  await page.waitForSelector('[data-an="stems"] .xprog');
  await until(async () => Number(await page.getAttribute('[data-an="stems"] .xprog', 'aria-valuenow')) > 0, 'aucun avancement avant l\'annulation', 20000);
  await page.click('[data-an="stems"] button:has-text("Annuler")');
  await page.waitForSelector('[data-an="stems"] [data-role="run"]');
  await sleep(400);
  const st = await S(() => ({ stems: !!window.kh.analysis.AN.result.stems, runs: window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.runs }));
  expect(!st.stems && st.runs === runs0, 'le calcul annulé ne doit rien produire ' + JSON.stringify(st));
  expect(!(await page.textContent('#toast')).includes('échoué'), 'une annulation ne doit pas s\'afficher comme une panne');
  expect(!(await page.$('#stView')), 'pas de vue des pistes');
  await stLoad({ dur: 5 }); await stRun();
  expect(await S(() => Object.keys(window.kh.analysis.AN.result.stems).length === 4), 'relance après annulation');
  await page.keyboard.press('Escape');
});
