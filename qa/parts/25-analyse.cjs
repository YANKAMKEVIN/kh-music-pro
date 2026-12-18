// Partie 26/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('BP03', 'Analyse', 'Chant → notes par le modèle : au moins 85 % des notes d\'une voix avec vibrato, une seule note à la fois', async () => {
  const song = vxSong(7, 14); await vxLoad({ dur: 16, voice: [song, { vib: 30 }] }); await S(() => { window.kh.analysis.bp.off = false; });
  await vxRunA('vx-melody'); const r = await vxRes(), got = r.part.notes, sc = vxScore(song, got, 0.12);
  const over = got.filter((n, i) => got[i + 1] && n.t + n.d > got[i + 1].t + 0.02).length;
  expect(sc.recall >= 0.85 && over === 0, `rappel ${Math.round(sc.recall * 100)} %, précision ${Math.round(sc.precision * 100)} %, ${over} chevauchements`);
});
test('BP04', 'Analyse', 'Basse → notes par le modèle : ligne de basse grave retrouvée, une note à la fois, dans le registre de la basse', async () => {
  const ref = [40, 40, 43, 45, 40, 47, 45, 43].map((m, i) => [m, 0.25 + i * 0.5, 0.42]);
  await menu('bAnalyze'); await bpLoad(ref, 5, 'basse.wav'); await vxRunA('bass-notes');
  const got = await bpPart('bass');
  expect(bpHit(ref, got, 0.07) >= 7 && got.every(n => n.midi >= 28 && n.midi <= 60), `${bpHit(ref, got, 0.07)}/8 : ` + JSON.stringify(got.map(n => [n.midi, +n.t.toFixed(2)])));
  await page.keyboard.press('Escape');
});
test('BP05', 'Analyse', 'Une transcription par le modèle s\'annule par le bouton, sans message d\'échec, puis se relance', async () => {
  const ref = Array.from({ length: 80 }, (_, i) => [60 + (i % 12), 0.2 + i * 0.5, 0.4]);
  await menu('bAnalyze'); await bpLoad(ref, 42);
  await page.click('[data-an="piano-notes"] [data-role="run"]'); await page.waitForSelector('[data-an="piano-notes"] .xprog');
  await page.click('[data-an="piano-notes"] button:has-text("Annuler")'); await page.waitForSelector('[data-an="piano-notes"] [data-role="run"]');
  expect(!(await page.textContent('#toast')).includes('échoué'), 'annulation prise pour une panne');
  await vxRunA('piano-notes'); expect((await bpPart('piano')).length >= 70, 'relance après annulation');
  await page.keyboard.press('Escape');
});

// ============ V21 — Mixage de pro : égaliseur 8 bandes (PQ), dynamique et utilitaire (DY), groupes (GP), couleurs (CO), vumètres RMS et LUFS (VU) ============
/** Outils de mesure des cas V21, injectés dans la page : sons de test, projets de pistes audio, niveau à une fréquence (Goertzel). */
async function v21() {
  await S(() => {
    const k = window.kh;
    window.v21 = {
      /** Son de test : somme de sinus [fréquence, amplitude], éventuellement avec un changement d'amplitude à mi-parcours. */
      tone(id, parts, sec = 2, second) {
        const sr = 44100, b = new AudioBuffer({ length: Math.round(sr * sec), numberOfChannels: 1, sampleRate: sr }), d = b.getChannelData(0);
        for (let i = 0; i < d.length; i++) { const pp = second && i >= d.length / 2 ? second : parts; let v = 0; for (const [f, a] of pp) v += a * Math.sin(2 * Math.PI * f * i / sr); d[i] = v; }
        k.buffers.set(id, b); return id;
      },
      click(id) { const sr = 44100, b = new AudioBuffer({ length: sr, numberOfChannels: 1, sampleRate: sr }); b.getChannelData(0)[4410] = 0.5; k.buffers.set(id, b); return id; },
      /** Projet de pistes audio : chaque piste = { buf, ins: [[type, réglages]], vol }. Général à 1 (le limiteur du général ne touche pas ces niveaux). */
      proj(list) {
        const p = k.demoProject(); p.master = 1; p.loop = false; p.buses = []; p.tempos = []; p.bpm = 120;
        p.tracks = list.map((s, n) => { const t = k.demoProject().tracks[4]; t.id = 'v21t' + n; t.name = 'T' + n; t.vol = s.vol ?? 1; t.rev = 0; t.dly = 0; t.pan = s.pan ?? 0;
          t.clips = [{ id: 'v21c' + n, name: 'S', start: 0, len: 16, offset: 0, bufferId: s.buf, gain: 1 }];
          t.inserts = (s.ins || []).map(([type, pp]) => { const i = k.newInsert(type); Object.assign(i.p, pp || {}); return i; }); return t; });
        return p;
      },
      async render(p) { return k.renderOffline(p, false); },
      /** Niveau (amplitude) d'une fréquence dans une fenêtre [t0, t1] du canal `ch`. */
      at(b, f, t0 = 0.2, t1 = 1.8, ch = 0) {
        const d = b.getChannelData(ch), sr = b.sampleRate, i0 = Math.floor(t0 * sr), i1 = Math.floor(t1 * sr), w = 2 * Math.PI * f / sr; let re = 0, im = 0;
        for (let i = i0; i < i1; i++) { re += d[i] * Math.cos(w * i); im -= d[i] * Math.sin(w * i); }
        return 2 * Math.hypot(re, im) / (i1 - i0);
      },
      rms(b, t0 = 0.2, t1 = 1.8, ch = 0) { const d = b.getChannelData(ch), sr = b.sampleRate; let e = 0, n = 0; for (let i = Math.floor(t0 * sr); i < Math.floor(t1 * sr); i++) { e += d[i] * d[i]; n++; } return Math.sqrt(e / n); },
      peak(b, ch = 0) { const d = b.getChannelData(ch); let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); return m; },
      onset(b, thr = 0.01) { const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > thr) return i; return -1; },
    };
  });
}
const db = (a, b) => 20 * Math.log10(a / b);
/** Ouvre la fenêtre Effets de la piste `ti` et ajoute un effet par le menu. */
async function addFx(ti, type) {
  await page.evaluate(ti => window.kh.showRack(window.kh.S.project.tracks[ti].id), ti); await page.waitForSelector('#fx[open]');
  await page.selectOption('#fx [data-role=fxadd]', type); await sleep(150);
}

