// Partie 21/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('PO20', 'Analyse', 'Guitare → notes sans piste guitare (mode rapide) : lit « autres instruments » ; titre en trois langues ; lancement au clavier', async () => {
  await menu('bAnalyze'); await poSound(PO_GTR, 4, 'piano', { stem: 'other' });
  await page.focus('[data-an="guitar-notes"] [data-role=run]'); await page.keyboard.press('Enter');
  await page.waitForSelector('#anParts [data-part="guitar"]', { timeout: 20000 });
  expect((await poLast('guitar-notes')).stem, 'piste « autres » utilisée');
  await page.keyboard.press('Escape');
  for (const [l, w] of [['en', 'Guitar → notes'], ['es', 'Guitarra → notas'], ['fr', 'Guitare → notes']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await page.evaluate(() => window.kh.analysis.showAnalyze());
    expect((await page.textContent('[data-an="guitar-notes"]')).includes(w), 'titre en ' + l); await page.keyboard.press('Escape');
  }
});

// ---- V20 — rendu fidèle : nuances et volume de la vraie piste, six cordes (RF01-RF10) ----
/** Pistes séparées fabriquées : `stems` = { nom: [[midi, début, durée, niveau], …] } (son de corde, niveau en amplitude) ;
 *  le son chargé est leur somme. `parts` = parties données telles quelles (id, kind, notes [midi, t, d]) ; `bpm` facultatif. */
