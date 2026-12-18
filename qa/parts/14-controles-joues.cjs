// Partie 15/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('CT12', 'Contrôles joués', 'Téléphone : molettes couchées au-dessus du clavier (touches assez larges), bend au doigt qui revient au centre', async () => {
  const ctx2 = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.addInitScript(PAGE_HELPERS); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg);
    await closeWelcome(pg);
    await pg.evaluate(() => { const k = window.kh, tr = k.S.project.tracks[1]; k.S.selTrack = tr.id; k.S.selClip = ''; k.S.kbShow = true; k.S.tab = 'editor'; k.commit(); k.onMidi([0x90, 69, 90]); });
    await pg.waitForSelector('.wheel.flat[data-ctl=pb]');
    const kw = await pg.$$eval('.okb .wk', l => Math.min(...l.map(e => e.getBoundingClientRect().width)));
    expect(kw >= 26, 'touches trop étroites : ' + kw);
    expect(await pg.getAttribute('.wheel[data-ctl=pb]', 'aria-orientation') === 'horizontal', 'molette non couchée');
    const b = await pg.locator('.wheel[data-ctl=pb]').boundingBox(), cdp = await ctx2.newCDPSession(pg), y = b.y + b.height / 2;
    expect(await pg.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.wheel[data-ctl=pb]'), [b.x + b.width / 2, y]), 'le doigt ne tombe pas sur la molette');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + b.width / 2, y }] });
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: b.x + b.width / 2 + (b.width / 2 - 3) * i / 6, y }] });
    const off = () => pg.evaluate(() => { const k = window.kh; return k.engine.mix.tracks.get(k.S.project.tracks[1].id).ctl.bend.offset.value; });
    // La hauteur suit le doigt en douceur (lissage du moteur) : on attend qu'elle y soit (3 s au plus) au lieu d'un délai fixe.
    const settled = async (want, tol) => { let v = await off(); for (const end = Date.now() + 3000; Math.abs(v - want) > tol && Date.now() < end; v = await off()) await pg.waitForTimeout(30); return v; };
    const held = await settled(200, 20);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const back = await settled(0, 1); await pg.evaluate(() => window.kh.onMidi([0x80, 69, 0]));
    near(held, 200, 20, 'bend au doigt'); near(back, 0, 1, 'retour au centre');
  } finally { await ctx2.close(); }
});

