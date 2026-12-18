// Partie 10/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('EX02', 'Banques expressives', 'Les quatre nuances du piano sont des enregistrements distincts et jouent doucement ou fort', async () => {
  const r = await S(async () => {
    const k = window.kh; await k.banks.loadBank('salamander');
    const samples = [0.15, 0.4, 0.65, 0.9].map(v => k.banks.sampleFor('salamander', 60, v));
    return { distinct: new Set(samples.map(x => x.s.buf)).size, channels: samples.map(x => x.s.buf.numberOfChannels),
      offsets: samples.map(x => x.s.off), gains: samples.map(x => x.s.gain) };
  });
  expect(r.distinct === 4 && r.channels.every(c => c === 2), JSON.stringify(r));
  const levels = [];
  for (const v of [0.15, 0.4, 0.65, 0.9]) {
    const p = await realProj('r_salamander', [{ p: 60, s: 0, l: 8, v }]);
    const w = await page.evaluate(p => window.qa.wins(p, [[0.04, 0.3]]), p); levels.push(w[0].l);
  }
  expect(levels.every((x, i) => x > 0.0005 && (!i || x > levels[i - 1])), 'dynamique non croissante : ' + levels);
});
test('EX03', 'Banques expressives', 'Le nouveau piano est juste dans plusieurs registres, transposition comprise, et s’arrête au relâchement', async () => {
  for (const midi of [48, 61, 72]) {
    const p = await realProj('r_salamander', [{ p: midi, s: 0, l: 4, v: 0.8 }]);
    const r = await page.evaluate(async p => {
      const k = window.kh, b = await k.renderOffline(p, false), d = b.getChannelData(0), sr = b.sampleRate;
      let tail = 0; for (let i = Math.floor(1.7 * sr); i < 1.9 * sr; i++) tail += d[i] ** 2;
      return { hz: k.detectPitch(d.slice(Math.floor(sr * 0.2), Math.floor(sr * 0.2) + 8192), sr), tail: Math.sqrt(tail / (0.2 * sr)) };
    }, p);
    near(1200 * Math.log2(r.hz / (440 * 2 ** ((midi - 69) / 12))), 0, 35, 'hauteur ' + midi);
    expect(r.tail < 0.001, 'note non relâchée');
  }
});
test('EX04', 'Banques expressives', 'Les 16 pads Studio produisent un son propre, avec nuances et variantes de répétition', async () => {
  const r = await S(async () => {
    const k = window.kh; await k.banks.loadBank('studio_drums'); const out = [];
    for (let row = 0; row < 16; row++) {
      const a = k.banks.expressiveSample('studio_drums', row, 0.1, 0), b = k.banks.expressiveSample('studio_drums', row, 1, 0);
      const p = window.qa.only(0, (p, tr) => { tr.kit = 'studio'; tr.rev = 0; tr.dly = 0; const c = tr.clips[0]; c.len = 16; c.drums = c.drums.map((r, i) => r.map((_, s) => i === row && s === 0 ? 1 : 0)); });
      out.push({ row, layers: a.s.buf !== b.s.buf, stats: await window.qa.stats(p) });
    }
    return { out, repeats: new Set([0, 1, 2].map(i => k.banks.expressiveSample('studio_drums', 3, 0.8, i).s.buf)).size };
  });
  expect(r.repeats === 3, 'charleston sans variantes');
  for (const x of r.out) expect(x.stats.bad === 0 && x.stats.peak <= 0.97 && x.stats.rms > 0.0005 && (x.row === 12 || x.layers), JSON.stringify(x));
});
test('EX05', 'Banques expressives', 'Les variantes restent reproductibles à l’export, indépendamment des pads joués avant', async () => {
  const r = await S(async () => {
    const k = window.kh, p = window.qa.only(0, (p, tr) => { tr.kit = 'studio'; tr.rev = 0; tr.dly = 0; tr.chorus = 0; const c = tr.clips[0]; c.len = 16; c.drums = c.drums.map((r, i) => r.map((_, s) => i === 3 && s % 2 === 0 ? 0.8 : 0)); });
    const a = await k.renderOffline(p, false); k.S.project.tracks[0].kit = 'studio'; k.engine.pad(k.S.project.tracks[0], 3);
    const b = await k.renderOffline(p, false); let delta = 0;
    for (let i = 0; i < a.length; i++) delta = Math.max(delta, Math.abs(a.getChannelData(0)[i] - b.getChannelData(0)[i]));
    return delta;
  });
  // Une autre variante de frappe est un autre enregistrement : l'écart serait d'au moins 0,01. Sous Linux (GitHub),
  // deux rendus identiques diffèrent déjà de 2 à 5e-5 (calcul audio du système) ; seuil à -60 dB, loin des deux.
  expect(r < 1e-3, 'export influencé par le jeu en direct : ' + r);
});
test('EX06', 'Banques expressives', 'Le charleston fermé coupe le charleston ouvert du même kit', async () => {
  const r = await S(async () => {
    const k = window.kh;
    const mk = close => window.qa.only(0, (p, tr) => { p.bpm = 120; tr.kit = 'studio'; tr.rev = 0; tr.dly = 0; const c = tr.clips[0]; c.len = 16; c.drums = c.drums.map((r, i) => r.map((_, s) => i === 4 && s === 0 || close && i === 3 && s === 2 ? 1 : 0)); });
    return [await window.qa.wins(mk(false), [[0.8, 1.2]]), await window.qa.wins(mk(true), [[0.8, 1.2]])];
  });
  expect(r[1][0].l < r[0][0].l * 0.2, 'charleston ouvert encore audible : ' + JSON.stringify(r));
});
test('EX07', 'Banques expressives', 'Un sample personnel importé remplace un pad Studio et voyage avec le projet', async () => {
  await page.selectOption('[data-role=kit]', 'studio'); await S(() => window.kh.engine.prepare()); await page.click('[data-view=pads]');
  await pick('.pad[data-pad="0"] [data-act=padload]', TONE);
  expect((await page.textContent('.pad[data-pad="0"]')).includes('qa-tone'), 'sample personnel non appliqué');
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'studio-custom.khm'); await dl.saveAs(f);
  const data = JSON.parse(fs.readFileSync(f, 'utf8')); const pad = data.project.tracks[0].pads[0];
  expect(data.project.tracks[0].kit === 'studio' && data.buffers[pad.bufferId], 'sample absent du fichier');
  await page.setInputFiles('#fProj', f); await sleep(500);
  expect((await proj()).tracks[0].pads[0].name === 'qa-tone', 'sample perdu à la réouverture');
});
test('EX08', 'Banques expressives', 'Piano expressif et batterie Studio conservés dans le fichier, après rechargement, et audibles à l’export', async () => {
  await page.click(await headSel(1)); await page.selectOption('[data-role=preset]', 'r_salamander');
  await page.click(await headSel(0)); await page.selectOption('[data-role=kit]', 'studio'); await S(() => window.kh.engine.prepare());
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'expressive.khm'); await dl.saveAs(f);
  await page.setInputFiles('#fProj', f); await sleep(750); await page.reload(); await page.waitForSelector('.clip');
  const r = await S(async () => { const k = window.kh; return { kit: k.S.project.tracks[0].kit, bank: k.S.project.tracks[1].synth.bank, stats: await window.qa.stats(k.S.project) }; });
  expect(r.kit === 'studio' && r.bank === 'salamander' && r.stats.bad === 0 && r.stats.rms > 0.01, JSON.stringify(r));
});
test('EX09', 'Banques expressives', 'Un téléchargement incomplet reste indisponible, bloque l’export puis se recharge après réessai', async () => {
  await S(() => window.kh.banks.forgetBank('salamander'));
  await page.route('**/banks/salamander/21_0_0.mp3', r => r.abort()); ignoreErr = /ERR_FAILED/;
  try {
    const r = await S(async () => {
      const k = window.kh; const ok = await k.engine.loadBank('salamander'); let rejected = false;
      try { await k.renderOffline(window.qa.only(1, (_, tr) => tr.synth = k.makeSynth('r_salamander'))); } catch (e) { rejected = e.message === 'bank'; }
      return { ok, ready: k.banks.bankReady('salamander'), partial: !!k.banks.sampleFor('salamander', 24), rejected };
    });
    expect(!r.ok && !r.ready && !r.partial && r.rejected, JSON.stringify(r));
  } finally { await page.unroute('**/banks/salamander/21_0_0.mp3'); }
  expect(await S(() => window.kh.engine.loadBank('salamander')), 'réessai impossible');
});
test('EX10', 'Banques expressives', 'Un ancien projet garde le piano et le kit acoustique historiques', async () => {
  const r = await S(() => { const k = window.kh; return { piano: k.makeSynth('r_piano').bank, old: k.banks.sampleFor('piano', 60), studio: k.banks.sampleFor('salamander', 60) }; });
  expect(r.piano === 'piano', 'ancien préréglage remplacé');
  await page.selectOption('[data-role=kit]', 'studio'); await page.keyboard.press('Control+z');
  expect((await proj()).tracks[0].kit === 'electro', 'changement de kit non annulable');
});
test('VD01', 'Banques expressives', 'Batterie à plusieurs nuances (Virtuosity Drums, décision du 21/11/2026) : le kit Studio se charge, une frappe douce et une frappe forte jouent des enregistrements différents', async () => {
  await page.click(await headSel(0)); await page.selectOption('[data-role=kit]', 'studio');
  expect(await S(() => window.kh.engine.prepare()), 'kit Studio non chargé');
  const r = await S(async () => {
    const k = window.kh, proto = AudioBufferSourceNode.prototype, start = proto.start, used = [];
    proto.start = function (...a) { if (this.buffer) used.push(this.buffer); return start.apply(this, a); };
    const out = {};
    try {
      for (const [row, name] of [[0, 'kick'], [1, 'snare']]) {
        const bank = new Set(); for (let v = 0.05; v <= 1; v += 0.05) for (let i = 0; i < 3; i++) bank.add(k.banks.expressiveSample('studio_drums', row, v, i).s.buf);
        const hit = async v => {
          used.length = 0;
          const p = window.qa.only(0, (p, tr) => { tr.kit = 'studio'; tr.rev = 0; tr.dly = 0; tr.chorus = 0; const c = tr.clips[0]; c.len = 16; c.drums = c.drums.map((x, i) => x.map((_, s2) => i === row && s2 === 0 ? v : 0)); });
          const b = await k.renderOffline(p, false), d = b.getChannelData(0); let pk = 0; for (const x of d) pk = Math.max(pk, Math.abs(x));
          return { buf: used.find(x => bank.has(x)), peak: pk };
        };
        const soft = await hit(0.15), loud = await hit(1);
        out[name] = { layers: bank.size, soft: !!soft.buf, loud: !!loud.buf, differ: !!soft.buf && !!loud.buf && soft.buf !== loud.buf, softPeak: +soft.peak.toFixed(4), loudPeak: +loud.peak.toFixed(4) };
      }
    } finally { proto.start = start; }
    return out;
  });
  for (const [name, x] of Object.entries(r)) {
    expect(x.layers >= 2 && x.soft && x.loud, `${name} : échantillons du kit non joués ${JSON.stringify(x)}`);
    expect(x.differ, `${name} : frappe douce et frappe forte jouent le même enregistrement ${JSON.stringify(x)}`);
    expect(x.softPeak > 0.002 && x.loudPeak > x.softPeak, `${name} : niveaux ${JSON.stringify(x)}`);
  }
});
test('MD01', 'Pédale MIDI', 'La pédale tient le piano après la touche, et son relâchement arrête le son', async () => {
  await page.click(await headSel(1)); await page.selectOption('[data-role=preset]', 'r_salamander'); await S(() => window.kh.engine.prepare()); await sleep(1400);
  await S(() => { const k = window.kh; k.onMidi([0xb0, 64, 127]); k.onMidi([0x90, 60, 100]); });
  await sleep(250); await S(() => window.kh.onMidi([0x80, 60, 0])); await sleep(650);
  const on = await masterRms(); await S(() => window.kh.onMidi([0xb0, 64, 0])); await sleep(1800); const off = await masterRms();
  expect(on > 0.002 && off < on * 0.05, `pédale : ${on} → ${off}`);
});
test('MD02', 'Pédale MIDI', 'La pédale n’agit que sur son canal et une répétition réattaque sans note bloquée', async () => {
  await page.click(await headSel(1)); await page.selectOption('[data-role=preset]', 'r_salamander'); await S(() => window.kh.engine.prepare());
  const r = await S(() => {
    const k = window.kh, e = k.engine, calls = [], oldOn = e.noteOn.bind(e), oldOff = e.noteOff.bind(e);
    e.noteOn = (tr, n, v) => { calls.push(['on', n]); oldOn(tr, n, v); }; e.noteOff = (tr, n) => { calls.push(['off', n]); oldOff(tr, n); };
    try {
      k.onMidi([0xb0, 64, 127]); k.onMidi([0x91, 62, 100]); k.onMidi([0x81, 62, 0]);
      k.onMidi([0x90, 60, 90]); k.onMidi([0x80, 60, 0]); k.onMidi([0x90, 60, 95]); k.onMidi([0x80, 60, 0]); k.onMidi([0xb0, 64, 0]);
      return calls;
    } finally { e.noteOn = oldOn; e.noteOff = oldOff; }
  });
  expect(JSON.stringify(r) === JSON.stringify([['on',62],['off',62],['on',60],['off',60],['on',60],['off',60]]), JSON.stringify(r));
});
test('MD03', 'Pédale MIDI', 'Les notes enregistrées avec pédale gardent leur durée jusqu’au lever de pédale', async () => {
  await page.click(await headSel(1)); await page.selectOption('[data-role=preset]', 'r_salamander');
  await S(async () => { const k = window.kh, tr = k.S.project.tracks[1]; tr.clips = []; k.S.project.loop = false; await k.engine.recordMidi(tr.id, 0); });
  await sleep(150); await S(() => { const k = window.kh; k.onMidi([0xb0,64,127]); k.onMidi([0x90,60,90]); });
  await sleep(200); await S(() => window.kh.onMidi([0x80,60,0])); await sleep(700);
  await S(() => window.kh.onMidi([0xb0,64,0])); await sleep(100); await S(() => window.kh.engine.stop()); await sleep(400);
  const notes = (await proj()).tracks[1].clips.flatMap(c => c.notes || []);
  expect(notes.length === 1 && notes[0].l >= 5, 'durée de pédale perdue : ' + JSON.stringify(notes));
});
test('MD04', 'Pédale MIDI', 'Arrêt et perte de focus coupent le maintien, même pendant le premier chargement', async () => {
  await page.click(await headSel(1)); await page.selectOption('[data-role=preset]', 'r_salamander'); await S(() => window.kh.engine.prepare());
  for (const action of ['stop', 'blur', 'panic']) {
    await S(() => { const k = window.kh; k.onMidi([0xb0,64,127]); k.onMidi([0x90,60,100]); k.onMidi([0x80,60,0]); });
    await page.evaluate(action => { if (action === 'stop') window.kh.engine.stop(); else if (action === 'blur') dispatchEvent(new Event('blur')); else window.kh.onMidi([0xb0,123,0]); }, action);
    await sleep(1700); expect(await masterRms() < 0.0005, action + ' laisse une note tenue');
  }
  await S(() => window.kh.banks.forgetBank('salamander'));
  await page.route('**/banks/salamander/**', async r => { await sleep(30); await r.continue(); });
  try {
    await S(() => { window.kh.onMidi([0x90,60,100]); window.kh.engine.stop(); });
    await S(() => window.kh.engine.loadBank('salamander')); await sleep(500);
    expect(await masterRms() < 0.0005, 'note tardive après arrêt');
  } finally { await page.unroute('**/banks/salamander/**'); }
});
test('MD05', 'Pads MIDI', 'L’enregistrement conserve les frappes douces et fortes, et le MIDI exporté les distingue', async () => {
  await page.selectOption('[data-role=kit]', 'studio');
  await S(async () => { const k = window.kh, tr = k.S.project.tracks[0]; tr.clips = []; k.S.project.loop = false; await k.engine.recordMidi(tr.id, 0); });
  await sleep(150); await S(() => { window.kh.onMidi([0x99,36,25]); window.kh.onMidi([0x89,36,0]); });
  await sleep(350); await S(() => { window.kh.onMidi([0x99,36,120]); window.kh.onMidi([0x89,36,0]); });
  await sleep(400); await S(() => window.kh.engine.stop()); await sleep(400);
  const r = await S(() => { const k = window.kh, values = k.S.project.tracks[0].clips.flatMap(c => c.drums[0]).filter(Boolean); const midi = k.importMidi(k.exportMidi(k.S.project).buffer); return { values, exported: midi.tracks.filter(t => t.type === 'drums').flatMap(t => t.clips.flatMap(c => c.drums.flat().filter(Boolean))) }; });
  expect(r.values.some(v => v < 0.25) && r.values.some(v => v > 0.9), JSON.stringify(r));
  expect(r.exported.some(v => v < 0.25) && r.exported.some(v => v > 0.9), 'MIDI sans nuances : ' + JSON.stringify(r));
});

