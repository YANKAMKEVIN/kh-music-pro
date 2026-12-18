// Partie 7/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('GR07', 'Grille fine', 'Mode Live, scission et copier/coller fonctionnent avec des notes hors de la double-croche', async () => {
  await S(() => { const c = window.kh.S.project.tracks[1].clips[0]; c.notes = [0.5, 2.6667, 9.5, 12.5].map(s => ({ p: 40, s, l: 1, v: 0.9 })); window.kh.commit(); });
  await page.click(await clipSel(1, 0)); await S(() => window.kh.engine.seek(8)); await page.keyboard.press('Control+e');
  const cl = (await proj()).tracks[1].clips; expect(cl.length === 2 && cl[1].offset === 8 && cl[1].notes.length === 4, 'scission');
  const w = await S(async () => { const p = JSON.parse(JSON.stringify(window.kh.S.project)); p.tracks = [p.tracks[1]]; p.tracks[0].rev = 0; return window.qa.onsets(p, 0.01, 0.05); });
  expect(w.length >= 4, `après scission, ${w.length} notes entendues sur les 4 premières`);
  await page.click(await clipSel(1, 0)); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+c'); await S(() => window.kh.engine.seek(4)); await page.keyboard.press('Control+v');
  const ns = (await proj()).tracks[1].clips[0].notes; expect(ns.length > 4 && ns.every(n => n.s >= 0 && n.s + n.l <= 64 + 1e-6), 'collage');
  await tab('live'); await page.click('.lcell[data-clip] >> nth=1'); await sleep(1200);
  expect(await S(async () => window.kh.engine.mode === 'live' && (await window.qa.level()) > 0.05), 'le clip ne sonne pas en mode Live');
});

// ============ V10 : vrais instruments ============
/** V36 : les 27 instruments d'orchestre (préréglage, banque, note de milieu de tessiture, tenu ou non). */
const ORCH = [['r_ostrings', 'ostrings', 62, 1], ['r_ospic', 'ospic', 62, 0], ['r_opizz', 'opizz', 62, 0], ['r_oviolin', 'oviolin', 72, 1], ['r_ocellos', 'ocellos', 50, 1],
  ['r_obass', 'obass', 43, 1], ['r_obasspizz', 'obasspizz', 44, 0], ['r_oharp', 'oharp', 64, 0], ['r_otrumpet', 'otrumpet', 67, 1], ['r_otrombone', 'otrombone', 53, 1],
  ['r_ohorn', 'ohorn', 57, 1], ['r_otuba', 'otuba', 41, 1], ['r_oflute', 'oflute', 76, 1], ['r_oclarinet', 'oclarinet', 67, 1], ['r_ooboe', 'ooboe', 72, 1], ['r_obassoon', 'obassoon', 50, 1],
  ['r_otrem', 'otrem', 62, 1], ['r_otrumpetmute', 'otrumpetmute', 69, 1], ['r_obrassstac', 'obrassstac', 55, 0], ['r_owindstac', 'owindstac', 67, 0], ['r_opiccolo', 'opiccolo', 79, 1],
  ['r_otimpani', 'otimpani', 48, 0], ['r_oglock', 'oglock', 84, 0], ['r_oxylo', 'oxylo', 76, 0], ['r_omarimba', 'omarimba', 64, 0], ['r_obells', 'obells', 67, 0], ['r_oupright', 'oupright', 60, 0]];
/** Instruments enregistrés en une seule nuance dans la source (harpe, claviers de percussion, cloches, piccolo). */
const ORCH_ONE_LAYER = ['oharp', 'oglock', 'oxylo', 'omarimba', 'obells', 'opiccolo'];
const ORCH_PRESETS = ORCH.map(o => o[0]);
const REAL = ['r_piano', 'r_nylon', 'r_eguitar', 'r_ebass', 'r_abass', 'r_strings', 'r_cello', 'r_brass', 'r_sax', 'r_flute', 'r_choir', 'r_honky', 'r_epiano', 'r_clavinet', 'r_drawbar', 'r_church', 'r_steel', 'r_overdrive', 'r_slap', 'r_violin', 'r_contrabass', 'r_trumpet', 'r_trombone', 'r_marimba', 'r_vibes', 'r_steelpan', 'r_air', 'r_cinema', 'r_synthchoir', 'r_wurli', 'r_fashionbass', 'r_salamander', 'r_fsbsguitar',
  // V36 : orchestre enregistré (VSCO 2 CE)
  ...ORCH_PRESETS,
  // V38 : instruments africains et saxophone ténor (VCSL)
  'r_abalafon', 'r_akalimba', 'r_ambira',
  // V39 : kora modélisée
  'r_akora', 'r_osaxtenor'];
/** Piste instrument seule jouant un vrai instrument, sans réverb. */
const realProj = (id, notes, len = 16) => page.evaluate(([id, notes, len]) => { const k = window.kh; return window.qa.only(1, (p, t) => { p.bpm = 120; t.rev = 0; t.synth = k.makeSynth(id); const c = t.clips[0]; c.len = len; c.patLen = len; c.notes = notes; }); }, [id, notes, len]);

