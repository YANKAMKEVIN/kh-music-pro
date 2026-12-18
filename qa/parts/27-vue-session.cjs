// Partie 28/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('SE03', 'Vue Session', 'Glisser une case vers une autre : déplacement, copie avec Ctrl, refus vers une piste d’un autre genre', async () => {
  await tab('live');
  const a = await slotCellSel(1, 0), id = await slotId(1, 0), dst = await S(() => `.lempty[data-etrack="${window.kh.S.project.tracks[1].id}"][data-slot="3"]`);
  const ba = await box(a), bd = await box(dst);
  await page.mouse.move(ba.x + 20, ba.y + 20); await page.mouse.down(); await page.mouse.move(ba.x + 40, ba.y + 40, { steps: 4 });
  expect(await page.$('.lghost'), 'pas de fantôme pendant le glissé'); await page.mouse.move(bd.x + bd.width / 2, bd.y + bd.height / 2, { steps: 6 }); await page.mouse.up(); await sleep(120);
  let r = await S(() => window.kh.S.project.tracks[1].slots.map(c => c && c.id));
  expect(r[0] === null && r[3] === id, 'déplacement : ' + JSON.stringify(r)); expect(!(await S(() => window.kh.engine.playing)), 'un glissé ne doit pas lancer le clip');
  // Copie (Ctrl) vers la piste 2 (même genre).
  const src = `.lcell[data-clip="${id}"]`, d2 = await S(() => `.lempty[data-etrack="${window.kh.S.project.tracks[2].id}"][data-slot="2"]`);
  const bs = await box(src), b2 = await box(d2);
  await page.keyboard.down('Control'); await page.mouse.move(bs.x + 20, bs.y + 20); await page.mouse.down(); await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2, { steps: 8 }); await page.mouse.up(); await page.keyboard.up('Control'); await sleep(120);
  r = await S(() => ({ a: window.kh.S.project.tracks[1].slots[3]?.id, b: window.kh.S.project.tracks[2].slots[2] }));
  expect(r.a === id && r.b && r.b.id !== id, 'copie avec Ctrl : ' + JSON.stringify([r.a, r.b && r.b.id]));
  // Vers la batterie : refusé.
  const bs2 = await box(src), d3 = await S(() => `.lempty[data-etrack="${window.kh.S.project.tracks[0].id}"][data-slot="3"]`), b3 = await box(d3);
  await page.mouse.move(bs2.x + 20, bs2.y + 20); await page.mouse.down(); await page.mouse.move(b3.x + b3.width / 2, b3.y + b3.height / 2, { steps: 8 }); await page.mouse.up(); await sleep(120);
  expect(await S(() => window.kh.S.project.tracks[0].slots[3] === null && !!window.kh.S.project.tracks[1].slots[3]), 'un clip d’instrument ne doit pas aller sur la batterie');
  expect((await page.textContent('#toast')).includes('même genre'), 'message du refus');
});
test('SE04', 'Vue Session', 'Glisser entre les vues : une case vers l’arrangement (calée sur la mesure), un clip de l’arrangement vers une case', async () => {
  await S(() => { window.kh.S.px = 8; window.kh.emit(); }); await tab('live');
  const id = await slotId(1, 0), n0 = await S(() => window.kh.S.project.tracks[1].clips.length);
  const lane = await S(() => `.lane[data-id="${window.kh.S.project.tracks[1].id}"]`), bl = await box(lane), bc = await box(`.lcell[data-clip="${id}"]`);
  // Mesure 9 (pas 128) : 128 × 8 px depuis le bord de la piste.
  await page.mouse.move(bc.x + 20, bc.y + 20); await page.mouse.down(); await page.mouse.move(bl.x + 128 * 8 + 30, bl.y + bl.height / 2, { steps: 10 }); await page.mouse.up(); await sleep(150);
  const t = await S(() => window.kh.S.project.tracks[1]);
  expect(t.clips.length === n0 + 1, 'clip non copié dans l’arrangement'); const c = t.clips.find(x => x.start === 128);
  expect(c && c.id !== id && !c.launch && t.slots[0]?.id === id, 'copie dans l’arrangement : ' + JSON.stringify(t.clips.map(x => x.start)));
  // Clip de l’arrangement → case vide de la grille : copié, l’arrangement ne bouge pas.
  const ac = await S(() => `.clip[data-id="${window.kh.S.project.tracks[1].clips[0].id}"]`), dst = await S(() => `.lempty[data-etrack="${window.kh.S.project.tracks[1].id}"][data-slot="2"]`);
  const ba = await box(ac), bd = await box(dst), before = await S(() => window.kh.S.project.tracks[1].clips.map(x => x.start).join());
  await page.mouse.move(ba.x + 10, ba.y + 20); await page.mouse.down(); await page.mouse.move(bd.x + bd.width / 2, bd.y + bd.height / 2, { steps: 12 }); await page.mouse.up(); await sleep(150);
  const r = await S(() => ({ s: window.kh.S.project.tracks[1].slots[2], arr: window.kh.S.project.tracks[1].clips.map(x => x.start).join(), id0: window.kh.S.project.tracks[1].clips[0].id }));
  expect(r.s && r.s.id !== r.id0 && r.s.start === 0, 'clip non copié dans la case'); expect(r.arr === before, `l’arrangement a bougé : ${before} → ${r.arr}`);
});
test('SE05', 'Vue Session', 'Menus : « Copier dans la vue Session » sur un clip de l’arrangement, « Copier dans l’arrangement » dans les réglages d’une case (à la tête de lecture)', async () => {
  await tab('live'); const n = await S(() => window.kh.S.project.tracks[2].slots.filter(Boolean).length);
  await page.click(await clipSel(2, 0), { button: 'right' }); await page.click('.menu-list.ctx [data-ctx=toslot]'); await sleep(100);
  expect(await S(() => window.kh.S.project.tracks[2].slots.filter(Boolean).length) === n + 1, 'clip non copié dans la grille');
  expect((await page.textContent('#toast')).includes('vue Session'), 'message de confirmation');
  await S(() => { window.kh.engine.pos = 70; }); const id = await slotId(2, 0);
  await page.click(`[data-slotset="${id}"]`); await page.click('#slot [data-act=s2arr]'); await sleep(100);
  const r = await S(() => window.kh.S.project.tracks[2].clips.map(c => c.start));
  expect(r.includes(64), 'la copie doit se caler sur la mesure de la tête de lecture : ' + r);
  expect(!(await page.$('#slot[open]')), 'les réglages restent ouverts');
});
test('SE06', 'Vue Session', 'Modes « tenir » (joue tant qu’on appuie) et « bascule » (un appui lance, le suivant arrête)', async () => {
  await sessionAt(); await tab('live'); await S(() => { window.kh.S.project.liveQ = 1; window.kh.commit(); });
  const tid = await S(() => window.kh.S.project.tracks[1].id), id = await slotId(1, 0);
  await page.click(`[data-slotset="${id}"]`); await page.selectOption('#slot [data-role=smode]', 'gate');
  expect((await page.textContent('#slot [data-role=smodetip]')).includes('tant que'), 'explication du mode');
  await page.click('#slot [data-act=close]'); await sleep(80);
  expect(await S(() => window.kh.S.project.tracks[1].slots[0].launch.mode === 'gate'), 'mode non enregistré');
  const sel = `.lcell[data-clip="${id}"]`, b = await box(sel);
  expect((await page.getAttribute(sel, 'aria-label')).includes('Tenir'), 'mode annoncé aux lecteurs d’écran');
  await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await until(() => page.evaluate(t => window.kh.engine.liveActive.get(t)?.clipId, tid).then(x => x === id), 'tenir : le clip ne part pas à l’appui', 2000);
  await sleep(500); expect(await page.evaluate(t => window.kh.engine.liveActive.has(t), tid), 'tenir : le clip s’arrête alors qu’on appuie');
  await page.mouse.up(); await until(() => page.evaluate(t => !window.kh.engine.liveActive.has(t), tid), 'tenir : le clip ne s’arrête pas au relâchement', 2000);
  await S(() => window.kh.engine.stop());
  // Bascule.
  await S(() => { window.kh.S.project.tracks[1].slots[0].launch = { mode: 'toggle' }; window.kh.commit(); }); await sleep(60);
  await page.click(sel); await until(() => page.evaluate(t => window.kh.engine.liveActive.get(t)?.clipId, tid).then(x => x === id), 'bascule : premier appui', 2000);
  await sleep(300); await page.click(sel); await until(() => page.evaluate(t => !window.kh.engine.liveActive.has(t), tid), 'bascule : le second appui doit arrêter le clip', 2000);
  await S(() => window.kh.engine.stop());
});
test('SE07', 'Vue Session', 'Mode « répéter » : tenu, le clip repart du début à chaque temps ; relâché, il s’arrête. Au clavier, la touche tenue fait pareil', async () => {
  await sessionAt(); await tab('live'); await S(() => { const p = window.kh.S.project; p.liveQ = 4; p.tracks[1].slots[0].launch = { mode: 'repeat' }; window.kh.commit(); });
  const tid = await S(() => window.kh.S.project.tracks[1].id), sel = await slotCellSel(1, 0), b = await box(sel);
  await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down();
  const seen = new Set(); for (let i = 0; i < 30; i++) { const s = await page.evaluate(t => window.kh.engine.liveActive.get(t)?.since, tid); if (s !== undefined) seen.add(s); await sleep(60); }
  expect(seen.size >= 3 && [...seen].every(s => s % 4 === 0), 'le clip doit repartir à chaque temps : ' + [...seen]);
  await page.mouse.up(); await until(() => page.evaluate(t => !window.kh.engine.liveActive.has(t), tid), 'répéter : arrêt au relâchement', 2000);
  await S(() => window.kh.engine.stop()); await sleep(100);
  // Clavier : « tenir » suit la touche Entrée.
  await S(() => { window.kh.S.project.tracks[1].slots[0].launch = { mode: 'gate' }; window.kh.S.project.liveQ = 1; window.kh.commit(); }); await sleep(60);
  await page.focus(await slotCellSel(1, 0)); await page.keyboard.down('Enter');
  await until(() => page.evaluate(t => window.kh.engine.liveActive.has(t), tid), 'Entrée tenue ne lance pas le clip', 2000); await sleep(300);
  expect(await page.evaluate(t => window.kh.engine.liveActive.has(t), tid), 'le clip s’arrête alors que la touche est tenue');
  await page.keyboard.up('Enter'); await until(() => page.evaluate(t => !window.kh.engine.liveActive.has(t), tid), 'Entrée relâchée n’arrête pas le clip', 2000);
  await S(() => window.kh.engine.stop());
});
test('SE08', 'Vue Session', 'Legato : le clip lancé reprend là où en était celui qu’il remplace (même départ de boucle)', async () => {
  await sessionAt(); await tab('live');
  await S(() => { const t = window.kh.S.project.tracks[0]; t.slots[1].launch = { legato: true }; window.kh.commit(); }); await sleep(60);
  const tid = await S(() => window.kh.S.project.tracks[0].id);
  await page.click(await slotCellSel(0, 0)); await until(() => page.evaluate(t => window.kh.engine.liveActive.has(t), tid), 'premier clip', 3000);
  const s0 = await page.evaluate(t => window.kh.engine.liveActive.get(t).since, tid); await sleep(700);
  await page.click(await slotCellSel(0, 1)); const id1 = await slotId(0, 1);
  await until(() => page.evaluate(t => window.kh.engine.liveActive.get(t)?.clipId, tid).then(x => x === id1), 'le clip legato ne part pas', 3000);
  const s1 = await page.evaluate(t => window.kh.engine.liveActive.get(t).since, tid);
  expect(s1 === s0, `legato : départ de boucle ${s1} au lieu de ${s0}`);
  expect(await page.$(`.lcell[data-clip="${id1}"] .lmode`), 'le legato doit être signalé sur la case');
  // Sans legato : le clip repart de son début.
  await S(() => { delete window.kh.S.project.tracks[0].slots[0].launch; window.kh.commit(); }); await sleep(60);
  await page.click(await slotCellSel(0, 0)); const id0 = await slotId(0, 0);
  await until(() => page.evaluate(t => window.kh.engine.liveActive.get(t)?.clipId, tid).then(x => x === id0), 'retour au premier clip', 3000);
  expect(await page.evaluate(t => window.kh.engine.liveActive.get(t).since, tid) > s0, 'sans legato, le clip doit repartir de son début');
  await S(() => window.kh.engine.stop());
});
test('SE09', 'Vue Session', 'Enchaînements automatiques : « clip suivant » après une mesure, « arrêter », et l’action « sinon » quand la probabilité ne tombe pas', async () => {
  await sessionAt(); await tab('live');
  const tid = await S(() => window.kh.S.project.tracks[0].id), [a, b] = [await slotId(0, 0), await slotId(0, 1)];
  await page.click(`[data-slotset="${a}"]`); await page.selectOption('#slot [data-role=sbars]', '1'); await page.selectOption('#slot [data-role=sfollow1]', 'next');
  expect((await page.textContent('#slot .sfollow .tip')).includes('⤳'), 'explication de l’enchaînement actif'); await page.click('#slot [data-act=close]'); await sleep(80);
  await S(() => { const t = window.kh.S.project.tracks[0]; t.slots[1].launch = { follow: 'stop', bars: 1 }; window.kh.commit(); }); await sleep(60);
  expect(await page.$(`.lcell[data-clip="${a}"] .lfol`), 'enchaînement non signalé sur la case');
  await page.click(`.lcell[data-clip="${a}"]`); await until(() => page.evaluate(t => window.kh.engine.liveActive.get(t)?.clipId, tid).then(x => x === a), 'départ', 3000);
  const since = await page.evaluate(t => window.kh.engine.liveActive.get(t).since, tid);
  await until(() => page.evaluate(t => window.kh.engine.liveActive.get(t)?.clipId, tid).then(x => x === b), 'le clip suivant ne s’enchaîne pas', 3000);
  expect(await page.evaluate(t => window.kh.engine.liveActive.get(t).since, tid) === since + 16, 'enchaînement hors de la mesure');
  await until(() => page.evaluate(t => !window.kh.engine.liveActive.has(t), tid), '« arrêter » ne coupe pas la piste', 3000);
  expect(await S(() => window.kh.engine.playing), 'les autres pistes doivent continuer (le transport tourne)');
  await S(() => window.kh.engine.stop());
  // Probabilité 0 % : l’action « sinon » (premier clip) prend la main, « au hasard » suit le tirage.
  await S(() => { const t = window.kh.S.project.tracks[0]; t.slots[0].launch = { follow: 'next', follow2: 'again', chance: 0, bars: 1 }; window.kh.engine.rnd = () => 0.5; window.kh.commit(); });
  await page.click(`.lcell[data-clip="${a}"]`); await until(() => page.evaluate(t => window.kh.engine.liveActive.get(t)?.since, tid).then(x => x !== undefined), 'départ', 3000);
  const s0 = await page.evaluate(t => window.kh.engine.liveActive.get(t).since, tid);
  await until(() => page.evaluate(([t, s]) => window.kh.engine.liveActive.get(t)?.since > s, [tid, s0]), 'l’action « sinon » ne se fait pas', 3000);
  expect(await page.evaluate(t => window.kh.engine.liveActive.get(t).clipId, tid) === a, '« rejouer » doit relancer le même clip');
  await S(() => { window.kh.engine.stop(); window.kh.engine.rnd = Math.random; });
  const f = await S(() => { const k = window.kh, t = { slots: [{ id: 'a' }, null, { id: 'b' }, { id: 'c' }] }; return ['next', 'prev', 'first', 'last', 'again', 'stop', 'none'].map(x => k.session.followTarget(t, 3, x, 0)).concat([k.session.followTarget(t, 0, 'any', 0.99), k.session.followTarget(t, 0, 'other', 0)]); });
  expect(JSON.stringify(f) === JSON.stringify([0, 2, 0, 3, 3, null, 'keep', 3, 2]), 'cibles des enchaînements : ' + JSON.stringify(f));
});
test('SE10', 'Vue Session', 'Scène avec tempo et signature : réglés dans ⋯, montrés sur la scène, appliqués à son lancement', async () => {
  await tab('live'); await S(() => { window.kh.S.project.bpm = 200; window.kh.S.project.liveQ = 1; window.kh.commit(); });
  await page.click('[data-sceneset="1"]'); await page.waitForSelector('#scene[open]');
  await page.fill('#scene [data-role=scname]', 'Refrain'); await page.press('#scene [data-role=scname]', 'Tab');
  await page.fill('#scene [data-role=scbpm]', '150'); await page.press('#scene [data-role=scbpm]', 'Tab');
  await page.selectOption('#scene [data-role=scsig]', '3/4'); await page.click('#scene [data-act=close]'); await sleep(80);
  const sc = await S(() => window.kh.S.project.scenes[1]);
  expect(sc.name === 'Refrain' && sc.bpm === 150 && sc.sig === 3 && sc.den === 4, 'réglages de la scène : ' + JSON.stringify(sc));
  expect((await page.textContent('.lscene[data-scene="1"]')).includes('Refrain') && (await page.textContent('.lscene[data-scene="1"] [data-role=sceneinfo]')) === '150 · 3/4', 'la scène ne montre pas ses réglages');
  await page.click('.lscene[data-scene="0"]'); await sleep(400); expect(await S(() => window.kh.S.project.bpm) === 200, 'la scène 1 ne doit pas changer le tempo');
  await page.click('.lscene[data-scene="1"]'); await until(() => S(() => window.kh.S.project.bpm === 150), 'le tempo de la scène ne s’applique pas', 3000);
  expect(await S(() => window.kh.bar()) === 12 && await page.inputValue('#sig') === '3', 'la signature 3/4 ne s’applique pas');
  // Tempo invalide : refusé (le champ se vide, la scène garde son tempo).
  await page.click('[data-sceneset="1"]'); await page.fill('#scene [data-role=scbpm]', '999'); await page.press('#scene [data-role=scbpm]', 'Tab');
  expect(await S(() => window.kh.S.project.scenes[1].bpm === undefined), 'un tempo hors limites doit être retiré'); await page.click('#scene [data-act=close]');
  await S(() => window.kh.engine.stop()); await page.selectOption('#sig', '4');
});
test('SE11', 'Vue Session', 'Scènes : ajouter, insérer, dupliquer (avec ses clips), supprimer ; la dernière ne peut pas partir', async () => {
  await tab('live'); const n = await S(() => window.kh.S.project.scenes.length);
  await page.click('[data-act=addscene]'); near(await page.$$eval('.lscene[data-scene]', e => e.length), n + 1, 0, 'scène ajoutée en bas');
  await page.click('[data-sceneset="0"]'); await page.click('#scene [data-act=scdup]'); await sleep(80);
  const r = await S(() => { const p = window.kh.S.project; return { n: p.scenes.length, a: p.tracks[0].slots[0], b: p.tracks[0].slots[1] }; });
  expect(r.n === n + 2 && r.b && r.b.name === r.a.name && r.b.id !== r.a.id, 'duplication de la scène 1 avec ses clips');
  await page.click('[data-sceneset="1"]'); await page.click('#scene [data-act=scadd]'); await sleep(80);
  expect(await S(() => window.kh.S.project.scenes.length === window.kh.S.project.tracks[0].slots.length && window.kh.S.project.tracks[0].slots[2] === null), 'insertion sous la scène 2');
  await page.click('[data-sceneset="2"]'); await page.click('#scene [data-act=scdel]'); await sleep(80);
  near(await S(() => window.kh.S.project.scenes.length), n + 2, 0, 'suppression');
  await page.keyboard.press('Control+z'); near(await S(() => window.kh.S.project.scenes.length), n + 3, 0, 'annulation de la suppression');
  await S(() => { const p = window.kh.S.project; p.scenes = [p.scenes[0]]; p.tracks.forEach(t => t.slots.length = 1); window.kh.commit(); }); await sleep(80);
  await page.click('[data-sceneset="0"]'); expect(await page.isDisabled('#scene [data-act=scdel]'), 'la dernière scène ne doit pas pouvoir être supprimée'); await page.click('#scene [data-act=close]');
});
test('SE12', 'Vue Session', 'Enregistrer une performance dans l’arrangement : scènes jouées, écrites à partir de la tête de lecture, tempo de scène compris ; annulable', async () => {
  await sessionAt(); await tab('live');
  await S(() => { const p = window.kh.S.project; p.scenes[1].bpm = 180; window.kh.engine.pos = 128; window.kh.commit(); });
  const before = await S(() => JSON.stringify(window.kh.S.project.tracks.map(t => t.clips)));
  await page.click('[data-act=perfrec]'); expect(await page.getAttribute('[data-act=perfrec]', 'aria-pressed') === 'true', 'bouton non armé');
  await page.click('.lscene[data-scene="0"]'); await until(() => S(() => window.kh.engine.liveActive.size > 0), 'scène 1', 3000);
  await until(() => S(() => window.kh.engine.currentStep() >= 30), 'deux mesures', 5000);
  await page.click('.lscene[data-scene="1"]'); await until(() => S(() => window.kh.S.project.bpm === 180), 'scène 2', 3000);
  await until(() => S(() => window.kh.engine.currentStep() >= 50), 'une mesure de plus', 5000);
  await page.click('[data-act=stopall]'); await sleep(200);
  const r = await S(() => { const p = window.kh.S.project, t = p.tracks[0]; return { bpm: p.bpm, tempos: p.tempos, clips: t.clips.filter(c => c.start >= 128 && c.start < 200).map(c => [c.start, c.len, c.name]) }; });
  expect(r.clips.length >= 2 && r.clips[0][0] === 128 && r.clips[0][2] === 'Beat' && r.clips.some(c => c[2] === 'Break'), 'clips écrits : ' + JSON.stringify(r.clips));
  const at = r.clips.find(c => c[2] === 'Break')[0];
  expect(at % 16 === 0 && at >= 128 + 32, 'le clip de la scène 2 doit commencer sur la mesure où elle a été lancée : ' + at);
  expect(r.bpm === 240 && r.tempos.some(m => m.s === at && m.bpm === 180), 'tempo de la scène dans l’arrangement : ' + JSON.stringify([r.bpm, r.tempos]));
  expect((await page.textContent('#toast')).includes('arrangement'), 'message de fin');
  await page.keyboard.press('Control+z'); expect(await S(() => JSON.stringify(window.kh.S.project.tracks.map(t => t.clips))) === before, 'Annuler doit retirer la performance');
  await page.click('[data-act=perfrec]'); expect(await page.getAttribute('[data-act=perfrec]', 'aria-pressed') === 'false', 'bouton non désarmé');
});
test('SE13', 'Vue Session', 'Armer l’enregistrement en plein jeu : la performance commence à la mesure en cours ; désarmer l’écrit aussitôt', async () => {
  await sessionAt(); await tab('live'); await S(() => { window.kh.engine.pos = 0; });
  await page.click('.lscene[data-scene="0"]'); await until(() => S(() => window.kh.engine.currentStep() >= 20), 'jeu', 5000);
  await page.click('[data-act=perfrec]'); const from = await S(() => window.kh.engine.perfRec?.start);
  expect(from === 16, 'départ de la performance : ' + from);
  await until(() => S(() => window.kh.engine.currentStep() >= 40), 'jeu', 5000); await page.click('[data-act=perfrec]'); await sleep(150);
  const c = await S(() => window.kh.S.project.tracks[0].clips.filter(c => c.start === 0 && c.len < 64).map(x => [x.start, x.len, x.offset, x.patLen]));
  // Le morceau écrit commence en mesure 2 du clip (motif décalé de 16 pas, modulo sa longueur), à la tête de lecture.
  expect(c.length === 1 && c[0][1] >= 20 && c[0][1] <= 32 && c[0][2] === 16 % c[0][3], 'morceau écrit : ' + JSON.stringify(c));
  expect(await S(() => window.kh.engine.playing), 'désarmer ne doit pas arrêter la musique'); await S(() => window.kh.engine.stop());
});
test('SE14', 'Vue Session', 'Fichier : grille, scènes et réglages de lancement gardés ; un ancien projet reçoit sa grille ; des cases abîmées sont écartées sans perdre le reste', async () => {
  await tab('live'); await S(() => { const p = window.kh.S.project; p.scenes[0].bpm = 99; p.scenes[0].name = 'Intro'; p.tracks[1].slots[0].launch = { mode: 'toggle', follow: 'next', chance: 0.5 }; window.kh.commit(); });
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'session.khm'); await dl.saveAs(f);
  const saved = JSON.parse(fs.readFileSync(f, 'utf8'));
  expect(saved.project.scenes[0].bpm === 99 && saved.project.tracks[1].slots[0].launch.mode === 'toggle', 'grille absente du fichier');
  await newBlank(); await page.setInputFiles('#fProj', f); await sleep(400); await tab('live');
  const r = await S(() => { const p = window.kh.S.project; return { n: p.scenes[0].name, l: p.tracks[1].slots[0].launch }; });
  expect(r.n === 'Intro' && r.l.follow === 'next' && r.l.chance === 0.5, 'réglages relus : ' + JSON.stringify(r));
  expect((await page.textContent('.lscene[data-scene="0"]')).includes('Intro'), 'nom de scène affiché');
  // Cases abîmées.
  saved.project.tracks[1].slots[1] = { nope: 1 }; saved.project.tracks[1].slots[0].launch = 'x'; saved.project.scenes[1].bpm = -5;
  const g = path.join(TMP, 'session-bad.khm'); fs.writeFileSync(g, JSON.stringify(saved)); await page.setInputFiles('#fProj', g); await sleep(400);
  const q = await S(() => { const p = window.kh.S.project; return { s1: p.tracks[1].slots[1], l: p.tracks[1].slots[0]?.launch, bpm: p.scenes[1].bpm, n: p.tracks[1].slots[0]?.name }; });
  expect(q.s1 === null && q.l === undefined && q.bpm === undefined && !!q.n, 'nettoyage : ' + JSON.stringify(q));
  // Ancien projet (sans grille) : la grille est recréée depuis l’arrangement.
  delete saved.project.scenes; saved.project.tracks.forEach(t => delete t.slots); const o = path.join(TMP, 'old-session.khm'); fs.writeFileSync(o, JSON.stringify(saved));
  await page.setInputFiles('#fProj', o); await sleep(400); await tab('editor'); await tab('live');
  expect(await S(() => window.kh.S.project.tracks[0].slots[0]?.name === 'Beat'), 'grille non recréée');
});
test('SE15', 'Vue Session', 'Éditer un clip de la grille : « Modifier les notes » ouvre l’éditeur ; scinder est refusé ; supprimer vide la case', async () => {
  await tab('live'); const id = await slotId(1, 0);
  await page.click(`[data-slotset="${id}"]`); await page.click('#slot [data-act=sedit]'); await sleep(150);
  expect(await S(() => window.kh.S.tab === 'editor' && window.kh.S.selClip) === id, 'l’éditeur ne montre pas le clip de la grille');
  expect(await page.inputValue('#panel .cname-in') === await S(() => window.kh.S.project.tracks[1].slots[0].name), 'nom du clip dans l’éditeur');
  await page.click('#panel [data-act=split]'); expect((await page.textContent('#toast')).includes('vue Session'), 'scinder doit expliquer le refus');
  await page.click('#panel [data-act=dup]'); await sleep(80);
  expect(await S(() => window.kh.S.project.tracks[1].slots.filter(c => c && c.name === window.kh.S.project.tracks[1].slots[0].name).length) === 2, 'dupliquer doit poser la copie dans une case');
  await S(() => { window.kh.S.selClip = window.kh.S.project.tracks[1].slots[0].id; window.kh.emit(); });
  await page.click('#panel [data-act=del]'); await sleep(80);
  expect(await S(() => window.kh.S.project.tracks[1].slots[0] === null && window.kh.S.project.tracks[1].clips.length > 0), 'supprimer doit vider la case, sans toucher l’arrangement');
});
test('SE16', 'Vue Session', 'Accessibilité : cases et ⋯ nommées, Échap ferme les réglages, ⋯ de 44 px au doigt, clic droit ouvre les réglages', async () => {
  await tab('live');
  const labels = await page.$$eval('.lslot [data-slotset], .lslot [data-sceneset], .lempty', l => l.map(e => e.getAttribute('aria-label') || ''));
  expect(labels.length > 10 && labels.every(x => x.length > 4), 'boutons sans nom : ' + labels.filter(x => x.length <= 4).length);
  const id = await slotId(1, 0); await page.click(`.lcell[data-clip="${id}"]`, { button: 'right' }); await page.waitForSelector('#slot[open]');
  expect(await page.evaluate(() => document.activeElement?.dataset.role) === 'smode', 'le focus doit aller sur le mode de lancement');
  await page.keyboard.press('Escape'); await sleep(80); expect(!(await page.$('#slot[open]')), 'Échap ne ferme pas les réglages');
  expect(!(await S(() => window.kh.engine.playing)), 'le clic droit ne doit pas lancer le clip');
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
  try {
    const pg = await ctx2.newPage(); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg);
    await pg.tap('#tabs [data-tab=live]'); await pg.waitForSelector('.lset');
    const w = await pg.$$eval('.lslot .lset', l => Math.min(...l.map(e => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height))));
    expect(w >= 44, 'boutons ⋯ trop petits au doigt : ' + w);
    await pg.tap('.lslot .lset >> nth=1'); await pg.waitForSelector('#slot[open], #scene[open]'); await pg.waitForTimeout(450);   // fin de l’animation d’ouverture
    const h = await pg.$$eval('dialog[open] select', l => Math.min(...l.map(e => e.getBoundingClientRect().height))); expect(h >= 44, 'menus des réglages trop petits au doigt : ' + h);
  } finally { await ctx2.close(); }
});
test('SE17', 'Vue Session', 'Trois langues : réglages d’une case et d’une scène, bouton d’enregistrement de la performance', async () => {
  for (const [l, a, b, c] of [['en', 'Launch mode', 'Scene 1 settings', 'Record to arrangement'], ['es', 'Modo de lanzamiento', 'Ajustes de la escena 1', 'Grabar en el arreglo'], ['fr', 'Lancement', 'Réglages de la scène 1', 'Enregistrer dans l’arrangement']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await tab('live');
    expect((await page.textContent('[data-act=perfrec]')).includes(c), `bouton de performance (${l})`);
    await page.click('[data-slotset] >> nth=0'); expect((await page.textContent('#slot')).includes(a), `réglages d’une case (${l})`); await page.keyboard.press('Escape');
    await page.click('[data-sceneset="0"]'); expect((await page.textContent('#scene h2')) === b, `réglages d’une scène (${l})`); await page.keyboard.press('Escape');
  }
});


// ============ V24 : racks, pads, sampler, modulateurs ============
/** Rendu d'une seule piste d'instrument (son pur tenu, la à 220 Hz) après `src` (code : p = projet, tr = piste, k = kh), mesuré par fenêtres. */
const tone24 = (src, wins, len = 32, notes) => page.evaluate(async ([src, wins, len, notes]) => {
  const k = window.kh, p = window.qa.only(1, (p, tr) => { eval(window.__PURE); p.bpm = 120; tr.rev = 0; tr.dly = 0; tr.pan = 0; tr.filter = 0; const c = tr.clips[0]; c.len = len; c.patLen = len; c.offset = 0; c.notes = notes || [{ p: 57, s: 0, l: len, v: 1 }]; (new Function('p', 'tr', 'k', src))(p, tr, k); });
  return window.qa.wins(p, wins);
}, [src, wins, len, notes]);
const rackOn = (preset, ti = 1) => page.evaluate(([preset, ti]) => { const k = window.kh, tr = k.S.project.tracks[ti]; tr.inserts = [preset ? k.v24.racks.RACK_PRESETS[preset]() : k.v24.racks.newRack()]; k.commit(); k.showRack(tr.id); }, [preset, ti]);

test('RK01', 'Racks', 'Ajouter un rack depuis la liste des effets : une chaîne, huit macros, annulable', async () => {
  await S(() => window.kh.showRack(window.kh.S.project.tracks[1].id)); await page.waitForSelector('#fx[open]');
  expect(await page.$('#fx [data-role=rackfx] option[value=rack]'), 'le groupe Racks manque dans la liste');
  await page.selectOption('#fx [data-role=fxadd]', 'rack');
  const r = await S(() => { const i = window.kh.S.project.tracks[1].inserts[0]; return i && { type: i.type, chains: i.chains.length, macros: i.macros.length }; });
  expect(r && r.type === 'rack' && r.chains === 1 && r.macros === 8, 'rack créé : ' + JSON.stringify(r));
  near(await page.$$eval('#fx .rchain', e => e.length), 1, 0, 'chaînes affichées'); near(await page.$$eval('#fx .macro', e => e.length), 8, 0, 'macros affichées');
  expect(await page.$eval('#fx [data-act=chdel]', e => e.disabled), 'la dernière chaîne ne doit pas se supprimer');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z');
  near(await S(() => window.kh.S.project.tracks[1].inserts.length), 0, 0, 'Annuler retire le rack');
});
test('RK02', 'Racks', 'Un rack vide laisse passer le son tel quel ; un rack « Compression parallèle » le change, sans valeur invalide', async () => {
  const dry = (await tone24('', [[0.5, 3.5]]))[0];
  const id = (await tone24('tr.inserts = [k.v24.racks.newRack()];', [[0.5, 3.5]]))[0];
  near(id.l / dry.l, 1, 0.02, 'un rack vide doit être transparent');
  const st = await page.evaluate(() => { const k = window.kh, p = window.qa.only(1, (p, tr) => { eval(window.__PURE); tr.inserts = [k.v24.racks.RACK_PRESETS.parallel()]; }); return window.qa.stats(p); });
  expect(st.bad === 0 && st.peak > 0.01, 'rendu du rack : ' + JSON.stringify(st));
  const par = (await tone24('tr.inserts = [k.v24.racks.RACK_PRESETS.parallel()];', [[0.5, 3.5]]))[0];
  expect(Math.abs(par.l / dry.l - 1) > 0.05, `le rack ne change rien (${(par.l / dry.l).toFixed(3)})`);
});
test('RK03', 'Racks', 'Chaînes : ajouter, renommer, couper, régler le volume, supprimer', async () => {
  await rackOn(null); await page.waitForSelector('#fx .rchain');
  await page.click('#fx [data-act=chadd]'); near(await page.$$eval('#fx .rchain', e => e.length), 2, 0, 'chaîne ajoutée');
  await page.fill('#fx .rchain >> nth=1 >> [data-role=chname]', 'Sale'); await page.press('#fx .rchain >> nth=1 >> [data-role=chname]', 'Tab');
  expect(await S(() => window.kh.S.project.tracks[1].inserts[0].chains[1].name) === 'Sale', 'nom non enregistré');
  await page.click('#fx .rchain >> nth=1 >> [data-act=chon]');
  expect(await S(() => window.kh.S.project.tracks[1].inserts[0].chains[1].on === false), 'chaîne non coupée');
  expect(await page.$('#fx .rchain.off'), 'chaîne coupée non signalée');
  await setSlider('#fx .rchain >> nth=0', 'Volume', 0.5); near(await S(() => window.kh.S.project.tracks[1].inserts[0].chains[0].vol), 0.5, 0, 'volume de la chaîne');
  // Deux chaînes identiques à 50 % = le son d'origine ; une seule à 50 % = moitié moins fort.
  const both = (await tone24('const r = k.v24.racks.newRack(); r.chains.push({ ...k.v24.racks.newRack().chains[0] }); r.chains.forEach(c => { c.vol = 0.5; }); tr.inserts = [r];', [[0.5, 3.5]]))[0];
  const one = (await tone24('const r = k.v24.racks.newRack(); r.chains[0].vol = 0.5; tr.inserts = [r];', [[0.5, 3.5]]))[0];
  const dry = (await tone24('', [[0.5, 3.5]]))[0];
  near(both.l / dry.l, 1, 0.03, 'deux chaînes en parallèle s’additionnent'); near(one.l / dry.l, 0.5, 0.03, 'volume d’une chaîne');
  await page.click('#fx .rchain >> nth=1 >> [data-act=chdel]'); near(await page.$$eval('#fx .rchain', e => e.length), 1, 0, 'chaîne supprimée');
  for (let i = 0; i < 6; i++) if (!(await page.$eval('#fx [data-act=chadd]', e => e.disabled))) await page.click('#fx [data-act=chadd]');
  near(await S(() => window.kh.S.project.tracks[1].inserts[0].chains.length), 6, 0, 'six chaînes au plus');
});
test('RK04', 'Racks', 'Effets d’une chaîne : s’ouvrent dans la fenêtre des effets, pas de rack ni de plugin dedans, retour au rack', async () => {
  await rackOn(null); await page.click('#fx [data-act=chopen]');
  await page.waitForSelector('#fx [data-act=rackback]');
  expect((await page.textContent('#fx h2')).includes('Rack'), 'titre de la chaîne : ' + await page.textContent('#fx h2'));
  expect(await page.$('#fx [data-role=virtfx]'), 'explication de la chaîne absente');
  expect(!(await page.$('#fx [data-role=rackfx]')), 'pas de rack dans un rack');
  expect(!(await page.$('#fx option[value^="wam:"]')), 'pas de plugin dans une chaîne');
  expect(!(await page.$('#fx [data-role=mods]')), 'pas de modulateurs dans une chaîne');
  await page.selectOption('#fx [data-role=fxadd]', 'delay');
  near(await S(() => window.kh.S.project.tracks[1].inserts[0].chains[0].inserts.length), 1, 0, 'effet ajouté dans la chaîne');
  await page.click('#fx [data-act=rackback]'); await page.waitForSelector('#fx .rchain');
  expect((await page.textContent('#fx [data-act=chopen]')).includes('(1)'), 'nombre d’effets de la chaîne');
  // L'écho est audible : la queue après la fin de la note n'est plus silencieuse.
  const tail = await tone24('const r = k.v24.racks.newRack(); const d = k.newInsert("delay"); d.p.fb = 0.6; d.p.mix = 1; r.chains[0].inserts.push(d); tr.inserts = [r];', [[2.2, 3]], 8, [{ p: 57, s: 0, l: 4, v: 1 }]);
  const dry = await tone24('', [[2.2, 3]], 8, [{ p: 57, s: 0, l: 4, v: 1 }]);
  expect(tail[0].l > dry[0].l * 3 + 0.001, `écho de la chaîne inaudible (${dry[0].l.toFixed(4)} → ${tail[0].l.toFixed(4)})`);
});
test('RK05', 'Racks', 'Macro : relier un réglage, la tourner change le son, bornes modifiables, lien retiré', async () => {
  await page.evaluate(() => { const k = window.kh, tr = k.S.project.tracks[1], r = k.v24.racks.newRack(), g = k.newInsert('gain'); r.chains[0].inserts.push(g); tr.inserts = [r]; k.commit(); k.showRack(tr.id); });
  await page.waitForSelector('#fx .macro');
  const opt = await page.$eval('#fx .macro >> nth=0 >> [data-role=mlink]', s => s.options[1].value);
  await page.selectOption('#fx .macro >> nth=0 >> [data-role=mlink]', opt);
  near(await page.$$eval('#fx .macro >> nth=0 >> .mlinkrow', e => e.length), 1, 0, 'lien affiché');
  await page.fill('#fx [data-role=lmin]', '-24'); await page.press('#fx [data-role=lmin]', 'Tab');
  await page.fill('#fx [data-role=lmax]', '0'); await page.press('#fx [data-role=lmax]', 'Tab');
  const m = await S(() => window.kh.S.project.tracks[1].inserts[0].macros[0].maps[0]); expect(m && m.min === -24 && m.max === 0 && m.k === 'gain', 'lien : ' + JSON.stringify(m));
  const lv = async v => { await setSlider('#fx .macro >> nth=0', 'Macro 1', v); return (await page.evaluate(async () => { const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)), tr = p.tracks[1]; p.tracks = [tr]; eval(window.__PURE); tr.rev = 0; tr.dly = 0; tr.clips = [tr.clips[0]]; const c = tr.clips[0]; c.len = 16; c.notes = [{ p: 57, s: 0, l: 16, v: 1 }]; return window.qa.wins(p, [[0.5, 1.8]]); }))[0].l; };
  const lo = await lv(0), hi = await lv(1);
  near(20 * Math.log10(hi / lo), 24, 1.5, 'la macro doit faire varier le gain de 24 dB');
  await page.click('#fx [data-act=lunlink]'); near(await S(() => window.kh.S.project.tracks[1].inserts[0].macros[0].maps.length), 0, 0, 'lien non retiré');
});
test('RK06', 'Racks', 'Les macros s’automatisent : une courbe sur la macro fait varier le son pendant la lecture et à l’export', async () => {
  const src = 'const r = k.v24.racks.newRack(), g = k.newInsert("gain"); r.chains[0].inserts.push(g); r.macros[0].maps.push({ chain: r.chains[0].id, ins: g.id, k: "gain", min: -24, max: 0 }); tr.inserts = [r]; tr.auto = { ["ins:" + r.id + ":m1"]: [{ s: 0, v: 0 }, { s: 31.9, v: 0 }, { s: 32, v: 1 }, { s: 64, v: 1 }] };';
  const w = await tone24(src, [[0.5, 3.5], [4.5, 7.5]], 64);
  near(20 * Math.log10(w[1].l / w[0].l), 24, 1.5, 'la courbe d’automation de la macro');
  // La macro apparaît dans la liste des courbes d'automation de la piste.
  await rackOn('space'); const opts = await page.evaluate(() => { const k = window.kh, tr = k.S.project.tracks[1]; return [...document.querySelectorAll('#fx .macro')].length && k.v24.mods.modTargets(tr).filter(x => x.endsWith(':m1')); });
  expect(opts.length === 1, 'macro 1 modulable et automatisable : ' + opts);
});
test('RK07', 'Racks', 'Préréglages : charger un rack d’usine, enregistrer le sien dans « Mes racks », le recharger sur une autre piste', async () => {
  await S(() => { try { localStorage.removeItem('kh-racks'); } catch { } });
  await rackOn(null); await page.selectOption('#fx [data-role=rackpreset]', 'f:space');
  const sp = await S(() => { const r = window.kh.S.project.tracks[1].inserts[0]; return [r.chains.length, r.macros[0].name, r.macros.filter(m => m.maps.length).length]; });
  expect(sp[0] === 3 && sp[1] === 'Espace' && sp[2] === 3, 'rack « Espace » : ' + sp);
  near(await page.$$eval('#fx .rchain', e => e.length), 3, 0, 'chaînes du préréglage affichées');
  await page.click('#fx [data-act=racksave]'); await answer('Mon espace');
  expect(await S(() => JSON.parse(localStorage.getItem('kh-racks') || '[]').some(x => x.name === 'Mon espace')), 'rack non enregistré');
  await page.keyboard.press('Escape'); await rackOn(null, 2);
  expect(await page.$('#fx [data-role=rackmine] option'), '« Mes racks » absent de la liste');
  await page.selectOption('#fx [data-role=rackpreset]', 'm:0');
  const a = await S(() => { const p = window.kh.S.project, x = p.tracks[1].inserts[0], y = p.tracks[2].inserts[0]; return { n: y.chains.length, sameIds: x.chains[0].id === y.chains[0].id, linked: y.macros[0].maps.every(m => y.chains.some(c => c.id === m.chain)) }; });
  expect(a.n === 3 && !a.sameIds && a.linked, 'rack rechargé : ' + JSON.stringify(a));
  await S(() => { try { localStorage.removeItem('kh-racks'); } catch { } });
});
test('RK08', 'Racks', 'Un rack survit à l’enregistrement du projet et à l’annulation ; supprimer un effet retire les liens des macros', async () => {
  await rackOn('split');
  const text = await S(() => JSON.stringify(window.kh.S.project));
  const back = await page.evaluate(t => { const k = window.kh, p = JSON.parse(t); k.S.project = p; k.commit(); return k.S.project.tracks[1].inserts[0].macros[1].maps.length; }, text);
  near(back, 1, 0, 'liens de macro après rechargement');
  await page.evaluate(() => window.kh.showRack(window.kh.S.project.tracks[1].id));
  await page.click('#fx .rchain >> nth=1 >> [data-act=chopen]'); await page.waitForSelector('#fx [data-act=rackback]');
  near(await page.$$eval('#fx .fxcard', e => e.length), 2, 0, 'effets de la chaîne « Aigus »');
  await page.click('#fx .fxcard >> nth=1 >> [data-act=fxdel]');
  await page.click('#fx [data-act=rackback]');
  expect(await S(() => window.kh.S.project.tracks[1].inserts[0].macros[1].maps.length) === 0, 'le lien vers l’effet supprimé doit disparaître');
});