async function rfSetup(stems, parts, opts = {}) {
  await page.evaluate(([stems, parts, opts]) => {
    const ctx = window.kh.engine.ctx, sr = ctx.sampleRate, n = Math.ceil((opts.dur || 6) * sr), A = window.kh.analysis;
    const mix = ctx.createBuffer(1, n, sr), M = mix.getChannelData(0), out = {};
    for (const [name, notes] of Object.entries(stems)) {
      const b = ctx.createBuffer(1, n, sr), x = b.getChannelData(0);
      for (const [m, t0, d, g] of notes) {
        const f0 = 440 * 2 ** ((m - 69) / 12), i0 = Math.round(t0 * sr), i1 = Math.min(n, Math.round((t0 + d) * sr));
        for (let h = 1; h <= 6; h++) for (let i = i0; i < i1; i++) { const tt = (i - i0) / sr; x[i] += 0.2 * g / h * Math.min(1, tt / 0.004) * Math.exp(-1.2 * tt) * Math.min(1, (i1 - i) / sr / 0.03) * Math.sin(2 * Math.PI * f0 * h * tt); }
      }
      for (let i = 0; i < n; i++) M[i] += x[i];
      out[name] = b;
    }
    if (opts.noStems) { A.loadSource('son.wav', mix); } else { A.loadSource('pistes.wav', mix); A.AN.result.stems = out; }
    const L = A.analyzers(), old = L.findIndex(a => a.id === 'qa-rf'); if (old >= 0) L.splice(old, 1);   // une seule analyse factice, celle de cet appel
    A.registerAnalyzer({ id: 'qa-rf', order: 0, title: () => 'Parties factices', help: () => '', run: async c => {
      if (opts.bpm) { c.result.bpm = opts.bpm; c.result.beatOffset = opts.off || 0; }
      for (const p of parts) { c.result.parts = c.result.parts.filter(x => x.id !== p.id); c.result.parts.push({ id: p.id, kind: p.kind, name: p.name || p.id, preset: p.preset, notes: p.notes.map(([midi, t, d, vel]) => ({ midi, t, d, vel: vel ?? 0.8 })) }); }
    } });
  }, [stems, parts, opts]);
  await page.evaluate(() => window.kh.analysis.runAnalyzer('qa-rf'));
}
/** Ajoute une partie par son bouton et attend la fin du réglage de volume ; renvoie la piste ajoutée et le réglage. */
async function rfAdd(id) {
  await page.click(`#anParts [data-part="${id}"] button`);
  return page.evaluate(async id => {
    const A = window.kh.analysis, f = A.fits.get(id); await f.done;
    const p = window.kh.S.project, tr = p.tracks[p.tracks.length - 1];
    return { fit: { stem: f.stem, dropped: f.dropped, cut: f.cut, db: f.db, vol: f.vol }, tr: { id: tr.id, name: tr.name, vol: tr.vol, notes: tr.clips[0].notes.map(n => ({ p: n.p, s: n.s, l: n.l, v: n.v })) } };
  }, id);
}
/** Niveau (dB) d'une piste rendue seule (sans le général), et d'une piste séparée sur la même portion (au volume 0,8 d'une piste audio). */
async function rfLevels(trackId, stem, a, b) {
  return page.evaluate(async ([trackId, stem, a, b]) => {
    const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project));
    p.tracks = p.tracks.filter(t => t.id === trackId).map(t => ({ ...t, mute: false })); p.buses = []; p.tempos = []; p.loop = false;   // une guitare ou un piano s'ajoute en sourdine (RF12) : mesuré réactivé
    const out = await k.renderOffline(p, false, { stem: true }), sb = k.analysis.AN.result.stems[stem];
    const pow = (buf, g) => { let s = 0, n = 0; const i0 = Math.floor(a * buf.sampleRate), i1 = Math.min(buf.length, Math.floor(b * buf.sampleRate)); for (let c = 0; c < buf.numberOfChannels; c++) { const x = buf.getChannelData(c); for (let i = i0; i < i1; i++) s += (g * x[i]) ** 2; n += i1 - i0; } return 10 * Math.log10(s / n + 1e-12); };
    return { part: pow(out, 1), stem: pow(sb, 0.8) };
  }, [trackId, stem, a, b]);
}
const RF_GTR = [[52, 0.5, 0.45], [55, 1, 0.45], [59, 1.5, 0.45], [64, 2, 0.45], [57, 2.5, 0.45], [60, 3, 0.45], [62, 3.5, 0.45], [64, 4, 0.9]];
test('RF01', 'Analyse', 'Nuances reprises de la vraie piste : une note jouée fort sur la piste guitare est rejouée fort, une note douce (−14 dB) rejouée doucement', async () => {
  await menu('bAnalyze');
  const lv = [1, 0.2, 1, 0.2, 1, 0.2, 1, 1];
  await rfSetup({ guitar: RF_GTR.map(([m, t, d], i) => [m, t, d, lv[i]]) }, [{ id: 'guitar', kind: 'guitar', preset: 'r_eguitar', notes: RF_GTR.map(([m, t, d]) => [m, t, d, 0.8]) }], { bpm: 120 });
  const r = await rfAdd('guitar'), v = r.tr.notes.map(n => n.v);
  expect(r.fit.stem === 'guitar' && v.length === 8, JSON.stringify(r.fit) + ' ' + v.length);
  const loud = v.filter((_, i) => lv[i] === 1), soft = v.filter((_, i) => lv[i] < 1);
  expect(Math.min(...loud) > 0.9 && Math.max(...soft) < 0.45 && Math.min(...soft) > 0.2, 'forces ' + v.map(x => x.toFixed(2)).join(' '));
  await page.keyboard.press('Escape');
});
test('RF02', 'Analyse', 'Notes posées là où la vraie piste est muette (restes d\'un autre instrument) : retirées à l\'ajout, nombre annoncé sous la partie', async () => {
  await menu('bAnalyze');
  await rfSetup({ piano: [[60, 0.5, 0.8, 1], [64, 1.5, 0.8, 1], [67, 2.5, 0.8, 1]] }, [{ id: 'piano', kind: 'piano', preset: 'r_piano', notes: [[60, 0.5, 0.8], [64, 1.5, 0.8], [67, 2.5, 0.8], [72, 4, 0.5], [76, 4.8, 0.5]] }], { bpm: 120 });
  const r = await rfAdd('piano');
  expect(r.fit.dropped === 2 && r.tr.notes.length === 3 && !r.tr.notes.some(n => n.p >= 72), JSON.stringify(r.fit) + ' ' + r.tr.notes.map(n => n.p));
  expect((await page.textContent('#anParts [data-part="piano"] [data-role=fit]')).includes('2 notes retirées'), 'nombre annoncé');
  await page.keyboard.press('Escape');
});
test('RF03', 'Analyse', 'Guitare : six notes au plus en même temps (six cordes) ; une septième étouffe la plus faible ; nombre annoncé', async () => {
  await menu('bAnalyze');
  const chord = [40, 45, 50, 55, 59, 64, 67, 71, 76];   // neuf notes trouvées d'un coup (accord + harmoniques)
  await rfSetup({ guitar: chord.map(m => [m, 0.5, 1.5, 1]) }, [{ id: 'guitar', kind: 'guitar', preset: 'r_eguitar', notes: chord.map((m, i) => [m, 0.5 + i * 0.01, 1.5, i < 6 ? 0.9 : 0.3]) }], { bpm: 120, noStems: true });
  const r = await rfAdd('guitar'), ns = r.tr.notes;
  let max = 0; for (const a of ns) max = Math.max(max, ns.filter(b => b.s <= a.s && b.s + b.l > a.s).length);
  expect(max <= 6 && r.fit.cut === 3, `au plus ${max} notes ensemble, ${r.fit.cut} étouffées`);
  expect([40, 45, 50, 55, 59, 64].every(p => ns.some(n => n.p === p)), 'les six notes fortes restent : ' + ns.map(n => n.p));
  expect((await page.textContent('#anParts [data-part="guitar"] [data-role=fit]')).includes('3 notes étouffées'), 'nombre annoncé');
  // le piano garde ses dix doigts : un accord de neuf notes reste entier
  await rfSetup({}, [{ id: 'piano', kind: 'piano', preset: 'r_piano', notes: chord.map(m => [m + 12, 0.5, 1.5]) }], { bpm: 120, noStems: true });
  expect((await rfAdd('piano')).tr.notes.length === 9, 'piano : neuf notes gardées');
  await page.keyboard.press('Escape');
});
test('RF04', 'Analyse', 'Volume calé : la partie rejouée sonne au niveau de sa vraie piste (à 2 dB près), pour une piste forte comme pour une piste faible', async () => {
  for (const [g, label] of [[1, 'forte'], [0.18, 'faible']]) {
    await menu('bAnalyze');
    await rfSetup({ bass: RF_GTR.map(([m, t, d]) => [m - 12, t, d, g]) }, [{ id: 'bass', kind: 'bass', preset: 'r_ebass', notes: RF_GTR.map(([m, t, d]) => [m - 12, t, d]) }], { bpm: 120 });
    const r = await rfAdd('bass');
    expect(r.fit.db !== null && Math.abs(r.tr.vol - r.fit.vol) < 1e-9, 'volume réglé ' + JSON.stringify(r.fit));
    const L = await rfLevels(r.tr.id, 'bass', 0.4, 5);
    console.log(`        mesure niveau piste ${label} : partie ${L.part.toFixed(1)} dB, vraie piste ${L.stem.toFixed(1)} dB, volume ${r.tr.vol.toFixed(2)}`);
    expect(Math.abs(L.part - L.stem) <= 2, `piste ${label} : partie ${L.part.toFixed(1)} dB, vraie piste ${L.stem.toFixed(1)} dB (volume ${r.tr.vol.toFixed(2)})`);
    expect((await page.textContent('#anParts [data-part="bass"] [data-role=fit]')).includes('Calée sur la vraie piste'), 'réglage annoncé');
    await page.keyboard.press('Escape');
  }
});
test('RF05', 'Analyse', 'Un seul Ctrl+Z retire la partie ajoutée avec son volume calé ; Ctrl+Y la rend avec le volume calé', async () => {
  await menu('bAnalyze');
  await rfSetup({ guitar: RF_GTR.map(([m, t, d]) => [m, t, d, 0.15]) }, [{ id: 'guitar', kind: 'guitar', preset: 'r_eguitar', notes: RF_GTR.map(([m, t, d]) => [m, t, d]) }], { bpm: 120 });
  const n0 = await S(() => window.kh.S.project.tracks.length), r = await rfAdd('guitar');
  expect(r.tr.vol < 0.7, 'volume baissé pour une piste faible : ' + r.tr.vol);
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z');
  expect(await S(() => window.kh.S.project.tracks.length) === n0, 'un seul Ctrl+Z retire la piste');
  await page.keyboard.press('Control+y');
  const back = await page.evaluate(id => { const t = window.kh.S.project.tracks.find(t => t.id === id); return t && t.vol; }, r.tr.id);
  expect(back !== undefined && Math.abs(back - r.tr.vol) < 1e-9, 'rétablie avec le volume calé : ' + back);
});
test('RF06', 'Analyse', 'Ctrl+Z avant la fin du réglage de volume : la piste reste retirée, rien d\'autre n\'est modifié, Ctrl+Y la rend', async () => {
  await menu('bAnalyze');
  await rfSetup({ bass: RF_GTR.map(([m, t, d]) => [m - 12, t, d, 1]) }, [{ id: 'bass', kind: 'bass', preset: 'r_ebass', notes: RF_GTR.map(([m, t, d]) => [m - 12, t, d]) }], { bpm: 120 });
  const n0 = await S(() => window.kh.S.project.tracks.length);
  const ok = await page.evaluate(async () => { const A = window.kh.analysis; document.getElementById('analyze').close(); A.addPart('bass'); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })); await A.fits.get('bass').done; return window.kh.S.project.tracks.length; });
  expect(ok === n0, 'piste retirée et pas remise par le réglage : ' + ok + ' / ' + n0);
  await page.keyboard.press('Control+y');
  expect(await S(() => window.kh.S.project.tracks.length) === n0 + 1, 'Ctrl+Y rend la piste (l\'historique n\'a pas été cassé)');
});
test('RF07', 'Analyse', 'Sans piste séparée (son entier) : forces trouvées gardées, volume par défaut, aucun message de réglage', async () => {
  await menu('bAnalyze');
  await rfSetup({ guitar: RF_GTR.map(([m, t, d]) => [m, t, d, 1]) }, [{ id: 'piano', kind: 'piano', preset: 'r_piano', notes: RF_GTR.map(([m, t, d], i) => [m, t, d, i % 2 ? 0.5 : 0.9]) }], { bpm: 120, noStems: true });
  const r = await rfAdd('piano');
  expect(r.fit.stem === null && r.fit.db === null && r.tr.vol === 0.8, JSON.stringify(r.fit) + ' vol ' + r.tr.vol);
  expect(r.tr.notes.map(n => n.v).join() === RF_GTR.map((_, i) => i % 2 ? 0.5 : 0.9).join(), 'forces inchangées : ' + r.tr.notes.map(n => n.v));
  expect(!(await page.$('#anParts [data-part="piano"] [data-role=fit]')), 'pas de message de réglage');
  await page.keyboard.press('Escape');
});
test('RF08', 'Analyse', 'Pistes séparées ajoutées après le tempo : elles commencent à leur premier temps, comme les parties rejouées (sinon tout est décalé) ; annoncé', async () => {
  await menu('bAnalyze');
  await rfSetup({ vocals: [[60, 1.3, 1, 1]], drums: [[36, 1.3, 0.2, 1]] }, [], { bpm: 120, off: 1.3 });
  await page.evaluate(() => window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.addStems(window.kh.analysis.AN, ['vocals', 'drums']));
  const cl = await S(() => window.kh.S.project.tracks.slice(-2).map(t => ({ off: t.clips[0].offset, start: t.clips[0].start })));
  expect(cl.every(c => Math.abs(c.off - 1.3) < 1e-6 && c.start === 0), 'début au premier temps : ' + JSON.stringify(cl));
  expect((await page.textContent('#toasts, .toasts, body')).includes('premier temps'), 'calage annoncé');
  // sans tempo trouvé : le son commence au début, comme avant
  await rfSetup({ vocals: [[60, 1.3, 1, 1]] }, []);
  await page.evaluate(() => window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.addStems(window.kh.analysis.AN, ['vocals']));
  expect(await S(() => window.kh.S.project.tracks.slice(-1)[0].clips[0].offset) === 0, 'sans tempo : pas de coupe');
  await page.keyboard.press('Escape');
});
test('RF09', 'Analyse', 'Le chant rejoué reprend les nuances de la vraie voix ; une seule note à la fois', async () => {
  await menu('bAnalyze');
  const mel = [[67, 0.5, 0.5], [69, 1.1, 0.5], [71, 1.7, 0.5], [72, 2.3, 0.8]];
  await rfSetup({ vocals: mel.map(([m, t, d], i) => [m, t, d, i === 2 ? 0.15 : 1]) }, [{ id: 'vx-melody', kind: 'melody', preset: 'flute', notes: mel.map(([m, t, d]) => [m, t, d, 0.8]) }], { bpm: 120 });
  const r = await rfAdd('vx-melody'), v = r.tr.notes.map(n => n.v);
  expect(r.fit.stem === 'vocals' && v[2] < 0.5 && Math.min(v[0], v[1], v[3]) > 0.9, 'forces ' + v.map(x => x.toFixed(2)).join(' '));
  await page.keyboard.press('Escape');
});
test('RF10', 'Analyse', 'Messages du réglage en anglais et en espagnol ; ligne d\'information lue par les lecteurs d\'écran (role=status)', async () => {
  for (const [l, w] of [['en', 'Matched to the real stem'], ['es', 'Ajustada a la pista real'], ['fr', 'Calée sur la vraie piste']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await menu('bAnalyze');
    await rfSetup({ bass: RF_GTR.map(([m, t, d]) => [m - 12, t, d, 1]) }, [{ id: 'bass', kind: 'bass', preset: 'r_ebass', notes: RF_GTR.map(([m, t, d]) => [m - 12, t, d]) }], { bpm: 120 });
    await rfAdd('bass');
    const el = await page.$('#anParts [data-part="bass"] [data-role=fit]');
    expect(el && (await el.textContent()).includes(w) && (await el.getAttribute('role')) === 'status', 'message en ' + l);
    await page.keyboard.press('Escape');
  }
});
// Hauteur entendue d'une note rendue : somme des harmoniques (1 à 6, poids décroissant, pic cherché à ±2 % près pour les cordes un peu inharmoniques) pour les candidats note-12, note-7, note, note+7, note+12, note+19.
// Un son dont le fondamental et les harmoniques impaires manquent (comme la Fashion bass) est entendu une octave plus haut : c'est ce qui rendait la basse de l'essai v3 incompréhensible.
const heardPitch = (d, sr, midi) => {
  const a = Math.floor(sr * 0.08), x = d.slice(a, a + Math.floor(sr * 0.9));
  const pow = f => { if (f >= sr / 2) return 0; const w = 2 * Math.cos(2 * Math.PI * f / sr); let s1 = 0, s2 = 0; for (let i = 0; i < x.length; i++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (x.length - 1)); const s = x[i] * h + w * s1 - s2; s2 = s1; s1 = s; } return s1 * s1 + s2 * s2 - w * s1 * s2; };
  const hz = m => 440 * Math.pow(2, (m - 69) / 12), cache = new Map(), P = f => { const k = Math.round(f * 10); if (!cache.has(k)) cache.set(k, pow(f)); return cache.get(k); };
  let best = midi, bs = -1;
  for (const c of [midi - 12, midi - 7, midi, midi + 7, midi + 12, midi + 19]) { let s = 0; for (let h = 1; h <= 6; h++) { let e = 0; for (let k = -3; k <= 3; k++) e = Math.max(e, P(hz(c) * h * (1 + k * 0.006))); s += e * Math.pow(0.84, h - 1); } if (s > bs) { bs = s; best = c; } }
  return best;
};
const REPLAY = { bass: ['r_ebass', [28, 33, 36, 40, 43, 45, 48]], piano: ['r_salamander', [43, 48, 55, 60, 64, 67, 72]], guitar: ['r_fsbsguitar', [40, 45, 50, 55, 59, 64, 69]] };
async function heard(id, notes) {
  const out = [];
  for (const m of notes) { const p = await realProj(id, [{ p: m, s: 0, l: 8, v: 0.8 }]); const r = await page.evaluate(async p => { const b = await window.kh.renderOffline(p, false); return { sr: b.sampleRate, d: Array.from(b.getChannelData(0).slice(0, Math.floor(b.sampleRate * 1.1))) }; }, p); out.push([m, heardPitch(Float32Array.from(r.d), r.sr, m)]); }
  return out;
}
test('RF11', 'Analyse', 'Les sons choisis pour la basse, le piano et la guitare rejoués font entendre la note jouée (ni octave au-dessus, ni quinte) ; une basse qui sonne une octave trop haut est repérée', async () => {
  for (const [kind, [id, notes]] of Object.entries(REPLAY)) {
    const r = await heard(id, notes), wrong = r.filter(([m, h]) => m !== h);
    console.log(`        ${kind} ${id} : ${r.map(([m, h]) => m === h ? m : `${m}→${h}`).join(' ')}`);
    // basse : toutes les notes ; piano et guitare : un timbre naturel peut avoir un 2e harmonique dominant sur une ou deux notes
    // (do du piano Salamander, ancienne guitare FluidR3 : mesuré), sans que l'oreille entende une autre note
    expect(wrong.length <= (kind === 'bass' ? 0 : 2), `${kind} (${id}) : notes entendues ailleurs ${JSON.stringify(wrong)}`);
  }
  // (le son choisi d'office pour la basse et la guitare rejouées est vérifié par PO11 et PO16)
  // témoin : la Fashion bass, entendue une octave trop haut dans l'essai v3, doit être repérée
  const fb = await heard('r_fashionbass', REPLAY.bass[1]);
  console.log(`        témoin r_fashionbass : ${fb.map(([m, h]) => m === h ? m : `${m}→${h}`).join(' ')}`);
  expect(fb.filter(([m, h]) => m !== h).length >= 3, 'la mesure ne repère pas la basse qui sonne trop haut');
});
// Décision de Kevin (26/11) : la guitare et le piano rejoués ne sonnent pas juste (notes d'accords approximatives, restes de tam-tam
// dans la piste séparée). Quand l'instrument a sa propre piste séparée, c'est elle qu'on entend ; la partie rejouée reste en sourdine.
const rfTracks = () => S(() => window.kh.S.project.tracks.map(t => ({ id: t.id, type: t.type, name: t.name, mute: !!t.mute, offset: t.clips[0] && t.clips[0].offset, buf: t.clips[0] && t.clips[0].bufferId })));
test('RF12', 'Analyse', 'Guitare avec sa piste séparée : la vraie piste est ajoutée juste au-dessus (calée sur le premier temps), la partie rejouée en sourdine ; un seul Ctrl+Z retire les deux', async () => {
  await menu('bAnalyze');
  await rfSetup({ guitar: RF_GTR.map(([m, t, d]) => [m, t, d, 1]) }, [{ id: 'guitar', kind: 'guitar', preset: 'r_fsbsguitar', notes: RF_GTR.map(([m, t, d]) => [m, t, d, 0.8]) }], { bpm: 120, off: 0.5 });
  const n0 = (await rfTracks()).length, r = await rfAdd('guitar'), all = await rfTracks();
  const part = all[all.length - 1], real = all[all.length - 2];
  expect(all.length === n0 + 2 && part.mute && part.name === r.tr.name, 'partie : ' + JSON.stringify(part));
  expect(real.type === 'audio' && !real.mute && Math.abs(real.offset - 0.5) < 1e-6, 'vraie piste : ' + JSON.stringify(real));
  expect(await S(() => { const A = window.kh.analysis, b = window.kh.S.project.tracks.at(-2).clips[0].bufferId; return window.kh.buffers ? window.kh.buffers.get(b) === A.AN.result.stems.guitar : true; }), 'la piste ajoutée est la guitare séparée');
  expect(r.fit.db !== null, 'volume calé quand même (pour réentendre la partie) ' + JSON.stringify(r.fit));
  await page.keyboard.press('Escape'); await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })));
  near((await rfTracks()).length, n0, 0, 'un Ctrl+Z retire la vraie piste et la partie');
});
test('RF13', 'Analyse', 'Piano avec sa piste séparée : même traitement ; basse et chant restent rejoués et audibles, sans piste ajoutée', async () => {
  await menu('bAnalyze');
  const PN = [[60, 0.5, 0.8], [64, 0.5, 0.8], [67, 0.5, 0.8], [62, 1.5, 0.8], [65, 1.5, 0.8], [69, 1.5, 0.8]], BS = [[40, 0.5, 0.4], [43, 1, 0.4], [45, 1.5, 0.4], [40, 2, 0.4]];
  await rfSetup({ piano: PN.map(([m, t, d]) => [m, t, d, 1]), bass: BS.map(([m, t, d]) => [m, t, d, 1]), vocals: BS.map(([m, t, d]) => [m + 24, t, d, 1]) },
    [{ id: 'piano', kind: 'piano', preset: 'r_salamander', notes: PN }, { id: 'bass', kind: 'bass', preset: 'r_ebass', notes: BS }, { id: 'melody', kind: 'melody', preset: 'flute', notes: BS.map(([m, t, d]) => [m + 24, t, d]) }], { bpm: 120 });
  const n0 = (await rfTracks()).length;
  await rfAdd('piano'); let all = await rfTracks();
  expect(all.length === n0 + 2 && all.at(-1).mute && all.at(-2).type === 'audio', 'piano : ' + JSON.stringify(all.slice(n0)));
  await rfAdd('bass'); await rfAdd('melody'); all = await rfTracks();
  expect(all.length === n0 + 4 && !all.at(-1).mute && !all.at(-2).mute && all.at(-1).type === 'synth' && all.at(-2).type === 'synth', 'basse et chant : ' + JSON.stringify(all.slice(n0)));
  await page.keyboard.press('Escape');
});
test('RF14', 'Analyse', 'Guitare sans piste à elle (lue dans « autres instruments ») : rejouée et audible, rien d\'autre n\'est ajouté', async () => {
  await menu('bAnalyze');
  await rfSetup({ other: RF_GTR.map(([m, t, d]) => [m, t, d, 1]) }, [{ id: 'guitar', kind: 'guitar', preset: 'r_fsbsguitar', notes: RF_GTR.map(([m, t, d]) => [m, t, d, 0.8]) }], { bpm: 120 });
  const n0 = (await rfTracks()).length, r = await rfAdd('guitar'), all = await rfTracks();
  expect(r.fit.stem === 'other' && all.length === n0 + 1 && !all.at(-1).mute, JSON.stringify({ fit: r.fit, t: all.slice(n0) }));
  expect(!(await page.innerText('#anParts [data-part="guitar"]')).includes('sourdine'), 'pas de message de sourdine');
  await page.keyboard.press('Escape');
});
test('RF15', 'Analyse', 'Vraie guitare déjà ajoutée par « Pistes séparées » : pas ajoutée une deuxième fois, la partie reste en sourdine', async () => {
  await menu('bAnalyze');
  await rfSetup({ guitar: RF_GTR.map(([m, t, d]) => [m, t, d, 1]) }, [{ id: 'guitar', kind: 'guitar', preset: 'r_fsbsguitar', notes: RF_GTR.map(([m, t, d]) => [m, t, d, 0.8]) }], { bpm: 120 });
  await S(() => { const A = window.kh.analysis; A.analyzers().find(a => a.id === 'stems').qa.addStems(A.AN, ['guitar']); });
  const n0 = (await rfTracks()).length; await rfAdd('guitar'); const all = await rfTracks();
  expect(all.length === n0 + 1 && all.at(-1).mute && all.filter(t => t.type === 'audio' && t.name === all.at(-2).name).length === 1, JSON.stringify(all.slice(n0 - 1)));
  await page.keyboard.press('Escape');
});
test('RF16', 'Analyse', 'Sourdine expliquée sous la partie (lue par les lecteurs d\'écran) et annoncée, dans les trois langues ; réactiver la piste de notes la fait entendre', async () => {
  const want = { fr: 'sourdine', en: 'muted', es: 'silencio' };
  for (const lang of ['fr', 'en', 'es']) {
    await page.evaluate(l => window.kh.setLang(l), lang); await menu('bAnalyze');
    await rfSetup({ guitar: RF_GTR.map(([m, t, d]) => [m, t, d, 1]) }, [{ id: 'guitar', kind: 'guitar', preset: 'r_fsbsguitar', notes: RF_GTR.map(([m, t, d]) => [m, t, d, 0.8]) }], { bpm: 120 });
    const r = await rfAdd('guitar');
    const line = await page.innerText('#anParts [data-part="guitar"] [data-role=fit]');
    expect(line.toLowerCase().includes(want[lang]) && !/an\./.test(line), `${lang} : ${line}`);
    expect(await page.$eval('#anParts [data-part="guitar"] [data-role=fit]', e => e.getAttribute('role')) === 'status', 'role=status');
    if (lang === 'fr') {
      const lv = await page.evaluate(async id => { const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)); p.tracks = p.tracks.filter(t => t.id === id); p.buses = []; p.loop = false;
        const e = async () => { const b = await k.renderOffline(p, false, { stem: true }), x = b.getChannelData(0); let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return Math.sqrt(s / x.length); };
        const off = await e(); p.tracks[0].mute = false; return { off, on: await e() }; }, r.tr.id);
      expect(lv.off < 1e-4 && lv.on > 0.003, 'en sourdine muette, réactivée audible ' + JSON.stringify(lv));
    }
    await page.keyboard.press('Escape');
  }
  await page.evaluate(() => window.kh.setLang('fr'));
});