test('RI01', 'Vrais instruments', 'Les 65 instruments enregistrés se chargent et produisent un signal propre (27 d’orchestre depuis la 0.36.0, balafon, kalimba, mbira et saxophone ténor depuis la 0.38.0, kora modélisée depuis la 0.39.0)', async () => {
  const r = await S(async () => { const k = window.kh, out = {}; for (const id of Object.keys(k.PRESETS).filter(x => k.PRESETS[x].p.engine === 'multi')) { const p = window.qa.only(1, (p, t) => { t.rev = 0; t.synth = k.makeSynth(id); const c = t.clips[0]; c.len = 16; c.patLen = 16; c.notes = [48, 60, 64, 67].map((n, i) => ({ p: n, s: i * 4, l: 4, v: 0.8 })); }); out[id] = await window.qa.stats(p); } return out; });
  expect(Object.keys(r).join() === REAL.join(), `instruments : ${Object.keys(r)}`);
  for (const [id, s] of Object.entries(r)) { expect(s.bad === 0, `${id} : valeurs invalides`); expect(s.rms > 0.01, `${id} : inaudible (rms ${s.rms.toFixed(5)})`); expect(s.peak <= 0.97, `${id} : saturation (${s.peak})`); }
});
test('RI02', 'Vrais instruments', 'Les notes sont justes, y compris celles obtenues par transposition', async () => {
  const pitch = async (id, midi) => page.evaluate(async ([p, midi]) => { const k = window.kh, b = await k.renderOffline(p, false), d = b.getChannelData(0), i0 = Math.floor(b.sampleRate * 0.35); return k.detectPitch(d.slice(i0, i0 + 4096), b.sampleRate); }, [await realProj(id, [{ p: midi, s: 0, l: 12, v: 0.9 }]), midi]);
  for (const [id, midi] of [['r_piano', 57], ['r_piano', 58], ['r_piano', 61], ['r_flute', 76], ['r_cello', 50], ['r_ebass', 40], ['r_nylon', 64], ['r_sax', 59]]) {
    const hz = await pitch(id, midi), want = 440 * Math.pow(2, (midi - 69) / 12); expect(hz > 0, `${id} note ${midi} : aucune hauteur détectée`);
    near(1200 * Math.log2(hz / want), 0, 30, `${id} note ${midi} : écart en cents (${hz.toFixed(1)} Hz pour ${want.toFixed(1)})`);
  }
});
test('RI03', 'Vrais instruments', 'Les notes partent à l\'heure (pas de retard dû au fichier son) et s\'arrêtent quand on les relâche', async () => {
  const o = await page.evaluate(p => window.qa.onsets(p, 0.02, 0.12), await realProj('r_piano', [0, 4, 8, 12].map(s => ({ p: 72, s, l: 0.5, v: 1 }))));
  near(o.length, 4, 0, 'notes entendues'); for (const d of gaps(o)) near(d, 0.5, 0.012, 'écart entre deux noires');
  const ref = await blips([0, 4]); near(o[0], ref[0], 0.012, 'départ de la première note, comparé à un son synthétisé');
  const w = await page.evaluate(p => window.qa.wins(p, [[0.05, 0.3], [1.2, 1.9]]), await realProj('r_strings', [{ p: 60, s: 0, l: 4, v: 0.9 }]));
  expect(w[0].l > 0.02 && w[1].l < w[0].l * 0.05, `la note de cordes ne s'arrête pas (${w[0].l.toFixed(4)} puis ${w[1].l.toFixed(4)})`);
});
test('RI04', 'Vrais instruments', 'Choisir un vrai instrument dans la liste, le jouer au clavier, le retrouver après rechargement', async () => {
  await page.click(await headSel(3)); await page.selectOption('[data-role=preset]', 'r_piano'); await sleep(500);
  const sp = (await proj()).tracks[3].synth; expect(sp.engine === 'multi' && sp.bank === 'piano', 'instrument non appliqué');
  near(await page.$$eval('[data-role=preset] optgroup', e => e.length), 21, 0, 'catégories'); expect((await page.textContent('.synth')).includes('enregistré'), 'mention absente');
  await page.keyboard.down('a'); const on = await S(() => window.qa.level(300)); await page.keyboard.up('a'); expect(on > 0.1, `piano inaudible au clavier (${on})`);
  await sleep(700); await page.reload(); await page.waitForSelector('.clip');
  const r = await S(async () => { const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)); p.tracks = [p.tracks[3]]; return { bank: p.tracks[0].synth.bank, st: await window.qa.stats(p) }; });
  expect(r.bank === 'piano' && r.st.rms > 0.01, `après rechargement : ${JSON.stringify(r)}`);
  await page.keyboard.press('Space'); await sleep(900); expect(await S(async () => window.kh.engine.playing && (await window.qa.level()) > 0.2), 'la lecture ne démarre pas avec un vrai instrument');
});
test('RI05', 'Vrais instruments', 'Batterie acoustique : 16 sons enregistrés, à l\'heure, différents des sons synthétisés', async () => {
  await page.selectOption('[data-role=kit]', 'acoustic'); await sleep(600); expect((await proj()).tracks[0].kit === 'acoustic', 'kit non enregistré');
  await page.click('[data-view=pads]'); expect((await page.textContent('.pad[data-pad="2"]')).includes('Rimshot') && (await page.textContent('.pad[data-pad="0"]')).includes('Kick'), 'noms des pads');
  const r = await S(async () => { const mk = (kit, row) => window.qa.only(0, (p, t) => { p.bpm = 120; t.kit = kit; t.rev = 0; const c = t.clips[0]; c.len = 16; c.drums = c.drums.map((r, i) => r.map((_, s) => +(i === row && s % 8 === 0))); }); const out = []; for (let row = 0; row < 16; row++) { const a = await window.qa.stats(mk('acoustic', row)), e = await window.qa.stats(mk('electro', row)); out.push([a.rms, e.rms, a.hf / a.rms, e.hf / e.rms]); } return out; });
  // « Différent » : le niveau OU le timbre (part d'aigus) s'écarte de plus de 3 %. Le niveau seul ne suffit pas : deux sons distincts peuvent avoir presque le même (pad 4).
  for (const [row, [a, e, ta, te]] of r.entries()) { expect(a > 0.003, `pad ${row + 1} acoustique inaudible (${a.toFixed(5)})`); expect(Math.abs(a - e) / e > 0.03 || Math.abs(ta - te) / te > 0.03, `pad ${row + 1} : identique au son synthétisé (niveau ${a.toFixed(4)}/${e.toFixed(4)}, aigus ${ta.toFixed(3)}/${te.toFixed(3)})`); }
  const o = await S(() => window.qa.onsets(window.qa.only(0, (p, t) => { p.bpm = 120; t.kit = 'acoustic'; t.rev = 0; const c = t.clips[0]; c.len = 16; c.drums = c.drums.map((r, i) => r.map((_, s) => +(i === 6 && s % 4 === 0))); }), 0.03, 0.15));
  near(o.length, 4, 0, 'coups entendus'); for (const d of gaps(o)) near(d, 0.5, 0.012, 'écart entre deux coups');
  await page.dispatchEvent('.pad[data-pad="1"]', 'pointerdown'); expect(await S(() => window.qa.level()) > 0.2, 'pad acoustique muet');
});
test('RI06', 'Vrais instruments', 'Si les sons ne peuvent pas être chargés : message clair, rien ne plante, le reste joue', async () => {
  await page.route('**/banks/choir_aahs/**', r => r.abort()); ignoreErr = /ERR_FAILED/; // le navigateur signale lui-même les fichiers refusés
  try {
    await page.click(await headSel(3)); await page.selectOption('[data-role=preset]', 'r_choir'); await sleep(600);
    expect((await page.textContent('#toast')).includes('Impossible'), `message : ${await page.textContent('#toast')}`);
    await page.keyboard.down('a'); await sleep(150); await page.keyboard.up('a');
    await page.keyboard.press('Space'); await sleep(900); expect(await S(async () => window.kh.engine.playing && (await window.qa.level()) > 0.2), 'les autres pistes ne jouent plus');
    await page.keyboard.press('Space');
    const blocked = await S(async () => { try { await window.kh.renderOffline(window.kh.S.project); return false; } catch (e) { return e.message === 'bank'; } });
    expect(blocked, 'un export incomplet ne doit pas être présenté comme réussi');
  } finally { await page.unroute('**/banks/choir_aahs/**'); }
});

// ============ V11 : prises multiples, punch, justesse ============
/** Niveau du son d'un clip à partir d'un décalage donné, sur 0,8 s. */
const rmsAt = (ti, ci, offs) => page.evaluate(([ti, ci, offs]) => { const k = window.kh, c = k.S.project.tracks[ti].clips[ci], b = k.buffers.get(c.bufferId), d = b.getChannelData(0), sr = b.sampleRate; return offs.map(o => { let e = 0, n = 0; for (let i = Math.floor((o + 0.1) * sr); i < (o + 0.9) * sr && i < d.length; i++) { e += d[i] * d[i]; n++; } return Math.sqrt(e / Math.max(1, n)); }); }, [ti, ci, offs]);