test('PQ01', 'Mixage de pro', 'Égaliseur 8 bandes ajouté par le menu « Studio » : huit bandes neutres (le son ne change pas), courbe et onglets affichés', async () => {
  await addFx(1, 'peq');
  const t = (await proj()).tracks[1], ins = t.inserts.find(i => i.type === 'peq');
  expect(ins && Object.keys(ins.p).length === 41, 'égaliseur absent ou réglages incomplets : ' + JSON.stringify(ins && Object.keys(ins.p).length));
  expect(await page.$('#fx canvas.peqc') && (await page.$$('#fx .peqtab')).length === 8, 'courbe ou onglets absents');
  const groups = await page.$$eval('#fx [data-role=profx] option', o => o.map(x => x.value));
  expect(['peq', 'glue', 'mbcomp', 'gate', 'limiter', 'util'].every(v => groups.includes(v)), 'menu Studio : ' + groups);
  await v21();
  const r = await S(async () => { const v = window.v21; v.tone('pq1', [[100, 0.1], [1000, 0.1], [8000, 0.1]]); const a = await v.render(v.proj([{ buf: 'pq1' }])), b = await v.render(v.proj([{ buf: 'pq1', ins: [['peq', {}]] }]));
    return [100, 1000, 8000].map(f => v.at(b, f) / v.at(a, f)); });
  expect(r.every(x => Math.abs(20 * Math.log10(x)) < 0.05), 'un égaliseur neutre ne doit rien changer : ' + r);
});
test('PQ02', 'Mixage de pro', 'Égaliseur 8 bandes au rendu : cloche +12 dB à 1 kHz, coupe-bas 48 dB/oct, encoche, gain de sortie — mesurés fréquence par fréquence', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21; v.tone('pq2', [[110, 0.1], [1000, 0.1], [6000, 0.1]]);
    const ref = await v.render(v.proj([{ buf: 'pq2' }]));
    const bell = await v.render(v.proj([{ buf: 'pq2', ins: [['peq', { t3: 3, f3: 1000, g3: 12, q3: 2 }]] }]));
    const cut = await v.render(v.proj([{ buf: 'pq2', ins: [['peq', { o1: 1, t1: 1, f1: 800 }]] }]));
    const notch = await v.render(v.proj([{ buf: 'pq2', ins: [['peq', { t5: 4, f5: 6000, q5: 3 }]] }]));
    const out = await v.render(v.proj([{ buf: 'pq2', ins: [['peq', { out: -6 }]] }]));
    const g = (b, f) => 20 * Math.log10(v.at(b, f) / v.at(ref, f));
    return { bell: [g(bell, 1000), g(bell, 110), g(bell, 6000)], cut: [g(cut, 110), g(cut, 6000)], notch: g(notch, 6000), out: g(out, 1000) };
  });
  expect(Math.abs(r.bell[0] - 12) < 0.3 && Math.abs(r.bell[1]) < 0.3 && Math.abs(r.bell[2]) < 0.3, 'cloche : ' + r.bell);
  expect(r.cut[0] < -60 && Math.abs(r.cut[1]) < 0.3, 'coupe-bas raide : ' + r.cut);
  expect(r.notch < -30, 'encoche : ' + r.notch);
  expect(Math.abs(r.out + 6) < 0.1, 'gain de sortie : ' + r.out);
});
test('PQ03', 'Mixage de pro', 'Courbe de l\'égaliseur à la souris : glisser une poignée règle fréquence et gain, molette = largeur, double-clic éteint ; Ctrl+Z revient', async () => {
  await addFx(1, 'peq');
  const b = await box('#fx canvas.peqc');
  const p0 = (await proj()).tracks[1].inserts[0].p;
  // Poignée de la bande 4 (600 Hz, 0 dB) : position calculée comme à l'écran.
  const x = f => b.x + Math.log(f / 20) / Math.log(1000) * b.width, y = d => b.y + (b.height / 2 - d / 18 * (b.height / 2 - 12) * b.height / 220);
  await drag(x(600), y(0), x(2400) - x(600), y(9) - y(0));
  let p = (await proj()).tracks[1].inserts[0].p;
  expect(p.f4 > 1800 && p.f4 < 3200 && p.g4 > 6 && p.g4 < 12, 'poignée : ' + JSON.stringify([p.f4, p.g4]));
  await page.mouse.move(x(p.f4), y(p.g4)); await page.mouse.wheel(0, -120); await sleep(400);
  p = (await proj()).tracks[1].inserts[0].p;
  expect(p.q4 > p0.q4, 'molette : la largeur doit changer : ' + p.q4);
  await page.mouse.dblclick(x(p.f4), y(p.g4)); await sleep(150);
  expect((await proj()).tracks[1].inserts[0].p.o4 === 0, 'double-clic : la bande doit s\'éteindre');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  p = (await proj()).tracks[1].inserts[0].p;
  expect(p.f4 === p0.f4 && p.g4 === 0 && p.o4 === 1, 'Annuler doit ramener la bande : ' + JSON.stringify([p.f4, p.g4, p.o4]));
});
test('PQ04', 'Mixage de pro', 'Courbe de l\'égaliseur au clavier : 1 à 8 choisit la bande, flèches = fréquence et gain, Page ↑ = largeur, Entrée allume ; onglets, type et curseurs suivent', async () => {
  await addFx(1, 'peq');
  await page.focus('#fx canvas.peqc'); await page.keyboard.press('6'); await sleep(100);
  expect(await page.$eval('#fx .peqtab[data-band="6"]', e => e.getAttribute('aria-selected')) === 'true', 'bande 6 choisie');
  expect(await page.evaluate(() => document.activeElement?.classList.contains('peqc')), 'le focus doit rester sur la courbe');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('PageUp'); await sleep(100);
  let p = (await proj()).tracks[1].inserts[0].p;
  expect(p.g6 === 2 && p.f6 > 4000 && p.q6 > 0.71, 'clavier : ' + JSON.stringify([p.g6, p.f6, p.q6]));
  await page.keyboard.press('8'); await page.keyboard.press('Enter'); await sleep(100);
  expect((await proj()).tracks[1].inserts[0].p.o8 === 1, 'Entrée doit allumer la bande 8');
  // Type de bande par la liste : la bande 8 devient un coupe-haut raide ; le curseur de gain disparaît pour une coupe.
  await page.selectOption('#fx [data-role=peqtype]', '7'); await sleep(100);
  p = (await proj()).tracks[1].inserts[0].p;
  const labels = await page.$$eval('#fx .peqband .lb', e => e.map(x => x.textContent));
  expect(p.t8 === 7 && !labels.includes('Gain') && labels.includes('Résonance'), 'type : ' + JSON.stringify([p.t8, labels]));
});
test('PQ05', 'Mixage de pro', 'Analyseur de l\'égaliseur : pendant la lecture, le spectre de sa sortie est lu et dessiné derrière la courbe', async () => {
  await addFx(1, 'peq'); await page.keyboard.press('Escape');
  await page.keyboard.press('Space'); await sleep(1500);
  const r = await S(async () => { const k = window.kh, t = k.S.project.tracks[1], an = k.engine.mix.insAnalyser(t.id, t.inserts[0].id); if (!an) return null; const d = new Float32Array(an.frequencyBinCount); let m = -Infinity; for (let n = 0; n < 5; n++) { an.getFloatFrequencyData(d); m = Math.max(m, ...d); await new Promise(ok => setTimeout(ok, 100)); } return m; });
  await S(() => window.kh.showRack(window.kh.S.project.tracks[1].id)); await sleep(400);
  const lit = await page.$eval('#fx canvas.peqc', cv => { const g = cv.getContext('2d').getImageData(0, cv.height - 30, cv.width, 20).data; let n = 0; for (let i = 0; i < g.length; i += 4) if (g[i + 3] > 0 && g[i + 2] > 100) n++; return n; });
  await page.keyboard.press('Escape'); await page.keyboard.press('Space');
  expect(r !== null && r > -80, 'analyseur muet : ' + r);
  expect(lit > 200, 'spectre non dessiné : ' + lit);
});
test('PQ06', 'Mixage de pro', 'Automation d\'une bande (gain de la bande 3) : la courbe pilote le son au rendu, et la courbe d\'égaliseur du mixeur inclut l\'égaliseur 8 bandes', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21, k = window.kh; v.tone('pq6', [[250, 0.1]]);
    const p = v.proj([{ buf: 'pq6', ins: [['peq', { f3: 250, q3: 1 }]] }]), t = p.tracks[0], id = t.inserts[0].id;
    t.auto = { [`ins:${id}:g3`]: [{ s: 0, v: 0 }, { s: 7.9, v: 0 }, { s: 8, v: 1 }, { s: 16, v: 1 }] };
    const b = await v.render(p);
    k.S.project.tracks[1].inserts = [Object.assign(k.newInsert('peq'), {})]; k.S.project.tracks[1].inserts[0].p.g3 = 9; k.S.project.tracks[1].inserts[0].p.f3 = 300; k.commit();
    await new Promise(ok => setTimeout(ok, 250));   // à l'écoute, les réglages glissent en 15 ms vers leur valeur
    const c = k.engine.mix.eqCurve(k.S.project.tracks[1].id, new Float32Array([300, 5000]));
    return { lo: v.at(b, 250, 0.2, 0.9), hi: v.at(b, 250, 1.2, 1.9), c: [...c] };
  });
  near(db(r.hi, r.lo), 36, 1, 'écart entre -18 dB et +18 dB');
  expect(r.c[0] > 8 && Math.abs(r.c[1]) < 1, 'courbe du mixeur : ' + r.c);
});