// ============ V19 — chantier 2 : export d'une plage, 24 bits, 48 kHz ============
/** En-tête d'un fichier WAV (ou de chaque WAV d'une archive ZIP sans compression) : canaux, fréquence, bits, durée. */
function wavInfos(buf) {
  const out = [];
  for (let o = buf.indexOf('RIFF'); o >= 0; o = buf.indexOf('RIFF', o + 4)) {
    if (buf.toString('latin1', o + 8, o + 12) !== 'WAVE') continue;
    const ch = buf.readUInt16LE(o + 22), rate = buf.readUInt32LE(o + 24), bits = buf.readUInt16LE(o + 34), size = buf.readUInt32LE(o + 40);
    out.push({ ch, rate, bits, frames: size / (ch * bits / 8), dur: size / (ch * bits / 8) / rate, data: o + 44 });
  }
  return out;
}
async function expDownload(trigger, name) { const [dl] = await Promise.all([page.waitForEvent('download'), trigger()]); const f = path.join(TMP, name); await dl.saveAs(f); return { buf: fs.readFileSync(f), name: dl.suggestedFilename() }; }
const songSec = () => S(() => { const k = window.kh, p = k.S.project; return k.timeOf(p, Math.max(...p.tracks.flatMap(t => t.clips.map(c => c.start + c.len)))); });
test('XP01', 'Export', 'Options d’export à la souris : WAV 24 bits à 48 kHz, tout le morceau ; le réglage est gardé dans le projet', async () => {
  await menu('bExpOpts'); expect(await page.$eval('#expopts', d => d.open), 'fenêtre des options fermée');
  await page.selectOption('[data-role=expbits]', '24'); await page.selectOption('[data-role=exprate]', '48000');
  expect(/24 bits · 48 kHz · tout le morceau/.test(await page.textContent('#expSum')), 'résumé : ' + await page.textContent('#expSum'));
  const { buf, name } = await expDownload(() => page.click('#bExpGo'), 'x24.wav');
  const w = wavInfos(buf)[0], sec = await songSec();
  expect(w.ch === 2 && w.rate === 48000 && w.bits === 24, 'en-tête : ' + JSON.stringify(w)); near(w.dur, sec + 2.5, 0.01, 'durée (morceau + 2,5 s de queue)');
  expect(/\.wav$/.test(name) && !/_m\d/.test(name), 'nom de fichier : ' + name);
  const e = (await proj()).exp; expect(e.bits === 24 && e.rate === 48000, 'réglage non gardé dans le projet');
  expect((await page.getAttribute('#bExport', 'title')).includes('24 bits · 48 kHz'), 'bulle du bouton Exporter');
  await page.keyboard.press('Control+z'); expect((await proj()).exp.rate === 44100, 'l’annulation ramène la fréquence');
});
test('XP02', 'Export', 'Exporter seulement la boucle, sans queue : durée exacte de la boucle, nom de fichier avec les mesures', async () => {
  await S(() => { const p = window.kh.S.project; p.loopStart = 1; p.loopLen = 2; window.kh.commit(); });
  await menu('bExpOpts'); await page.check('[data-range=loop]'); await page.uncheck('[data-role=exptail]');
  expect(/mesures 2 à 3/.test(await page.textContent('#expopts')), 'plage de la boucle non affichée');
  const { buf, name } = await expDownload(() => page.click('#bExpGo'), 'loop.wav');
  const w = wavInfos(buf)[0], want = await S(() => { const k = window.kh, p = k.S.project; return k.timeOf(p, 48) - k.timeOf(p, 16); });
  near(w.dur, want, 1 / 44100 * 2, 'durée de la boucle'); expect(w.bits === 16 && w.rate === 44100, 'format par défaut');
  expect(/_m2-3\.wav$/.test(name), 'nom de fichier : ' + name);
});
test('XP03', 'Export', 'Exporter des mesures X à Y au clavier, avec la queue de son ; une borne inversée est corrigée', async () => {
  await menu('bExpOpts'); await page.focus('[data-range=bars]'); await page.keyboard.press('Space');
  expect(!(await page.isDisabled('[data-role=expfrom]')), 'champs des mesures inactifs');
  await page.fill('[data-role=expfrom]', '3'); await page.keyboard.press('Tab'); await page.fill('[data-role=expto]', '2'); await page.keyboard.press('Tab');
  let e = (await proj()).exp; expect(e.range === 'bars' && e.from === 2 && e.to === 2, 'borne inversée : ' + JSON.stringify(e));
  await page.fill('[data-role=expto]', '4'); await page.keyboard.press('Tab');
  const { buf, name } = await expDownload(() => page.click('#bExpGo'), 'bars.wav');
  const w = wavInfos(buf)[0], want = await S(() => { const k = window.kh, p = k.S.project; return k.timeOf(p, 64) - k.timeOf(p, 16) + 2.5; });
  near(w.dur, want, 2 / 44100, 'durée des mesures 2 à 4 avec la queue'); expect(/_m2-4\.wav$/.test(name), 'nom : ' + name);
});
test('XP04', 'Export', 'Le début d’un extrait sonne comme ce passage dans le morceau (notes tenues comprises), et l’extrait s’arrête à sa fin', async () => {
  const r = await S(async () => {
    const k = window.kh, p = k.demoProject(); p.tracks = p.tracks.filter(t => t.type === 'synth'); p.tracks.forEach(t => { t.rev = 0; t.dly = 0; t.inserts = []; }); p.target = 0;
    const full = await k.renderOffline(p, false), part = await k.renderOffline(p, false, { from: 16, to: 32, tail: false });
    const i0 = Math.round(k.timeOf(p, 16) * 44100), a = full.getChannelData(0), b = part.getChannelData(0); let diff = 0, lvl = 0;
    for (let i = 0; i < b.length - 64; i++) { diff = Math.max(diff, Math.abs(a[i0 + i] - b[i])); lvl = Math.max(lvl, Math.abs(b[i])); }
    let headLvl = 0; for (let i = 0; i < 2000; i++) headLvl = Math.max(headLvl, Math.abs(b[i]));
    return { diff, lvl, headLvl, len: b.length, want: Math.round((k.timeOf(p, 32) - k.timeOf(p, 16)) * 44100) };
  });
  expect(r.lvl > 0.05, 'extrait silencieux'); near(r.len, r.want, 1, 'longueur');
  expect(r.diff < 0.02, 'l’extrait diffère du passage dans le morceau : ' + r.diff);
  expect(r.headLvl > 0.005, 'les notes tenues depuis avant l’extrait manquent au début');
});
test('XP05', 'Export', 'WAV 24 bits : chaque échantillon garde 256 fois plus de précision qu’en 16 bits', async () => {
  const r = await S(async () => {
    const k = window.kh, b = new AudioBuffer({ numberOfChannels: 2, length: 4800, sampleRate: 48000 });
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = 0.001 * Math.sin(i / 7) + (c ? -0.3 : 0.3) * (i % 100 === 0); }
    const read = async (bits) => new DataView(await k.encodeWav(b, bits).arrayBuffer());
    const err = async bits => { const v = await read(bits), B = bits / 8; let m = 0; for (let i = 0; i < 4800; i++) for (let c = 0; c < 2; c++) { const o = 44 + (i * 2 + c) * B; let x = bits === 16 ? v.getInt16(o, true) / 32768 : ((v.getUint8(o) | v.getUint8(o + 1) << 8 | v.getInt8(o + 2) << 16) / 8388608); m = Math.max(m, Math.abs(x - b.getChannelData(c)[i])); } return { m, rate: v.getUint32(24, true), bits: v.getUint16(34, true), size: v.getUint32(40, true) }; };
    return { e16: await err(16), e24: await err(24) };
  });
  expect(r.e24.bits === 24 && r.e24.rate === 48000 && r.e24.size === 4800 * 2 * 3, 'en-tête 24 bits : ' + JSON.stringify(r.e24));
  expect(r.e16.m > 1e-5 && r.e24.m < 2 / 8388608, `précision 16 → 24 bits : ${r.e16.m} → ${r.e24.m}`);
});
test('XP06', 'Export', 'À 48 kHz, la hauteur et le tempo ne changent pas ; l’export parallèle d’un gros projet suit la plage', async () => {
  const r = await S(async () => {
    const k = window.kh, p = k.demoProject(); p.tracks = [p.tracks[1]]; const tr = p.tracks[0]; eval(window.__PURE); p.target = 0; p.bpm = 120;
    tr.clips = [{ id: 'c', name: 'c', start: 0, len: 32, offset: 0, patLen: 32, notes: [{ p: 69, s: 0, l: 32, v: 0.8 }] }];
    const a = await k.renderOffline(p, false, { rate: 48000 }), b = await k.renderOffline(p, false);
    const hz = x => k.detectPitch(x.getChannelData(0).slice(Math.floor(x.sampleRate), Math.floor(x.sampleRate) + 4096), x.sampleRate);
    const big = k.demoProject(); big.target = 0; const base = big.tracks[1];
    big.tracks = Array.from({ length: 13 }, (_, i) => { const t = JSON.parse(JSON.stringify(base)); t.id = 'g' + i; t.clips.forEach((c, j) => { c.id = 'g' + i + '_' + j; }); t.rev = 0; t.dly = 0; t.inserts = []; return t; });
    k.renderOpts.parallel = true; const par = await k.renderOffline(big, false, { from: 16, to: 48, tail: false, rate: 48000 }), parts = k.lastRender.parts;
    k.renderOpts.parallel = false; const one = await k.renderOffline(big, false, { from: 16, to: 48, tail: false, rate: 48000 }); k.renderOpts.parallel = true;
    let diff = 0; const x = par.getChannelData(0), y = one.getChannelData(0); for (let i = 0; i < x.length; i++) diff = Math.max(diff, Math.abs(x[i] - y[i]));
    return { ha: hz(a), hb: hz(b), la: a.duration, lb: b.duration, rate: a.sampleRate, parts, plen: par.length, want: Math.round((k.timeOf(big, 48) - k.timeOf(big, 16)) * 48000), diff, cores: navigator.hardwareConcurrency };
  });
  expect(r.rate === 48000, 'fréquence du rendu'); near(cents(r.ha, 440), 0, 10, 'la 440 à 48 kHz'); near(cents(r.hb, 440), 0, 10, 'la 440 à 44,1 kHz');
  near(r.la, r.lb, 0.001, 'même durée à 48 et 44,1 kHz');
  if (r.cores >= 3) expect(r.parts > 1, 'gros projet non découpé'); near(r.plen, r.want, 1, 'longueur de la plage en parallèle');
  expect(r.diff < 1e-3, 'export parallèle ≠ export d’un seul tenant : ' + r.diff);   // même seuil qu'AD07 (−60 dB)
});
test('XP07', 'Export', 'Pistes séparées et MP3 suivent la plage et la fréquence ; le MIDI exporte toujours tout', async () => {
  await S(() => { const p = window.kh.S.project; Object.assign(p.exp, { range: 'bars', from: 1, to: 2, tail: false, bits: 24, rate: 48000 }); window.kh.commit(); });
  const st = await expDownload(() => menu('bStems'), 'stems.zip'); const ws = wavInfos(st.buf);
  const want = await S(() => window.kh.timeOf(window.kh.S.project, 32));
  expect(ws.length >= 4 && ws.every(w => w.rate === 48000 && w.bits === 24 && Math.abs(w.dur - want) < 1e-3), 'pistes séparées : ' + JSON.stringify(ws.map(w => [w.rate, w.bits, +w.dur.toFixed(3)])));
  expect(/_m1-2_stems\.zip$/.test(st.name), 'nom de l’archive : ' + st.name);
  const mp3 = await expDownload(() => menu('bMp3'), 'x.mp3');
  const d = await page.evaluate(async b64 => { const u = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), b = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(u.buffer); return b.duration; }, mp3.buf.toString('base64'));
  near(d, want, 0.08, 'durée du MP3'); expect(/_m1-2\.mp3$/.test(mp3.name), 'nom du MP3 : ' + mp3.name);
  const mid = await expDownload(() => menu('bMidiOut'), 'x.mid');
  const steps = await page.evaluate(b64 => { const k = window.kh, m = k.importMidi(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer); return Math.max(...m.tracks.flatMap(t => t.clips.map(c => c.len))); }, mid.buf.toString('base64'));
  expect(steps > 32, 'le MIDI doit garder tout le morceau : ' + steps);
});
test('XP08', 'Export', 'Options d’export traduites, lisibles au clavier ; Échap referme sans exporter', async () => {
  for (const [l, w] of [['en', 'Export options'], ['es', 'Opciones de exportación']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await menu('bExpOpts');
    const txt = await page.textContent('#expopts'); expect(txt.includes(w) && !/Partie exportée|Tout le morceau/.test(txt), 'non traduit en ' + l);
    await page.keyboard.press('Escape'); expect(!(await page.$eval('#expopts', d => d.open)), 'Échap ne referme pas');
  }
  await page.evaluate(() => window.kh.setLang('fr'));
  await menu('bExpOpts'); await page.focus('[data-range=all]'); await page.keyboard.press('ArrowDown');
  expect((await proj()).exp.range === 'loop', 'flèche : le choix suivant n’est pas pris');
  // Tailles mesurées sur la fenêtre posée : pendant son ouverture animée (UX15a, léger agrandissement), tout est un peu plus petit.
  await page.$eval('#expopts', d => Promise.all(d.getAnimations({ subtree: true }).map(a => a.finished)));
  const sizes = await page.$$eval('#expopts input[type=radio], #expopts input[type=checkbox]', l => l.map(e => e.getBoundingClientRect().width));
  expect(sizes.every(w => w >= 20), 'cases trop petites : ' + sizes);
  await page.keyboard.press('Escape');
});


// ============ V19 — chantier 3 : comping et fondus enchaînés ============
/** Piste audio « Voix » de la démo avec un clip de 3 prises d'une mesure (120 BPM, 2 s chacune) : mi 330, la 440, do# 550 Hz. */
async function takesClip() {
  await S(() => {
    const k = window.kh, p = k.S.project, sr = 44100, b = new AudioBuffer({ numberOfChannels: 1, length: sr * 6, sampleRate: sr }), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = 0.5 * Math.sin(2 * Math.PI * [330, 440, 550][Math.floor(i / (2 * sr))] * i / sr);
    k.addBuffer('takes3', b); p.bpm = 120; p.loop = false;
    const tr = p.tracks.find(t => t.type === 'audio'); p.tracks.forEach(t => { if (t !== tr) t.clips = []; });
    tr.clips = [{ id: 'ctk', name: 'Prise', start: 0, len: 16, offset: 0, bufferId: 'takes3', takes: [0, 2, 4], take: 0 }];
    k.S.selTrack = tr.id; k.S.selClip = 'ctk'; k.S.snap = 4; k.commit();
  });
}
/** Hauteur rendue par fenêtre (secondes) du projet courant. */
const pitchAt = ts => page.evaluate(async ts => { const k = window.kh, b = await k.renderOffline(k.S.project, false), d = b.getChannelData(0), sr = b.sampleRate; return ts.map(t => Math.round(k.detectPitch(d.slice(Math.floor(t * sr), Math.floor(t * sr) + 4096), sr))); }, ts);
test('CP01', 'Comping', 'Glisser sur la prise 2 garde la prise 2 sur les temps 2 et 3, la prise 1 ailleurs ; l’export suit', async () => {
  await takesClip(); await tab('editor');
  const l = await box('.ctake[data-lane="1"]'), beat = l.width / 4;
  await drag(l.x + beat * 1.3, l.y + l.height / 2, beat * 1.2, 0);
  const c = (await proj()).tracks.find(t => t.type === 'audio').clips[0];
  expect(JSON.stringify(c.comp) === JSON.stringify([{ s: 0, take: 0 }, { s: 4, take: 1 }, { s: 12, take: 0 }]), 'comping : ' + JSON.stringify(c.comp));
  const hz = await pitchAt([0.2, 0.7, 1.2, 1.7]);
  expect(Math.abs(hz[0] - 330) < 6 && Math.abs(hz[1] - 440) < 8 && Math.abs(hz[2] - 440) < 8 && Math.abs(hz[3] - 330) < 6, 'hauteurs rendues : ' + hz);
  expect(/3 portions/.test(await page.textContent('.cstat')), 'état du comping non annoncé');
});
test('CP02', 'Comping', 'Au clavier : flèches puis Entrée choisissent la prise 3 sur le dernier temps ; ↑ ↓ changent de prise', async () => {
  await takesClip(); await tab('editor');
  await page.focus('.ctake[data-lane="0"]'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => document.activeElement.dataset.lane) === '2', 'la flèche ↓ ne descend pas d’une prise');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter'); await sleep(100);
  expect(await page.evaluate(() => document.activeElement.dataset.lane) === '2', 'le focus quitte la prise après le choix');
  const c = (await proj()).tracks.find(t => t.type === 'audio').clips[0];
  expect(JSON.stringify(c.comp) === JSON.stringify([{ s: 0, take: 0 }, { s: 12, take: 2 }]), 'comping : ' + JSON.stringify(c.comp));
  const hz = await pitchAt([1.2, 1.75]); expect(Math.abs(hz[0] - 330) < 6 && Math.abs(hz[1] - 550) < 10, 'hauteurs : ' + hz);
});
test('CP03', 'Comping', 'Aucun clic aux jonctions entre prises (fondu enchaîné très court)', async () => {
  await takesClip();
  const r = await S(async () => {
    const k = window.kh, c = k.S.project.tracks.find(t => t.type === 'audio').clips[0]; c.comp = [{ s: 0, take: 0 }, { s: 5, take: 1 }, { s: 9, take: 2 }, { s: 13, take: 0 }]; k.commit();
    const b = await k.renderOffline(k.S.project, false), d = b.getChannelData(0); let jump = 0; for (let i = 1; i < Math.floor(b.sampleRate * 1.95); i++) jump = Math.max(jump, Math.abs(d[i] - d[i - 1]));
    return jump;
  });
  expect(r < 0.06, 'saut d’un échantillon à l’autre (clic) : ' + r);
});
test('CP04', 'Comping', 'Prise entière, annulation, scission et rognage à gauche gardent les portions à leur place', async () => {
  await takesClip(); await tab('editor');
  await S(() => { const k = window.kh, c = k.S.project.tracks.find(t => t.type === 'audio').clips[0]; c.comp = [{ s: 0, take: 0 }, { s: 4, take: 1 }, { s: 12, take: 2 }]; k.commit(); });
  await page.click('.segs [data-take="1"]'); let c = (await proj()).tracks.find(t => t.type === 'audio').clips[0];
  expect(!c.comp && c.take === 1, 'prise entière : ' + JSON.stringify(c));
  await page.keyboard.press('Control+z'); c = (await proj()).tracks.find(t => t.type === 'audio').clips[0];
  expect(c.comp && c.comp.length === 3, 'annulation du choix de prise entière');
  await page.click('.clip[data-id="ctk"]'); await S(() => window.kh.engine.seek(8)); await page.keyboard.press('Control+e');
  const cs = (await proj()).tracks.find(t => t.type === 'audio').clips.sort((a, b) => a.start - b.start);
  expect(JSON.stringify(cs[0].comp) === JSON.stringify([{ s: 0, take: 0 }, { s: 4, take: 1 }]) && JSON.stringify(cs[1].comp) === JSON.stringify([{ s: 0, take: 1 }, { s: 4, take: 2 }]), 'scission : ' + JSON.stringify(cs.map(x => x.comp)));
  const hz = await pitchAt([0.2, 0.7, 1.2, 1.7]); expect(Math.abs(hz[0] - 330) < 6 && Math.abs(hz[1] - 440) < 8 && Math.abs(hz[2] - 440) < 8 && Math.abs(hz[3] - 550) < 10, 'hauteurs après scission : ' + hz);
  // Rognage du bord gauche du second morceau d'un temps (4 pas) à la souris : la portion « prise 3 » reste à 1,5 s.
  const b = await box(`.clip[data-id="${cs[1].id}"]`); await drag(b.x + 3, b.y + 30, 11 * 4, 0);
  const r = (await proj()).tracks.find(t => t.type === 'audio').clips.find(x => x.id === cs[1].id);
  expect(r.start === 12 && JSON.stringify(r.comp || null) === 'null' && r.take === 2, 'rognage : ' + JSON.stringify(r));
  const hz2 = await pitchAt([1.7]); expect(Math.abs(hz2[0] - 550) < 10, 'hauteur après rognage : ' + hz2);
});
test('CP05', 'Comping', 'Le comping est gardé au rechargement de la page', async () => {
  await takesClip();
  await S(async () => { const k = window.kh, c = k.S.project.tracks.find(t => t.type === 'audio').clips[0]; c.comp = [{ s: 0, take: 2 }, { s: 8, take: 1 }]; k.commit(); await k.store.saveNow(); });
  await page.reload(); await page.waitForSelector('.clip'); await closeWelcome(page);
  const c = await S(() => window.kh.S.project.tracks.find(t => t.type === 'audio').clips.find(x => x.id === 'ctk'));
  expect(c && JSON.stringify(c.comp) === JSON.stringify([{ s: 0, take: 2 }, { s: 8, take: 1 }]), 'comping perdu : ' + JSON.stringify(c && c.comp));
  const hz = await pitchAt([0.5, 1.5]); expect(Math.abs(hz[0] - 550) < 10 && Math.abs(hz[1] - 440) < 8, 'hauteurs après rechargement : ' + hz);
});
/** Deux clips audio qui se touchent au temps 2 s (pas 16) : mi 330 Hz puis la 440 Hz, chacun lu dans un son plus long que le clip. */
async function twoClips() {
  await S(() => {
    const k = window.kh, p = k.S.project, sr = 44100, mk = f => { const b = new AudioBuffer({ numberOfChannels: 1, length: sr * 4, sampleRate: sr }), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = 0.5 * Math.sin(2 * Math.PI * f * i / sr); return b; };
    k.addBuffer('xa', mk(330)); k.addBuffer('xb', mk(440)); p.bpm = 120; p.loop = false;
    const tr = p.tracks.find(t => t.type === 'audio'); p.tracks.forEach(t => { if (t !== tr) t.clips = []; });
    tr.clips = [{ id: 'xa', name: 'A', start: 0, len: 16, offset: 0, bufferId: 'xa' }, { id: 'xb', name: 'B', start: 16, len: 16, offset: 1, bufferId: 'xb' }];
    k.S.selTrack = tr.id; k.S.selClip = 'xb'; k.commit();
  });
}
/** Amplitude d'une fréquence dans une fenêtre du rendu (Goertzel). */
const toneIn = (f, t0, t1) => page.evaluate(async ([f, t0, t1]) => { const k = window.kh, b = await k.renderOffline(k.S.project, false), d = b.getChannelData(0), sr = b.sampleRate, i0 = Math.floor(t0 * sr), i1 = Math.floor(t1 * sr); let re = 0, im = 0; for (let i = i0; i < i1; i++) { const a = 2 * Math.PI * f * i / sr; re += d[i] * Math.cos(a); im += d[i] * Math.sin(a); } return 2 * Math.hypot(re, im) / (i1 - i0); }, [f, t0, t1]);
test('CF01', 'Fondus enchaînés', 'Réglé au curseur sur le second clip : le premier continue en s’effaçant pendant que le second monte', async () => {
  await twoClips(); await tab('editor');
  expect(await page.$('.sl.xf'), 'réglage du fondu enchaîné absent');
  const before = await toneIn(330, 2.02, 2.1);
  await setSlider('#panel', 'Fondu enchaîné', 2);   // 2 pas = 0,25 s
  expect((await proj()).tracks.find(t => t.type === 'audio').clips.find(c => c.id === 'xb').xfade === 2, 'fondu non gardé');
  const a1 = await toneIn(330, 2.02, 2.1), b1 = await toneIn(440, 2.02, 2.1), a2 = await toneIn(330, 2.3, 2.4), b2 = await toneIn(440, 2.3, 2.4);
  expect(before < 0.01, 'sans fondu, le premier clip doit s’arrêter net : ' + before);
  expect(a1 > 0.2 && b1 > 0.1, `pendant le fondu les deux sons se mêlent : ${a1} / ${b1}`);
  expect(a2 < 0.01 && b2 > 0.35, `après le fondu, seul le second reste : ${a2} / ${b2}`);
});
test('CF02', 'Fondus enchaînés', 'Fondu à puissance constante : pas de creux de volume à la jonction', async () => {
  await twoClips(); await S(() => { const k = window.kh; k.S.project.tracks.find(t => t.type === 'audio').clips[1].xfade = 2; k.commit(); });
  const r = await S(async () => {
    const k = window.kh, b = await k.renderOffline(k.S.project, false), d = b.getChannelData(0), sr = b.sampleRate;
    const rms = (t0, t1) => { let q = 0; const i0 = Math.floor(t0 * sr), i1 = Math.floor(t1 * sr); for (let i = i0; i < i1; i++) q += d[i] * d[i]; return Math.sqrt(q / (i1 - i0)); };
    return [rms(1.8, 1.95), rms(2.0, 2.25), rms(2.4, 2.6)];
  });
  expect(r[1] > r[0] * 0.85 && r[1] < r[0] * 1.2 && Math.abs(r[2] / r[0] - 1) < 0.05, 'niveaux autour de la jonction : ' + r.map(x => x.toFixed(3)));
});
test('CF03', 'Fondus enchaînés', 'Le réglage n’apparaît que pour deux clips qui se touchent ; le X se dessine ; textes traduits ; annulable', async () => {
  await twoClips(); await S(() => { const k = window.kh; k.S.selClip = 'xa'; k.commit(); }); await tab('editor');
  expect(!(await page.$('.sl.xf')), 'réglage affiché sans clip voisin à gauche');
  await S(() => { const k = window.kh, c = k.S.project.tracks.find(t => t.type === 'audio').clips[1]; c.start = 17; k.S.selClip = 'xb'; k.commit(); });
  expect(!(await page.$('.sl.xf')), 'réglage affiché alors que les clips ne se touchent pas');
  await S(() => { const k = window.kh; k.S.project.tracks.find(t => t.type === 'audio').clips[1].start = 16; k.commit(); });
  await setSlider('#panel', 'Fondu enchaîné', 4);
  await page.keyboard.press('Control+z'); expect(!(await proj()).tracks.find(t => t.type === 'audio').clips[1].xfade, 'annulation du fondu');
  await page.keyboard.press('Control+y');
  const lit = await page.$eval('.clip[data-id="xb"] canvas', cv => { const g = cv.getContext('2d'), w = cv.width, h = cv.height, px = g.getImageData(Math.round(w * 0.06), Math.round(h * 0.25), 1, 1).data; return px[0] + px[1] + px[2]; });
  expect(lit > 300, 'le X du fondu enchaîné n’est pas dessiné : ' + lit);
  for (const [l, w] of [['en', 'Crossfade'], ['es', 'Fundido encadenado']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    expect(await page.$eval('.sl.xf .lb', e => e.textContent) === w, 'non traduit en ' + l);
  }
  await page.evaluate(() => window.kh.setLang('fr'));
});
test('CF04', 'Fondus enchaînés', 'Export parallèle d’un gros projet, scission et rechargement gardent le fondu enchaîné', async () => {
  await twoClips(); await S(() => { const k = window.kh; k.S.project.tracks.find(t => t.type === 'audio').clips[1].xfade = 2; k.commit(); });
  const r = await S(async () => {
    const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)), au = p.tracks.find(t => t.type === 'audio'), base = p.tracks[1];
    p.tracks = [au, ...Array.from({ length: 12 }, (_, i) => { const t = JSON.parse(JSON.stringify(base)); t.id = 'f' + i; t.clips = []; return t; })];
    k.renderOpts.parallel = true; const a = await k.renderOffline(p, false), parts = k.lastRender.parts; k.renderOpts.parallel = false; const b = await k.renderOffline(p, false); k.renderOpts.parallel = true;
    let diff = 0; const x = a.getChannelData(0), y = b.getChannelData(0); for (let i = 0; i < x.length; i++) diff = Math.max(diff, Math.abs(x[i] - y[i])); return { diff, parts };
  });
  expect(r.diff < 1e-3, 'parallèle ≠ un seul tenant : ' + r.diff);   // même seuil qu'AD07 (−60 dB)
  expect(await toneIn(330, 2.02, 2.1) > 0.2, 'fondu absent de l’export');
  await S(async () => { await window.kh.store.saveNow(); });
  await page.reload(); await page.waitForSelector('.clip'); await closeWelcome(page);
  expect(await S(() => window.kh.S.project.tracks.find(t => t.type === 'audio').clips.find(c => c.id === 'xb')?.xfade) === 2, 'fondu perdu au rechargement');
});