test('LT01', 'Prises', 'Enregistrer en boucle : une prise par tour, alignées, à choisir ensuite ; scinder pour mêler deux prises', async () => {
  await S(() => { const p = window.kh.S.project; p.bpm = 240; p.loop = true; p.loopStart = 1; p.loopLen = 1; window.kh.commit(); });
  await page.click(await headSel(4)); await page.keyboard.press('r'); await sleep(400);
  expect(await S(() => window.kh.engine.recording === 'audio' && window.kh.engine.recMode === 'loop'), 'enregistrement en boucle non démarré');
  await sleep(3500); expect(await S(() => window.kh.engine.currentStep() >= 16 && window.kh.engine.currentStep() < 32), 'la lecture ne tourne pas dans la zone de boucle');
  await page.keyboard.press('Space'); await sleep(800);
  const c = (await proj()).tracks[4].clips[0]; expect(c && c.start === 16 && c.len === 16, `clip mal placé ${c && [c.start, c.len]}`);
  expect(c.takes && c.takes.length >= 3 && c.takes.length <= 4 && c.offset === c.takes[c.take], `prises : ${JSON.stringify(c.takes)}`);
  for (let i = 1; i < c.takes.length; i++) near(c.takes[i] - c.takes[i - 1], 1, 0.001, 'une prise par tour de boucle (1 s)');
  // Le micro simulé alterne une seconde forte et une seconde faible : deux prises consécutives doivent donc différer nettement.
  const lv = await rmsAt(4, 0, c.takes.slice(0, 3)); const hi = Math.max(lv[0], lv[1]), lo = Math.min(lv[0], lv[1]);
  expect(lo > 0.005 && hi > lo * 1.8, `les prises ne sont pas calées sur les tours (${lv.map(x => x.toFixed(3))})`); near(lv[2] / lv[0], 1, 0.15, 'la 3e prise retrouve le niveau de la 1re');
  near(await page.$$eval('[data-take]', e => e.length), c.takes.length, 0, 'boutons de prise'); expect((await page.textContent('#toast')).includes('prise'), 'message');
  await page.click('[data-take="0"]'); let d = (await proj()).tracks[4].clips[0]; expect(d.take === 0 && d.offset === c.takes[0], 'choix de la prise 1');
  await S(() => window.kh.engine.seek(24)); await page.keyboard.press('Control+e');
  const cl = (await proj()).tracks[4].clips; expect(cl.length === 2 && Math.abs(cl[1].takes[1] - cl[0].takes[1] - 0.5) < 0.001 && Math.abs(cl[1].offset - cl[0].offset - 0.5) < 0.001, 'après scission, les prises de la seconde moitié doivent rester alignées');
  await page.click(await clipSel(4, 1)); await page.click('[data-take="1"]'); d = (await proj()).tracks[4].clips[1]; expect(d.take === 1 && (await proj()).tracks[4].clips[0].take === 0, 'une prise différente par moitié');
});
test('LT02', 'Prises', 'Punch : seule la zone de boucle est réenregistrée, ce qui l\'entoure est conservé', async () => {
  await S(() => { const k = window.kh, p = k.S.project; p.bpm = 240; p.loop = true; p.loopStart = 1; p.loopLen = 1;
    const b = new AudioBuffer({ length: 44100 * 4, numberOfChannels: 1, sampleRate: 44100 }), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = 0.3 * Math.sin(2 * Math.PI * 200 * i / 44100); k.buffers.set('qa-old', b);
    const t = p.tracks[4]; t.clips = [{ id: 'old', name: 'Ancien', start: 0, len: 48, offset: 0, bufferId: 'qa-old', gain: 1 }]; k.S.selTrack = t.id; k.S.selClip = ''; k.commit(); });
  await clickIn('#bPunch'); expect((await proj()).punch && await page.getAttribute('#bPunch', 'aria-pressed') === 'true', 'punch non activé');
  await page.keyboard.press('r'); await sleep(500); expect(await S(() => window.kh.engine.recMode === 'punch' && window.kh.engine.currentStep() < 16), 'le punch doit partir une mesure avant la zone');
  await sleep(2600); expect(await S(() => !window.kh.engine.recording && !window.kh.engine.playing), 'le punch ne s\'arrête pas seul à la fin de la zone');
  await sleep(500); const cl = (await proj()).tracks[4].clips.slice().sort((a, b) => a.start - b.start);
  expect(cl.length === 3 && cl.map(c => [c.start, c.len].join(':')).join() === '0:16,16:16,32:16', `découpe ${cl.map(c => [c.start, c.len].join(':'))}`);
  expect(cl[0].bufferId === 'qa-old' && cl[2].bufferId === 'qa-old' && cl[1].bufferId !== 'qa-old', 'la zone n\'a pas été remplacée par la nouvelle prise');
  near(cl[2].offset, 2, 0.001, 'la suite de l\'ancien son doit reprendre au bon endroit (2 s)');
  const lv = await S(() => { const k = window.kh, c = k.S.project.tracks[4].clips.find(x => x.bufferId !== 'qa-old'), d = k.buffers.get(c.bufferId).getChannelData(0); let e = 0, n = 0; for (let i = Math.floor(c.offset * 44100); i < (c.offset + 0.9) * 44100 && i < d.length; i++) { e += d[i] * d[i]; n++; } return Math.sqrt(e / n); });
  expect(lv > 0.01, `la nouvelle prise est silencieuse (${lv})`); await page.keyboard.press('Control+z'); near((await proj()).tracks[4].clips.length, 1, 0, 'annulation du punch');
});
test('TN01', 'Justesse', 'La correction ramène une note fausse sur la gamme, sans changer la durée ni abîmer le son', async () => {
  const r = await S(() => {
    const k = window.kh, sr = 44100, mk = hz => { const b = new AudioBuffer({ length: sr * 2, numberOfChannels: 1, sampleRate: sr }), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = 0.4 * (Math.sin(2 * Math.PI * hz * t) + 0.4 * Math.sin(4 * Math.PI * hz * t) + 0.2 * Math.sin(6 * Math.PI * hz * t)); } return b; };
    const meas = b => { const d = b.getChannelData(0), i0 = sr; let e = 0, jump = 0; for (let i = sr * 0.3 | 0; i < sr * 1.7; i++) { e += d[i] * d[i]; jump = Math.max(jump, Math.abs(d[i] - d[i - 1])); } return { hz: k.detectPitch(d.slice(i0, i0 + 4096), sr), rms: Math.sqrt(e / (sr * 1.4)), jump, len: b.length }; };
    const chrom = () => true, cMaj = m => [0, 2, 4, 5, 7, 9, 11].includes(((m % 12) + 12) % 12);
    const full = k.tuneBuffer(mk(430), 1, chrom), halfT = k.tuneBuffer(mk(430), 0.5, chrom), ok = k.tuneBuffer(mk(440), 1, chrom), scale = k.tuneBuffer(mk(554.37), 1, cMaj), sil = k.tuneBuffer(new AudioBuffer({ length: sr, numberOfChannels: 1, sampleRate: sr }), 1, chrom);
    return { src: meas(mk(430)), full: meas(full.out), half: meas(halfT.out), ok: meas(ok.out), scale: meas(scale.out), cents: full.meanCents, voiced: full.voiced, sil: sil.voiced };
  });
  const cents = (a, b) => 1200 * Math.log2(a / b);
  near(cents(r.full.hz, 440), 0, 6, `note corrigée (${r.full.hz.toFixed(1)} Hz)`); near(cents(r.half.hz, 435), 0, 8, 'correction à 50 %'); near(cents(r.ok.hz, 440), 0, 3, 'une note juste ne doit pas bouger');
  expect(Math.abs(cents(r.scale.hz, 523.25)) < 8 || Math.abs(cents(r.scale.hz, 587.33)) < 8, `do dièse en do majeur : ${r.scale.hz.toFixed(1)} Hz (attendu do ou ré)`);
  near(r.full.len, r.src.len, 0, 'durée'); near(r.full.rms / r.src.rms, 1, 0.08, 'niveau'); expect(r.full.jump < r.src.jump * 1.6, `craquements (saut maximal ${r.full.jump.toFixed(3)} contre ${r.src.jump.toFixed(3)})`);
  near(r.cents, 40, 5, 'écart moyen annoncé'); expect(r.voiced > 0.8 && r.sil === 0, 'détection des passages chantés');
});
test('TN02', 'Justesse', 'Bouton « Corriger » : le clip est accordé, le message le dit, l\'annulation le rétablit ; un bruit est refusé', async () => {
  await S(() => { const k = window.kh, sr = 44100, b = new AudioBuffer({ length: sr, numberOfChannels: 1, sampleRate: sr }), d = b.getChannelData(0), n = new AudioBuffer({ length: sr, numberOfChannels: 1, sampleRate: sr }), e = n.getChannelData(0);
    for (let i = 0; i < sr; i++) { d[i] = 0.4 * Math.sin(2 * Math.PI * 452 * i / sr); e[i] = Math.random() * 0.4 - 0.2; } k.buffers.set('qa-flat', b); k.buffers.set('qa-noise', n);
    const t = k.S.project.tracks[4]; t.clips = [{ id: 'qa-clip', name: 'Voix', start: 0, len: 8, offset: 0, bufferId: 'qa-flat', gain: 1 }]; k.S.selTrack = t.id; k.S.selClip = 'qa-clip'; k.commit(); });
  await page.click('[data-act=tune]'); await sleep(300); expect((await page.textContent('#toast')).includes('Justesse'), `message : ${await page.textContent('#toast')}`);
  const hz = await S(() => { const k = window.kh, c = k.S.project.tracks[4].clips[0], d = k.buffers.get(c.bufferId).getChannelData(0); return [c.bufferId, k.detectPitch(d.slice(20000, 24096), 44100)]; });
  expect(hz[0] !== 'qa-flat', 'son non remplacé'); near(1200 * Math.log2(hz[1] / 440), 0, 6, 'clip accordé sur le la');
  await page.keyboard.press('Control+z'); expect((await proj()).tracks[4].clips[0].bufferId === 'qa-flat', 'annulation');
  await S(() => { window.kh.S.project.tracks[4].clips[0].bufferId = 'qa-noise'; window.kh.commit(); }); await page.click('[data-act=tune]'); await sleep(200);
  expect((await page.textContent('#toast')).includes('Aucune note') && (await proj()).tracks[4].clips[0].bufferId === 'qa-noise', 'un bruit ne doit pas être traité');
});

