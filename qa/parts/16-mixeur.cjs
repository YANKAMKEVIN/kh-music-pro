// Partie 17/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('UX05a', 'Mixeur', 'Tranche en quatre sections (Égaliseur, Effets, Envois, Dynamique) ; le panoramique est au-dessus du fader et règle la piste', async () => {
  await S(() => { window.kh.S.project.buses = [window.kh.newBus(1)]; window.kh.commit(); }); await tab('mixer');
  expect(await sects(0) === 'eq:o,fx:o,send:o,dyn:o', 'sections d’une piste : ' + await sects(0));
  expect(await sects(5) === 'eq:o,fx:o,dyn:o', 'sections d’un bus (pas d’envois) : ' + await sects(5));
  const names = await page.$$eval('.mixer > .strip >> nth=0 >> details.msec > summary .sect', l => l.map(e => e.textContent).join()); expect(names === 'Égaliseur,Effets,Envois,Dynamique', 'titres : ' + names);
  const where = await page.$eval('.mixer > .strip >> nth=1 >> .sl.panc', e => ({ inF: !!e.closest('.fcol'), inS: !!e.closest('.scol'), above: e.getBoundingClientRect().bottom <= e.closest('.fcol').querySelector('.vert').getBoundingClientRect().top + 1, n: e.closest('.strip').querySelectorAll('.sl').length - e.closest('.strip').querySelectorAll('.scol .sl').length }));
  expect(where.inF && !where.inS && where.above && where.n === 1, 'place du panoramique : ' + JSON.stringify(where));
  await setSlider('.mixer > .strip >> nth=1', 'Pan', -0.5); near((await proj()).tracks[1].pan, -0.5, 0, 'panoramique');
  expect(await page.$eval('.mixer > .strip >> nth=1 >> .sl.panc input', e => e.getAttribute('aria-valuetext')) === 'G 50', 'valeur annoncée du panoramique');
  const w = await S(() => window.qa.wins(window.qa.only(1, (p, t) => { t.pan = -1; t.rev = 0; }), [[0.1, 1.5]])); expect(w[0].l > w[0].r * 5, 'le panoramique n’agit pas sur le son');
  // Tout tient dans la tranche : rien ne déborde sur le fader.
  const fit = await page.$eval('.mixer > .strip >> nth=1', e => e.scrollWidth <= e.clientWidth + 1); expect(fit, 'la tranche déborde en largeur');
});
test('UX05b', 'Mixeur', 'Replier une section la replie sur toutes les tranches ; l’état est gardé après un redessin et dans l’appareil ; les réglages repliés marchent toujours', async () => {
  await tab('mixer'); const h0 = await page.$eval('.mixer > .strip >> nth=0 >> .scol', e => e.scrollHeight);
  await page.click('.mixer > .strip >> nth=0 >> details[data-sect=fx] > summary');
  // Le navigateur signale le repli (évènement « toggle ») juste après le clic, pas pendant : les autres tranches suivent un instant plus tard.
  await until(async () => await sects(3) === 'eq:o,fx:f,send:o,dyn:o', 'repli non suivi', 2000).catch(() => { });   // l'échec détaillé vient de la ligne suivante
  expect(await sects(0) === 'eq:o,fx:f,send:o,dyn:o' && await sects(3) === 'eq:o,fx:f,send:o,dyn:o', `repli : ${await sects(0)} / ${await sects(3)}`);
  expect(!(await page.isVisible('.mixer > .strip >> nth=0 >> [data-act=rack]')), 'les effets repliés restent visibles');
  expect(await page.$eval('.mixer > .strip >> nth=0 >> .scol', e => e.scrollHeight) < h0 - 100, 'la tranche ne raccourcit pas');
  await S(() => { window.kh.S.project.tracks[0].vol = 0.7; window.kh.commit(); }); expect(await sects(2) === 'eq:o,fx:f,send:o,dyn:o', 'état perdu après un redessin');
  expect(await S(() => JSON.parse(localStorage.getItem('kh-mix-sect')).fx === false), 'état non gardé dans l’appareil');
  await setSlider('.mixer > .strip >> nth=0', 'Saturation', 0.4); near((await proj()).tracks[0].drive, 0.4, 0, 'réglage dans une section repliée');
  // Au clavier : Entrée sur le titre déplie.
  await page.focus('.mixer > .strip >> nth=1 >> details[data-sect=fx] > summary'); await page.keyboard.press('Enter'); await sleep(80);
  expect(await sects(0, true) === 'eq:o,fx:o*,send:o,dyn:o', 'dépli au clavier : ' + await sects(0, true));
});
test('UX05c', 'Mixeur', 'Un point signale les sections qui contiennent un réglage actif, même repliées ; titres traduits', async () => {
  const a = await S(() => { const k = window.kh, f = k.stripActive, t = k.newBus(1); const r = [f(t)]; t.eqMid = -3; r.push(f(t)); t.eqMid = 0; t.rev = 0.2; r.push(f(t)); t.rev = 0; t.inserts = [k.newInsert('delay')]; r.push(f(t)); t.inserts = []; t.sends = [{ id: 'x', bus: 'b', amt: 1, pre: false }]; r.push(f(t)); t.sends = []; t.comp = true; r.push(f(t)); t.comp = false; t.duck = 0.3; r.push(f(t)); return r.map(x => Object.keys(x).filter(k => x[k]).join('+')).join(); });
  expect(a === ',eq,fx,fx,send,dyn,dyn', 'sections actives : ' + a);
  await S(() => { const k = window.kh, [d, b] = k.S.project.tracks; d.eqLow = 4; d.rev = 0; d.dly = 0; d.drive = 0; d.filter = 0; d.chorus = 0; d.trem = 0; d.crush = 0; d.inserts = []; d.sends = undefined; d.comp = true; d.duck = 0; b.eqLow = b.eqMid = b.eqHigh = 0; k.commit(); }); await tab('mixer');
  expect(await sects(0, true) === 'eq:o*,fx:o,send:o,dyn:o*', 'points de la tranche : ' + await sects(0, true));
  await page.click('.mixer > .strip >> nth=0 >> details[data-sect=eq] > summary');
  expect(await page.isVisible('.mixer > .strip >> nth=0 >> details[data-sect=eq] .sdot') && !(await page.$('.mixer > .strip >> nth=1 >> details[data-sect=eq] .sdot')), 'point de la section repliée');
  expect((await page.getAttribute('.mixer > .strip >> nth=0 >> details[data-sect=eq] .sdot', 'aria-label')).includes('actif'), 'nom du point pour les lecteurs d’écran');
  for (const [l, w] of [['en', 'Equalizer,Effects,Sends,Dynamics'], ['es', 'Ecualizador,Efectos,Envíos,Dinámica']]) { await page.evaluate(l => window.kh.setLang(l), l); const n = await page.$$eval('.mixer > .strip >> nth=0 >> details.msec > summary .sect', x => x.map(e => e.textContent).join()); expect(n === w, `titres en ${l} : ${n}`); }
});