test('DY01', 'Mixage de pro', 'Limiteur placé où l\'on veut : +24 dB d\'entrée, plafond -12 dBFS jamais dépassé, son toujours présent', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21; v.tone('dy1', [[220, 0.5], [3100, 0.2]]);
    const a = await v.render(v.proj([{ buf: 'dy1' }])), b = await v.render(v.proj([{ buf: 'dy1', ins: [['limiter', { drive: 24, ceil: -12, rel: 50 }]] }]));
    let src = 0; for (const x of window.kh.buffers.get('dy1').getChannelData(0)) src = Math.max(src, Math.abs(x));
    return { pk: v.peak(b), rms: v.rms(b), after: v.peak(a) / src };
  });
  const ceil = Math.pow(10, -12 / 20) * r.after;   // gain fixe de la tranche après les effets (panoramique, volume), mesuré sans limiteur
  expect(r.pk <= ceil * 1.005, `crête ${r.pk.toFixed(4)} au-dessus du plafond ${ceil.toFixed(4)}`);
  expect(r.rms > ceil * 0.5, 'le limiteur ne doit pas étouffer le son : ' + r.rms);
});
test('DY02', 'Mixage de pro', 'Latence du limiteur compensée : une piste avec limiteur et une sans restent calées à l\'échantillon près, et l\'export commence à l\'heure', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21; v.click('dy2');
    const a = await v.render(v.proj([{ buf: 'dy2' }])), b = await v.render(v.proj([{ buf: 'dy2', ins: [['limiter', { ceil: 0 }]] }]));
    const both = await v.render(v.proj([{ buf: 'dy2', ins: [['limiter', { ceil: 0 }]] }, { buf: 'dy2', pan: 1 }]));
    return { a: v.onset(a), b: v.onset(b), l: v.onset(both), pdc: window.kh.lastRender.pdc };
  });
  expect(r.a === r.b && r.a === r.l && r.a > 4000, 'départs : ' + JSON.stringify(r));
  expect(r.pdc > 0.001 && r.pdc < 0.002, 'latence annoncée : ' + r.pdc);
});
test('DY03', 'Mixage de pro', 'Porte de bruit : le passage faible (-46 dB) est coupé, le passage fort passe intact', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21; v.tone('dy3', [[440, 0.5]], 2, [[440, 0.005]]);
    const a = await v.render(v.proj([{ buf: 'dy3' }])), b = await v.render(v.proj([{ buf: 'dy3', ins: [['gate', { thr: -30, rel: 20, hold: 10 }]] }]));
    return { loudA: v.rms(a, 0.2, 0.9), loudB: v.rms(b, 0.2, 0.9), softA: v.rms(a, 1.3, 1.9), softB: v.rms(b, 1.3, 1.9) };
  });
  near(db(r.loudB, r.loudA), 0, 0.2, 'passage fort');
  expect(db(r.softB, r.softA) < -60, 'passage faible : ' + db(r.softB, r.softA).toFixed(1) + ' dB');
});
test('DY10', 'Mixage de pro', 'V39 · Porte de bruit sur une mélodie détachée (piano électrique, notes espacées) : les queues sous le seuil deviennent du silence, les attaques passent', async () => {
  const r = await page.evaluate(async () => {
    const k = window.kh, mk = gate => window.qa.only(1, (p, t) => { p.bpm = 120; t.rev = 0; t.dly = 0; t.synth = k.makeSynth('epiano'); t.strip = 'chaine'; const c = t.clips[0]; c.len = 32; c.patLen = 32; c.notes = [0, 8, 16, 24].map(s => ({ p: 64, s, l: 1, v: 0.9 })); t.inserts = gate ? [Object.assign(k.newInsert('gate'), { p: { ...k.newInsert('gate').p, thr: -20, rel: 30, floor: -80 } })] : []; });
    const m = async p => { const b = await k.renderOffline(p, false), d = b.getChannelData(0), sr = b.sampleRate, end = Math.floor(sr * 4); let q = 0, pk = 0; for (let i = 0; i < end; i++) { if (Math.abs(d[i]) < 1e-4) q++; pk = Math.max(pk, Math.abs(d[i])); } return { quiet: q / end, pk }; };
    return { off: await m(mk(false)), on: await m(mk(true)) };
  });
  expect(r.on.quiet > r.off.quiet + 0.3, `part de silence : ${(r.off.quiet * 100).toFixed(1)} % → ${(r.on.quiet * 100).toFixed(1)} %`);
  expect(r.on.pk > r.off.pk * 0.8, 'les attaques doivent passer : ' + JSON.stringify(r));
});
test('DY04', 'Mixage de pro', 'Compresseur de bus (glue) : un son fort est réduit, le gain de compensation le remonte, dosage 0 % = son d\'origine', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21; v.tone('dy4', [[330, 0.5]]);
    const ref = await v.render(v.proj([{ buf: 'dy4' }]));
    const c = await v.render(v.proj([{ buf: 'dy4', ins: [['glue', { thr: -30, ratio: 10, att: 1 }]] }]));
    const mk = await v.render(v.proj([{ buf: 'dy4', ins: [['glue', { thr: -30, ratio: 10, att: 1, makeup: 10 }]] }]));
    const dry = await v.render(v.proj([{ buf: 'dy4', ins: [['glue', { thr: -30, ratio: 10, mix: 0 }]] }]));
    return { c: v.rms(c) / v.rms(ref), mk: v.rms(mk) / v.rms(c), dry: v.rms(dry) / v.rms(ref) };
  });
  expect(db(r.c, 1) < -6, 'réduction : ' + db(r.c, 1).toFixed(1));
  near(db(r.mk, 1), 10, 0.5, 'gain de compensation');
  near(db(r.dry, 1), 0, 0.05, 'dosage 0 %');
});
test('DY05', 'Mixage de pro', 'Compresseur multibande : réglé neutre il ne change pas le son ; comprimer les graves baisse 100 Hz sans toucher 5 kHz', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21; v.tone('dy5', [[100, 0.3], [1000, 0.1], [5000, 0.3]]);
    const ref = await v.render(v.proj([{ buf: 'dy5' }]));
    const n = await v.render(v.proj([{ buf: 'dy5', ins: [['mbcomp', { t1: 0, t2: 0, t3: 0, r1: 1, r2: 1, r3: 1 }]] }]));
    const lo = await v.render(v.proj([{ buf: 'dy5', ins: [['mbcomp', { t1: -45, r1: 20, t2: 0, t3: 0, r2: 1, r3: 1 }]] }]));
    const g = (b, f) => 20 * Math.log10(v.at(b, f) / v.at(ref, f));
    return { n: [g(n, 100), g(n, 1000), g(n, 5000)], lo: [g(lo, 100), g(lo, 5000)] };
  });
  expect(r.n.every(x => Math.abs(x) < 0.5), 'neutre : ' + r.n.map(x => x.toFixed(2)));
  expect(r.lo[0] < -6 && Math.abs(r.lo[1]) < 1, 'graves comprimés : ' + r.lo.map(x => x.toFixed(2)));
});
test('DY06', 'Mixage de pro', 'Utilitaire : gain +6 dB, inversion de phase d\'un canal, mono, balance tout à droite', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21; v.tone('dy6', [[500, 0.1]]);
    const ref = await v.render(v.proj([{ buf: 'dy6', pan: -0.5 }]));
    const g = await v.render(v.proj([{ buf: 'dy6', pan: -0.5, ins: [['util', { gain: 6 }]] }]));
    const ph = await v.render(v.proj([{ buf: 'dy6', ins: [['util', { phl: 1 }]] }]));
    const bal = await v.render(v.proj([{ buf: 'dy6', ins: [['util', { bal: 1 }]] }]));
    const sumLR = b => { const L = b.getChannelData(0), R = b.getChannelData(1); let e = 0; for (let i = 8820; i < 70000; i++) e += (L[i] + R[i]) ** 2; return Math.sqrt(e / 61180); };
    return { g: v.rms(g) / v.rms(ref), ph: sumLR(ph), phL: v.rms(ph, 0.2, 1.8, 0), bal: [v.rms(bal, 0.2, 1.8, 0), v.rms(bal, 0.2, 1.8, 1)] };
  });
  near(db(r.g, 1), 6, 0.05, 'gain');
  expect(r.ph < 1e-4 && r.phL > 0.03, 'phase inversée : la somme G + D doit s\'annuler : ' + r.ph);
  expect(r.bal[0] < 1e-5 && r.bal[1] > 0.03, 'balance : ' + r.bal);
});
test('DY07', 'Mixage de pro', 'Réductions de gain affichées pendant la lecture : limiteur et multibande (une valeur par bande)', async () => {
  await S(() => { const k = window.kh, t = k.S.project.tracks[0]; const l = k.newInsert('limiter'); l.p.drive = 18; l.p.ceil = -6; const m = k.newInsert('mbcomp'); Object.assign(m.p, { t1: -50, t2: -50, t3: -50, r1: 10, r2: 10, r3: 10 }); t.inserts = [l, m]; k.commit(); k.showRack(t.id); });
  await page.waitForSelector('#fx[open]'); await page.click('#fx h2'); await page.keyboard.press('Space');
  await S(() => window.kh.engine.play()); await sleep(2500);
  const txt = await page.$$eval('#fx [data-insgr]', e => e.map(x => x.textContent));
  await S(() => window.kh.engine.stop()); await page.keyboard.press('Escape');
  expect(txt.length === 2 && /-\d/.test(txt[0]) && (txt[1].match(/-\d/g) || []).length >= 2, 'réductions : ' + JSON.stringify(txt));
});
test('DY08', 'Mixage de pro', 'Porte et limiteur à l\'écoute : leurs processeurs se chargent tout seuls, sans erreur, et l\'export reste identique à l\'écoute (même graphe)', async () => {
  await S(() => { const k = window.kh, t = k.S.project.tracks[1]; t.inserts = [k.newInsert('gate'), k.newInsert('limiter')]; k.commit(); });
  await page.keyboard.press('Space'); await sleep(1200); await page.keyboard.press('Space');
  const ok = await S(() => window.kh.engine.mix.proReady);
  const st = await page.evaluate(() => window.qa.stats(window.kh.S.project));
  expect(ok, 'processeurs non chargés à l\'écoute');
  expect(st.bad === 0 && st.peak > 0.05, 'rendu : ' + JSON.stringify(st));
});