// ============ V12 : mixage avancé ============
/** Rendu d'un projet de démo modifié par `f(p, k)` : niveau global et contenu aigu. */
const mixStats = f => page.evaluate(src => { const k = window.kh, p = k.demoProject(); p.tracks.forEach(t => { t.rev = 0; t.dly = 0; t.clips.length = Math.min(1, t.clips.length); t.clips.forEach(c => { c.len = 16; }); }); (new Function('p', 'k', src))(p, k); return window.qa.stats(p); }, f);

test('BS01', 'Bus', 'Créer un bus, y envoyer des pistes, et les traiter ensemble (volume, muet, filtre)', async () => {
  await tab('mixer'); expect(!(await page.$('[data-role=out]')), 'sans bus, le choix de sortie ne doit pas encombrer les tranches');
  await page.click('[data-act=busadd]'); let p = await proj(); expect(p.buses.length === 1 && p.buses[0].name === 'Bus 1' && await page.$('.strip.bus'), 'bus non créé');
  near(await page.$$eval('[data-role=out]', e => e.length), 5, 0, 'choix de sortie sur chaque piste');
  await page.selectOption('.strip >> nth=1 >> [data-role=out]', p.buses[0].id); await page.selectOption('.strip >> nth=2 >> [data-role=out]', p.buses[0].id);
  p = await proj(); expect(p.tracks[1].out === p.buses[0].id && p.tracks[2].out === p.buses[0].id && p.tracks[0].out === '', 'routage non enregistré');
  const route = "const b = k.newBus(1); p.buses.push(b); p.tracks[1].out = b.id; p.tracks[2].out = b.id; p.tracks[0].mute = true; p.tracks[3].mute = true;";
  const direct = await mixStats("p.tracks[0].mute = true; p.tracks[3].mute = true;"), viaBus = await mixStats(route + "b.vol = 1;"), half = await mixStats(route + "b.vol = 0.5;"), muted = await mixStats(route + "b.mute = true;"), dark = await mixStats(route + "b.vol = 1; b.filter = -0.8;");
  near(viaBus.rms / direct.rms, 1, 0.04, 'à volume plein, le bus ne doit pas changer le son'); near(half.rms / viaBus.rms, 0.5, 0.04, 'le fader du bus règle les deux pistes à la fois');
  expect(muted.rms < 1e-5, `le muet du bus laisse passer du son (${muted.rms})`); expect(dark.hf < viaBus.hf * 0.5, 'le filtre du bus n\'agit pas');
  const solo = await mixStats(route + "p.tracks[0].mute = false; p.tracks[3].mute = false; p.tracks[1].solo = true; b.vol = 1;"), only1 = await mixStats("p.tracks.forEach((t, i) => { t.mute = i !== 1; });");
  near(solo.rms / only1.rms, 1, 0.05, 'le solo d\'une piste envoyée dans un bus doit rester audible, seul');
});
test('BS02', 'Bus', 'Renommer et supprimer un bus ; le routage survit au fichier projet ; les vumètres du bus bougent', async () => {
  await S(() => { const k = window.kh, p = k.S.project, b = k.newBus(1); p.buses.push(b); p.tracks[1].out = b.id; p.tracks[3].out = b.id; k.commit(); }); await tab('mixer');
  await page.fill('.strip.bus .tname', 'Mélodies'); await page.keyboard.press('Enter'); expect((await proj()).buses[0].name === 'Mélodies', 'renommage');
  expect((await page.textContent('.strip >> nth=1 >> [data-role=out]')).includes('Mélodies'), 'le nouveau nom n\'apparaît pas dans les sorties');
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'bus.khm'); await dl.saveAs(f);
  await newBlank(); expect((await proj()).buses.length === 0, 'un nouveau projet n\'a pas de bus'); await page.setInputFiles('#fProj', f); await sleep(400);
  let p = await proj(); expect(p.buses.length === 1 && p.tracks[1].out === p.buses[0].id && p.tracks[3].out === p.buses[0].id, 'routage perdu à la réouverture');
  await tab('mixer'); await page.keyboard.press('Space'); await sleep(700); const lv = await page.evaluate(id => window.kh.engine.level(id), p.buses[0].id); expect(lv > 0.1, `vumètre du bus immobile (${lv})`);
  await page.click('[data-act=busdel]'); await sleep(300); p = await proj(); expect(p.buses.length === 0 && p.tracks[1].out === '' && p.tracks[3].out === '', 'suppression du bus');
  expect(await S(async () => window.kh.engine.playing && (await window.qa.level()) > 0.2), 'supprimer un bus en lecture coupe le son'); await page.keyboard.press('Space');
  const st = await S(() => window.qa.stats(window.kh.S.project)), ref = await S(() => window.qa.stats(window.kh.demoProject())); near(st.rms / ref.rms, 1, 0.08, 'après suppression, les pistes doivent sonner comme avant');
  await page.keyboard.press('Control+z'); expect((await proj()).buses.length === 1, 'annulation');
});
test('EQ01', 'Mixeur', 'Bande médium à fréquence réglable, et courbe d\'égaliseur fidèle aux réglages', async () => {
  await tab('mixer'); await setSlider('.strip >> nth=1', 'Médiums', 12); await setSlider('.strip >> nth=1', 'Fréq. méd.', 3000); await setSlider('.strip >> nth=1', 'Graves', -9);
  let t = (await proj()).tracks[1]; expect(t.eqMid === 12 && t.eqMidF === 3000 && t.eqLow === -9, 'réglages non enregistrés'); await sleep(250);
  const c = await page.evaluate(id => [...window.kh.engine.mix.eqCurve(id, new Float32Array([40, 3000, 12000]))], t.id);
  near(c[1], 12, 1, 'gain à 3 kHz'); near(c[0], -9, 1.5, 'gain à 40 Hz'); expect(Math.abs(c[2]) < 2.5, `la courbe ne retombe pas à 12 kHz (${c[2].toFixed(1)} dB)`);
  const drawn = await page.$eval('.strip >> nth=1 >> .eqc', cv => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, rows = new Set(); for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) { const a = d[(y * cv.width + x) * 4 + 3], r = d[(y * cv.width + x) * 4]; if (a > 200 && r < 250) rows.add(y); } return rows.size; });
  expect(drawn > 20, `courbe non dessinée ou plate (${drawn} lignes)`);
  const flat = await page.$eval('.strip >> nth=3 >> .eqc', cv => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, rows = new Set(); for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3] > 200) rows.add(y); return rows.size; });
  expect(flat <= 6, `la courbe d'une piste sans réglage devrait être plate (${flat} lignes)`);
  const r = await S(async () => { const one = f => window.qa.stats(window.qa.only(3, (p, t) => { t.rev = 0; t.dly = 0; t.eqMid = 12; t.eqMidF = f; })); return { lo: await one(300), hi: await one(5000) }; });
  expect(Math.abs(r.lo.hf / r.hi.hf - 1) > 0.15, 'déplacer la fréquence médium ne change pas le son');
});
test('CR01', 'Mixeur', 'Compresseur réglable : seuil et taux agissent, la réduction s\'affiche en lecture', async () => {
  await tab('mixer'); expect(!(await page.textContent('.strip >> nth=0')).includes('Seuil'), 'les réglages du compresseur ne doivent apparaître que s\'il est actif');
  await page.click('.strip >> nth=0 >> [data-tog=comp]'); await setSlider('.strip >> nth=0', 'Seuil', -50); await setSlider('.strip >> nth=0', 'Taux', 20);
  const t = (await proj()).tracks[0]; expect(t.comp && t.compThr === -50 && t.compRatio === 20, 'réglages non enregistrés');
  await page.keyboard.press('Space'); const txt = await page.waitForFunction(() => { const e = document.querySelector('.strip .gr'); return e && /[-−]\d/.test(e.textContent) ? e.textContent : false; }, null, { timeout: 5000 }).then(h => h.jsonValue()).catch(() => '');
  await page.keyboard.press('Space'); expect(/Réduction : -\d/.test(txt), `réduction non affichée (« ${txt} »)`);
  const r = await S(async () => { const one = f => window.qa.stats(window.qa.only(0, (p, t) => { t.rev = 0; t.comp = true; f(t); })); return { soft: await one(t => { t.compThr = -6; t.compRatio = 2; }), hard: await one(t => { t.compThr = -50; t.compRatio = 20; }), off: await window.qa.stats(window.qa.only(0, (p, t) => { t.rev = 0; })) }; });
  expect(Math.abs(r.hard.rms / r.soft.rms - 1) > 0.1, `seuil et taux sans effet (${r.soft.rms.toFixed(4)} / ${r.hard.rms.toFixed(4)})`);
  for (const k of Object.keys(r)) expect(r[k].bad === 0 && r[k].peak <= 0.97, `${k} : signal invalide`);
});
test('AU08', 'Automation', 'Automatiser les envois de réverb et d\'écho et le chorus', async () => {
  await autoOn(1, {}, 'vol'); near(await page.$$eval('[data-role=autoparam] optgroup:first-of-type option', e => e.length), 6, 0, 'paramètres automatisables de la piste');   // suite : la tranche et l'instrument ont leurs propres groupes
  await page.selectOption('[data-role=autoparam]', 'rev'); const b = await box('.alane'); await page.mouse.click(b.x + 11 * 8, b.y + AY(1));
  await until(() => S(() => !!window.kh.S.project.tracks[1].auto?.rev?.length), 'point de réverb non posé', 3000);
  near((await proj()).tracks[1].auto.rev[0].v, 1, 0.03, 'point de réverb');
  const r = await S(async () => { const mk = auto => window.qa.only(1, (p, t) => { t.clips[0].len = 16; t.rev = 0; t.dly = 0; t.auto = auto; }); return { dry: await window.qa.stats(mk(undefined)), rev: await window.qa.stats(mk({ rev: [{ s: 0, v: 0 }, { s: 16, v: 1 }] })), dly: await window.qa.stats(mk({ dly: [{ s: 0, v: 0.9 }] })), ch: await window.qa.stats(mk({ chorus: [{ s: 0, v: 1 }] })) }; });
  expect(r.rev.tail > r.dry.tail * 5 + 1e-5, 'la courbe de réverb ne s\'entend pas'); expect(r.dly.tail > r.dry.tail * 5 + 1e-5, 'la courbe d\'écho ne s\'entend pas'); expect(Math.abs(r.ch.rms / r.dry.rms - 1) > 0.05, 'la courbe de chorus ne s\'entend pas');
  await autoOn(1, { rev: [{ s: 0, v: 0.7 }] }, 'rev'); const send = () => S(() => { const k = window.kh; return k.engine.mix.tracks.get(k.S.project.tracks[1].id).revSend.gain.value; });
  await page.keyboard.press('Space'); await sleep(600); const on = await send(); await page.keyboard.press('Space'); await sleep(300); const off = await send();
  near(on, 0.7, 0.03, 'en lecture, la courbe pilote l\'envoi'); near(off, 0, 0.03, 'à l\'arrêt, le réglage du mixeur reprend la main');
});