// ============ V19 — chantier 4 : vrai sidechain et envois libres ============
/**
 * Projet de test : « Basse » = un la tenu (sinus) pendant 2 mesures ; « Voix / Audio » = un kick audio importé (4 coups par mesure,
 * 80 ms chacun) ou une voix continue (`voice`). 120 BPM : un temps = 0,5 s.
 */
async function scProject(voice = false) {
  await page.evaluate(voice => {
    const k = window.kh, p = k.S.project, sr = 44100, b = new AudioBuffer({ numberOfChannels: 1, length: sr * 4, sampleRate: sr }), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) { const tt = i / sr; d[i] = voice ? (tt >= 1 && tt < 2 ? 0.6 * Math.sin(2 * Math.PI * 300 * tt) : 0) : ((tt % 0.5) < 0.08 ? 0.9 * Math.sin(2 * Math.PI * 60 * tt) * (1 - (tt % 0.5) / 0.08) : 0); }
    k.addBuffer('sckick', b); p.bpm = 120; p.loop = false; p.target = 0;
    const syn = p.tracks[1], au = p.tracks.find(t => t.type === 'audio'); eval(window.__PURE.replace(/tr\./g, 'syn.'));
    p.tracks = [syn, au]; syn.clips = [{ id: 'sp', name: 'p', start: 0, len: 32, offset: 0, patLen: 32, notes: [{ p: 57, s: 0, l: 32, v: 0.8 }] }];
    au.clips = [{ id: 'sk', name: 'k', start: 0, len: 32, offset: 0, bufferId: 'sckick' }]; au.name = voice ? 'Voix' : 'Kick audio';
    syn.duck = 0; delete syn.sc; syn.sends = undefined; p.buses = [];
    k.S.selTrack = syn.id; k.S.selClip = ''; k.commit();
  }, voice);
}
/** Niveau RMS du rendu (la source étant coupée, on n'entend que la piste qui pompe) par fenêtre [début, fin] en secondes. */
const rmsWins = wins => page.evaluate(async wins => { const k = window.kh, b = await k.renderOffline(k.S.project, false), d = b.getChannelData(0), sr = b.sampleRate; return wins.map(([a, z]) => { let q = 0; const i0 = Math.floor(a * sr), i1 = Math.floor(z * sr); for (let i = i0; i < i1; i++) q += d[i] * d[i]; return Math.sqrt(q / (i1 - i0)); }); }, wins);
test('SC01', 'Sidechain', 'Un kick audio importé fait pomper la basse : choix de la source et du réglage dans le mixeur', async () => {
  await scProject(); await tab('mixer');
  await page.selectOption('.strip[data-id] >> nth=0 >> [data-role=scsrc]', { label: '⚡ Kick audio' });
  await setSlider('.strip >> nth=0', 'Sidechain', 1);
  const p = await proj(); expect(p.tracks[0].sc === p.tracks[1].id && p.tracks[0].duck === 1, 'source non gardée : ' + JSON.stringify([p.tracks[0].sc, p.tracks[0].duck]));
  await S(() => { const k = window.kh; k.S.project.tracks[1].mute = true; k.commit(); });   // kick « fantôme » : on n'entend que la basse
  const w = await rmsWins([[1.01, 1.07], [1.3, 1.45], [2.01, 2.07], [2.3, 2.45]]);
  expect(w[0] < w[1] * 0.25 && w[2] < w[3] * 0.25, 'la basse ne baisse pas sur les coups : ' + w.map(x => x.toFixed(3)));
  expect(w[1] > 0.05, 'la basse doit revenir entre les coups : ' + w[1]);
});
test('SC02', 'Sidechain', 'Une voix fait baisser la musique tant qu’elle chante, et la musique remonte après ; réglage à 50 %', async () => {
  await scProject(true);
  await S(() => { const k = window.kh, [syn, au] = k.S.project.tracks; syn.sc = au.id; syn.duck = 0.5; au.mute = true; k.commit(); });
  const w = await rmsWins([[0.5, 0.9], [1.2, 1.8], [2.4, 2.8]]);
  near(w[1] / w[0], 0.5, 0.06, 'niveau pendant la voix (baisse de moitié)'); near(w[2] / w[0], 1, 0.05, 'retour après la voix');
});
test('SC03', 'Sidechain', 'Le kick du séquenceur reste la source par défaut ; une piste qui suit une autre source ne pompe plus sur lui', async () => {
  const r = await S(async () => {
    const k = window.kh, p = k.demoProject(); p.target = 0; p.tracks.forEach(t => { t.rev = 0; t.dly = 0; });
    const lvl = async q => { const b = await k.renderOffline(q, false), d = b.getChannelData(0); let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i]; return Math.sqrt(s / d.length); };
    const only = q => { q.tracks.forEach((t, i) => { if (i !== 1 && t.type !== 'drums') t.mute = true; if (t.type === 'drums') t.vol = 0.0001; }); return q; };
    const a = only(JSON.parse(JSON.stringify(p))); const base = await lvl(a);
    const b = only(JSON.parse(JSON.stringify(p))); b.tracks[1].duck = 1; const ducked = await lvl(b);
    const c = only(JSON.parse(JSON.stringify(p))); c.tracks[1].duck = 1; c.tracks[1].sc = c.tracks[2].id; c.tracks[2].clips = []; const other = await lvl(c);
    return { base, ducked, other };
  });
  expect(r.ducked < r.base * 0.85, `le kick du séquenceur ne fait plus pomper : ${r.base} → ${r.ducked}`);
  near(r.other / r.base, 1, 0.03, 'avec une autre source (silencieuse), le kick du séquenceur ne doit plus agir');
});
test('SC04', 'Sidechain', 'À l’écoute : le suiveur se branche en direct ; gel de la source : la piste suit sa version audio', async () => {
  await scProject();
  await S(() => { const k = window.kh, [syn, au] = k.S.project.tracks; syn.sc = au.id; syn.duck = 1; k.commit(); });
  await until(() => S(() => { const k = window.kh; return !!k.engine.mix.tracks.get(k.S.project.tracks[0].id).sc; }), 'suiveur non branché à l’écoute', 3000);
  // Une source instrument gelée : la piste qui pompe suit la piste audio du gel.
  await S(() => { const k = window.kh, d = k.demoProject(); const lead = d.tracks[1]; lead.id = 'leadsrc'; lead.clips[0].id = 'lc'; k.S.project.tracks.push(lead); k.S.project.tracks[0].sc = 'leadsrc'; k.commit(); });
  await S(() => window.kh.S.project.tracks.length); await page.click(await headSel(2)); await headAct(2, '[data-act=freeze]');
  await until(() => S(() => window.kh.S.project.tracks.some(t => t.frozenFrom === 'leadsrc')), 'gel non terminé', 20000);
  const r = await S(() => { const p = window.kh.S.project; return { sc: p.tracks[0].sc, frozen: p.tracks.find(t => t.frozenFrom === 'leadsrc').id }; });
  expect(r.sc === r.frozen, 'la source ne suit pas la version gelée : ' + JSON.stringify(r));
  await headAct(2, '[data-act=freeze]');
  expect(await S(() => window.kh.S.project.tracks[0].sc) === 'leadsrc', 'le dégel ne rend pas la source d’origine');
});
test('SD01', 'Envois', 'Ajouter un envoi au clic crée un bus ; post suit le fader, pré ne le suit pas', async () => {
  await scProject(); await tab('mixer');
  await S(() => { const k = window.kh; k.S.project.tracks[1].clips = []; k.commit(); });
  await page.click('.strip >> nth=0 >> [data-act=sendadd]');
  let p = await proj(); expect(p.buses.length === 1 && p.tracks[0].sends?.length === 1 && p.tracks[0].sends[0].bus === p.buses[0].id && !p.tracks[0].sends[0].pre, 'envoi : ' + JSON.stringify(p.tracks[0].sends));
  await setSlider('.strip >> nth=0', 'Envoi 1', 1);
  await S(() => { const k = window.kh, [syn] = k.S.project.tracks; syn.vol = 0; k.commit(); });
  const post = (await rmsWins([[0.5, 1.5]]))[0];
  await page.click('.strip >> nth=0 >> [data-act=sendpre]'); expect((await proj()).tracks[0].sends[0].pre, 'pré non gardé');
  const pre = (await rmsWins([[0.5, 1.5]]))[0];
  expect(post < 1e-4, 'envoi post avec le fader à 0 : on ne doit rien entendre ' + post); expect(pre > 0.05, 'envoi pré avec le fader à 0 : le bus doit sonner ' + pre);
  await S(() => { const k = window.kh; k.S.project.tracks[0].mute = true; k.commit(); });
  expect((await rmsWins([[0.5, 1.5]]))[0] < 1e-4, 'une piste coupée ne doit plus rien envoyer');
});
test('SD02', 'Envois', 'Deux envois vers deux bus traités différemment ; supprimer un bus retire ses envois, l’annulation les rend', async () => {
  await scProject(); await tab('mixer');
  await S(() => { const k = window.kh, p = k.S.project; p.tracks[1].clips = []; p.tracks[0].vol = 0; k.commit(); });
  await page.click('[data-act=busadd]'); await page.click('[data-act=busadd]');
  await page.click('.strip >> nth=0 >> [data-act=sendadd]'); await page.click('.strip >> nth=0 >> [data-act=sendadd]');
  const ids = await S(() => window.kh.S.project.buses.map(b => b.id));
  await page.selectOption('.strip >> nth=0 >> .send >> nth=1 >> [data-role=sendbus]', ids[1]);
  await S(() => { const k = window.kh, p = k.S.project; p.tracks[0].sends.forEach(sd => { sd.amt = 1; sd.pre = true; }); p.buses[0].vol = 1; p.buses[1].vol = 0; k.commit(); });
  const one = (await rmsWins([[0.5, 1.5]]))[0];
  await S(() => { const k = window.kh, p = k.S.project; p.buses[1].vol = 1; k.commit(); });
  const two = (await rmsWins([[0.5, 1.5]]))[0];
  near(two / one, 2, 0.08, 'les deux bus s’additionnent');
  await page.click('.strip.bus >> nth=1 >> [data-act=busdel]');
  expect((await proj()).tracks[0].sends.length === 1, 'l’envoi vers le bus supprimé reste');
  await page.keyboard.press('Control+z'); expect((await proj()).tracks[0].sends.length === 2 && (await proj()).buses.length === 2, 'annulation de la suppression du bus');
  await page.click('.strip >> nth=0 >> .send >> nth=0 >> [data-act=senddel]'); expect((await proj()).tracks[0].sends.length === 1, 'retirer un envoi');
});
