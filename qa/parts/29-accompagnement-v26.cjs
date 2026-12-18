// Partie 30/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('AC01', 'Accompagnement (V26)', 'Grille d’accords écrite d’un trait, puis retouchée mesure par mesure ; erreur claire, annulable', async () => {
  await bandOpen();
  expect(await page.evaluate(() => document.activeElement && document.activeElement.dataset.role === 'band-prog'), 'le curseur est dans la saisie de la grille');
  near(await page.$$eval('#band .band-grid input', e => e.length), 4, 0, 'quatre mesures vides au départ');
  expect(await page.$$eval('#band [data-act=band-play]', b => b.every(x => x.disabled)), 'les musiciens attendent une grille');
  await page.fill('[data-role=band-prog]', 'C G Am F'); await page.keyboard.press('Enter');
  expect((await chordsOf()).join(' ') === '0:C 16:G 32:Am 48:F', 'grille : ' + await chordsOf());
  expect((await page.textContent('#band .band-status')).includes('4 accords'), 'message « grille écrite »');
  // Deux accords dans une mesure : chacun sa moitié.
  await page.fill('#band [data-bar="1"]', 'Dm7 G7'); await page.press('#band [data-bar="1"]', 'Enter');
  expect((await chordsOf()).join(' ') === '0:C 16:Dm7 24:G7 32:Am 48:F', 'mesure 2 en deux : ' + await chordsOf());
  expect(await page.evaluate(() => document.activeElement.dataset.bar === '2'), 'Entrée passe à la mesure suivante');
  // Accord illisible : signalé, rien ne change.
  const before = await chordsOf();
  await page.fill('#band [data-bar="2"]', 'Xq9'); await page.press('#band [data-bar="2"]', 'Tab');
  expect(await page.$eval('#band [data-bar="2"]', e => e.getAttribute('aria-invalid') === 'true'), 'case marquée en erreur');
  expect((await page.textContent('#band .band-status')).includes('Xq9'), 'message d’erreur');
  expect((await chordsOf()).join() === before.join(), 'la grille a changé malgré l’erreur');
  // Vider une case : l’accord précédent continue (affiché « % »).
  await page.fill('#band [data-bar="3"]', ''); await page.press('#band [data-bar="3"]', 'Tab');
  expect(await page.$eval('#band [data-bar="3"]', e => e.placeholder) === '%', 'case vide = même accord');
  await page.click('#band [data-act=band-bar]'); near(await page.$$eval('#band .band-grid input', e => e.length), 5, 0, '+ Mesure');
  await page.keyboard.press('Escape'); await page.waitForSelector('#band', { state: 'detached' });
  expect(await page.evaluate(() => document.activeElement && document.activeElement.id === 'bBand'), 'le focus revient au bouton');
  await page.keyboard.press('Control+z'); expect((await chordsOf()).length === 5, 'Annuler rend la mesure 4');
  await bandOpen(); await page.click('#band [data-act=band-clear]'); expect(!(await S(() => window.kh.S.project.chords)), 'grille effacée');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); expect((await chordsOf()).length === 5, 'Annuler rend la grille');
});
test('AC02', 'Accompagnement (V26)', 'Saisie en solfège, altérations, renversements et « % »', async () => {
  await bandOpen();
  await page.fill('[data-role=band-prog]', 'Do Rém7 % Sol7 Lam/Do Sib Fa#m'); await page.click('#band [data-act=band-write]');
  expect((await chordsOf()).join(' ') === '0:C 16:Dm7 48:G7 64:Am/C 80:Bb 96:F#m', 'solfège : ' + await chordsOf());
  expect(await page.$eval('#band [data-bar="2"]', e => e.value === '' && e.placeholder === '%'), 'mesure 3 reprend Ré m7');
  await page.fill('[data-role=band-prog]', '% C'); await page.click('#band [data-act=band-write]');
  expect(await page.$eval('[data-role=band-prog]', e => e.getAttribute('aria-invalid') === 'true') && (await chordsOf()).length === 6, '« % » sans accord avant refusé');
  await page.keyboard.press('Escape');
});
test('AC02b', 'Accompagnement (V26)', 'Grille : un accord par mot, qualité collée comme l\'appli l\'affiche (« Lam Fa Do Sol7 ») ; « La m » en deux mots est refusé avec la grille gardée (0.35.1)', async () => {
  await bandOpen();
  await page.fill('[data-role=band-prog]', 'Lam Fa Do Sol7'); await page.keyboard.press('Enter');
  expect((await chordsOf()).join(' ') === '0:Am 16:F 32:C 48:G7', 'Lam Fa Do Sol7 : ' + await chordsOf());
  await page.fill('[data-role=band-prog]', 'La m Fa Do Sol'); await page.click('#band [data-act=band-write]');
  expect(await page.$eval('[data-role=band-prog]', e => e.getAttribute('aria-invalid') === 'true') && (await chordsOf()).join(' ') === '0:Am 16:F 32:C 48:G7', 'refusé, grille gardée : ' + await chordsOf());
  await page.keyboard.press('Escape');
});
test('AC03', 'Accompagnement (V26)', 'Reconnaître la grille dans mes pistes (piste d’accords de la démo) ; rien à reconnaître dans un projet vide', async () => {
  await bandOpen(); await page.click('#band [data-act=band-detect]');
  const l = await chordsOf();
  expect(l.slice(0, 4).map(x => x.split(':')[1]).join(' ') === 'Am F C G', 'grille de la démo : ' + l.join(' '));
  expect(await page.$eval('#band [data-bar="0"]', e => e.value) === 'Am', 'la grille s’affiche');
  await page.keyboard.press('Escape');
  await page.evaluate(() => { const k = window.kh, p = k.S.project; p.tracks = p.tracks.filter(t => t.type !== 'synth'); delete p.chords; k.commit(); });
  await bandOpen(); await page.click('#band [data-act=band-detect]');
  expect(await page.$eval('#band .band-status', e => e.classList.contains('err') && e.textContent.length > 10) && !(await S(() => window.kh.S.project.chords)), 'message « aucun accord »');
  await page.keyboard.press('Escape');
});
test('AC04', 'Accompagnement (V26)', 'Batteur, bassiste et pianiste jouent la grille : trois pistes modifiables, rendu sonore propre, annulable', async () => {
  await page.evaluate(() => { const k = window.kh; k.v26.writeProgression('C G Am F C G F C'); k.commit(); });
  const n0 = await S(() => window.kh.S.project.tracks.length);
  await bandOpen(); await page.click('#band [data-act=band-all]');
  const r = await S(() => { const p = window.kh.S.project; return p.tracks.filter(t => t.band).map(t => ({ name: t.name, type: t.type, role: t.band.role, kit: t.kit, preset: t.synth && t.synth.preset, clips: t.clips.map(c => [c.start, c.len]), n: t.clips.reduce((a, c) => a + (c.notes ? c.notes.length : c.drums.flat().filter(Boolean).length), 0) })); });
  expect(r.length === 3 && (await S(() => window.kh.S.project.tracks.length)) === n0 + 3, 'trois pistes : ' + JSON.stringify(r));
  expect(r.map(x => x.name).join() === 'Batteur,Bassiste,Pianiste', 'noms : ' + r.map(x => x.name));
  expect(r[0].type === 'drums' && r[0].kit === 'acoustic' && r[1].preset === 'r_ebass' && r[2].preset === 'r_piano', 'sons : ' + JSON.stringify(r.map(x => [x.kit, x.preset])));
  expect(JSON.stringify(r[0].clips) === '[[0,64],[64,64]]' && JSON.stringify(r[1].clips) === '[[0,128]]', 'clips par phrase : ' + JSON.stringify(r.map(x => x.clips)));
  expect(r.every(x => x.n > 8), 'parties jouées : ' + r.map(x => x.n));
  expect((await page.$$eval('#band .band-card.on', e => e.length)) === 3 && (await page.textContent('#band [data-band=drums] [data-act=band-play]')).includes('Rejouer'), 'cartes « en jeu »');
  const st = await page.evaluate(async () => { const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)); p.tracks = p.tracks.filter(t => t.band); return window.qa.seeded(() => window.qa.stats(p)); });
  expect(st.bad === 0 && st.peak > 0.05 && st.peak < 1.2, 'rendu : ' + JSON.stringify(st));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z'); near(await S(() => window.kh.S.project.tracks.filter(t => t.band).length), 2, 0, 'Annuler retire le dernier musicien');
});
test('AC05', 'Accompagnement (V26)', 'Changer de style puis rejouer ; « Autre version » ; mes clips restent ; la partie s’ouvre dans l’éditeur', async () => {
  await page.evaluate(() => { const k = window.kh; k.v26.writeProgression('Am F C G'); k.commit(); });
  await bandOpen();
  await page.click('#band [data-band=keys] [data-act=band-play]');
  const k1 = await S(() => { const t = window.kh.v26.bandTrack('keys'); return { id: t.id, clips: t.band.clips, notes: JSON.stringify(t.clips[0].notes), sel: window.kh.S.selClip === t.band.clips[0] }; });
  expect(k1.sel, 'la partie du pianiste est sélectionnée');
  await page.selectOption('#band [data-band=keys] [data-role=band-style]', 'arp');
  await setRange('#band [data-band=keys] [data-role=band-complexity]', 90);
  await page.click('#band [data-band=keys] [data-act=band-play]');
  const k2 = await S(() => { const t = window.kh.v26.bandTrack('keys'); return { id: t.id, style: t.band.style, cx: t.band.complexity, clips: t.band.clips, notes: JSON.stringify(t.clips[0].notes), n: window.kh.S.project.tracks.filter(x => x.band).length }; });
  expect(k2.id === k1.id && k2.n === 1 && k2.style === 'arp' && Math.abs(k2.cx - 0.9) < 1e-6 && k2.notes !== k1.notes, 'rejoué en arpèges : ' + JSON.stringify({ ...k2, notes: k2.notes.length }));
  // Un clip ajouté à la main sur la piste du pianiste n’est pas touché.
  await page.evaluate(() => { const k = window.kh, t = k.v26.bandTrack('keys'); t.clips.push({ id: 'mine', name: 'à moi', start: 128, len: 16, offset: 0, patLen: 16, notes: [{ p: 72, s: 0, l: 4, v: 0.8 }] }); k.commit(); });
  const seed = await S(() => window.kh.v26.bandTrack('keys').band.seed);
  await page.click('#band [data-band=keys] [data-act=band-variant]');
  const k3 = await S(() => { const t = window.kh.v26.bandTrack('keys'); return { seed: t.band.seed, notes: JSON.stringify(t.clips.find(c => c.id === t.band.clips[0]).notes), mine: t.clips.some(c => c.id === 'mine'), style: t.band.style }; });
  expect(k3.seed !== seed && k3.style === 'arp' && k3.mine, 'autre version : ' + JSON.stringify({ ...k3, notes: 0 }));
  expect((await page.textContent('#band .band-status')).includes('autre version'), 'message « autre version »');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.pianoroll, .roll, [data-role=length]');
  expect(await S(() => window.kh.S.selTrack === window.kh.v26.bandTrack('keys').id), 'piste du pianiste ouverte dans l’éditeur');
});
test('AC06', 'Accompagnement (V26)', 'Piste d’accords dans l’arrangement : visible avec une grille, clic = modifier la mesure, clic droit = enlever', async () => {
  expect(!(await page.$('#arr .chordlane')), 'pas de piste d’accords sans grille');
  await page.evaluate(() => { const k = window.kh; k.v26.writeProgression('C G Am F'); k.commit(); });
  await page.waitForSelector('#arr .chordlane');
  const names = await page.$$eval('#arr .chordlane .chord', e => e.map(x => x.textContent)); expect(names.join() === 'C,G,Am,F', 'blocs : ' + names);
  const geo = await page.$$eval('#arr .chordlane .chord', e => e.map(x => [x.offsetLeft, x.offsetWidth]));
  const px = await S(() => window.kh.S.px); near(geo[1][0], 16 * px, 1, 'G à la mesure 2'); near(geo[1][1], 16 * px - 2, 1, 'G dure une mesure');
  await page.click('#arr .chordlane .chord >> nth=2'); await page.waitForSelector('#band[open]');
  expect(await page.evaluate(() => document.activeElement.dataset.bar === '2'), 'la case de la mesure 3 a le focus');
  await page.keyboard.press('Escape');
  await page.click('#arr .chordlane .chord >> nth=1', { button: 'right' });
  expect((await chordsOf()).join(' ') === '0:C 32:Am 48:F', 'G enlevé : ' + await chordsOf());
  expect((await page.$$eval('#arr .chordlane .chord', e => e.map(x => x.textContent))).join() === 'C,Am,F', 'C dure deux mesures');
  await page.click('#arr .chordhead [data-act=chord-edit]'); await page.waitForSelector('#band[open]'); await page.keyboard.press('Escape');
  // Lecture avec la piste d’accords et des musiciens : aucune erreur.
  await page.evaluate(() => { const k = window.kh; k.v26.playMusician('bass'); k.engine.play(); });
  await sleep(600); expect(await S(() => window.kh.engine.playing), 'lecture');
});
test('AC07', 'Accompagnement (V26)', 'La grille et les musiciens sont gardés au rechargement ; les réglages du musicien sont repris', async () => {
  await page.evaluate(() => { const k = window.kh; k.v26.writeProgression('Em C G D'); k.v26.playMusician('drums', { style: 'funk', intensity: 0.9 }); k.commit(); });
  await sleep(900); await page.reload(); await page.waitForSelector('.clip'); await settle(page); await closeWelcome(page);
  expect((await chordsOf()).join(' ') === '0:Em 16:C 32:G 48:D', 'grille perdue : ' + await chordsOf());
  await page.waitForSelector('#arr .chordlane .chord');
  await bandOpen();
  expect(await page.$eval('#band [data-band=drums] [data-role=band-style]', e => e.value) === 'funk', 'style du batteur repris');
  expect(await page.$eval('#band [data-band=drums] [data-role=band-intensity]', e => e.value) === '90', 'intensité reprise');
  await page.keyboard.press('Escape');
});
test('AC08', 'Accompagnement (V26)', 'Chaque style de chaque musicien sonne sur une grille riche (renversements, septièmes) : rendu non muet et sans valeur invalide', async () => {
  const bad = await page.evaluate(async () => {
    const k = window.kh, out = [], styles = { drums: ['pop', 'rock', 'funk', 'hiphop', 'house', 'ballad'], bass: ['root', 'pulse', 'octave', 'groove', 'walking'], keys: ['blocks', 'pop', 'comp', 'arp', 'ballad'] };
    for (const [role, list] of Object.entries(styles)) for (const style of list) {
      const p = k.demoProject(); p.tracks = []; p.chords = k.v26.parseProgression('C/E Fmaj7 Dm7 G7');
      k.v26.playBand(p, { role, style, intensity: 0.7, complexity: 0.7, seed: 3 }, role, 1);
      const st = await window.qa.seeded(() => window.qa.stats(p)); if (st.bad || st.peak < 0.02) out.push(role + '/' + style + ':' + st.peak.toFixed(3));
    }
    return out;
  });
  expect(!bad.length, 'parties muettes ou invalides : ' + bad);
});
test('V26L', 'Accompagnement (V26)', 'Trois langues et accès au doigt : fenêtre Accompagnement et piste d’accords', async () => {
  await page.evaluate(() => { const k = window.kh; k.v26.writeProgression('C G'); k.commit(); });
  for (const [l, title, lane] of [['en', 'Backing band', 'Chords'], ['es', 'Acompañamiento', 'Acordes'], ['fr', 'Accompagnement', 'Accords']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await bandOpen();
    expect((await page.textContent('#band h2')) === title, `titre (${l})`);
    expect(!/band\.|bandst\./.test(await page.innerText('#band')), `texte manquant (${l}) : ` + (await page.innerText('#band')).match(/band\S*/));
    const opts = await page.$$eval('#band select option', e => e.map(x => x.textContent)); expect(opts.every(x => x && !x.includes('.')), `styles (${l})`);
    await page.keyboard.press('Escape'); expect((await page.textContent('#arr .chordhead .clbl')) === lane, `piste d’accords (${l})`);
  }
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg);
    await pg.evaluate(() => { const k = window.kh; k.v26.writeProgression('C G Am F'); k.commit(); });
    const lane = await pg.$$eval('#arr .chordlane .chord, #arr .chordhead button', e => e.filter(b => b.getBoundingClientRect().height < 37.5).map(b => b.outerHTML.slice(0, 60)));
    expect(!lane.length, 'piste d’accords trop petite au doigt : ' + lane.slice(0, 2));
    await pg.evaluate(() => document.getElementById('bBand').click()); await pg.waitForSelector('#band[open]'); await pg.waitForTimeout(450);
    const tiny = await pg.$$eval('#band button, #band select, #band input[type=text]', e => e.filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.5).map(b => b.textContent.slice(0, 20) || b.outerHTML.slice(0, 50)));
    expect(!tiny.length, 'accompagnement : commandes trop petites : ' + tiny.slice(0, 3));
    const over = await pg.$eval('#band', d => d.scrollWidth > d.clientWidth + 1); expect(!over, 'la fenêtre déborde en largeur sur téléphone');
  } finally { await ctx2.close(); }
});