test('DY09', 'Mixage de pro', 'Limiteur sur le général : le plafond réglé (−12, −6, −0,3 dB) est exactement celui du fichier exporté, au bout d\'une chaîne (compresseur, limiteur, utilitaire), même avec deux pistes fortes (0.35.1)', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21, k = window.kh; v.tone('dy9', [[110, 0.9], [2300, 0.4]], 2);
    const pk = b => { let m = 0; for (const ch of [0, 1]) for (const x of b.getChannelData(ch)) m = Math.max(m, Math.abs(x)); return 20 * Math.log10(m); };
    const out = {};
    for (const ceil of [-12, -6, -0.3]) {
      const p = v.proj([{ buf: 'dy9' }, { buf: 'dy9', pan: 0.6 }]), m = k.master.masterStrip(p), l = k.newInsert('limiter');
      Object.assign(l.p, { ceil, drive: 6 }); m.inserts = [k.newInsert('glue'), l, k.newInsert('util')];
      out[ceil] = pk(await v.render(p));
    }
    return out;
  });
  for (const c of [-12, -6, -0.3]) expect(r[c] <= c + 0.01 && r[c] >= c - 0.5, `plafond ${c} dB : crête ${r[c].toFixed(2)} dB`);
});

test('GP01', 'Groupes', 'Ctrl+G groupe la piste sélectionnée : tête de groupe, piste décalée dessous, son identique ; Ctrl+Z dégroupe', async () => {
  await v21();
  // Réverbération et bruit sont tirés au hasard à chaque rendu : hasard à graine, comme pour les empreintes, pour comparer le son.
  const stats = () => page.evaluate(async () => { let a = 0x2545f491; const keep = Math.random; Math.random = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; try { return await window.qa.stats(window.kh.S.project); } finally { Math.random = keep; } });
  const before = await stats();
  near((await stats()).rms, before.rms, before.rms * 0.002, 'deux rendus identiques (à 0,2 % près : un son mis en cache au premier rendu décale un peu le hasard)');
  await page.click('#arr .head >> nth=1'); await page.keyboard.press('Control+g'); await sleep(200);
  const p = await proj(), g = p.buses.find(b => b.grp);
  expect(g && p.tracks[1].out === g.id && g.out === '', 'groupe créé : ' + JSON.stringify(p.buses.map(b => [b.name, b.grp, b.out])));
  expect(await page.$(`#arr .head.ghead[data-id="${g.id}"]`) && await page.$(`#arr .head.ingrp[data-id="${p.tracks[1].id}"]`), 'tête de groupe ou piste décalée absente');
  const order = await page.$$eval('#arr .heads .head', e => e.map(x => x.dataset.id));
  expect(order[1] === g.id && order[2] === p.tracks[1].id, 'le groupe doit être à la place de sa piste : ' + order);
  const after = await stats();
  near(after.rms, before.rms, before.rms * 0.02, 'grouper ne doit pas changer le son');
  await page.keyboard.press('Control+z'); await sleep(150);
  const q = await proj();
  expect(!q.buses.length && q.tracks[1].out === '' && !(await page.$('#arr .ghead')), 'Annuler doit dégrouper');
});
test('GP02', 'Groupes', 'Menu ⋯ : ranger une autre piste dans le groupe, imbriquer le groupe dans un nouveau groupe, sortir une piste du groupe', async () => {
  const ids = await S(() => { const k = window.kh, p = k.S.project; k.groups.groupTrack(p.tracks[0].id); return { g: p.buses[0].id, t2: p.tracks[2].id, t0: p.tracks[0].id }; });
  await clickIn(`#arr .head[data-id="${ids.t2}"] [data-act=groupto][data-group="${ids.g}"]`); await sleep(150);
  let p = await proj();
  expect(p.tracks[2].out === ids.g, 'la piste 3 doit être dans le groupe');
  await clickIn(`#arr .ghead[data-id="${ids.g}"] [data-act=group]`); await sleep(150);
  p = await proj();
  const outer = p.buses.find(b => b.id !== ids.g);
  expect(outer && outer.grp && p.buses.find(b => b.id === ids.g).out === outer.id, 'imbrication : ' + JSON.stringify(p.buses.map(b => [b.name, b.out])));
  const depth = await page.$eval(`#arr .head[data-id="${ids.t0}"]`, e => getComputedStyle(e).getPropertyValue('--d').trim());
  expect(depth === '2', 'profondeur affichée : ' + depth);
  await clickIn(`#arr .head[data-id="${ids.t2}"] [data-act=groupout]`); await sleep(150);
  p = await proj();
  expect(p.tracks[2].out === outer.id, 'sortir du groupe = remonter d\'un niveau : ' + p.tracks[2].out);
  // Boucle refusée : le groupe extérieur ne peut pas entrer dans le groupe intérieur.
  await page.evaluate(o => window.kh.groups.moveToGroup(o[0], o[1]), [outer.id, ids.g]); await sleep(100);
  expect((await page.textContent('#toast')).includes('Impossible') && (await proj()).buses.find(b => b.id === outer.id).out === '', 'la boucle doit être refusée');
});
test('GP03', 'Groupes', 'Replier un groupe cache ses pistes dans l\'arrangement et le mixeur (le son continue) ; déplier les remontre', async () => {
  const ids = await S(() => { const k = window.kh, p = k.S.project; const g = k.groups.groupTrack(p.tracks[1].id); p.tracks[2].out = g.id; k.commit(); return { g: g.id, a: p.tracks[1].id, b: p.tracks[2].id }; });
  await page.click(`#arr .ghead[data-id="${ids.g}"] [data-act=gfold]`); await sleep(150);
  expect(!(await page.$(`#arr .head[data-id="${ids.a}"]`)) && !(await page.$(`#arr .head[data-id="${ids.b}"]`)), 'pistes encore visibles');
  expect(await page.$eval(`#arr .ghead[data-id="${ids.g}"] [data-act=gfold]`, e => e.getAttribute('aria-expanded')) === 'false', 'aria-expanded');
  expect(await page.$(`#arr .glane[data-group="${ids.g}"] .gclip`), 'le résumé des clips doit rester visible');
  await tab('mixer'); await sleep(150);
  expect(!(await page.$(`.mixer .strip[data-id="${ids.a}"]`)) && await page.$(`.mixer .strip.grp[data-id="${ids.g}"]`), 'mixeur : tranche du groupe seule');
  const st = await page.evaluate(() => window.qa.stats(window.kh.S.project));
  expect(st.rms > 0.01, 'le son des pistes repliées doit continuer');
  await page.click(`.mixer .strip.grp[data-id="${ids.g}"] [data-act=gfold]`); await sleep(150);
  expect(await page.$(`.mixer .strip.ingrp[data-id="${ids.a}"]`) && await page.$(`#arr .head[data-id="${ids.b}"]`), 'déplier doit remontrer les pistes');
});
test('GP04', 'Groupes', 'La tranche du groupe traite ses pistes : volume, muet, solo du groupe (toutes ses pistes) et effets du groupe, au rendu', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21, k = window.kh; v.tone('gpa', [[1000, 0.1]]); v.tone('gpc', [[5000, 0.1]]);
    const mk = f => { const p = v.proj([{ buf: 'gpa' }, { buf: 'gpa' }, { buf: 'gpc' }]); const g = k.newBus(1); g.grp = true; g.vol = 1; g.id = 'gp'; p.buses = [g]; p.tracks[0].out = 'gp'; p.tracks[1].out = 'gp'; f(p, g); return p; };
    const lvl = async p => { const b = await v.render(p); return [v.at(b, 1000), v.at(b, 5000)]; };
    return {
      base: await lvl(mk(() => { })), half: await lvl(mk((p, g) => { g.vol = 0.5; })), mute: await lvl(mk((p, g) => { g.mute = true; })),
      solo: await lvl(mk((p, g) => { g.solo = true; })), fx: await lvl(mk((p, g) => { g.inserts = [k.newInsert('peq')]; Object.assign(g.inserts[0].p, { t3: 3, f3: 1000, g3: -12, q3: 2 }); })),
    };
  });
  near(db(r.half[0], r.base[0]), -6.02, 0.1, 'volume du groupe à 50 %');
  expect(r.mute[0] < r.base[0] * 1e-3 && Math.abs(db(r.mute[1], r.base[1])) < 0.1, 'muet du groupe : ' + JSON.stringify(r.mute));
  expect(r.solo[1] < r.base[1] * 1e-3 && Math.abs(db(r.solo[0], r.base[0])) < 0.1, 'solo du groupe : ' + JSON.stringify(r.solo));
  near(db(r.fx[0], r.base[0]), -12, 0.3, 'égaliseur sur la tranche du groupe');
});
test('GP05', 'Groupes', 'Groupes imbriqués au rendu : volumes multipliés, une piste en solo dans un groupe reste audible, latence d\'un limiteur dans le groupe compensée', async () => {
  await v21();
  const r = await S(async () => {
    const v = window.v21, k = window.kh; v.tone('gp5', [[700, 0.1]]); v.click('gp5c');
    const mk = (f, a = 'gp5', b = 'gp5') => { const p = v.proj([{ buf: a }, { buf: b }]); const o = k.newBus(1), i = k.newBus(2); o.grp = i.grp = true; o.id = 'out'; i.id = 'in'; o.vol = 0.5; i.vol = 0.5; i.out = 'out'; p.buses = [o, i]; p.tracks[0].out = 'in'; f(p, o, i); return p; };
    const ref = await v.render(v.proj([{ buf: 'gp5' }]));
    const nest = await v.render(mk(p => { p.tracks[1].mute = true; }));
    const solo = await v.render(mk(p => { p.tracks[0].solo = true; }));
    const lat = await v.render(mk((p, o, i) => { i.vol = 1; o.vol = 1; i.inserts = [k.newInsert('limiter')]; i.inserts[0].p.ceil = 0; p.tracks[1].pan = 1; }, 'gp5c', 'gp5c'));
    const L = lat.getChannelData(0), R = lat.getChannelData(1); let oL = -1, oR = -1; for (let n = 0; n < L.length; n++) { if (oL < 0 && Math.abs(L[n]) > 0.01) oL = n; if (oR < 0 && Math.abs(R[n]) > 0.01) oR = n; }
    return { nest: v.at(nest, 700) / v.at(ref, 700), solo: v.at(solo, 700) / v.at(ref, 700), oL, oR };
  });
  near(db(r.nest, 1), -12.04, 0.1, 'deux groupes à 50 %');
  near(db(r.solo, 1), -12.04, 0.1, 'piste en solo dans le groupe');
  expect(r.oL === r.oR && r.oL > 4000, 'calage avec le limiteur du groupe : ' + JSON.stringify(r));
});
test('GP06', 'Groupes', 'Dégrouper (mixeur) : les pistes reviennent là où sortait le groupe ; supprimer un bus ramène ses membres au même endroit', async () => {
  const ids = await S(() => { const k = window.kh, p = k.S.project; const inner = k.groups.groupTrack(p.tracks[0].id), outer = k.groups.groupTrack(inner.id); return { inner: inner.id, outer: outer.id, t0: p.tracks[0].id }; });
  await tab('mixer'); await sleep(100);
  await page.click(`.mixer .strip.grp[data-id="${ids.inner}"] [data-act=ungroup]`); await sleep(150);
  let p = await proj();
  expect(p.buses.length === 1 && p.tracks[0].out === ids.outer, 'dégrouper : ' + JSON.stringify([p.buses.length, p.tracks[0].out]));
  expect((await page.textContent('#toast')).includes('dégroupé'), 'message');
  await S(() => { const k = window.kh, p = k.S.project; const b = k.newBus(5); b.out = p.buses[0].id; p.buses.push(b); p.tracks[3].out = b.id; k.commit(); });
  await page.click('.mixer .strip.bus:not(.grp) [data-act=busdel]'); await sleep(150);
  p = await proj();
  expect(p.tracks[3].out === ids.outer, 'les pistes d\'un bus supprimé vont là où il sortait : ' + p.tracks[3].out);
});
test('GP07', 'Groupes', 'Groupes, imbrication, repli et couleurs gardés après rechargement de la page ; un bus peut sortir dans un groupe depuis le mixeur', async () => {
  const ids = await S(() => { const k = window.kh, p = k.S.project; const g = k.groups.groupTrack(p.tracks[0].id), o = k.groups.groupTrack(g.id); k.groups.toggleFold(g.id); k.groups.setColor(o.id, '#f87171'); const b = k.newBus(3); p.buses.push(b); k.commit(); return { g: g.id, o: o.id, b: b.id }; });
  await tab('mixer'); await sleep(100);
  await page.selectOption(`.mixer .strip[data-id="${ids.b}"] [data-role=out]`, ids.o); await sleep(700);
  await page.reload(); await page.waitForSelector('.clip'); await settle(page);
  const p = await proj(), g = p.buses.find(b => b.id === ids.g), o = p.buses.find(b => b.id === ids.o), b = p.buses.find(x => x.id === ids.b);
  expect(g?.grp && g.fold && g.out === ids.o && o?.color === '#f87171' && b?.out === ids.o && p.tracks[0].out === ids.g, 'après rechargement : ' + JSON.stringify(p.buses.map(x => [x.name, x.grp, x.fold, x.out, x.color])));
  expect(await page.$(`#arr .ghead.folded[data-id="${ids.g}"]`), 'le repli doit être gardé à l\'écran');
});