test('PK01', 'Pads (V24)', 'Groupe d’étouffement : la charleston fermée coupe la charleston ouverte', async () => {
  const hat = choke => page.evaluate(async choke => {
    const k = window.kh, p = JSON.parse(JSON.stringify(k.S.project)); p.tracks = [p.tracks[0]]; const t = p.tracks[0]; t.rev = 0; t.dly = 0; t.clips = [t.clips[0]]; const c = t.clips[0]; c.len = 16; c.patLen = 16;
    c.drums = c.drums.map((r, i) => r.map((_, s) => +((i === 4 && s === 0) || (i === 3 && s === 2))));
    if (choke) t.padFx = { 3: { vol: 1, tune: 0, pan: 0, choke: 1 }, 4: { vol: 1, tune: 0, pan: 0, choke: 1 } };
    return (await window.qa.wins(p, [[0.33, 0.6]]))[0].l;
  }, choke);
  const open = await hat(false), cut = await hat(true);
  expect(cut < open * 0.6, `la charleston ouverte continue (${open.toFixed(4)} → ${cut.toFixed(4)})`);
  await page.click('[data-view=pads]'); await page.click('.pad[data-pad="4"] [data-act=padfx]');
  await page.selectOption('.padfx [data-role=padchoke]', '2'); near(await S(() => window.kh.S.project.tracks[0].padFx[4].choke), 2, 0, 'groupe choisi dans le panneau');
  expect(await page.$('.pad.tuned[data-pad="4"]'), 'pad réglé non repéré');
  await page.selectOption('.padfx [data-role=padchoke]', '0'); expect(await S(() => !(window.kh.S.project.tracks[0].padFx || {})[4]), 'sans groupe, le pad revient à l’origine');
});