// ============ V13 : tempo, signature, Live ============
test('TP01', 'Tempo', 'Un changement de tempo en cours de morceau s\'entend au bon instant, à l\'export comme en lecture', async () => {
  const o = await S(() => { const p = window.qa.only(1, (p, t) => { p.bpm = 120; p.tempos = [{ s: 16, bpm: 240 }]; t.rev = 0; Object.assign(t.synth, { engine: 'sub', wave: 'sine', mix2: 0, cutoff: 12000, envAmt: 0, a: 0.002, d: 0.03, s: 0, r: 0.01, octave: 0, pitchEnv: 0 }); const c = t.clips[0]; c.len = 32; c.patLen = 32; c.notes = [0, 4, 8, 12, 16, 20, 24, 28].map(s => ({ p: 84, s, l: 0.2, v: 1 })); }); return window.qa.onsets(p); });
  near(o.length, 8, 0, 'notes entendues'); const g = gaps(o);
  for (let i = 0; i < 4; i++) near(g[i], 0.5, 0.004, `noire n° ${i + 1} à 120 BPM`); for (let i = 4; i < 7; i++) near(g[i], 0.25, 0.004, `noire n° ${i + 1} à 240 BPM`);
  const t = await S(() => { const k = window.kh, p = k.demoProject(); p.bpm = 120; p.tempos = [{ s: 16, bpm: 240 }, { s: 48, bpm: 60 }]; return [k.timeOf(p, 16), k.timeOf(p, 32), k.timeOf(p, 48), k.timeOf(p, 52), k.bpmAt(p, 15), k.bpmAt(p, 16), k.bpmAt(p, 60)]; });
  expect(t.join() === '2,3,4,5,120,240,60', `calcul du temps : ${t}`);
  await S(() => { const p = window.kh.S.project; p.bpm = 120; p.loop = false; p.tempos = [{ s: 16, bpm: 240 }]; window.kh.commit(); });
  await page.keyboard.press('Space'); await sleep(3150); const st = await S(() => window.kh.engine.currentStep()); await page.keyboard.press('Space');
  near(st, 16 + (3.15 - 0.06 - 2) / 0.0625, 3.5, 'position après 3,15 s (2 s à 120 BPM puis 240 BPM)');
  await S(() => window.kh.engine.seek(32)); await sleep(80); expect(await page.textContent('#time') === '0:03.0', `afficheur de temps : ${await page.textContent('#time')}`);
  expect(await page.$eval('#bpm', e => e.value) === '240', 'l\'afficheur de tempo doit suivre la tête de lecture');
});
test('TP02', 'Tempo', 'Poser, modifier et supprimer un changement de tempo depuis la règle', async () => {
  await page.click('#bTempoAdd'); expect((await page.textContent('#toast')).includes('départ') && (await proj()).tempos.length === 0, 'au tout début, le tempo se règle dans le champ BPM');
  await S(() => window.kh.engine.seek(34)); await page.click('#bTempoAdd'); await answer('90');
  let tp = (await proj()).tempos; expect(tp.length === 1 && tp[0].s === 32 && tp[0].bpm === 90, `changement posé : ${JSON.stringify(tp)}`);
  expect((await page.textContent('.tmark')).includes('90'), 'repère de tempo non affiché');
  await page.click('.tmark'); await answer('150'); expect((await proj()).tempos[0].bpm === 150, 'modification');
  await page.click('.tmark'); await answer('999'); expect((await proj()).tempos[0].bpm === 150 && (await page.textContent('#toast')).includes('40'), 'une valeur hors limites doit être refusée');
  await S(() => window.kh.engine.seek(64)); await page.click('#bTempoAdd'); await answer('100');
  near((await proj()).tempos.length, 2, 0, 'deux changements');
  await page.click('.tmark >> nth=0', { button: 'right' }); tp = (await proj()).tempos; expect(tp.length === 1 && tp[0].s === 64, 'suppression');
  await page.keyboard.press('Control+z'); near((await proj()).tempos.length, 2, 0, 'annulation');
});
test('TP03', 'Tempo', 'Les changements de tempo voyagent dans le fichier projet et dans le MIDI', async () => {
  await S(() => { const p = window.kh.S.project; p.bpm = 100; p.tempos = [{ s: 32, bpm: 140 }, { s: 64, bpm: 80 }]; window.kh.commit(); });
  const m = await S(() => { const k = window.kh, r = k.importMidi(k.exportMidi(k.S.project).buffer); return { bpm: r.bpm, tempos: r.tempos }; });
  expect(m.bpm === 100 && JSON.stringify(m.tempos) === '[{"s":32,"bpm":140},{"s":64,"bpm":80}]', `MIDI : ${JSON.stringify(m)}`);
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'tempo.khm'); await dl.saveAs(f);
  await newBlank(); expect((await proj()).tempos.length === 0, 'nouveau projet sans changement de tempo'); await page.setInputFiles('#fProj', f); await sleep(400);
  expect(JSON.stringify((await proj()).tempos) === '[{"s":32,"bpm":140},{"s":64,"bpm":80}]', 'changements perdus à la réouverture'); near(await page.$$eval('.tmark', e => e.length), 2, 0, 'repères affichés');
  const st = await S(() => window.qa.stats(window.kh.S.project)); near(st.dur, 100.0 / 100 * 0 + (32 * 15 / 100 + 32 * 15 / 140 + 64 * 15 / 80) + 2.5, 0.05, 'durée de l\'export avec les changements de tempo');
});
test('SG01', 'Signature', 'Passer en 3/4 : mesures de trois temps dans la règle, la boucle, les clips et les motifs', async () => {
  await page.selectOption('#sig', '3'); expect((await proj()).sig === 3 && await S(() => window.kh.bar()) === 12, 'signature non appliquée');
  const r = await box('.ruler'), x2 = await page.$eval('.ruler span >> nth=1', e => e.getBoundingClientRect().left); near(x2 - r.x, 12 * 11, 1, 'position de la mesure 2 dans la règle');
  await S(() => { const p = window.kh.S.project; p.bpm = 240; p.loop = true; p.loopStart = 0; p.loopLen = 1; window.kh.commit(); });
  await page.keyboard.press('Space'); await sleep(1700); const st = await S(() => ({ playing: window.kh.engine.playing, s: window.kh.engine.currentStep() })); await page.keyboard.press('Space');
  expect(st.playing && st.s < 12, `la boucle d'une mesure doit faire 12 pas (position ${st.s.toFixed(1)})`);
  await S(() => { window.kh.S.project.tracks[1].clips = []; window.kh.commit(); }); const n = 1;
  const l = await box(`.lane >> nth=${n}`); await page.mouse.dblclick(l.x + 11 * 12 * 2 + 20, l.y + 40); await sleep(150);
  const c = (await proj()).tracks[n].clips[0]; expect(c.start === 24 && c.len === 12 && c.patLen === 12, `nouveau clip : ${JSON.stringify([c.start, c.len, c.patLen])}`);
  await page.click(await clipSel(0, 0)); near(await page.$$eval('[data-role=length] option', e => +e[0].value), 12, 0, 'longueur d\'une mesure proposée');
  await page.selectOption('#sig', '4'); expect(await S(() => window.kh.bar()) === 16, 'retour en 4/4');
});
test('LQ01', 'Live', 'Calage du lancement : à la mesure, au temps ou immédiat ; les chiffres lancent les scènes', async () => {
  await S(() => { window.kh.S.project.bpm = 100; window.kh.commit(); }); await tab('live');
  await page.selectOption('[data-role=liveq]', '4'); expect((await proj()).liveQ === 4, 'calage non enregistré');
  await page.click('.lcell[data-clip] >> nth=0'); await sleep(900); const tid = await S(() => window.kh.S.project.tracks[1].id);
  await page.click(`.lcell[data-track="${tid}"]`);
  // Au temps (4 pas = 0,6 s à 100 BPM) : on attend le départ plutôt qu'un délai fixe, trop court sur une machine chargée.
  await until(() => page.evaluate(id => !window.kh.engine.liveQueued.has(id), tid), 'le clip ne part pas', 3000).catch(() => { });
  const a = await page.evaluate(id => { const x = window.kh.engine.liveActive.get(id); return x ? x.since : -1; }, tid);
  expect(a > 0 && a % 4 === 0, `au temps : départ au pas ${a}`); expect(a < 16, `le clip a attendu la mesure suivante (pas ${a}) au lieu du temps suivant`);
  await page.selectOption('[data-role=liveq]', '1'); const t3 = await S(() => window.kh.S.project.tracks[2].id);
  // Le pas de la demande est lu au moment même du clic, dans la page : un serveur lent ne fausse pas la mesure.
  await S(() => addEventListener('pointerdown', () => { window.__askStep = Math.floor(window.kh.engine.currentStep()); }, { capture: true, once: true }));
  await page.click(`.lcell[data-track="${t3}"]`); await sleep(400); const before = await S(() => window.__askStep); const b = await page.evaluate(id => { const x = window.kh.engine.liveActive.get(id); return x ? x.since : -1; }, t3);
  expect(b >= before && b <= before + 3, `immédiat : demandé au pas ${before}, parti au pas ${b}`);
  await S(() => window.kh.engine.stop()); await sleep(200); await page.keyboard.press('2'); await sleep(900);
  const sc = await S(() => { const k = window.kh, x = k.engine.liveActive.get(k.S.project.tracks[0].id); return x && k.S.project.tracks[0].slots.find(c => c && c.id === x.clipId).name; });
  expect(sc === 'Break', `la touche 2 doit lancer la scène 2 (clip actif : ${sc})`);
});