// ============ V20 — Batterie → motif (DR) ============
/** Rend hors ligne un motif connu avec les sons de batterie de l'appli, le charge comme son à analyser, lance l'analyse
 *  « Batterie → motif » et compare : coups retrouvés par instrument (à 35 ms près) et cases du motif retrouvé.
 *  `rows` : { pad: 'x...o...' } une case par double-croche (x = fort, o = moyen 0,6, g = ghost note 0,3), répété sur `bars` mesures.
 *  Classes : k grosse caisse, s caisse claire/clap, c charleston fermé, o ouvert, y cymbale, t toms. */
const DR_CLS = { 0: 'k', 8: 'k', 1: 's', 2: 's', 9: 's', 3: 'c', 12: 'c', 4: 'o', 13: 'y', 14: 'y', 5: 't', 10: 't', 11: 't' };
const DR_GM = { 36: 'k', 35: 'k', 38: 's', 39: 's', 40: 's', 42: 'c', 46: 'o', 49: 'y', 51: 'y', 45: 't', 47: 't', 50: 't' };
/** Rendu et analyse d'une batterie avec un hasard à graine (bruit des caisses claires et des cymbales) : même son à chaque campagne. */
async function drRun(spec, opts = {}) {
  await S(() => { let a = 0x2545f491; window.__rndKeep ??= Math.random; Math.random = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; });
  try { return await drRun0(spec, opts); } finally { await S(() => { if (window.__rndKeep) { Math.random = window.__rndKeep; window.__rndKeep = undefined; } }); }
}
async function drRun0(spec, opts = {}) {
  return page.evaluate(async ([spec, opts, CLS, GM]) => {
    const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)), bars = spec.bars || 4, len = bars * 16;
    const dr = p.tracks.find(t => t.type === 'drums');
    Object.assign(dr, { kit: spec.kit || 'electro', rev: 0, dly: 0, mute: false, solo: false, vol: 0.8, inserts: [], sends: [], pads: new Array(16).fill(null) });
    p.tracks = [dr]; Object.assign(p, { bpm: spec.bpm, swing: spec.swing || 0, tempos: [], sig: 4, den: 4, loop: false, master: 0.9, buses: [] });
    const drums = Array.from({ length: 16 }, () => new Array(len).fill(0)), truth = [];
    const st = 15 / spec.bpm;
    for (const [r, pat] of Object.entries(spec.rows)) for (let s = 0; s < len; s++) {
      const c = pat[s % pat.length], v = c === 'x' ? 1 : c === 'o' ? 0.6 : c === 'g' ? 0.3 : 0;
      if (!v) continue; drums[+r][s] = v;
      truth.push({ t: s * st + (s % 2 ? p.swing * st * 0.5 : 0), c: CLS[r], s, r: +r, v });
    }
    dr.clips = [{ id: 'dr', name: 'motif', start: 0, len, offset: 0, patLen: len, drums }];
    // banques de sons : un chargement peut échouer sous forte charge (plusieurs campagnes en parallèle) ; on réessaie une fois
    let b; try { b = await k.renderOffline(p, true); } catch (e) { if (String(e.message) !== 'bank') throw e; await new Promise(r => setTimeout(r, 1500)); b = await k.renderOffline(p, true); }
    if (spec.lead) {   // silence avant le premier coup (le son commence en cours de mesure)
      const n = Math.round(spec.lead * b.sampleRate), o = k.engine.ctx.createBuffer(b.numberOfChannels, b.length + n, b.sampleRate);
      for (let c = 0; c < b.numberOfChannels; c++) o.getChannelData(c).set(b.getChannelData(c), n);
      b = o; for (const x of truth) x.t += spec.lead;
    }
    if (spec.noise) { for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] += spec.noise * (Math.random() * 2 - 1); } }
    k.S.project.bpm = spec.bpm;
    k.analysis.loadSource(spec.name || 'rythme.wav', b);
    if (opts.give) k.analysis.AN.result.bpm = opts.give;
    if (opts.load) return null;
    const t0 = performance.now();
    await k.analysis.runAnalyzer('drums');
    const ms = performance.now() - t0;
    const an = k.analysis.analyzers().find(a => a.id === 'drums'), f = an.last();
    // Coups : appariement par classe, à 35 ms près.
    const per = {}, used = new Set(), miss = []; let errSum = 0, errN = 0;
    for (const c of 'kscoyt') per[c] = { tp: 0, fp: 0, fn: 0 };
    const got = f.notes.map(n => ({ t: n.t, c: GM[n.midi] || '?', midi: n.midi }));
    for (const tr of truth) {
      let bi = -1, bd = 0.035;
      got.forEach((g, i) => { const d = Math.abs(g.t - tr.t); if (!used.has(i) && g.c === tr.c && d <= bd) { bd = d; bi = i; } });
      if (bi >= 0) { used.add(bi); per[tr.c].tp++; errSum += got[bi].t - tr.t; errN++; } else { per[tr.c].fn++; miss.push(tr.c + (tr.s % 16)); }
    }
    got.forEach((g, i) => { if (!used.has(i) && per[g.c]) per[g.c].fp++; });
    // Motif : cases retrouvées (classe par case), après calage de la grille.
    const { rows } = an.grid(f.notes, f.grid), shift = Math.round((spec.lead || 0) / st - f.grid.offset / st);
    const cell = new Set(truth.map(x => x.c + ':' + x.s)), found = new Set();
    rows.forEach((row, r) => row.forEach((v, s) => { if (v) { const c = GM[[36, 38, 39, 42, 46, 45, 37, 56, 35, 40, 47, 50, 70, 49, 51, 63][r]] || '?'; found.add(c + ':' + (s - shift)); } }));
    let ctp = 0; for (const x of found) if (cell.has(x)) ctp++;
    const cellF = 2 * ctp / (cell.size + found.size || 1);
    return { miss: miss.join(' '), extra: got.filter((g, i) => !used.has(i)).map(g => g.c + Math.round(g.t / st) % 16).join(' '), per, cellF, off: f.grid.offset, swing: f.grid.swing, bias: errN ? errSum / errN * 1000 : 0, n: got.length, truth: truth.length, ms, bars: f.bars, loop: { bars: f.loop.bars, share: f.loop.share }, decays: f.scan.hits.filter(h => h.cls === 'hat').map(h => Math.round(h.decay)), pitches: f.scan.hits.filter(h => h.cls === 'tom').map(h => Math.round(h.pitch)) };
  }, [spec, opts, DR_CLS, DR_GM]);
}
const drF = x => (2 * x.tp) / (2 * x.tp + x.fp + x.fn || 1);
const drShow = r => Object.entries(r.per).filter(([, x]) => x.tp + x.fp + x.fn).map(([c, x]) => `${c} ${x.tp}/${x.tp + x.fn}${x.fp ? ' +' + x.fp : ''}`).join(' · ') + ` · cases ${(r.cellF * 100).toFixed(0)} %`;
/** Vérifie la F-mesure de chaque instrument présent (seuils `min` par classe, 0,9 par défaut). */
function drExpect(r, min = {}, label = '') {
  for (const [c, x] of Object.entries(r.per)) if (x.tp + x.fn) expect(drF(x) >= (min[c] ?? 0.9), `${label} ${c} : F=${drF(x).toFixed(2)} (${drShow(r)})`);
}
const ROCK = { 0: 'x.......x.x.....', 1: '....x.......x...', 3: 'x.x.x.x.x.x.x.x.' };
const DR_MEASURE = [
  ['rock 120', { bpm: 120, rows: ROCK }],
  ['rock 100 acoustique', { bpm: 100, kit: 'acoustic', rows: ROCK }],
  ['hip-hop 90 doubles', { bpm: 90, rows: { 0: 'x......x..x.....', 1: '....x.......x...', 3: 'xxxxxxxxxxxxxxxx' } }],
  ['ghost notes 95', { bpm: 95, rows: { 0: 'x.....x...x.....', 1: '..g.x..g.g..x..g', 3: 'x.x.x.x.x.x.x.x.' } }],
  ['ouvert 110', { bpm: 110, rows: { 0: 'x.......x.......', 1: '....x.......x...', 3: 'x.x.x.x.x.x.x...', 4: '..............x.' } }],
  ['crash + toms 130', { bpm: 130, bars: 2, rows: { 0: 'x.......x.......x.......x.......', 1: '....x.......x.......x...........', 3: '..x.x.x.x.x.x.x...x.x.x.x.x.....', 13: 'x...............................', 11: '........................x.x.....', 10: '............................x.x.', 5: '..............................x.' } }],
  ['swing 100', { bpm: 100, swing: 0.4, rows: { 0: 'x.....x.x.......', 1: '....x.......x...', 3: 'xxxxxxxxxxxxxxxx' } }],
  ['rapide 174', { bpm: 174, bars: 8, rows: { 0: 'x.........x.....', 1: '....x.......x...', 3: 'x.x.x.x.x.x.x.x.' } }],
  ['lent 70 profond', { bpm: 70, kit: 'deep', rows: ROCK }],
  ['studio 120', { bpm: 120, kit: 'studio', rows: ROCK }],
];
test('DR00', 'Batterie → motif', 'Mesure de précision (affichée) sur dix rythmes fabriqués', async () => {
  for (const [name, spec] of DR_MEASURE) { const r = await drRun(spec); console.log(`        ${name.padEnd(22)} ${drShow(r)} · décalage ${r.bias.toFixed(1)} ms · grille ${r.off.toFixed(3)} s · swing ${r.swing.toFixed(2)} · ${r.ms.toFixed(0)} ms` + (process.env.DR_DEBUG ? `\n          manqués ${r.miss} · en trop ${r.extra} · métal ${r.decays.join(',')} · toms ${r.pitches.join(',')}` : '')); }
});
// Seuils : F-mesure par instrument (coups retrouvés à 35 ms près et bien classés). Mesures du 23/11/2026 dans le README de la V20.
test('DR01', 'Batterie → motif', 'Rock à 120 (kit électro) : grosse caisse, caisse claire et charleston en croches retrouvés, motif identique case par case', async () => {
  const r = await drRun(DR_MEASURE[0][1]);
  drExpect(r, { k: 0.95, s: 0.95, c: 0.9 }, 'rock');
  expect(r.cellF >= 0.95, 'motif ' + drShow(r));
  expect(Math.abs(r.off) < 0.03 && Math.abs(r.bias) < 15, `calage : grille ${r.off} s, décalage moyen ${r.bias} ms`);
});
test('DR02', 'Batterie → motif', 'Batterie acoustique enregistrée (100 BPM) et kit studio (120 BPM) : chaque instrument au moins à 90 %', async () => {
  drExpect(await drRun(DR_MEASURE[1][1]), {}, 'acoustique');
  drExpect(await drRun(DR_MEASURE[9][1]), {}, 'studio');
});
test('DR03', 'Batterie → motif', 'Hip-hop à 90 : charleston en doubles-croches, grosse caisse syncopée', async () => {
  const r = await drRun(DR_MEASURE[2][1]);
  drExpect(r, { c: 0.9 }, 'hip-hop'); expect(r.cellF >= 0.9, 'motif ' + drShow(r));
});
test('DR04', 'Batterie → motif', 'Ghost notes : les caisses claires douces sont retrouvées, avec une force plus faible que les coups appuyés', async () => {
  const r = await drRun(DR_MEASURE[3][1]);
  drExpect(r, { s: 0.9, c: 0.85 }, 'ghost');
  const v = await S(() => { const f = window.kh.analysis.analyzers().find(a => a.id === 'drums').last(), st = 15 / 95; const sn = f.notes.filter(n => n.midi === 38).map(n => ({ s: Math.round(n.t / st) % 16, v: n.vel })); const avg = a => a.reduce((x, y) => x + y.v, 0) / (a.length || 1); return { ghost: avg(sn.filter(x => x.s !== 4 && x.s !== 12)), main: avg(sn.filter(x => x.s === 4 || x.s === 12)) }; });
  expect(v.ghost < 0.6 * v.main, `forces : ghost ${v.ghost.toFixed(2)}, appuyés ${v.main.toFixed(2)}`);
});
test('DR05', 'Batterie → motif', 'Charleston ouvert reconnu (fin de mesure) à côté des charlestons fermés', async () => {
  const r = await drRun(DR_MEASURE[4][1]);
  drExpect(r, { o: 0.75, c: 0.85 }, 'ouvert');
});
test('DR06', 'Batterie → motif', 'Swing : retrouvé (0,4 joué) et retiré du calage, le motif reste droit ; « Appliquer ce swing » le règle dans le morceau', async () => {
  const r = await drRun(DR_MEASURE[6][1]);
  expect(Math.abs(r.swing - 0.4) <= 0.1, 'swing trouvé ' + r.swing);
  drExpect(r, { c: 0.9 }, 'swing'); expect(r.cellF >= 0.9, 'motif ' + drShow(r));
  await S(() => { window.kh.S.project.swing = 0; window.kh.analysis.analyzers().find(a => a.id === 'drums').add({ swing: true }); });
  expect(Math.abs(await S(() => window.kh.S.project.swing) - r.swing) < 0.01, 'swing du morceau');
});
test('DR07', 'Batterie → motif', 'Tempos variés : 174 BPM sur 8 mesures, 70 BPM (kit profond), 140 BPM avec un léger bruit de fond', async () => {
  drExpect(await drRun(DR_MEASURE[7][1]), {}, '174');
  drExpect(await drRun(DR_MEASURE[8][1]), {}, '70');
  drExpect(await drRun({ bpm: 140, rows: ROCK, noise: 0.01 }), { c: 0.85 }, '140 bruit');
});