const slIn = (n, label) => `.mixer > .strip >> nth=${n} >> .sl:has(.lb:text-is("${label}")) >> input`;
test('UX06a', 'Mixeur', 'Double-clic sur un curseur : retour à sa valeur d’origine, annulable ; un repère la marque ; le fader revient à 80 %', async () => {
  await tab('mixer'); await setSlider('.mixer > .strip >> nth=1', 'Saturation', 0.7);
  const drive = slIn(1, 'Saturation'); expect(await page.$eval(drive, e => e.classList.contains('hasdef') && e.dataset.def === '0' && e.style.getPropertyValue('--def') === '0.0000'), 'repère de la valeur d’origine (saturation)');
  expect(await page.$eval(slIn(1, 'Aigus'), e => e.style.getPropertyValue('--def')) === '0.5000' && await page.$eval(slIn(1, 'Fréq. méd.'), e => e.dataset.def) === '1000', 'repère de l’égaliseur');
  await page.dblclick(drive); near((await proj()).tracks[1].drive, 0, 0, 'saturation après double-clic');
  expect(await page.$eval('.mixer > .strip >> nth=1 >> .sl:has(.lb:text-is("Saturation")) >> .val', e => e.textContent) === '0 %', 'valeur affichée');
  await page.keyboard.press('Control+z'); expect((await proj()).tracks[1].drive > 0, 'le retour à l’origine doit être annulable');
  await S(() => { window.kh.S.project.tracks[1].vol = 0.3; window.kh.S.project.master = 0.4; window.kh.commit(); });
  await page.dblclick('.mixer > .strip >> nth=1 >> input.vert'); near((await proj()).tracks[1].vol, 0.8, 0, 'fader après double-clic');
  await page.dblclick('.strip.master input.vert'); near((await proj()).master, 0.9, 0, 'fader général après double-clic');
  expect((await page.getAttribute(drive, 'title')).includes('Double-clic'), 'bulle d’aide du curseur');
  await page.evaluate(() => window.kh.setLang('en')); expect((await page.getAttribute(slIn(1, 'Drive'), 'title')).includes('Double-click'), 'bulle non traduite');
});
test('UX06b', 'Mixeur', 'Suppr sur un curseur le remet à l’origine sans supprimer le clip sélectionné ; Maj + glissé règle finement', async () => {
  await tab('mixer'); await setSlider('.mixer > .strip >> nth=0', 'Graves', 9); const low = slIn(0, 'Graves');
  await page.focus(low); await page.keyboard.press('Delete');
  let p = await proj(); near(p.tracks[0].eqLow, 0, 0, 'Suppr sur le curseur'); near(p.tracks[0].clips.length, 2, 0, 'Suppr a supprimé le clip sélectionné');
  // Maj + glissé : un cinquième de la course normale.
  const b = await box(low), y = b.y + b.height / 2;
  await page.keyboard.down('Shift'); await drag(b.x + b.width / 2, y, 40, 0); await page.keyboard.up('Shift');
  const fine = (await proj()).tracks[0].eqLow, want = Math.round(40 / b.width * 30 * 0.2 / 0.5) * 0.5;
  near(fine, want, 0.5, 'réglage fin'); expect(fine > 0 && fine < 40 / b.width * 30 * 0.6, `Maj + glissé pas plus fin que le glissé (${fine} dB pour 40 px sur ${Math.round(b.width)})`);
  await page.keyboard.press('Control+z'); near((await proj()).tracks[0].eqLow, 0, 0, 'le réglage fin doit être annulable d’un coup');
  // Sans Maj, le curseur se comporte comme avant.
  await drag(b.x + b.width / 2, y, 40, 0); expect((await proj()).tracks[0].eqLow > fine * 2, 'glissé normal');
});
test('UX06c', 'Interface', 'Retour à l’origine dans l’arrangement, le Live et les effets ; les curseurs sans valeur neutre ne changent pas', async () => {
  await S(() => { window.kh.S.project.tracks[2].vol = 0.2; window.kh.commit(); });
  await page.dblclick('.head >> nth=2 >> .tvol'); near((await proj()).tracks[2].vol, 0.8, 0, 'volume de la tête de piste');
  await page.click(await clipSel(1, 0)); await S(() => { window.kh.S.synthOpen = true; window.kh.emit(); });
  expect(await page.$$eval('.synth .sl input', l => l.length > 3 && l.every(e => !e.classList.contains('hasdef'))), 'les réglages du son n’ont pas de valeur neutre : pas de repère');
  await tab('live'); await S(() => { window.kh.S.project.filter = 0.6; window.kh.commit(); }); await page.dblclick('.perf .sl.wide input'); near((await proj()).filter, 0, 0, 'filtre du Live');
  await S(() => { const k = window.kh, tr = k.S.project.tracks[1]; tr.inserts = [k.newInsert('delay')]; tr.inserts[0].p.fb = 0.8; k.commit(); k.showRack(tr.id); });
  await page.dblclick('#fx .fxbody .sl >> nth=1 >> input'); near((await proj()).tracks[1].inserts[0].p.fb, 0.35, 0, 'réinjection de l’écho (valeur d’origine de l’effet)');
});