// ============ V27 — Voix et audio fin : effets de voix (VF), repères de warp (WP), enveloppe de clip (EV), notes de la voix (FN), consolidation (CO) ============
/** Outils de test V27 : sons fabriqués (attaques, voix chantée) et mesure de hauteur dans un rendu. */
async function v27() {
  await v21();
  await S(() => {
    const k = window.kh, sr = 44100;
    window.v27 = {
      /** Attaques (petits coups de bruit qui s'éteignent en 20 ms) aux instants donnés (s). */
      hits(id, times, sec = 2) {
        const b = new AudioBuffer({ length: Math.round(sr * sec), numberOfChannels: 1, sampleRate: sr }), d = b.getChannelData(0); let a = 7;
        const rnd = () => { a = (a * 16807) % 2147483647; return a / 2147483647 * 2 - 1; };
        for (const t of times) { const i0 = Math.round(t * sr); for (let i = 0; i < sr * 0.03 && i0 + i < d.length; i++) d[i0 + i] += 0.8 * rnd() * Math.exp(-i / (sr * 0.006)); }
        k.addBuffer(id, b); return id;
      },
      /** Voix chantée : notes [midi, durée s, écart en cents, profondeur du vibrato en demi-tons], son riche (4 harmoniques). */
      sung(id, notes) {
        const len = Math.round(sr * (notes.reduce((x, n) => x + n[1], 0) + 0.3)), b = new AudioBuffer({ length: len, numberOfChannels: 1, sampleRate: sr }), d = b.getChannelData(0);
        let i = Math.round(sr * 0.1), ph = 0;
        for (const [m, dur, cents = 0, vib = 0] of notes) {
          const n = Math.round(dur * sr);
          for (let j = 0; j < n; j++, i++) {
            const tt = j / sr, f = 440 * 2 ** ((m + cents / 100 + vib * Math.sin(2 * Math.PI * 5.5 * tt) - 69) / 12);
            ph += 2 * Math.PI * f / sr; const env = Math.min(1, j / (sr * 0.02), (n - j) / (sr * 0.02));
            d[i] = 0.35 * env * (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.3 * Math.sin(3 * ph) + 0.2 * Math.sin(4 * ph));
          }
        }
        k.addBuffer(id, b); return id;
      },
      /** Projet d'une piste audio avec ce son, clip sélectionné, ouvert dans l'éditeur. */
      open(buf, more = {}) {
        const p = window.v21.proj([{ buf }]); const c = p.tracks[0].clips[0];
        c.len = Math.ceil(k.buffers.get(buf).duration * 8) + 1; Object.assign(c, more);
        k.S.project = p; k.S.selTrack = p.tracks[0].id; k.S.selClip = c.id; k.S.tab = 'editor'; k.resetHistory(); k.commit();
        return c.id;
      },
      clip() { return k.S.project.tracks.flatMap(t => t.clips).find(c => c.id === k.S.selClip); },
      async render(p = k.S.project) { return k.renderOffline(JSON.parse(JSON.stringify(p)), false); },
      /** Hauteur (en demi-tons MIDI, décimale) mesurée dans le rendu autour de l'instant `t`. */
      midiAt(b, t) { const d = b.getChannelData(0), i0 = Math.round(t * b.sampleRate); const hz = k.detectPitch(d.slice(i0, i0 + 4096), b.sampleRate); return hz > 0 ? 69 + 12 * Math.log2(hz / 440) : NaN; },
      onsets(b, thr = 0.08, gap = 0.08) { const d = b.getChannelData(0), out = []; let q = gap * b.sampleRate; for (let i = 0; i < d.length; i++) { if (Math.abs(d[i]) > thr) { if (q >= gap * b.sampleRate) out.push(i / b.sampleRate); q = 0; } else q++; } return out; },
    };
  });
}
const fineTab = async k => { await page.click(`.finetabs [data-fine=${k}]`); await page.waitForSelector(k === 'sound' ? '.finetabs [data-fine=sound][aria-selected=true]' : `.fine[data-view=${k}]`); await sleep(60); };