// ============ V14a : chaînes d'effets, plugins web, latence ============
const insertsOf = async ti => (await proj()).tracks[ti].inserts;
/** Rendu de la piste de basse seule avec une chaîne d'effets donnée. */
const withFx = (list, wins) => page.evaluate(([list, wins]) => { const k = window.kh, p = window.qa.only(1, (p, t) => { t.rev = 0; t.dly = 0; t.clips[0].len = 16; t.synth.cutoff = 6000; t.inserts = list.map(([type, prm, on]) => { const i = k.newInsert(type); Object.assign(i.p, prm || {}); if (on === false) i.on = false; return i; }); }); return wins ? window.qa.wins(p, wins) : window.qa.stats(p); }, [list, wins]);

test('FXC01', 'Chaîne d\'effets', 'Ouvrir la chaîne d\'une piste, ajouter des effets, les régler, les réordonner, les couper, les retirer', async () => {
  await tab('mixer'); await page.click('.strip >> nth=1 >> [data-act=rack]'); expect(await page.$eval('#fx', d => d.open) && await page.$('#fx [data-empty]'), 'fenêtre non ouverte ou non vide');
  await page.selectOption('[data-role=fxadd]', 'delay'); await page.selectOption('[data-role=fxadd]', 'phaser'); await page.selectOption('[data-role=fxadd]', 'gain');
  let l = await insertsOf(1); expect(l.map(i => i.type).join() === 'delay,phaser,gain' && l[0].p.time === 3 && l[0].p.mix === 0.3 && l.every(i => i.on), `effets ajoutés : ${JSON.stringify(l)}`);
  near(await page.$$eval('#fx .fxcard', e => e.length), 3, 0, 'cartes affichées');
  await setSlider('#fx .fxcard >> nth=0', 'Répétitions', 0.6); await setSlider('#fx .fxcard >> nth=2', 'Gain', -6);
  l = await insertsOf(1); expect(l[0].p.fb === 0.6 && l[2].p.gain === -6, 'réglages non enregistrés');
  await page.click('#fx .fxcard >> nth=2 >> [data-act=fxup]'); expect((await insertsOf(1)).map(i => i.type).join() === 'delay,gain,phaser', 'ordre après « monter »');
  expect(await page.$eval('#fx .fxcard >> nth=0 >> [data-act=fxup]', e => e.disabled), 'le premier effet ne peut pas monter');
  await page.click('#fx .fxcard >> nth=0 >> [data-act=fxon]'); expect((await insertsOf(1))[0].on === false && await page.$('#fx .fxcard.off'), 'effet non coupé');
  await page.click('#fx .fxcard >> nth=1 >> [data-act=fxdel]'); expect((await insertsOf(1)).map(i => i.type).join() === 'delay,phaser', 'suppression');
  for (let i = 0; i < 7; i++) await page.selectOption('[data-role=fxadd]', 'eq'); near((await insertsOf(1)).length, 8, 0, 'huit effets au plus'); expect((await page.textContent('#toast')).includes('Huit'), 'message de limite');
  await page.keyboard.press('Escape'); expect((await page.textContent('.strip >> nth=1 >> [data-act=rack]')).includes('(8)'), 'le bouton n\'indique pas le nombre d\'effets');
  await page.keyboard.press('Control+z'); near((await insertsOf(1)).length, 7, 0, 'annulation');
});
test('FXC02', 'Chaîne d\'effets', 'Chaque effet s\'entend au rendu ; un effet coupé ne change rien', async () => {
  const dry = await withFx([]), off = await withFx([['delay', { mix: 1, fb: 0.8 }, false], ['gain', { gain: -12 }, false]]);
  near(off.rms / dry.rms, 1, 0.01, 'un effet coupé ne doit rien changer');
  const delay = await withFx([['delay', { mix: 0.8, fb: 0.7, time: 3 }]]), reverb = await withFx([['reverb', { mix: 0.8, size: 3 }]]);
  expect(delay.tail > dry.tail * 5 + 1e-5, 'écho inaudible'); expect(reverb.tail > dry.tail * 5 + 1e-5, 'réverb inaudible');
  near((await withFx([['gain', { gain: -6 }]])).rms / dry.rms, 0.501, 0.02, 'gain de −6 dB');
  const eq = await withFx([['eq', { freq: 3000, gain: 15, q: 1 }]]); expect(eq.hf > dry.hf * 1.5, `bande d'égaliseur inaudible (${(eq.hf / dry.hf).toFixed(2)})`);
  const ph = await withFx([['phaser', { rate: 2, depth: 1, mix: 1 }]]); expect(Math.abs(ph.rms / dry.rms - 1) > 0.03 || Math.abs(ph.hf / dry.hf - 1) > 0.03, 'phaser inaudible');
  const w = [0.1, 0.35, 0.6, 0.85].map(t => [t, t + 0.1]), pan = await withFx([['autopan', { rate: 1, depth: 1 }]], w), ratios = pan.map(x => x.l / (x.r + 1e-9));
  expect(Math.max(...ratios) > 2 && Math.min(...ratios) < 0.5, `l'auto-pan ne balaie pas la stéréo (${ratios.map(x => x.toFixed(2))})`);
  const two = await withFx([['gain', { gain: -6 }], ['gain', { gain: -6 }]]); near(two.rms / dry.rms, 0.251, 0.02, 'deux effets en série se cumulent');
  for (const [n, s] of Object.entries({ delay, reverb, eq, ph })) expect(s.bad === 0 && s.peak <= 0.97, `${n} : signal invalide`);
});
test('FXC03', 'Chaîne d\'effets', 'Les effets fonctionnent sur un bus et voyagent dans le fichier projet', async () => {
  const r = await S(async () => { const k = window.kh, mk = f => { const p = k.demoProject(); p.tracks = [p.tracks[1]]; const t = p.tracks[0]; t.rev = 0; t.dly = 0; t.clips[0].len = 16; const b = k.newBus(1); b.vol = 1; p.buses.push(b); t.out = b.id; f(b); return window.qa.stats(p); }; return { plain: await mk(() => { }), cut: await mk(b => { const i = k.newInsert('gain'); i.p.gain = -6; b.inserts.push(i); }) }; });
  near(r.cut.rms / r.plain.rms, 0.501, 0.02, 'effet sur le bus');
  await S(() => { const k = window.kh, t = k.S.project.tracks[2], a = k.newInsert('delay'), b = k.newInsert('eq'); a.p.fb = 0.5; b.on = false; t.inserts = [a, b]; k.commit(); });
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'fx.khm'); await dl.saveAs(f);
  await newBlank(); expect((await proj()).tracks.every(t => t.inserts.length === 0), 'un nouveau projet n\'a pas d\'effets ajoutés'); await page.setInputFiles('#fProj', f); await sleep(400);
  const l = await insertsOf(2); expect(l.length === 2 && l[0].type === 'delay' && l[0].p.fb === 0.5 && l[1].on === false, `effets perdus : ${JSON.stringify(l)}`);
  await page.keyboard.press('Space'); await sleep(600); expect(await S(async () => window.kh.engine.playing && (await window.qa.level()) > 0.2), 'lecture avec effets'); await page.keyboard.press('Space');
});
test('WAM01', 'Plugins web', 'Charger le plugin web fourni, le régler par sa propre interface, l\'entendre en direct et à l\'export, le retrouver dans le projet', async () => {
  await tab('mixer'); await page.click('.strip >> nth=1 >> [data-act=rack]'); await page.selectOption('[data-role=fxadd]', 'wam:wam/kh-tape/index.js');
  await page.waitForSelector('#fx [data-wam=gui]', { timeout: 8000 }); const ins = (await insertsOf(1))[0];
  expect(ins.type === 'wam' && ins.url === 'wam/kh-tape/index.js' && (await page.textContent('#fx .fxcard')).includes('KH Tape Echo'), `plugin non ajouté : ${JSON.stringify(ins)}`);
  near(await page.$$eval('#fx [data-wam-param]', e => e.length), 4, 0, 'réglages de l\'interface du plugin');
  for (const [k, v] of [['mix', 1], ['feedback', 0.8], ['time', 0.3]]) await page.$eval(`#fx [data-wam-param=${k}]`, (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, String(v));
  await page.keyboard.press('Escape'); await sleep(300);
  const st = (await insertsOf(1))[0].state; expect(st && st.mix === 1 && st.feedback === 0.8 && st.time === 0.3, `réglages du plugin non enregistrés dans le projet : ${JSON.stringify(st)}`);
  const r = await S(async () => { const k = window.kh, mk = keep => { const p = JSON.parse(JSON.stringify(k.S.project)); p.tracks = [p.tracks[1]]; const t = p.tracks[0]; t.rev = 0; t.dly = 0; t.clips[0].len = 16; if (!keep) t.inserts = []; return p; }; const dry = await window.qa.stats(mk(false)), wet = await window.qa.stats(mk(true)); return { dry: dry.tail, wet: wet.tail, failed: k.lastRender.wamFailed, bad: wet.bad }; });
  expect(r.failed === 0 && r.bad === 0 && r.wet > r.dry * 5 + 1e-5, `le plugin n'est pas dans l'export (${JSON.stringify(r)})`);
  await S(() => window.kh.padHit(1, 1, window.kh.S.project.tracks[0])); await page.click(await headSel(1)); await page.keyboard.down('a'); await sleep(120); await page.keyboard.up('a');
  const tail = await levelAt(900); expect(tail > 0.05, `en direct, l'écho du plugin ne s'entend pas (${tail.toFixed(3)})`);
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'wam.khm'); await dl.saveAs(f);
  await newBlank(); await page.setInputFiles('#fProj', f); await sleep(1200);
  const back = await S(async () => { const k = window.kh, t = k.S.project.tracks[1], inst = k.liveWams.get(t.id + ':' + t.inserts[0].id); return inst ? inst.audioNode.getState() : null; });
  expect(back && back.feedback === 0.8 && back.mix === 1, `après réouverture, le plugin n'a pas retrouvé ses réglages : ${JSON.stringify(back)}`);
});
test('WAM02', 'Plugins web', 'Plugin introuvable : message clair, le son passe quand même, l\'export le signale', async () => {
  ignoreErr = /Failed to load|404|import|MIME/i;
  await S(() => { const k = window.kh, t = k.S.project.tracks[1], i = k.newInsert('wam'); i.url = 'wam/absent/index.js'; i.name = 'Absent'; t.inserts = [i]; k.commit(); }); await sleep(900);
  expect((await page.textContent('#toast')).includes('Impossible de charger ce plugin'), `message : ${await page.textContent('#toast')}`);
  await page.keyboard.press('Space'); await sleep(700); expect(await S(async () => window.kh.engine.playing && (await window.qa.level()) > 0.2), 'la lecture ne passe plus'); await page.keyboard.press('Space');
  const r = await S(async () => { const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)); p.tracks = [p.tracks[1]]; const st = await window.qa.stats(p); return { rms: st.rms, failed: k.lastRender.wamFailed }; });
  expect(r.rms > 0.01 && r.failed === 1, `export : ${JSON.stringify(r)}`);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.click('#bExport')]); await dl.path(); expect((await page.textContent('#toast')).includes('sans 1 plugin'), `l'export ne signale pas le plugin manquant : ${await page.textContent('#toast')}`);
});
test('WAM03', 'Plugins web', 'Un plugin venu d\'un autre site demande un accord explicite ; une adresse dangereuse est refusée', async () => {
  ignoreErr = /Failed to load|ERR_|import|CORS|net::/i;
  await tab('mixer'); await page.click('.strip >> nth=1 >> [data-act=rack]');
  // Les deux questions passent par les fenêtres maison (plus aucune fenêtre du navigateur).
  const native = []; const onDlg = d => native.push(d.type()); page.on('dialog', onDlg);
  const url = 'https://plugins.example.org/echo/index.js', add = () => page.selectOption('[data-role=fxadd]', 'wam:?');
  try {
    await add(); await page.waitForSelector('dialog.ask[open] input'); expect(await page.inputValue('dialog.ask input') === 'https://', 'adresse proposée au départ');
    await answer(url); await page.waitForSelector('dialog.ask[open] .askmsg'); expect((await page.textContent('dialog.ask .askmsg')).includes('plugins.example.org'), 'la demande d’accord ne nomme pas le site');
    expect(await page.evaluate(() => document.activeElement?.dataset.act) === 'cancel', 'le focus doit être sur Annuler : Entrée ne doit pas accepter un plugin');
    await refuse(); await sleep(200);
    expect((await insertsOf(1)).length === 0 && await S(() => !localStorage.getItem('kh-wam-trust')), 'un refus ne doit rien ajouter ni mémoriser');
    await add(); await answer(url); await answer(); await sleep(250);
    const l = await insertsOf(1); expect(l.length === 1 && l[0].url === url && l[0].name === 'echo', `après accord : ${JSON.stringify(l)}`);
    expect(await S(() => localStorage.getItem('kh-wam-trust')) === '["https://plugins.example.org"]', 'site de confiance non mémorisé');
    await add(); await answer(url); await sleep(250); expect(!(await page.$('dialog.ask[open]')) && (await insertsOf(1)).length === 2, 'un site déjà accepté ne doit pas redemander l\'accord');
    await add(); await answer('javascript:alert(1)'); await sleep(200);
    expect((await insertsOf(1)).length === 2 && (await page.textContent('#toast')).includes('invalide'), 'adresse dangereuse acceptée');
    await add(); await page.waitForSelector('dialog.ask[open]'); await page.keyboard.press('Escape'); await sleep(150); expect((await insertsOf(1)).length === 2, 'Échap doit annuler la question');
    expect(native.length === 0, 'fenêtre du navigateur encore utilisée : ' + native);
  } finally { page.off('dialog', onDlg); }
});
test('LAT01', 'Latence', 'Réglages audio : latence affichée, choix de la sortie, mesure qui échoue proprement sans haut-parleur', async () => {
  await clickIn('#bAudio'); expect(await page.$eval('#audio', d => d.open), 'fenêtre non ouverte');
  expect(/Sortie : \d+ ms · Entrée : (—|\d+ ms) · \d{5} Hz/.test(await page.textContent('[data-role=latinfo]')), `latence : ${await page.textContent('[data-role=latinfo]')}`);
  const outs = await page.$$eval('[data-role=audout] option', e => e.map(o => o.value)); expect(outs.length >= 1 && outs[0] === '', 'liste des sorties');
  if (outs.length > 1) { await page.selectOption('[data-role=audout]', outs[1]); await sleep(300); expect(await S(() => window.kh.engine.ctx.sinkId) === outs[1] && await S(() => window.kh.S.outputDevice) === outs[1], 'sortie non changée'); await page.selectOption('[data-role=audout]', ''); await sleep(200); }
  await setSlider('#audio', 'Décalage d\'enregistrement', 35); expect(await S(() => window.kh.S.recOffsetMs === 35 && localStorage.getItem('kh-rec-offset') === '35'), 'décalage non mémorisé');
  await page.click('[data-act=latmeasure]'); await page.waitForFunction(() => /non détecté|mesuré/.test(document.querySelector('[data-role=latresult]').textContent), null, { timeout: 8000 });
  expect((await page.textContent('[data-role=latresult]')).includes('non détecté'), 'le micro simulé n\'entend pas les haut-parleurs : la mesure doit le dire'); near(await S(() => window.kh.S.recOffsetMs), 35, 0, 'une mesure ratée ne doit pas changer le décalage');
  await page.keyboard.press('Escape'); await page.keyboard.press('Space'); await sleep(300); expect(await S(() => window.kh.engine.playing), 'raccourcis après fermeture');
});