test('UX07a', 'Interface', 'Supprimer une piste : plus de question, la piste part et le message propose Annuler', async () => {
  const native = []; const onDlg = d => native.push(d.type()); page.on('dialog', onDlg);
  try {
    await headAct(1, '.del'); let p = await proj(); expect(p.tracks.length === 4 && !p.tracks.some(t => t.name === 'Basse'), 'piste encore présente');
    expect(native.length === 0 && !(await page.$('dialog.ask[open]')), 'une question a été posée');
    expect(/Piste « Basse » supprimée/.test(await page.textContent('#toast')) && await page.isVisible('#toast [data-act=toastact]'), 'message sans bouton Annuler : ' + await page.textContent('#toast'));
    await page.click('#toast [data-act=toastact]'); p = await proj(); expect(p.tracks.length === 5 && p.tracks[1].name === 'Basse' && p.tracks[1].clips.length === 1, 'la piste ne revient pas avec ses clips');
    // Si le morceau a changé depuis, le bouton ne défait pas autre chose à la place.
    await headAct(1, '.del'); await S(() => { window.kh.S.project.bpm = 99; window.kh.commit(); }); await page.click('#toast [data-act=toastact]');
    p = await proj(); expect(p.bpm === 99 && p.tracks.length === 4, 'le bouton Annuler a défait un autre changement'); expect((await page.textContent('#toast')).includes('Ctrl+Z'), 'message d’explication absent');
  } finally { page.off('dialog', onDlg); }
});
test('UX07b', 'Interface', 'Fenêtres maison : la valeur est sélectionnée, Entrée valide, Échap annule ; renommer le projet et un repère ; trois langues', async () => {
  await S(() => { document.getElementById('bRename').click(); }); await page.waitForSelector('dialog.ask[open]');
  const st = await page.evaluate(() => { const i = document.querySelector('dialog.ask input'); return { v: i.value, sel: i.selectionEnd - i.selectionStart, focus: document.activeElement === i, modal: document.querySelector('dialog.ask').matches(':modal'), lbl: i.getAttribute('aria-label') }; });
  expect(st.v === 'Démo' && st.sel === 4 && st.focus && st.modal && st.lbl === 'Nom du projet', 'fenêtre de question : ' + JSON.stringify(st));
  await page.keyboard.type('Mon titre'); await page.keyboard.press('Enter'); await sleep(100);
  expect((await proj()).name === 'Mon titre' && !(await page.$('dialog.ask')), 'Entrée ne valide pas');
  await S(() => { document.getElementById('bRename').click(); }); await page.waitForSelector('dialog.ask[open]'); await page.keyboard.type('Autre'); await page.keyboard.press('Escape'); await sleep(100);
  expect((await proj()).name === 'Mon titre' && !(await page.$('dialog.ask')), 'Échap ne doit rien changer');
  // Tant que la fenêtre est ouverte, les raccourcis ne jouent pas derrière elle.
  await S(() => { document.getElementById('bRename').click(); }); await page.waitForSelector('dialog.ask[open]'); await page.keyboard.type('a s d'); expect(!(await S(() => window.kh.engine.playing)), 'Espace a lancé la lecture derrière la fenêtre'); await refuse();
  for (const [l, ok, no] of [['en', 'OK', 'Cancel'], ['es', 'Aceptar', 'Cancelar'], ['fr', 'Valider', 'Annuler']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await S(() => { document.getElementById('bRename').click(); }); await page.waitForSelector('dialog.ask[open]');
    expect(await page.textContent('dialog.ask [data-act=ok]') === ok && await page.textContent('dialog.ask [data-act=cancel]') === no, 'boutons non traduits en ' + l); await refuse();
  }
});

const fillOf = sel => page.$eval(sel, e => parseFloat(e.style.transform.replace('scaleY(', '')) || 0);
test('UX08a', 'Arrangement', 'Chaque tête de piste montre le niveau de sa piste pendant la lecture, comme le vumètre du mixeur', async () => {
  expect(await page.$$eval('.head .meter.hmeter .mfill', l => l.length) === 5, 'un vumètre par tête de piste');
  expect(await fillOf('.head >> nth=0 >> .mfill') === 0, 'niveau non nul à l’arrêt');
  await S(() => { const p = window.kh.S.project; p.tracks[4].mute = true; window.kh.commit(); }); await page.keyboard.press('Space');
  let top = 0, muted = 0; for (let i = 0; i < 25; i++) { top = Math.max(top, await fillOf('.head >> nth=0 >> .mfill')); muted = Math.max(muted, await fillOf('.head >> nth=4 >> .mfill')); await sleep(40); }
  expect(top > 0.3, `le niveau de la batterie ne bouge pas dans sa tête (${top})`); expect(muted < 0.05, `une piste muette montre du niveau (${muted})`);
  // Le trait de crête est au-dessus (ou au niveau) de la barre.
  const pk = await page.$eval('.head >> nth=0 >> .meter', e => ({ on: e.querySelector('.mpeak').style.opacity === '1', b: parseFloat(e.querySelector('.mpeak').style.bottom.replace('calc(', '')) }));
  expect(pk.on && pk.b > 20, 'crête retenue non affichée : ' + JSON.stringify(pk));
  await tab('mixer'); let both = 0; for (let i = 0; i < 20 && both < 0.2; i++) { const [a, b] = [await fillOf('.head >> nth=0 >> .mfill'), await fillOf('.mixer > .strip >> nth=0 >> .mfill')]; if (Math.abs(a - b) < 0.2) both = Math.max(both, Math.min(a, b)); await sleep(50); }
  expect(both > 0.2, 'la tête de piste et le mixeur ne montrent pas le même niveau');
  await page.keyboard.press('Space');
});
test('UX08b', 'Mixeur', 'Crête retenue une seconde ; le témoin de saturation reste allumé jusqu’au clic, dans la tête de piste comme dans le mixeur', async () => {
  const r = await S(() => { const f = window.kh.meters.peakHold; const a = f(undefined, 0.5, 0), b = f(a, 0.3, 400), c = f(b, 0.7, 500), d = f(c, 0.2, 1400), e = f(d, 0.2, 1600); return [a.v, b.v, c.v, d.v, e.v, e.t].join(); });
  expect(r === '0.5,0.5,0.7,0.7,0.2,1600', 'crête retenue : ' + r);
  near(await S(() => window.kh.meters.CLIP_AT), 54 / 57, 0.001, 'seuil du témoin (0 dB)');
  await S(() => { const k = window.kh, p = k.S.project; Object.assign(p.tracks[0], { vol: 1.25, eqLow: 15, eqMid: 15, eqHigh: 15, comp: false, mute: false }); p.tracks.slice(1).forEach(t => { t.vol = 0.2; }); k.commit(); });
  expect(!(await page.$('.head .meter.clip')), 'témoin allumé avant toute lecture');
  await page.keyboard.press('Space'); await until(() => page.$('.head >> nth=0 >> .meter.clip'), 'la piste trop forte n’allume pas son témoin', 6000);
  await S(() => window.kh.engine.stop()); await sleep(1500);
  expect(await page.isVisible('.head >> nth=0 >> .mclip') && !(await page.$('.head >> nth=1 >> .meter.clip')), 'le témoin doit rester allumé après l’arrêt, et seulement sur la piste qui sature');
  expect((await page.getAttribute('.head >> nth=0 >> .mclip', 'aria-label')).includes('Batterie'), 'nom du témoin pour les lecteurs d’écran');
  await tab('mixer'); expect(await page.isVisible('.mixer > .strip >> nth=0 >> .mclip'), 'le mixeur ne montre pas le témoin');
  await page.click('.mixer > .strip >> nth=0 >> .meter'); expect(!(await page.isVisible('.mixer > .strip >> nth=0 >> .mclip')), 'un clic n’éteint pas le témoin');
  await S(() => window.kh.emit()); expect(!(await page.$('.meter.clip')), 'le témoin revient après un redessin');
});

const liveCell = (ti, ci) => page.evaluate(([a, b]) => { const t = window.kh.S.project.tracks[a], c = t.slots[b]; return `.lcell[data-clip="${c.id}"]`; }, [ti, ci]);
test('UX09a', 'Live', 'La case qui joue se remplit au fil de sa boucle, puis repart de zéro', async () => {
  const r = await S(() => { const f = window.kh.loopPart, g = window.kh.beatsToLaunch; return [f(0, 0, 16), f(4, 0, 16), f(20, 0, 16), f(40, 32, 16), f(3, 0, 0), g(0, 16), g(1, 16), g(12, 16), g(15.5, 16), g(2, 4), g(7, 1)].join(); });
  expect(r === '0,0.25,0.25,0.5,0,4,4,1,1,1,0', 'calculs du Live : ' + r);
  await S(() => { const p = window.kh.S.project; p.bpm = 240; p.tracks[0].clips[0].len = 16; window.kh.commit(); }); await tab('live');
  const sel = await liveCell(0, 0); await page.click(sel); await until(() => page.$(sel + '.playing'), 'la case ne passe pas en lecture');
  const seen = []; for (let i = 0; i < 40; i++) { seen.push(+(await page.$eval(sel, e => e.style.getPropertyValue('--p'))) || 0); await sleep(40); }
  const max = Math.max(...seen), drops = seen.filter((v, i) => i && v < seen[i - 1] - 0.3).length;
  expect(max > 0.6 && seen.every(v => v >= 0 && v <= 1), 'avancement de la boucle : ' + seen.map(v => v.toFixed(2)).join(' ')); expect(drops >= 1, 'la boucle d’une mesure doit repartir de zéro : ' + seen.map(v => v.toFixed(2)).join(' '));
  await S(() => window.kh.engine.stop()); await sleep(150); expect(await page.$eval(sel, e => e.style.getPropertyValue('--p')) === '', 'avancement encore affiché à l’arrêt');
});
test('UX09b', 'Live', 'La case en attente compte les temps avant son départ (3 · 2 · 1), puis joue', async () => {
  await S(() => { const p = window.kh.S.project; p.bpm = 80; p.liveQ = 0; window.kh.commit(); }); await tab('live');
  const a = await liveCell(0, 0), b = await liveCell(0, 1); await page.click(a); await until(() => page.$(a + '.playing'), 'premier clip non lancé');
  await until(() => S(() => window.kh.engine.currentStep() % 16 > 0.5 && window.kh.engine.currentStep() % 16 < 4), 'attente du début d’une mesure', 8000);
  await page.click(b); const seen = [];
  for (let i = 0; i < 120; i++) { const st = await page.$eval(b, e => ({ q: e.classList.contains('queued'), p: e.classList.contains('playing'), n: e.querySelector('.lcount').textContent })); if (st.q && st.n && seen[seen.length - 1] !== st.n) seen.push(st.n); if (st.p) break; await sleep(40); }
  expect(seen.length >= 2 && seen[seen.length - 1] === '1' && seen.every((v, i) => !i || +v < +seen[i - 1]) && +seen[0] <= 4, 'décompte de la case en attente : ' + JSON.stringify(seen));
  await until(() => page.$(b + '.playing'), 'le clip en attente ne part pas'); expect(await page.$eval(b, e => e.querySelector('.lcount').textContent) === '', 'décompte encore affiché après le départ');
  // Lancement immédiat : pas de décompte.
  await S(() => { window.kh.S.project.liveQ = 1; window.kh.commit(); }); await page.click(a); await sleep(60);
  expect(await page.$eval(a, e => e.querySelector('.lcount').textContent) === '', 'un lancement immédiat ne doit pas compter');
});
test('UX09c', 'Live', 'La scène en cours est marquée, la scène attendue clignote ; rien n’est marqué à l’arrêt', async () => {
  await S(() => { const p = window.kh.S.project; p.bpm = 200; p.liveQ = 0; window.kh.commit(); }); await tab('live');
  expect(!(await page.$('.lscene.on')), 'scène marquée à l’arrêt');
  await page.keyboard.press('1'); await until(() => page.$('.lscene[data-scene="0"].on'), 'la scène 1 n’est pas marquée');
  expect(await page.getAttribute('.lscene[data-scene="0"]', 'aria-current') === 'true' && (await page.getAttribute('.lscene[data-scene="0"]', 'title')).includes('en cours'), 'état de la scène pour les lecteurs d’écran');
  await page.click('.lscene[data-scene="1"]'); const st = await page.$eval('.lscene[data-scene="1"]', e => e.className);
  expect(/next|on/.test(st), 'la scène 2 attendue n’est pas signalée : ' + st);
  await until(() => page.$('.lscene[data-scene="1"].on'), 'la scène 2 ne devient pas la scène en cours'); expect(!(await page.$('.lscene[data-scene="0"].on')), 'deux scènes marquées');
  await page.click('[data-act=stopall]'); await sleep(150); expect(!(await page.$('.lscene.on, .lscene.next')), 'scène encore marquée après l’arrêt');
});

/** Profil neuf (première visite) dans un contexte à part. */
async function firstVisit(fn, opts = {}) {
  const c = await browser.newContext({ viewport: { width: 1500, height: 900 }, locale: 'fr-FR', ...opts });
  try { const pg = await c.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.goto(BASE); await pg.waitForSelector('.clip'); await pg.waitForSelector('#welcome[open]');
    await pg.evaluate(() => Promise.all(document.getElementById('welcome').getAnimations().map(a => a.finished)));   // mesures sur la fenêtre posée, pas pendant son ouverture animée
    await fn(pg); expect(!errs.length, 'erreur dans la page : ' + errs[0]); }
  finally { await c.close(); }
}
test('UX10a', 'Accueil', 'Première visite : un accueil court (question, cinq modèles, visite guidée, Commencer) à la place de la notice ; « ? » ouvre toujours l’aide', async () => {
  await firstVisit(async pg => {
    expect(!(await pg.$eval('#help', d => d.open)), 'la notice complète s’ouvre encore à la première visite');
    const w = await pg.evaluate(() => { const d = document.getElementById('welcome'); return { q: d.querySelector('.welq').textContent, tpl: [...d.querySelectorAll('.tpl')].map(b => b.dataset.tpl).join(), tour: !!d.querySelector('#bWelTour'), focus: document.activeElement?.id, modal: d.matches(':modal'), words: d.textContent.trim().split(/\s+/).length, h: d.getBoundingClientRect().height, name: document.getElementById(d.getAttribute('aria-labelledby'))?.textContent }; });
    expect(w.q === 'Par quoi voulez-vous commencer ?' && w.tpl === 'empty,trap,house,lofi,demo' && w.tour && w.focus === 'bWelGo' && w.modal, 'accueil : ' + JSON.stringify(w));
    expect(w.words < 90 && w.h < 620 && w.name.includes('Bienvenue'), `l’accueil doit rester court (${w.words} mots, ${Math.round(w.h)} px)`);
    await pg.keyboard.press('Enter'); await pg.waitForSelector('#welcome', { state: 'detached' });
    expect(await pg.evaluate(() => window.kh.S.project.name) === 'Démo' && await pg.evaluate(() => localStorage.getItem('kh-welcome')) === '1', '« Commencer » doit garder le morceau d’exemple et ne plus revenir');
    await pg.click('#bHelp'); expect(await pg.$eval('#help', d => d.open) && (await pg.textContent('#help')).includes('Ctrl'), 'l’aide complète n’est plus derrière « ? »');
    await pg.keyboard.press('Escape'); await pg.reload(); await pg.waitForSelector('.clip'); await pg.waitForTimeout(300); expect(!(await pg.$('#welcome')), 'l’accueil revient à la deuxième visite');
  });
});
test('UX10b', 'Accueil', 'Choisir un modèle à l’accueil : il remplace le morceau d’exemple (un seul projet dans la bibliothèque) et joue', async () => {
  await firstVisit(async pg => {
    await pg.click('#welcome [data-tpl=house]'); await pg.waitForSelector('#welcome', { state: 'detached' });
    const p = await pg.evaluate(() => ({ name: window.kh.S.project.name, bpm: window.kh.S.project.bpm, clips: window.kh.S.project.tracks[0].clips.length, sel: !!window.kh.S.selTrack }));
    expect(p.name === 'House' && p.bpm === 124 && p.clips >= 1 && p.sel, 'modèle non ouvert : ' + JSON.stringify(p));
    await pg.evaluate(() => window.kh.store.saveNow()); await pg.evaluate(() => window.kh.showLibrary());
    expect(await pg.$$eval('#lib .plist li', l => l.length) === 1, 'le morceau d’exemple jamais utilisé ne doit pas encombrer la bibliothèque');
    await pg.keyboard.press('Escape'); await pg.keyboard.press('Space'); await pg.waitForTimeout(600);
    expect(await pg.evaluate(() => window.kh.engine.playing && window.kh.engine.currentStep() > 1), 'le modèle ne joue pas');
    await pg.keyboard.press('Control+z'); expect(await pg.evaluate(() => window.kh.S.project.name) === 'House', 'Annuler ne doit pas ramener le morceau d’exemple');
  });
});
test('UX10c', 'Accueil', 'Accueil : la visite guidée démarre ; Échap referme ; téléphone et trois langues', async () => {
  await firstVisit(async pg => {
    await pg.click('#bWelTour'); await pg.waitForSelector('.tour'); expect(!(await pg.$('#welcome')), 'accueil encore là pendant la visite'); await pg.keyboard.press('Escape');
    for (const [l, w] of [['en', 'Get started'], ['es', 'Empezar'], ['fr', 'Commencer']]) { await pg.evaluate(l => { window.kh.setLang(l); window.kh.showWelcome(); }, l); expect(await pg.textContent('#bWelGo') === w, 'accueil non traduit en ' + l); }
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(150); expect(!(await pg.$('#welcome')), 'Échap ne referme pas l’accueil');
  });
  await firstVisit(async pg => {
    const b = await pg.evaluate(() => { const r = document.getElementById('welcome').getBoundingClientRect(); return { x: r.left, w: r.width, h: r.height, vh: innerHeight, sw: document.documentElement.scrollWidth, btn: Math.min(...[...document.querySelectorAll('#welcome .pill, #welcome .tpl')].map(e => e.getBoundingClientRect().height)) }; });
    expect(b.x >= 0 && b.x + b.w <= 375 && b.h <= b.vh && b.sw <= 376, 'accueil hors de l’écran du téléphone : ' + JSON.stringify(b)); expect(b.btn >= 44, `cibles trop petites au doigt (${b.btn} px)`);
    await pg.tap('#welcome [data-tpl=lofi]'); await pg.waitForSelector('#welcome', { state: 'detached' }); expect(await pg.evaluate(() => window.kh.S.project.bpm) === 82, 'modèle au doigt');
  }, { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
});

/** Bibliothèque réduite au seul projet ouvert (les cas précédents y ont laissé des projets), fenêtre des projets ouverte. */
async function libOnlyCurrent() {
  await S(async () => { await window.kh.store.saveNow(); window.kh.showLibrary(); });
  for (let i = 0; i < 80; i++) {
    const b = await page.$('#lib .plist li:not(.cur) [data-act=libdel]');
    if (!b) break;
    const n = (await page.$$('#lib .plist li')).length;
    await b.click(); await answer(); await until(async () => (await page.$$('#lib .plist li')).length === n - 1, 'projet non retiré de la bibliothèque', 5000);
  }
}
test('UX11a', 'Projets', 'Chaque projet de la bibliothèque montre son tempo, ses pistes, sa durée et une miniature de l’arrangement', async () => {
  const r = await S(() => { const k = window.kh, i = k.projectInfo(k.S.project); return { bpm: i.bpm, tracks: i.tracks, sec: i.sec, end: i.end, rows: i.rows.length, first: i.rows[0].clips[0], c: [k.clock(0), k.clock(64), k.clock(125.4), k.clock(59.6)].join() }; });
  expect(r.bpm === 120 && r.tracks === 5 && r.end === 128 && Math.abs(r.sec - 16) < 0.01 && r.rows === 5 && r.first.join() === '0,64' && r.c === '0:00,1:04,2:05,1:00', 'aperçu calculé : ' + JSON.stringify(r));
  await S(() => { window.kh.S.project.name = 'Aperçu QA'; window.kh.commit(); }); await libOnlyCurrent();
  await until(async () => /120 BPM · 5 piste\(s\) · 0:16/.test(await page.textContent('#lib .plist li.cur small')), 'tempo, pistes et durée absents');
  expect((await page.textContent('#lib .plist li.cur small')).includes('ouvert'), 'le projet ouvert n’est plus signalé');
  const px = await page.$eval('#lib .plist li.cur canvas.pthumb', cv => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0; const cols = new Set(); for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { n++; cols.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); } return { n, cols: cols.size, w: cv.getBoundingClientRect().width }; });
  expect(px.n > 800 && px.cols >= 3 && px.w >= 60, 'miniature vide ou d’une seule couleur : ' + JSON.stringify(px));
  await page.keyboard.press('Escape');
});
test('UX11b', 'Projets', 'Renommer un projet depuis la liste, ouvert ou non ; le nom est gardé', async () => {
  await S(() => { window.kh.S.project.name = 'Renom QA'; window.kh.commit(); }); await libOnlyCurrent();
  await page.click('#lib .plist li.cur [data-act=libdup]'); await page.waitForSelector('#lib .plist li:has-text("Renom QA 2")');
  await page.click('#lib .plist li:has-text("Renom QA 2") [data-act=librename]'); await page.waitForSelector('dialog.ask[open] input');
  expect(await page.inputValue('dialog.ask input') === 'Renom QA 2', 'nom actuel proposé'); await answer('Maquette du soir');
  await page.waitForSelector('#lib .plist li:has-text("Maquette du soir")'); expect(!(await page.$('#lib .plist li:has-text("Renom QA 2")')), 'ancien nom encore affiché');
  await page.click('#lib .plist li.cur [data-act=librename]'); await answer('Morceau ouvert'); await page.waitForSelector('#lib .plist li.cur:has-text("Morceau ouvert")');
  expect((await proj()).name === 'Morceau ouvert' && await page.inputValue('#pname') === 'Morceau ouvert', 'le projet ouvert n’est pas renommé partout');
  await page.click('#lib .plist li:has-text("Maquette du soir") [data-act=librename]'); await refuse(); expect(await page.$('#lib .plist li:has-text("Maquette du soir")'), 'un refus ne doit rien changer');
  await page.click('#lib .plist li:has-text("Maquette du soir") [data-act=libopen]'); await until(async () => (await proj()).name === 'Maquette du soir', 'le nouveau nom n’est pas gardé dans le projet', 5000);
});
test('UX11c', 'Projets', 'Au-delà de huit projets, un champ de recherche filtre la liste par nom (sans tenir compte des accents)', async () => {
  await S(() => { window.kh.S.project.name = 'Été indien'; window.kh.commit(); }); await libOnlyCurrent();
  expect(!(await page.$('[data-role=libsearch]')), 'recherche affichée pour un seul projet');
  for (let i = 0; i < 8; i++) { await page.click('#lib .plist li.cur [data-act=libdup]'); await until(async () => (await page.$$('#lib .plist li')).length === i + 2, 'duplication ' + i, 5000); }
  expect(await page.isVisible('[data-role=libsearch]'), 'pas de recherche avec neuf projets');
  await page.click('#lib .plist li:not(.cur) >> nth=0 >> [data-act=librename]'); await answer('Valse lente'); await page.waitForSelector('#lib .plist li:has-text("Valse lente")');
  const shown = () => page.$$eval('#lib .plist li', l => l.filter(e => !e.hidden).length);
  await page.fill('[data-role=libsearch]', 'ete IND'); near(await shown(), 8, 0, 'recherche sans accents ni majuscules');
  await page.fill('[data-role=libsearch]', 'valse'); near(await shown(), 1, 0, 'recherche d’un nom'); expect(!(await page.isVisible('#lib .tip[role=status]')), 'message « aucun projet » affiché à tort');
  await page.fill('[data-role=libsearch]', 'zzz'); near(await shown(), 0, 0, 'aucun résultat'); expect(await page.isVisible('#lib .tip[role=status]'), 'pas de message quand rien ne correspond');
  await page.fill('[data-role=libsearch]', ''); near(await shown(), 9, 0, 'recherche vidée');
  await libOnlyCurrent(); await page.keyboard.press('Escape');
});

const recLook = () => page.evaluate(() => { const z = document.getElementById('recz'), cs = getComputedStyle(document.getElementById('ph')), rec = document.querySelector('#arr .head.rec'); return { ph: cs.backgroundColor, rec: rec?.dataset.id ?? '', zone: getComputedStyle(z).display !== 'none', w: z.offsetWidth, top: z.offsetTop, left: z.offsetLeft, ruler: getComputedStyle(document.querySelector('.ruler')).boxShadow.includes('255, 77, 109') }; });
test('UX12a', 'Enregistrement', 'Pendant une prise : tête de lecture et règle rouges, liseré sur la piste enregistrée, voile sur la zone déjà captée ; tout s’efface à l’arrêt', async () => {
  const r = await S(() => { const f = window.kh.recSpan; let z = f(null, 8); z = f(z, 12); z = f(z, 30); const a = [z.from, z.to]; z = f(z, 16); return [...a, z.from, z.to, f(f(null, 40), 32).from].join(); });
  expect(r === '8,30,8,30,32', 'zone parcourue : ' + r);
  const idle = await recLook(); expect(idle.ph === 'rgb(255, 255, 255)' && !idle.rec && !idle.zone && !idle.ruler, 'rouge affiché sans enregistrement : ' + JSON.stringify(idle));
  await S(() => { const k = window.kh, p = k.S.project; p.bpm = 180; p.countIn = false; p.loop = false; k.S.selTrack = p.tracks[2].id; k.S.selClip = ''; k.commit(); k.engine.seek(16); });
  await page.keyboard.press('r'); await until(() => S(() => window.kh.engine.recording === 'midi' && window.kh.engine.currentStep() > 20), 'la prise ne démarre pas', 8000);
  const lane = await page.evaluate(() => { const t = window.kh.S.project.tracks[2], l = document.querySelector(`.lane[data-id="${t.id}"]`); return { id: t.id, top: l.offsetTop }; });
  const a = await recLook(); await sleep(500); const b = await recLook();
  expect(a.ph === 'rgb(255, 77, 109)' && a.ruler, 'tête de lecture ou règle pas rouges : ' + JSON.stringify(a));
  expect(a.rec === lane.id, 'liseré sur la mauvaise piste : ' + a.rec);
  expect(a.zone && a.top === lane.top && a.left === 16 * 11 && b.w > a.w && a.w > 20, 'zone captée : ' + JSON.stringify([a, b]));
  await S(() => window.kh.emit()); await sleep(120); const c = await recLook(); expect(c.zone && c.rec === lane.id && c.w >= b.w, 'un redessin efface la zone captée : ' + JSON.stringify(c));
  await S(() => window.kh.engine.stop()); await sleep(250);
  const end = await recLook(); expect(end.ph === 'rgb(255, 255, 255)' && !end.rec && !end.zone && !end.ruler, 'le rouge reste après la prise : ' + JSON.stringify(end));
});
test('UX12b', 'Enregistrement', 'Prise micro : la piste audio sélectionnée est marquée ; rien n’est voilé pendant le décompte', async () => {
  await S(() => { const k = window.kh, p = k.S.project; p.bpm = 120; p.countIn = true; p.loop = false; p.punch = false; k.S.selTrack = p.tracks[4].id; k.S.selClip = ''; k.commit(); });
  await page.keyboard.press('r'); await until(() => S(() => window.kh.engine.recording === 'audio' && window.kh.engine.countLeft() > 0.5), 'décompte de la prise micro non atteint', 8000);
  const id = await S(() => window.kh.S.project.tracks[4].id);
  // Le marquage de la piste suit l'état du moteur au redessin suivant : on l'attend (machine chargée) au lieu de le lire à l'instant.
  await until(async () => (await recLook()).rec === id, 'la piste de la prise n’est pas marquée', 4000);
  const a = await recLook();
  expect(a.rec === id && !a.zone && a.ph === 'rgb(255, 77, 109)', 'pendant le décompte : ' + JSON.stringify(a));
  await until(() => S(() => window.kh.engine.countLeft() === 0 && window.kh.engine.currentStep() > 3), 'la prise ne démarre pas après le décompte', 8000);
  const b = await recLook(); expect(b.zone && b.w > 15 && b.left === 0, 'pas de voile après le décompte : ' + JSON.stringify(b));
  await S(() => window.kh.engine.stop()); await sleep(600); expect(!(await recLook()).zone, 'voile encore là après la prise');
});

test('UX13a', 'Interface', 'Icônes dessinées : les types de piste ont le même dessin partout (têtes, mixeur, Live, éditeur), à la couleur de la piste, sans emoji', async () => {
  const emoji = /[\u{1F300}-\u{1FAFF}]/u;
  const head = await page.$$eval('.head .ticon', l => l.map(e => ({ ico: e.querySelector('svg.ico')?.dataset.ico, txt: e.textContent, hidden: e.querySelector('svg')?.getAttribute('aria-hidden'), stroke: e.querySelector('svg')?.getAttribute('stroke'), color: getComputedStyle(e.querySelector('svg')).color, title: e.title })));
  expect(head.map(x => x.ico).join() === 'drums,synth,synth,synth,audio', 'icônes des têtes de piste : ' + JSON.stringify(head.map(x => x.ico)));
  expect(head.every(x => x.txt === '' && x.hidden === 'true' && x.stroke === 'currentColor' && x.title), 'icône mal faite : ' + JSON.stringify(head[0]));
  expect(new Set(head.map(x => x.color)).size >= 3, 'les icônes doivent prendre la couleur de leur piste : ' + head.map(x => x.color));
  expect((await page.$$eval('#abar .add svg.ico', l => l.map(e => e.dataset.ico).join())) === 'drums,synth,audio', 'boutons d’ajout de piste');
  expect(await page.$eval('.ebar strong svg.ico', e => e.dataset.ico) === 'drums' && !emoji.test(await page.textContent('.ebar strong')), 'titre de l’éditeur');
  await tab('mixer');
  expect((await page.$$eval('.mixer > .strip[data-id] .sname svg.ico', l => l.map(e => e.dataset.ico).join())) === 'drums,synth,synth,synth,audio', 'noms des tranches');
  const mix = await page.textContent('.mixer'); expect(!emoji.test(mix.replace('⚡', '')), 'emoji restant dans le mixeur : ' + (mix.match(emoji) || [])[0]);
  expect(await page.$('[data-act=rack] svg.ico') && await page.$('[data-act=learn] svg.ico') && await page.$('[data-act=analyze] svg.ico') && await page.$('.strip.master .sname svg.ico'), 'icônes des boutons du mixeur');
  expect((await page.textContent('.mixer > .strip >> nth=1 >> .sname')).trim() === 'Basse', 'le nom de la tranche doit rester lisible seul');
  await tab('live'); expect((await page.$$eval('.lhead svg.ico', l => l.map(e => e.dataset.ico).join())) === 'drums,synth,synth,synth,audio', 'têtes du Live');
  expect(await page.$('#bNotes svg.ico') && (await page.getAttribute('#bNotes', 'aria-label')), 'bouton des notes : icône et nom accessible');
});

test('UX13b', 'Interface', 'Icônes dessinées (suite) : pads, quantification, entrée audio, réglages, modèles et réglages audio sans emoji, noms accessibles gardés', async () => {
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2699}\u{2615}\u{2728}]/u;
  const ico = sel => page.$eval(sel, e => [...e.querySelectorAll('svg.ico')].map(x => x.dataset.ico).join());
  // Pads de la batterie : réglages et chargement d'un son.
  await page.click(await clipSel(0, 0)); await page.click('[data-view=pads]');
  expect(await ico('.pad[data-pad="0"] [data-act=padfx]') === 'gear' && await ico('.pad[data-pad="0"] [data-act=padload]') === 'folder', 'icônes des pads');
  expect(await page.getAttribute('.pad[data-pad="0"] [data-act=padfx]', 'aria-label') && await page.getAttribute('.pad[data-pad="0"] [data-act=padload]', 'aria-label'), 'les petits boutons des pads doivent garder un nom');
  await page.click('.pad[data-pad="0"] [data-act=padfx]');
  expect(await ico('.padfx strong') === 'gear' && await ico('[data-act=padfxload]') === 'folder', 'panneau de réglages du pad');
  expect(!emoji.test(await page.textContent('.pads')) && !emoji.test(await page.textContent('.padfx')), 'emoji restant autour des pads');
  // Quantification (piano roll).
  await page.click(await clipSel(1, 0));
  expect(await ico('[data-act=quantize]') === 'magnet' && (await page.textContent('[data-act=quantize]')).includes('Quantifier'), 'bouton de quantification');
  await page.click('[data-act=qmenu]');
  expect(await ico('.qmenu [data-act=apply]') === 'magnet' && await ico('.qmenu [data-act=humanize]') === 'dice', 'menu de quantification');
  expect(!emoji.test(await page.textContent('.qmenu')), 'emoji restant dans le menu de quantification');
  await page.keyboard.press('Escape');
  // Entrée audio (piste audio) : micro et écoute.
  await page.click(await headSel(4));
  expect(await ico('[data-act=inopen]') === 'audio' && await ico('[data-act=inmon]') === 'headphones', 'entrée audio');
  expect(!emoji.test(await page.textContent('.inbar')), 'emoji restant dans l’entrée audio');
  // Réglages : bouton ⚙ dessiné, nom accessible gardé ; MIDI, réglages audio, options d'export.
  expect(await ico('#mSettings > summary') === 'gear' && /MIDI/.test(await page.getAttribute('#mSettings > summary', 'aria-label')), 'bouton des réglages');
  expect(await ico('#bMidi') === 'midi' && await ico('#bAudio') === 'wrench' && await ico('#bExpOpts') === 'gear', 'éléments des menus');
  await clickIn('#bAudio'); expect(await ico('#audio h2') === 'wrench' && await ico('[data-act=latmeasure]') === 'ruler', 'fenêtre des réglages audio');
  expect(!emoji.test((await page.textContent('#audio')).replace('⚡', '')), 'emoji restant dans les réglages audio');
  await page.keyboard.press('Escape'); await sleep(150);
  // Modèles de la fenêtre des projets.
  await menu('bNew');
  expect((await page.$$eval('#lib .tpl .tico svg.ico', l => l.map(e => e.dataset.ico).join())) === 'doc,flame,disco,cup,sparkle', 'icônes des modèles');
  expect(!emoji.test(await page.textContent('#lib .tpls')), 'emoji restant dans les modèles');
  await page.keyboard.press('Escape');
});