test('VF01', 'Voix (V27)', 'Menu « Voix » : vocodeur, transformateur de voix et dé-esseur, avec leurs réglages, accord du vocodeur au choix', async () => {
  await addFx(1, 'vocoder');
  const list = await page.$$eval('#fx [data-role=voicefx] option', o => o.map(x => x.value));
  expect(list.join() === 'vocoder,voice,deess', 'menu Voix : ' + list);
  const studio = await page.$$eval('#fx [data-role=studiofx] option', o => o.map(x => x.value));
  expect(!studio.some(v => list.includes(v)), 'les effets de voix ne doivent pas être aussi dans « Couleurs et espaces »');
  const txt = await page.innerText('#fx'); expect(/Vocodeur/.test(txt) && /Note du porteur/.test(txt) && /Souffle/.test(txt), 'réglages du vocodeur : ' + txt.slice(0, 200));
  expect(/Do\s?3|C3|Do3/.test(txt), 'la note du porteur s’affiche en nom de note : ' + txt.match(/Note du porteur[^\n]*\n?[^\n]*/));
  await page.selectOption('#fx [data-role=studiochoice][data-k=chord]', '2');
  expect((await proj()).tracks[1].inserts.find(i => i.type === 'vocoder').p.chord === 2, 'accord mineur enregistré');
  await page.selectOption('#fx [data-role=fxadd]', 'voice'); await sleep(120); await page.selectOption('#fx [data-role=fxadd]', 'deess'); await sleep(120);
  const ins = (await proj()).tracks[1].inserts.map(i => i.type).join(); expect(ins.includes('vocoder,voice,deess'), 'chaîne : ' + ins);
  const t2 = await page.innerText('#fx'); expect(/Écouter les « s »/.test(t2) && /Robot/.test(t2) && /Réduction max/.test(t2), 'réglages voix et dé-esseur');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z');
  expect(!(await proj()).tracks[1].inserts.some(i => i.type === 'deess'), 'Annuler retire le dé-esseur');
});
test('VF02', 'Voix (V27)', 'Vocodeur : la voix fait parler l’accord du porteur (hauteur du porteur, silence quand la voix se tait)', async () => {
  await v27();
  const r = await S(async () => {
    const v = window.v21, w = window.v27; w.sung('vf2', [[57, 0.6], [62, 0.6]]);
    const b = await v.render(v.proj([{ buf: 'vf2', ins: [['vocoder', { note: 48, chord: 0, noise: 0, mix: 1 }]] }]));
    const c4 = v.at(b, 130.81, 0.2, 1.2), voiceF = v.at(b, 220, 0.2, 0.6), tail = v.rms(b, 1.5, 1.9), on = v.rms(b, 0.2, 1.2), d = b.getChannelData(0);
    let bad = 0; for (const x of d) if (!Number.isFinite(x)) bad++;
    const hi = await v.render(v.proj([{ buf: 'vf2', ins: [['vocoder', { note: 60, chord: 0, noise: 0, mix: 1 }]] }]));
    return { c4, voiceF, tail, on, bad, c5: v.at(hi, 261.63, 0.2, 1.2), c4hi: v.at(hi, 130.81, 0.2, 1.2) };
  });
  expect(!r.bad, 'valeurs invalides'); expect(r.on > 0.02, 'vocodeur muet : ' + r.on.toFixed(4));
  expect(r.tail < r.on * 0.1, `doit se taire avec la voix (${r.tail.toFixed(4)} / ${r.on.toFixed(4)})`);
  expect(r.c4 > r.voiceF * 1.5, `on doit entendre la note du porteur (Do 3) plutôt que la voix (${r.c4.toFixed(4)} / ${r.voiceF.toFixed(4)})`);
  expect(r.c5 > r.c4hi * 2, `changer la note du porteur change la hauteur (${r.c5.toFixed(4)} / ${r.c4hi.toFixed(4)})`);
});
test('VF03', 'Voix (V27)', 'Transformateur de voix : +12 demi-tons = une octave plus haut, même durée ; dosage à 0 = son d’origine ; robot audible', async () => {
  await v27();
  const r = await S(async () => {
    const v = window.v21, w = window.v27; w.sung('vf3', [[57, 1.4]]);
    const mk = pp => v.proj([{ buf: 'vf3', ins: [['voice', pp]] }]);
    const dry = await v.render(mk({ mix: 0 })), up = await v.render(mk({ pitch: 12 })), dn = await v.render(mk({ pitch: -5 })), rob = await v.render(mk({ robot: 1 }));
    return { dry: w.midiAt(dry, 0.7), up: w.midiAt(up, 0.7), dn: w.midiAt(dn, 0.7), len: [v.rms(up, 0.2, 1.4), v.rms(up, 1.6, 1.9)], dryL: v.rms(dry, 0.2, 1.4), robSide: v.at(rob, 220 + 60, 0.3, 1.3), drySide: v.at(dry, 220 + 60, 0.3, 1.3) };
  });
  near(r.dry, 57, 0.15, 'dosage 0 : hauteur d’origine'); near(r.up, 69, 0.3, '+12 demi-tons'); near(r.dn, 52, 0.3, '−5 demi-tons');
  expect(r.len[0] > r.dryL * 0.5 && r.len[1] < r.len[0] * 0.1, 'même durée, sans traîne : ' + r.len.map(x => x.toFixed(3)));
  expect(r.robSide > r.drySide * 4, `robot : bandes latérales de modulation absentes (${r.robSide.toFixed(4)} / ${r.drySide.toFixed(4)})`);
});
test('VF04', 'Voix (V27)', 'Dé-esseur : les « s » aigus baissent nettement, le corps de la voix ne bouge pas ; « Écouter » ne laisse que les aigus', async () => {
  await v27();
  const r = await S(async () => {
    const v = window.v21; v.tone('vf4', [[220, 0.3], [7000, 0.3]]);
    const base = await v.render(v.proj([{ buf: 'vf4' }])), ds = await v.render(v.proj([{ buf: 'vf4', ins: [['deess', { freq: 5000, thr: -40, range: 12 }]] }]));
    const ls = await v.render(v.proj([{ buf: 'vf4', ins: [['deess', { freq: 5000, thr: -40, range: 12, listen: 1 }]] }]));
    const lowOnly = (v.tone('vf4b', [[220, 0.3]]), await v.render(v.proj([{ buf: 'vf4b', ins: [['deess', { freq: 5000, thr: -40, range: 12 }]] }])));
    return { hi: [v.at(base, 7000), v.at(ds, 7000)], lo: [v.at(base, 220), v.at(ds, 220)], ls: [v.at(ls, 7000), v.at(ls, 220)], low: [v.at(lowOnly, 220)] };
  });
  const cut = db(r.hi[1], r.hi[0]); expect(cut < -5 && cut > -13, 'baisse des aigus : ' + cut.toFixed(1) + ' dB');
  near(db(r.lo[1], r.lo[0]), 0, 1, 'le grave ne doit pas bouger (dB)');
  near(db(r.low[0], r.lo[0]), 0, 1, 'voix sans « s » : rien ne change (dB)');
  expect(r.ls[0] > r.ls[1] * 5, `« Écouter » : on doit entendre les aigus seuls (${r.ls.map(x => x.toFixed(4))})`);
});
test('WM01', 'Warp (V27)', 'Onglets de l’éditeur audio au clavier ; algorithme d’étirement enregistré et annulable', async () => {
  await v27(); await S(() => { window.v27.hits('wp1', [0.5, 1, 1.5]); window.v27.open('wp1'); });
  await page.waitForSelector('.finetabs');
  expect((await page.$$eval('.finetabs [role=tab]', e => e.map(x => x.textContent))).join() === 'Son,Warp,Enveloppe,Notes de la voix', 'onglets');
  await page.focus('.finetabs [data-fine=sound]'); await page.keyboard.press('ArrowRight'); await page.waitForSelector('.fine[data-view=warp]');
  expect(await page.evaluate(() => document.activeElement.dataset.fine === 'warp' && document.activeElement.getAttribute('aria-selected') === 'true'), 'flèche droite : onglet Warp choisi et focalisé');
  await page.selectOption('[data-role=algo]', 'beats'); expect((await S(() => window.v27.clip().algo)) === 'beats', 'algorithme Rythmique');
  await page.selectOption('[data-role=algo]', 'complex'); expect((await S(() => window.v27.clip().algo)) === undefined, 'Complet = réglage par défaut');
  await page.keyboard.press('Control+z'); expect((await S(() => window.v27.clip().algo)) === 'beats', 'Annuler');
  const ticks = await S(() => window.kh.v27.voice.transients(window.kh.buffers.get('wp1')).map(x => +x.toFixed(2)));
  expect(ticks.join() === '0.5,1,1.5', 'attaques trouvées : ' + ticks);
});
test('WM02', 'Warp (V27)', '« Caler les attaques » : des coups joués en avance ou en retard tombent sur la grille au rendu', async () => {
  await v27(); await S(() => { window.v27.hits('wp2', [0.53, 1.04, 1.46, 1.71]); window.v27.open('wp2'); });
  await page.waitForSelector('.finetabs'); await fineTab('warp');
  const before = await S(async () => window.v27.onsets(await window.v27.render()));
  await page.click('[data-act=wmauto]');
  const c = await S(() => window.v27.clip()); expect(c.warp && c.srcBpm === 120 && c.marks.length === 4, 'repères : ' + JSON.stringify(c.marks));
  expect(c.marks.map(m => m.b).join() === '4,8,12,14', 'recalés sur les doubles-croches : ' + c.marks.map(m => m.b));
  near(await page.$$eval('.warpbox .wmark', e => e.length), 4, 0, 'repères affichés');
  expect(/4 repère/.test(await page.textContent('.fine .cstat')), 'compte affiché');
  const after = await S(async () => window.v27.onsets(await window.v27.render()));
  const want = [0.5, 1, 1.5, 1.75];
  expect(before.length === 4 && after.length === 4, 'attaques au rendu : ' + before + ' → ' + after);
  after.forEach((x, i) => near(x, want[i], 0.008, `attaque ${i + 1} sur la grille`));
  await page.keyboard.press('Control+z'); expect(!(await S(() => window.v27.clip().marks)), 'Annuler retire les repères');
});
test('WM03', 'Warp (V27)', 'Repères à la souris, au clavier et au double clic : glisser, flèches, Suppr ; le son suit', async () => {
  await v27(); await S(() => { window.v27.hits('wp3', [0.5, 1, 1.5]); window.v27.open('wp3'); });
  await page.waitForSelector('.finetabs'); await fineTab('warp');
  await page.click('[data-act=wmfree]');
  let c = await S(() => window.v27.clip()); expect(c.marks.map(m => m.b).join() === '4,8,12', 'repères sans déplacement : ' + c.marks.map(m => m.b));
  // Glisser le 2e repère d'une double-croche vers la droite.
  const bx = await box('.warpbox'), B = await S(() => window.kh.v27.warp.beatOfTime(window.v27.clip().marks, 120, window.kh.buffers.get('wp3').duration));
  const m = await box('.wmark[data-i="1"]'), x0 = m.x + m.width / 2, y0 = m.y + m.height / 2;
  await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x0 + bx.width / B * 0.6, y0, { steps: 4 }); await page.mouse.move(x0 + bx.width / B * 1, y0, { steps: 4 }); await page.mouse.up(); await sleep(100);
  c = await S(() => window.v27.clip()); near(c.marks[1].b, 9, 0, 'repère glissé d’une double-croche');
  const on = await S(async () => window.v27.onsets(await window.v27.render())); near(on[1], 1.125, 0.008, 'l’attaque suit le repère');
  // Clavier : flèche gauche ramène, Maj+flèche par quart.
  expect(await page.evaluate(() => document.activeElement.classList.contains('wmark')), 'le repère garde le focus');
  await page.keyboard.press('ArrowLeft'); near((await S(() => window.v27.clip())).marks[1].b, 8, 0, 'flèche gauche');
  await page.keyboard.press('Shift+ArrowRight'); near((await S(() => window.v27.clip())).marks[1].b, 8.25, 0, 'Maj+flèche');
  await page.keyboard.press('Delete'); expect((await S(() => window.v27.clip())).marks.length === 2, 'Suppr enlève le repère');
  // Double clic près d'une attaque : repère posé dessus.
  const bx2 = await box('.warpbox'); await page.mouse.dblclick(bx2.x + bx2.width * (8.2 / B), bx2.y + bx2.height / 2); await sleep(100);
  c = await S(() => window.v27.clip()); expect(c.marks.length === 3 && c.marks.some(mm => Math.abs(mm.t - 1) < 0.005), 'double clic : repère calé sur l’attaque : ' + JSON.stringify(c.marks));
  await page.click('[data-act=wmclear]'); expect(!(await S(() => window.v27.clip().marks)), 'Effacer');
  await page.keyboard.press('Control+z'); expect((await S(() => window.v27.clip().marks.length)) === 3, 'Annuler rend les repères');
});
test('WM04', 'Warp (V27)', 'Repères, algorithme, enveloppe et notes retouchées gardés à l’enregistrement et à la réouverture', async () => {
  await v27(); await S(() => { const w = window.v27; w.sung('wp4', [[60, 0.5, 30], [64, 0.5]]); w.open('wp4', { warp: true, srcBpm: 120, algo: 'tonal', marks: [{ t: 0.6, b: 5 }], env: [{ s: 0, v: 1 }, { s: 4, v: 0.2 }] }); window.kh.v27.voice.analyzeFlex(); window.kh.v27.voice.editFlexNote(0, { shift: 1 }); });
  await sleep(600);
  const saved = await S(async () => { const k = window.kh; await k.store.saveNow(); return JSON.parse(JSON.stringify(window.v27.clip())); });
  await openPage();
  const c = await S(() => window.kh.S.project.tracks.flatMap(t => t.clips).find(x => x.flex));
  expect(c && c.algo === 'tonal' && c.marks.length === 1 && c.marks[0].b === 5 && c.env.length === 2 && c.env[1].v === 0.2, 'réglages perdus : ' + JSON.stringify(c && { a: c.algo, m: c.marks, e: c.env }));
  expect(c.flex.notes.length === saved.flex.notes.length && c.flex.notes[0].shift === 1, 'notes de la voix perdues');
  expect(await S(() => { const c = window.kh.S.project.tracks.flatMap(t => t.clips).find(x => x.flex); return !!window.kh.buffers.get(c.flex.src) && !!window.kh.buffers.get(c.bufferId); }), 'son d’origine ou retouché absent');
});
test('EV01', 'Enveloppe de clip (V27)', 'Enveloppe de volume : clic pour poser, glisser, clavier ; le rendu suit la courbe', async () => {
  await v27(); await S(() => { window.v21.tone('ev1', [[440, 0.4]], 2); window.v27.open('ev1'); });
  await page.waitForSelector('.finetabs'); await fineTab('env');
  expect(/Volume constant/.test(await page.textContent('.fine .cstat')), 'pas d’enveloppe au départ');
  await page.click('[data-act=envfade]'); let c = await S(() => window.v27.clip()); expect(c.env.length === 6, 'creux au milieu');
  const w = await S(async () => { const v = window.v21, b = await window.v27.render(); return [v.rms(b, 0.05, 0.5), v.rms(b, 0.9, 1.1)]; });
  near(w[1] / w[0], 0.4, 0.06, 'le milieu à 40 %');
  await page.click('[data-act=envclear]'); expect(!(await S(() => window.v27.clip().env)), 'effacer');
  // Clic dans la zone : un point ; glisser vers le bas.
  const bx = await box('.envbox'); await page.mouse.move(bx.x + bx.width * 0.5, bx.y + bx.height * 0.2); await page.mouse.down(); await page.mouse.move(bx.x + bx.width * 0.5, bx.y + bx.height * 0.75, { steps: 5 }); await page.mouse.up(); await sleep(80);
  c = await S(() => window.v27.clip()); expect(c.env.length === 1 && Math.abs(c.env[0].v - 0.25) < 0.03, 'point glissé : ' + JSON.stringify(c.env));
  const l = await S(async () => { const v = window.v21, b = await window.v27.render(); return v.rms(b, 0.3, 1.5); });
  near(l / w[0], 0.25, 0.04, 'un seul point = volume constant à 25 %');
  await page.click('.envpt'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
  c = await S(() => window.v27.clip()); near(c.env[0].v, 0.35, 0.03, 'flèche haut : +5 % deux fois');
  await page.keyboard.press('Delete'); expect(!(await S(() => window.v27.clip().env)), 'Suppr retire le point');
  await page.focus('.envbox'); await page.keyboard.press('Enter'); c = await S(() => window.v27.clip()); expect(c.env.length === 1, 'Entrée pose un point au clavier');
  expect(await page.evaluate(() => document.activeElement.classList.contains('envpt')), 'le nouveau point a le focus');
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  expect((await S(() => window.v27.clip().env))?.length === 1, 'Annuler pas à pas');
});
test('EV02', 'Enveloppe de clip (V27)', 'L’enveloppe suit le clip déplacé et s’ajoute au gain et aux fondus', async () => {
  await v27(); await S(() => { window.v21.tone('ev2', [[440, 0.4]], 2); window.v27.open('ev2', { env: [{ s: 0, v: 0 }, { s: 16, v: 1 }] }); });
  const a = await S(async () => { const v = window.v21, b = await window.v27.render(); return [v.rms(b, 0.05, 0.25), v.rms(b, 1.7, 1.95)]; });
  expect(a[0] < a[1] * 0.3, 'montée de volume : ' + a.map(x => x.toFixed(3)));
  await S(() => { const c = window.v27.clip(); c.start = 16; c.gain = 0.5; window.kh.commit(); });
  const b = await S(async () => { const v = window.v21, b = await window.v27.render(); return [v.rms(b, 2.05, 2.25), v.rms(b, 3.7, 3.95)]; });
  near(b[0] / a[0], 0.5, 0.15, 'début du clip déplacé (×0,5 de gain)'); near(b[1] / a[1], 0.5, 0.06, 'fin du clip déplacé');
});
test('FN01', 'Notes de la voix (V27)', 'Trouver les notes d’une voix fausse, recaler la justesse, revenir au son enregistré', async () => {
  await v27(); await S(() => { window.v27.sung('fn1', [[60, 0.5, 35], [62, 0.5, -30], [64, 0.6, 25]]); window.v27.open('fn1'); });
  await page.waitForSelector('.finetabs'); await fineTab('voice');
  expect(/une note à la fois/.test(await page.innerText('.fine')), 'explication avant analyse');
  await page.click('[data-act=flexfind]'); await page.waitForSelector('.fxnote');
  const notes = await S(() => window.v27.clip().flex.notes.map(n => +n.p.toFixed(2)));
  expect(notes.length === 3, 'trois notes trouvées : ' + notes);
  [60.35, 61.7, 64.25].forEach((p, i) => near(notes[i], p, 0.12, `hauteur chantée de la note ${i + 1}`));
  expect((await page.$$eval('.fxnote', e => e.map(x => x.textContent))).join() === 'Do4,Ré4,Mi4', 'noms des notes : ' + await page.$$eval('.fxnote', e => e.map(x => x.textContent)));
  await page.click('[data-act=flexsnap]'); await page.waitForSelector('.fxnote.ed');
  const m = await S(async () => { const b = await window.v27.render(), w = window.v27; return [w.midiAt(b, 0.35), w.midiAt(b, 0.85), w.midiAt(b, 1.4)]; });
  [60, 62, 64].forEach((p, i) => near(m[i], p, 0.1, `note ${i + 1} recalée`));
  expect(/3 retouchée/.test(await page.textContent('.fine .cstat')), 'compte des retouches');
  await page.click('[data-act=flexreset]');
  const c = await S(() => window.v27.clip()); expect(c.bufferId === 'fn1' && !c.flex, 'son enregistré rétabli');
  await page.keyboard.press('Control+z'); expect((await S(() => window.v27.clip().bufferId)) !== 'fn1', 'Annuler rend les retouches');
});