// ============ V17.1 : piano électrique, basse et percussions ============
// ============ V36 : orchestre enregistré en plusieurs nuances (VSCO 2 CE) ============
test('OR01', 'Orchestre (V36)', 'Les 27 instruments d’orchestre sont dans le menu Son, rangés par famille, nommés dans les trois langues ; crédits', async () => {
  await page.click(await headSel(1));
  for (const [l, word] of [['en', 'Orchestra'], ['es', 'Orquesta'], ['fr', 'Orchestre']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await page.click(await headSel(1));
    const opts = await page.$$eval('[data-role=preset] option', (os, ids) => ids.map(id => { const o = os.find(o => o.value === id); return o && { text: o.textContent, group: o.parentElement.label || '' }; }), ORCH_PRESETS);
    const missing = ORCH_PRESETS.filter((_, i) => !opts[i]); expect(!missing.length, `${l} : absents du menu ${missing}`);
    const bad = opts.filter(o => o && (o.text.startsWith('ins.') || !o.text.includes(word))); expect(!bad.length, `${l} : noms ${JSON.stringify(bad.slice(0, 3))}`);
    if (l === 'fr') {
      const fam = Object.fromEntries(ORCH_PRESETS.map((id, i) => [id, opts[i].group]));
      expect(/Cordes/.test(fam.r_ostrings) && /Cordes/.test(fam.r_oharp) && /[Cc]uivres/.test(fam.r_otrumpet) && /[Vv]ents|[Bb]ois/.test(fam.r_oflute) && /[Bb]asses/.test(fam.r_obasspizz)
        && /[Pp]ercussions/.test(fam.r_otimpani) && /[Pp]ercussions/.test(fam.r_obells) && /[Cc]laviers/.test(fam.r_oupright) && /[Cc]uivres/.test(fam.r_obrassstac) && /[Bb]ois/.test(fam.r_owindstac) && /Cordes/.test(fam.r_otrem), 'familles : ' + JSON.stringify(fam));
    }
  }
  await page.selectOption('[data-role=preset]', 'r_ostrings');
  expect(await S(() => window.kh.engine.prepare()), 'cordes chargées');
  expect((await proj()).tracks[1].synth.bank === 'ostrings', 'banque appliquée');
  const fs = require('fs'), P = require('path');
  expect(/VSCO-2-CE/.test(fs.readFileSync(P.join(__dirname, '../src/ui/top.ts'), 'utf8')) && /VS Chamber Orchestra: Community Edition/.test(fs.readFileSync(P.join(__dirname, '../public/banks/CREDITS.txt'), 'utf8')), 'crédits VSCO');
  for (const b of ['ostrings', 'otrumpet', 'oharp', 'otimpani', 'oupright', 'obrassstac']) expect(/CC0/.test(fs.readFileSync(P.join(__dirname, '../public/banks', b, 'SOURCE-LICENSE'), 'utf8')), 'licence ' + b);
});
test('OR02', 'Orchestre (V36)', 'Chaque instrument couvre tout le clavier à toutes les forces ; les nuances sont de vrais enregistrements différents ; un enregistrement partagé n’est téléchargé qu’une fois', async () => {
  const r = await page.evaluate(async (ORCH) => {
    const b = window.kh.banks, out = [];
    for (const [, bank, mid] of ORCH) {
      b.forgetBank(bank); performance.clearResourceTimings();
      await b.loadBank(bank);
      const files = new Set(performance.getEntriesByType('resource').map(e => e.name).filter(n => n.includes('/banks/' + bank + '/')).map(n => n.split('/').pop()));
      const unique = new Set(window.kh.banks.EXPRESSIVE[bank].samples.map(s => s.file.split('/').pop()));
      const gaps = [];
      for (let m = 24; m <= 100; m++) for (const v of [0.1, 0.45, 0.6, 0.95]) { const x = b.sampleFor(bank, m, v); if (!x || !Number.isFinite(x.rate) || x.rate <= 0) gaps.push([m, v]); }
      // Contrebasse pizzicato : la source n'a deux nuances que sur une partie des notes (Mi grave par exemple).
      const lk = bank === 'obasspizz' ? 40 : mid, layers = new Set([0.1, 0.45, 0.6, 0.8, 0.95].map(v => b.sampleFor(bank, lk, v).s.buf)).size;
      out.push({ bank, gaps: gaps.length, layers, ends: window.kh.banks.EXPRESSIVE[bank].velocityEnds.length, fetched: files.size, unique: unique.size });
    }
    return out;
  }, ORCH);
  near(r.length, 27, 0, 'instruments vérifiés');
  const bad = r.filter(x => x.gaps || x.fetched !== x.unique || (!ORCH_ONE_LAYER.includes(x.bank) && x.layers < 2));
  expect(!bad.length, JSON.stringify(bad));
});
test('OR03', 'Orchestre (V36)', 'Justesse : chaque instrument joue la bonne note au milieu de sa tessiture et une tierce plus haut (note transposée)', async () => {
  const off = [];
  // Contrebasse pizzicato : le choc du doigt brouille les détecteurs au-dessus de Sol#2 (l'enregistrement est juste, vérifié à part) ;
  // sa transposition est vérifiée par le rapport de vitesse de lecture.
  const rate = await page.evaluate(async () => { const b = window.kh.banks; await b.loadBank('obasspizz'); return b.sampleFor('obasspizz', 48, 0.8).rate; });
  near(1200 * Math.log2(rate), -100, 1, 'contrebasse pizzicato : Do3 joué depuis l’enregistrement de Do#3');
  // Timbales, cloches et glockenspiel : partiels non harmoniques qui trompent les détecteurs de période, vérifiés par leur spectre (OR07).
  for (const [id, , mid, held] of ORCH.filter(o => !['r_otimpani', 'r_obells', 'r_oglock'].includes(o[0]))) for (const midi of id === 'r_obasspizz' ? [mid] : [mid, mid + 4]) {
    const p = await realProj(id, [{ p: midi, s: 0, l: 8, v: 0.8 }]);
    // Notes courtes (staccato, pizzicato, harpe) : mesurées juste après l'attaque, sur une fenêtre plus courte.
    const hz = await page.evaluate(async ([p, held]) => {
      const k = window.kh, b = await k.renderOffline(p, false), x = b.getChannelData(0), sr = b.sampleRate;
      // Pincé : le bruit de l'attaque trompe parfois le détecteur ; on prend la première mesure franche dans la résonance.
      for (const [o, n] of held ? [[0.3, 16384]] : [[0.08, 16384], [0.15, 8192], [0.25, 8192], [0.4, 8192]]) { const f = k.detectPitch(x.slice(Math.floor(sr * o), Math.floor(sr * o) + n), sr); if (f) return f; }
      // Sinon, autocorrélation simple sur la résonance (détecteur indépendant).
      const a = Math.floor(sr * 0.15), n = 8192, top = Math.floor(sr / 40), c = new Float64Array(top + 1);
      for (let L = 1; L <= top; L++) for (let i = a; i < a + n; i += 2) c[L] += x[i] * x[i + L];
      let L0 = 1; while (L0 < top && c[L0] > 0) L0++;   // après le premier passage à zéro : le premier vrai retour de la période
      let lag = 0; for (let L = L0; L <= top; L++) if (!lag || c[L] > c[lag]) lag = L;
      return lag ? sr / lag : 0;
    }, [p, held]);
    const cents = 1200 * Math.log2(hz / (440 * 2 ** ((midi - 69) / 12)));
    if (!(Math.abs(cents) < 45)) off.push(`${id} ${midi} : ${Math.round(cents)} cents`);
  }
  expect(!off.length, 'fausses notes : ' + off.join(' ; '));
});
test('OR04', 'Orchestre (V36)', 'Note tenue 12 secondes (plus longue que l’enregistrement) : cordes (aussi en trémolo), trompette (aussi en sourdine), flûte et piccolo continuent sans trou ni à-coup ; staccato, pizzicato et xylophone restent courts', async () => {
  const r = await page.evaluate(async (ORCH) => {
    const k = window.kh, out = {};
    for (const [id, , mid, held] of ORCH.filter(o => ['r_ostrings', 'r_otrumpet', 'r_oflute', 'r_ospic', 'r_opizz', 'r_obass', 'r_otrem', 'r_otrumpetmute', 'r_opiccolo', 'r_obrassstac', 'r_owindstac', 'r_oxylo'].includes(o[0]))) {
      const p = window.qa.only(1, (p, t) => { p.bpm = 120; p.loop = false; t.rev = 0; t.dly = 0; t.synth = k.makeSynth(id); const c = t.clips[0]; c.len = 112; c.patLen = 112; c.notes = [{ p: mid, s: 0, l: 96, v: 0.8 }]; });
      const b = await k.renderOffline(p, false), x = b.getChannelData(0), sr = b.sampleRate, w = Math.floor(sr * 0.25), lv = [];
      for (let i = Math.floor(sr * 0.5); i + w < sr * 12; i += w) { let e = 0; for (let j = i; j < i + w; j++) e += x[j] * x[j]; lv.push(Math.sqrt(e / w)); }
      let jump = 0; for (let i = 1; i < lv.length; i++) jump = Math.max(jump, Math.abs(20 * Math.log10((lv[i] + 1e-9) / (lv[i - 1] + 1e-9))));
      let bad = 0, pk = 0; for (const v of x) { if (!Number.isFinite(v)) bad++; pk = Math.max(pk, Math.abs(v)); }
      out[id] = { held, first: lv[0], min: Math.min(...lv), last: lv[lv.length - 1], jump, bad, pk };
    }
    return out;
  }, ORCH);
  for (const [id, x] of Object.entries(r)) {
    expect(x.bad === 0 && x.pk < 0.97, `${id} : signal ${JSON.stringify(x)}`);
    if (x.held) expect(x.min > x.first * 0.2 && x.last > x.first * 0.2 && x.jump < 6, `${id} : la note tenue s'éteint ou saute ${JSON.stringify(x)}`);
    else expect(x.last < x.first * 0.05, `${id} : une note courte devrait s'éteindre ${JSON.stringify(x)}`);
  }
});
test('OR05', 'Orchestre (V36)', 'Nuances : jouées doucement, cordes, trompette, cor, piano droit et cuivres staccato sonnent moins fort et plus sombres que jouées fort', async () => {
  const r = await page.evaluate(async (ORCH) => {
    const k = window.kh, out = {};
    for (const [id, , mid] of ORCH.filter(o => ['r_ostrings', 'r_otrumpet', 'r_ohorn', 'r_oviolin', 'r_oupright', 'r_obrassstac'].includes(o[0]))) {
      out[id] = {};
      for (const v of [0.25, 1]) {
        const p = await window.qa.only(1, (p, t) => { p.bpm = 120; t.rev = 0; t.dly = 0; t.synth = k.makeSynth(id); const c = t.clips[0]; c.len = 16; c.patLen = 16; c.notes = [{ p: mid, s: 0, l: 8, v }]; });
        const b = await k.renderOffline(p, false), x = b.getChannelData(0), a = Math.floor(b.sampleRate * 0.3), n = Math.floor(b.sampleRate * 0.8);
        let e = 0, d = 0; for (let i = a + 1; i < a + n; i++) { e += x[i] * x[i]; d += (x[i] - x[i - 1]) ** 2; }
        out[id][v] = { db: 10 * Math.log10(e / n), bright: d / e };
      }
    }
    return out;
  }, ORCH);
  const bad = Object.entries(r).filter(([, x]) => !(x[1].db - x[0.25].db > 4 && x[1].bright > x[0.25].bright));
  expect(!bad.length, JSON.stringify(bad));
});
test('OR06', 'Orchestre (V36)', 'Petit orchestre (cordes, contrebasse jazz, harpe, flûte) : gardé dans le fichier projet et après rechargement, export propre', async () => {
  await page.click(await headSel(1)); await page.selectOption('[data-role=preset]', 'r_ostrings');
  await page.click(await headSel(2)); await page.selectOption('[data-role=preset]', 'r_obasspizz');
  await page.click(await headSel(3)); await page.selectOption('[data-role=preset]', 'r_oharp');
  await S(() => window.kh.engine.prepare());
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'orchestre.khm'); await dl.saveAs(f);
  await page.setInputFiles('#fProj', f); await sleep(750); await page.reload(); await page.waitForSelector('.clip');
  const r = await S(async () => { const k = window.kh, p = k.S.project; return { ids: [1, 2, 3].map(i => p.tracks[i].synth.bank), stats: await window.qa.stats(p) }; });
  expect(r.ids.join() === 'ostrings,obasspizz,oharp' && r.stats.rms > 0.005 && !r.stats.bad && r.stats.peak <= 0.97, JSON.stringify(r));
});
test('OR07', 'Orchestre (V36)', 'Timbales, glockenspiel et cloches tubulaires justes, mesurés sur leur spectre : ton principal des timbales (corrigé à la lecture), note du glockenspiel (qui sonne où on la joue) et partiels d’octave et de quinte des cloches', async () => {
  // Balayage fin (2 cents) de l'énergie autour d'une fréquence attendue : renvoie l'écart en cents du pic.
  const peak = async (id, midi, partial, from = 0.1) => page.evaluate(async ([p, midi, partial, from]) => {
    const k = window.kh, b = await k.renderOffline(p, false), x = b.getChannelData(0), sr = b.sampleRate, a = Math.floor(sr * from), n = Math.floor(sr * 1.2);
    const f0 = 440 * 2 ** ((midi - 69) / 12) * partial; let best = -1, at = 0;
    for (let c = -150; c <= 150; c += 2) {
      const w = 2 * Math.PI * f0 * 2 ** (c / 1200) / sr; let re = 0, im = 0;
      for (let i = 0; i < n; i++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n), v = x[a + i] * h; re += v * Math.cos(w * i); im -= v * Math.sin(w * i); }
      const e = re * re + im * im; if (e > best) { best = e; at = c; }
    }
    return at;
  }, [await realProj(id, [{ p: midi, s: 0, l: 8, v: 0.8 }]), midi, partial, from]);
  const off = [];
  // Timbales : chaque fût enregistré (Ré1, Sib1, Do#2, Mi2, Fa#2) et une note transposée entre deux.
  for (const midi of [42, 46, 49, 52, 54, 44]) { const c = await peak('r_otimpani', midi, 1); if (Math.abs(c) > 30) off.push(`timbales ${midi} : ${c} cents`); }
  // Glockenspiel : la touche joue la note qui sonne (la source le range une octave plus bas, à la note écrite).
  for (const midi of [84, 88, 96]) { const c = await peak('r_oglock', midi, 1, 0.05); if (Math.abs(c) > 30) off.push(`glockenspiel ${midi} : ${c} cents`); }
  // Cloches : la note frappée est entendue par ses partiels à l'octave (x2) et à la quinte au-dessus (x3),
  // cette dernière un peu étirée comme sur de vraies cloches (jusqu'à 50 cents mesurés sur l'enregistrement).
  for (const midi of [60, 67, 72, 77, 64]) for (const [partial, tol] of [[2, 30], [3, 60]]) { const c = await peak('r_obells', midi, partial, 0.3); if (Math.abs(c) > tol) off.push(`cloches ${midi} x${partial} : ${c} cents`); }
  expect(!off.length, 'fausses notes : ' + off.join(' ; '));
});
test('BX01', 'Nouvelles banques', 'Wurlitzer, basse et kit de percussions se choisissent dans les trois langues', async () => {
  for (const lang of ['fr','en','es']) {
    await page.evaluate(l => window.kh.setLang(l), lang);
    await page.click(await headSel(1));
    for (const preset of ['r_wurli','r_fashionbass']) {
      await page.selectOption('[data-role=preset]', preset);
      expect(await S(() => window.kh.engine.prepare()), preset + ' non chargé');
      expect((await proj()).tracks[1].synth.preset === preset, preset + ' non appliqué');
      expect(!(await page.textContent('[data-role=preset] option:checked')).startsWith('ins.'), 'nom non traduit');
    }
    await page.click(await headSel(0)); await page.selectOption('[data-role=kit]', 'percussion'); await S(() => window.kh.engine.prepare());
    await page.click('[data-view=pads]');
    const names = await page.$$eval('.pad-name', es => es.map(e => e.textContent));
    expect(names.length === 16 && names.every(x => x && !x.startsWith('perc.')), lang + ': ' + names);
    expect(names.some(x => /onga/.test(x)) && names.some(x => /arbuka/.test(x)), 'noms des percussions');
  }
});
test('BX02', 'Nouvelles banques', 'Le Wurlitzer couvre toutes les notes et nuances malgré ses zones irrégulières', async () => {
  const r = await S(async () => {
    const b = window.kh.banks; await b.loadBank('wurli'); const bad = [];
    for (let m = 33; m <= 96; m++) for (const v of [0.1,0.4,0.6,0.9]) {
      const x = b.sampleFor('wurli',m,v);
      if (!x || !Number.isFinite(x.rate) || x.s.lo > m || x.s.hi < m) bad.push([m,v]);
    }
    return bad;
  });
  expect(!r.length, 'zones manquantes : ' + JSON.stringify(r));
  for (const midi of [45,61,79]) {
    const p = await realProj('r_wurli', [{ p:midi,s:0,l:8,v:0.8 }]);
    const hz = await page.evaluate(async p => { const k=window.kh,b=await k.renderOffline(p,false),s=Math.floor(b.sampleRate*0.15); return k.detectPitch(b.getChannelData(0).slice(s,s+8192),b.sampleRate); },p);
    near(1200*Math.log2(hz/(440*2**((midi-69)/12))),0,40,'justesse Wurlitzer '+midi);
  }
});
test('BX03', 'Nouvelles banques', 'La basse dispose de cinq nuances et de deux prises alternées, et reste juste', async () => {
  const r = await S(async () => {
    const b=window.kh.banks; await b.loadBank('fashionbass');
    const layers=[0.1,0.4,0.6,0.8,0.95].map(v=>b.sampleFor('fashionbass',36,v).s.buf);
    return { layers:new Set(layers).size, repeats:b.sampleFor('fashionbass',36,0.8,0).s.buf !== b.sampleFor('fashionbass',36,0.8,1).s.buf };
  });
  expect(r.layers===5 && r.repeats, JSON.stringify(r));
  for (const midi of [33,40,48]) {
    const p=await realProj('r_fashionbass',[{p:midi,s:0,l:8,v:0.8}]);
    const hz=await page.evaluate(async p=>{ const k=window.kh,b=await k.renderOffline(p,false),s=Math.floor(b.sampleRate*0.2);return k.detectPitch(b.getChannelData(0).slice(s,s+16384),b.sampleRate); },p);
    near(1200*Math.log2(hz/(440*2**((midi-69)/12))),0,40,'justesse basse '+midi);
  }
});
test('GT01', 'Nouvelles banques', 'Guitare électrique FreePats (domaine public) : deux nuances au timbre différent, deux prises alternées, juste du mi grave au mi aigu', async () => {
  const r = await S(async () => {
    const b = window.kh.banks; await b.loadBank('fsbs_guitar');
    const at = (m, v, t = 0) => b.sampleFor('fsbs_guitar', m, v, t).s.buf;
    return { layers: at(52, 0.4) !== at(52, 0.9), repeats: at(52, 0.9, 0) !== at(52, 0.9, 1), high: !!b.sampleFor('fsbs_guitar', 84, 0.3) };
  });
  expect(r.layers && r.repeats && r.high, JSON.stringify(r));
  for (const midi of [40, 52, 64, 76]) {
    const p = await realProj('r_fsbsguitar', [{ p: midi, s: 0, l: 8, v: 0.8 }]);
    const hz = await page.evaluate(async p => { const k = window.kh, b = await k.renderOffline(p, false), s = Math.floor(b.sampleRate * 0.15); return k.detectPitch(b.getChannelData(0).slice(s, s + 16384), b.sampleRate); }, p);
    near(1200 * Math.log2(hz / (440 * 2 ** ((midi - 69) / 12))), 0, 40, 'justesse guitare ' + midi);
  }
});