test('UX14a', 'Démarrage', 'Écran d’attente : le logo est dans la page avant le script, puis disparaît ; icônes PNG 192 et 512, version maskable et icône iPhone', async () => {
  const html = await (await page.request.get(BASE)).text();
  expect(/<div id="boot"[^>]*>[\s\S]*?<span><img[^>]+src="\/icon-192.png"[^>]*><\/span>[\s\S]*?<\/div>/.test(html) && html.indexOf('id="boot"') < html.indexOf('/src/main.ts'), 'le logo d’attente doit être dans la page, avant le script');
  expect(/#boot span \{[^}]*bootbeat/.test(html) && /prefers-reduced-motion: reduce\) \{[^@]*#boot span[^{]*\{ animation: none/.test(html), 'battement du logo, coupé si le système demande moins d’animations');
  expect(!(await page.$('#boot')), 'l’écran d’attente reste affiché après le démarrage');
  // Sans script (page bloquée avant son exécution), le logo est bien ce qu'on voit.
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
  try {
    const pg = await c.newPage(); await pg.goto(BASE);
    const b = await pg.$eval('#boot span', e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { w: r.width, cx: r.left + r.width / 2, cy: r.top + r.height / 2, bg: cs.backgroundColor, loaded: e.querySelector('img')?.naturalWidth }; });
    expect(b.loaded === 192 && b.w >= 60 && Math.abs(b.cx - 195) < 12 && Math.abs(b.cy - 422) < 40 && b.bg === 'rgb(22, 5, 31)', 'logo d’attente : ' + JSON.stringify(b));
  } finally { await c.close(); }
  const man = await (await page.request.get(new URL('manifest.webmanifest', BASE).href)).json(), sizes = {};
  for (const ic of man.icons.filter(i => i.type === 'image/png')) {
    const buf = await (await page.request.get(new URL(ic.src, BASE).href)).body();
    expect(buf.slice(1, 4).toString() === 'PNG', ic.src + ' n’est pas un PNG'); sizes[ic.purpose + ' ' + ic.sizes] = `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
  }
  expect(JSON.stringify(sizes) === JSON.stringify({ 'any 192x192': '192x192', 'any 512x512': '512x512', 'maskable 512x512': '512x512' }), 'icônes du manifeste : ' + JSON.stringify(sizes));
  expect(!man.icons.some(i => i.purpose.includes('any') && i.purpose.includes('maskable')), 'une même icône ne doit pas servir à la fois telle quelle et masquée');
  const apple = await page.$eval('link[rel=apple-touch-icon]', l => l.href), ab = await (await page.request.get(apple)).body();
  expect(ab.readUInt32BE(16) === 180 && ab.readUInt32BE(20) === 180, 'icône iPhone de 180 px');
  // Version maskable : rien d'important hors de la zone sûre (cercle de 80 % du côté) ; les coins sont du fond uni.
  const safe = await page.evaluate(async url => { const img = new Image(); img.src = url; await img.decode(); const cv = document.createElement('canvas'); cv.width = cv.height = 512; const g = cv.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, 512, 512).data; let out = 0; for (let y = 0; y < 512; y += 4) for (let x = 0; x < 512; x += 4) { const i = (y * 512 + x) * 4, bg = Math.abs(d[i] - 22) + Math.abs(d[i + 1] - 5) + Math.abs(d[i + 2] - 31) < 12; if (!bg && Math.hypot(x - 256, y - 256) > 205) out++; } return out; }, new URL('icon-maskable-512.png', BASE).href);
  expect(safe === 0, `icône maskable : ${safe} points du dessin hors de la zone sûre`);
});

