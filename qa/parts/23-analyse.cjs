// Partie 24/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('SEP11', 'Analyse', 'Écouter une piste seule : le son sort, une autre piste remplace la première, un second appui arrête, fermer la fenêtre coupe', async () => {
  await S(() => { const p = window.kh.S.project; p.tracks.forEach(t => { t.mute = true; }); window.kh.commit(); });
  await stOpen(); await stLoad({ dur: 10 }); await stRun();
  const pressed = () => page.$$eval('#stView [data-stem]', rs => rs.filter(r => r.querySelector('[data-role=listen]').getAttribute('aria-pressed') === 'true').map(r => r.dataset.stem));
  await page.click('[data-stem="vocals"] [data-role=listen]');
  expect(JSON.stringify(await pressed()) === '["vocals"]', 'Voix enfoncée seule');
  const lv = await S(() => window.qa.level(500)); expect(lv > 0.05, `aucun son à l'écoute de la voix (${lv})`);
  expect((await page.textContent('[data-stem="vocals"] [data-role=listen]')).includes('Arrêter'), 'le bouton devient Arrêter');
  await page.click('[data-stem="drums"] [data-role=listen]');
  expect(JSON.stringify(await pressed()) === '["drums"]', 'Batterie remplace Voix');
  expect(await S(() => window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.playing()) === 'drums', 'lecture de la batterie');
  await page.click('[data-stem="drums"] [data-role=listen]');
  expect((await pressed()).length === 0, 'second appui : arrêt');
  await sleep(300); const off = await stPeak(); expect(off < 0.005, `le son continue après l'arrêt (${off})`);
  await page.click('[data-stem="bass"] [data-role=listen]'); await sleep(200);
  await page.keyboard.press('Escape'); await sleep(300);
  expect(await S(() => window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.playing()) === null, 'fermer la fenêtre arrête l\'écoute');
  const off2 = await stPeak(); expect(off2 < 0.005, `le son continue après la fermeture (${off2})`);
});
test('SEP12', 'Analyse', 'Écouter au clavier : Tab jusqu\'au bouton, Entrée lance, Espace arrête ; boutons assez grands pour le doigt', async () => {
  await stOpen(); await stLoad({ dur: 6 }); await stRun();
  const sizes = await page.$$eval('#stView button', bs => bs.map(b => b.getBoundingClientRect().height));
  expect(sizes.every(h => h >= 44), 'boutons trop petits ' + sizes.join(','));
  await page.focus('[data-stem="bass"] [data-role=listen]'); await page.keyboard.press('Enter');
  expect(await page.getAttribute('[data-stem="bass"] [data-role=listen]', 'aria-pressed') === 'true', 'Entrée lance l\'écoute');
  expect(await page.evaluate(() => document.activeElement?.closest('[data-stem]')?.dataset.stem) === 'bass', 'le focus reste sur le bouton');
  await page.keyboard.press('Space');
  expect(await page.getAttribute('[data-stem="bass"] [data-role=listen]', 'aria-pressed') === 'false', 'Espace arrête l\'écoute');
  expect((await page.getAttribute('[data-stem="bass"] [data-role=listen]', 'aria-label')).includes('Basse'), 'nom accessible du bouton');
  await page.keyboard.press('Escape');
});
test('SEP13', 'Analyse', 'Ajouter la basse au morceau : une piste audio « Basse » au début, avec le son séparé ; Ctrl+Z la retire', async () => {
  await stOpen(); await stLoad({ dur: 6, name: 'chanson.mp3' }); await stRun();
  const n0 = await S(() => window.kh.S.project.tracks.length);
  await page.click('[data-stem="bass"] [data-role=add]');
  const r = await S(() => { const k = window.kh, p = k.S.project, tr = p.tracks[p.tracks.length - 1], c = tr.clips[0], b = k.buffers.get(c.bufferId); return { n: p.tracks.length, type: tr.type, name: tr.name, clip: c.name, start: c.start, same: b === k.analysis.AN.result.stems.bass, len: c.len, want: Math.ceil(b.duration / (60 / p.bpm / 4)) }; });
  expect(r.n === n0 + 1 && r.type === 'audio' && r.name === 'Basse' && r.start === 0 && r.same, JSON.stringify(r));
  expect(r.clip === 'chanson · Basse' && r.len === r.want, 'nom ou durée du clip ' + JSON.stringify(r));
  expect((await page.textContent('#toast')).includes('Basse'), 'message de confirmation');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z');
  expect(await S(() => window.kh.S.project.tracks.length) === n0, 'Ctrl+Z retire la piste ajoutée');
});
test('SEP14', 'Analyse', 'Ajouter les quatre pistes : quatre pistes audio d\'un coup, qu\'on entend en lecture ; un seul Ctrl+Z les retire', async () => {
  await stOpen(); await stLoad({ dur: 6 }); await stRun();
  const n0 = await S(() => window.kh.S.project.tracks.length);
  await page.click('#stAddAll');
  await until(async () => !(await page.evaluate(() => document.getElementById('analyze')?.open)), 'ajout terminé');
  const names = await S(() => window.kh.S.project.tracks.slice(-4).map(t => t.type + ':' + t.name));
  expect(JSON.stringify(names) === JSON.stringify(['audio:Voix', 'audio:Batterie', 'audio:Basse', 'audio:Autres instruments']), 'pistes ' + names.join(', '));
  expect((await page.textContent('#toast')).includes('4 pistes ajoutées'), 'message');
  expect(!(await page.evaluate(() => document.getElementById('analyze')?.open)), 'la fenêtre se ferme sur le morceau');
  const st = await S(() => { const p = JSON.parse(JSON.stringify(window.kh.S.project)); p.tracks = p.tracks.slice(-4); return window.qa.stats(p); });
  expect(st.rms > 0.02 && !st.bad, `les pistes ajoutées ne s'entendent pas au rendu (${JSON.stringify(st)})`);
  await page.keyboard.press('Control+z');
  expect(await S(() => window.kh.S.project.tracks.length) === n0, 'un Ctrl+Z retire les quatre pistes');
});
test('SEP33', 'Analyse', 'Ajouter des pistes séparées se voit : le message passe au-dessus de la fenêtre, « ✓ Dans le morceau » sur la piste ajoutée, « Ajout en cours… » puis fermeture pour toutes les pistes ; en anglais et en espagnol aussi', async () => {
  await stOpen(); await stLoad({ dur: 4, name: 'chanson.mp3' }); await stRun();
  await page.click('[data-stem="bass"] [data-role=add]');
  expect((await page.textContent('[data-stem="bass"] [data-role=add]')).includes('Dans le morceau'), 'état de la piste ajoutée');
  expect((await page.textContent('[data-stem="vocals"] [data-role=add]')).includes('Ajouter au morceau'), 'les autres restent à ajouter');
  // le message doit être réellement visible, pas caché sous la fenêtre (elle passe au-dessus de tout)
  // (le message laisse passer les clics, donc on vérifie qu'il est dans la couche du dessus, montré après la fenêtre)
  await page.waitForTimeout(400); // fin de l'apparition en fondu (le message monte de 30 px)
  const top = await page.evaluate(() => { const el = document.getElementById('toast'), r = el.getBoundingClientRect(), cs = getComputedStyle(el); return { modal: !!document.querySelector('dialog:modal'), top: el.matches(':popover-open'), w: r.width, inView: r.bottom <= innerHeight && r.top >= 0, disp: cs.display, text: el.textContent }; });
  expect(top.modal && top.top && top.w > 0 && top.inView && top.disp !== 'none' && top.text.includes('Basse'), 'message caché par la fenêtre ' + JSON.stringify(top));
  const n0 = await S(() => window.kh.S.project.tracks.length);
  // l'état « Ajout en cours… » est posé avant le gros travail (une image au moins)
  const busy = await page.evaluate(() => new Promise(r => { const b = document.getElementById('stAddAll'); b.click(); r({ txt: b.textContent, dis: b.disabled }); }));
  expect(busy.txt.includes('Ajout en cours') && busy.dis, 'bouton occupé ' + JSON.stringify(busy));
  await until(async () => !(await page.evaluate(() => document.getElementById('analyze')?.open)), 'fenêtre fermée après l\'ajout');
  expect(await S(() => window.kh.S.project.tracks.length) === n0 + 4, 'quatre pistes ajoutées');
  const vis = await page.evaluate(() => { const el = document.getElementById('toast'), r = el.getBoundingClientRect(); return el.classList.contains('show') && r.width > 0 && getComputedStyle(el).display !== 'none' && el.textContent.includes('4 pistes'); });
  expect(vis, 'message visible une fois la fenêtre fermée');
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  for (const [l, busyTxt, inSong] of [['en', 'Adding…', '✓ In the song'], ['es', 'Añadiendo…', '✓ En la canción']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await stOpen();
    await page.click('[data-stem="vocals"] [data-role=add]');
    expect((await page.textContent('[data-stem="vocals"] [data-role=add]')).includes(inSong), `piste ajoutée en ${l}`);
    const b = await page.evaluate(() => new Promise(r => { const b = document.getElementById('stAddAll'); b.click(); r(b.textContent); }));
    expect(b.includes(busyTxt), `bouton occupé en ${l} : ${b}`);
    await until(async () => !(await page.evaluate(() => document.getElementById('analyze')?.open)), `fermeture en ${l}`);
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  }
  await page.evaluate(() => window.kh.setLang('fr'));
});
/** Bouton « Ajouter au morceau » sous un résultat d'analyse (0.35.0) : vraiment visible à l'écran, pas seulement présent. */
async function ajSeen(sel) {
  await page.locator(sel).scrollIntoViewIfNeeded();
  return page.evaluate(sel => {
    const el = document.querySelector(sel); if (!el) return { ok: false, why: 'absent' };
    const r = el.getBoundingClientRect(), d = el.closest('dialog'), dr = d ? d.getBoundingClientRect() : { top: 0, bottom: innerHeight, left: 0, right: innerWidth };
    const cs = getComputedStyle(el), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const res = { h: Math.round(r.height), w: Math.round(r.width), inView: r.top >= Math.max(0, dr.top) - 1 && r.bottom <= Math.min(innerHeight, dr.bottom) + 1 && r.left >= 0 && r.right <= innerWidth + 1,
      onTop: !!hit && (hit === el || el.contains(hit)), vis: cs.visibility !== 'hidden' && +cs.opacity > 0.5 && cs.display !== 'none', text: el.textContent };
    return { ...res, ok: res.h >= 44 && res.w > 0 && res.inView && res.onTop && res.vis };
  }, sel);
}
const ajToast = () => page.evaluate(() => { const el = document.getElementById('toast'), r = el.getBoundingClientRect(); return { top: el.matches(':popover-open'), inView: r.width > 0 && r.top >= 0 && r.bottom <= innerHeight, text: el.textContent }; });
const AJ_BASS = [[40, 0.5, 0.45], [43, 1, 0.45], [45, 1.5, 0.45], [47, 2, 0.95]];
test('AJ01', 'Analyse', 'Basse → notes : « Ajouter au morceau » est visible juste sous « N notes, de … à … » ; le toucher ajoute la piste Basse, la ligne confirme « ✓ Ajoutée au morceau », le message passe au-dessus de la fenêtre ; Ctrl+Z la retire', async () => {
  await menu('bAnalyze'); await poSound(AJ_BASS, 3.5, 'bass'); await S(() => { window.kh.analysis.AN.result.bpm = 120; });
  expect(!(await page.$('#analyze [data-add]')), 'aucun bouton d\'ajout avant l\'analyse');
  await poRun('bass-notes');
  const sel = '[data-an="bass-notes"] [data-add="bass"] [data-role=add]';
  await page.waitForSelector(sel);
  const seen = await ajSeen(sel);
  expect(seen.ok && seen.text.includes('Ajouter au morceau'), 'bouton pas visible à l\'écran ' + JSON.stringify(seen));
  // juste sous le résumé des notes, pas en bas de la fenêtre
  const gap = await page.evaluate(sel => { const se = document.querySelector('[data-an="bass-notes"] [data-role=summary]'), s = se.getBoundingClientRect(), b = document.querySelector(sel).getBoundingClientRect(), p = document.getElementById('anParts').getBoundingClientRect(); return { next: se.nextElementSibling?.dataset.add === 'bass', below: Math.round(b.top - s.bottom), beforeList: b.bottom < p.top }; }, sel);
  expect(gap.next && gap.below >= 0 && gap.below <= 48 && gap.beforeList, 'place du bouton ' + JSON.stringify(gap));
  const n0 = await S(() => window.kh.S.project.tracks.length);
  await page.click(sel);
  const tr = await S(() => { const p = window.kh.S.project, tr = p.tracks[p.tracks.length - 1]; return { n: p.tracks.length, name: tr.name, preset: tr.synth && tr.synth.preset, notes: tr.clips[0].notes.length }; });
  expect(tr.n === n0 + 1 && tr.name === 'Basse' && tr.preset === 'r_ebass' && tr.notes === 4, JSON.stringify(tr));
  const st = await ajSeen('[data-an="bass-notes"] [data-add="bass"] [data-role=added]').catch(() => null);
  expect(await page.textContent('[data-an="bass-notes"] [data-role=added]') === '✓ Ajoutée au morceau : une nouvelle piste en bas de la liste des pistes', 'confirmation');
  expect(st && st.inView && st.vis, 'confirmation visible ' + JSON.stringify(st));
  expect((await page.textContent(sel)) === 'Ajouter encore', 'le bouton devient « Ajouter encore »');
  expect(await page.evaluate(sel => document.activeElement === document.querySelector(sel), sel), 'le focus reste sur le bouton');
  await page.waitForTimeout(400);
  const tt = await ajToast();
  expect(tt.top && tt.inView && tt.text.includes('Basse'), 'message caché ' + JSON.stringify(tt));
  expect(await page.evaluate(() => document.getElementById('analyze').open), 'la fenêtre reste ouverte pour ajouter d\'autres parties');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z');
  expect(await S(() => window.kh.S.project.tracks.length) === n0, 'Ctrl+Z retire la piste');
});
test('AJ02', 'Analyse', 'Au clavier : Entrée sur « Ajouter au morceau » ajoute la basse, Entrée sur « Ajouter encore » en ajoute une seconde ; deux Ctrl+Z les retirent', async () => {
  await menu('bAnalyze'); await poSound(AJ_BASS, 3.5, 'bass'); await poRun('bass-notes');
  const sel = '[data-an="bass-notes"] [data-add="bass"] [data-role=add]';
  await page.waitForSelector(sel);
  const n0 = await S(() => window.kh.S.project.tracks.length);
  await page.focus(sel); await page.keyboard.press('Enter');
  expect(await S(() => window.kh.S.project.tracks.length) === n0 + 1, 'Entrée ajoute la piste');
  expect(await page.evaluate(() => document.activeElement?.textContent) === 'Ajouter encore', 'focus gardé sur « Ajouter encore »');
  await page.keyboard.press('Enter');
  expect(await S(() => window.kh.S.project.tracks.filter(t => t.name === 'Basse').length) >= 2 && await S(() => window.kh.S.project.tracks.length) === n0 + 2, 'deuxième ajout');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  expect(await S(() => window.kh.S.project.tracks.length) === n0, 'Ctrl+Z retire les deux');
});
test('AJ03', 'Analyse', 'Chant → notes : « Ajouter au morceau » visible sous « N notes, de … à … » ; il ajoute la piste Chant', async () => {
  const P = 0.5, ref = [[0, 0.5, 69], [0.5, 0.5, 72], [1, 1, 71], [2, 0.5, 69], [3, 1, 64]].map(([b, d, m]) => [0.5 + b * P * 2, d * P * 2 - 0.02, m, 0.9]);
  await vxLoad({ dur: 8, voice: [ref, { vib: 30 }], stem: true });
  await menu('bAnalyze');
  await page.click('[data-an="vx-melody"] [data-role="run"]');
  const sel = '[data-an="vx-melody"] [data-add="vx-melody"] [data-role=add]';
  await page.waitForSelector(sel, { timeout: 30000 });
  const seen = await ajSeen(sel);
  expect(seen.ok, 'bouton pas visible ' + JSON.stringify(seen));
  const gap = await page.evaluate(sel => { const f = document.querySelector('[data-role=vx-melody] [data-role=found]'); return { next: f.nextElementSibling?.dataset.add === 'vx-melody', px: Math.round(document.querySelector(sel).getBoundingClientRect().top - f.getBoundingClientRect().bottom) }; }, sel);
  expect(gap.next && gap.px >= 0 && gap.px <= 48, 'juste sous le résumé : ' + JSON.stringify(gap));
  const n0 = await S(() => window.kh.S.project.tracks.length);
  await page.click(sel);
  expect(await S(() => { const p = window.kh.S.project; return p.tracks.length + ':' + p.tracks[p.tracks.length - 1].name; }) === (n0 + 1) + ':Chant', 'piste Chant ajoutée');
  expect((await page.textContent('[data-an="vx-melody"] [data-role=added]')).startsWith('✓ Ajoutée au morceau'), 'confirmation');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z');
});
test('AJ04', 'Analyse', 'Rien à ajouter : sans note trouvée (silence), pas de bouton sous Basse ni Piano ; la batterie garde son propre bouton, sans doublon', async () => {
  await menu('bAnalyze'); await poSound([], 3, 'piano');
  await poRun('piano-notes'); await poRun('bass-notes');
  expect(!(await page.$('[data-an="piano-notes"] [data-add]')) && !(await page.$('[data-an="bass-notes"] [data-add]')), 'pas de bouton sans note');
  expect(!(await page.$('[data-an="drums"] [data-add]')), 'pas de second bouton pour la batterie');
  await page.keyboard.press('Escape');
});
test('AJ05', 'Analyse', 'Les deux boutons disent la même chose : un ajout depuis « Parties trouvées » se confirme aussi sous le résultat ; avec la vraie piste séparée, le réglage du volume s\'affiche sous le résultat', async () => {
  await menu('bAnalyze'); await poSound(AJ_BASS, 3.5, 'bass', { stem: 'bass' }); await poRun('bass-notes');
  await page.waitForSelector('#anParts [data-part="bass"]');
  const n0 = await S(() => window.kh.S.project.tracks.length);
  await page.click('#anParts [data-part="bass"] button');
  await S(() => window.kh.analysis.fits.get('bass').done);
  await page.waitForFunction(() => { const e = document.querySelector('[data-an="bass-notes"] [data-add="bass"] [data-role=fit]'); return e && e.textContent.includes('Calée sur la vraie piste'); }, null, { timeout: 15000 });
  expect((await page.textContent('[data-an="bass-notes"] [data-add="bass"] [data-role=add]')) === 'Ajouter encore', 'bouton du résultat à jour');
  expect((await page.textContent('[data-an="bass-notes"] [data-role=added]')).startsWith('✓'), 'confirmation sous le résultat');
  expect(await S(() => window.kh.S.project.tracks.length) === n0 + 1, 'une seule piste ajoutée');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
});
test('AJ06', 'Analyse', 'En anglais et en espagnol : bouton, confirmation et nom pour les lecteurs d\'écran traduits', async () => {
  for (const [l, add, again, done, tip] of [['en', '➕ Add to song', 'Add again', '✓ Added to the song', 'Add “Bass” to the song'], ['es', '➕ Añadir a la canción', 'Añadir otra vez', '✓ Añadida a la canción', 'Añadir «Bajo» a la canción']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    await menu('bAnalyze'); await poSound(AJ_BASS, 3.5, 'bass'); await poRun('bass-notes');
    const sel = '[data-an="bass-notes"] [data-add="bass"] [data-role=add]';
    await page.waitForSelector(sel);
    expect(await page.textContent(sel) === add, `${l} : ${await page.textContent(sel)}`);
    expect((await page.getAttribute(sel, 'aria-label')).includes(tip), `${l} aria : ${await page.getAttribute(sel, 'aria-label')}`);
    await page.click(sel);
    expect(await page.textContent(sel) === again && (await page.textContent('[data-an="bass-notes"] [data-role=added]')).startsWith(done), `${l} après ajout`);
    await page.keyboard.press('Escape'); await page.keyboard.press('Control+z');
  }
  await page.evaluate(() => window.kh.setLang('fr'));
});
test('AJ07', 'Analyse', 'Sur téléphone (390 × 844) : le bouton sous le résultat est visible, assez grand pour le doigt (44 px) et ajoute la piste', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  try {
    await menu('bAnalyze'); await poSound(AJ_BASS, 3.5, 'bass'); await poRun('bass-notes');
    const sel = '[data-an="bass-notes"] [data-add="bass"] [data-role=add]';
    await page.waitForSelector(sel);
    const seen = await ajSeen(sel);
    expect(seen.ok && seen.w >= 44, 'bouton sur téléphone ' + JSON.stringify(seen));
    const n0 = await S(() => window.kh.S.project.tracks.length);
    await page.click(sel);
    expect(await S(() => window.kh.S.project.tracks.length) === n0 + 1, 'piste ajoutée');
    await page.keyboard.press('Escape'); await page.keyboard.press('Control+z');
  } finally { await page.setViewportSize({ width: 1500, height: 900 }); }
});
test('MO01', 'Interface', 'Un message émis depuis une fenêtre ouverte (versions du projet) s\'affiche par-dessus elle, dans l\'écran ; une fois la fenêtre fermée, les messages suivants s\'affichent normalement', async () => {
  await S(() => window.kh.showVersions()); await page.waitForSelector('#lib[open] [data-act=versnap]');
  await page.click('#lib [data-act=versnap]');
  await page.waitForTimeout(400);
  const a = await page.evaluate(() => { const el = document.getElementById('toast'), r = el.getBoundingClientRect(); return { modal: !!document.querySelector('dialog:modal'), top: el.matches(':popover-open'), show: el.classList.contains('show'), w: r.width, inView: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, op: getComputedStyle(el).opacity, text: el.textContent }; });
  expect(a.modal && a.top && a.show && a.w > 0 && a.inView && +a.op > 0.8 && a.text.length > 0, 'message caché par la fenêtre ' + JSON.stringify(a));
  await page.keyboard.press('Escape');
  await until(async () => !(await page.evaluate(() => document.querySelector('dialog:modal'))), 'fenêtre fermée');
  await page.waitForTimeout(2700); // l'ancien message est reparti
  // ajouter une boucle : le message part pendant que la fenêtre se ferme, il doit rester visible ensuite
  await page.click('#bLoops'); await page.click('#loops li[data-loop="bs_house"] [data-act=loop-add]');
  await until(async () => !(await page.evaluate(() => document.querySelector('dialog:modal'))), 'fenêtre des boucles fermée');
  await page.waitForTimeout(400);
  await page.evaluate(() => Promise.all(document.getElementById('toast').getAnimations().map(a => a.finished)));   // mesuré une fois le fondu d'apparition fini (machine lente de GitHub)
  const b = await page.evaluate(() => { const el = document.getElementById('toast'), r = el.getBoundingClientRect(); return { show: el.classList.contains('show'), w: r.width, inView: r.top >= 0 && r.bottom <= innerHeight, disp: getComputedStyle(el).display, op: getComputedStyle(el).opacity, text: el.textContent }; });
  expect(b.show && b.w > 0 && b.inView && b.disp !== 'none' && +b.op > 0.8 && b.text !== 'Version gardée', 'message après fermeture ' + JSON.stringify(b));
});
test('SEP15', 'Analyse', 'Les autres analyses lisent la piste séparée : ctx.input(\'vocals\') rend la voix après séparation, le son entier avant', async () => {
  await stOpen(); await stLoad({ dur: 3 });
  expect(await S(() => { const a = window.kh.analysis.AN; return a.input('vocals') === a.source.buffer; }), 'avant séparation : le son entier');
  await stRun();
  expect(await S(() => { const a = window.kh.analysis.AN; return ['vocals', 'drums', 'bass', 'other'].every(s => a.input(s) === a.result.stems[s]); }), 'après séparation : chaque piste');
  await page.keyboard.press('Escape');
});
test('SEP16', 'Analyse', 'Charger un autre son efface les pistes séparées et coupe l\'écoute', async () => {
  await stOpen(); await stLoad({ dur: 5 }); await stRun();
  await page.click('[data-stem="vocals"] [data-role=listen]');
  await stLoad({ dur: 2, seed: 11 });
  const r = await S(() => ({ stems: !!window.kh.analysis.AN.result.stems, play: window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.playing() }));
  expect(!r.stems && !(await page.$('#stView')), 'pistes de l\'ancien son encore là');
  await stRun(); expect(await S(() => window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.playing()) === null, 'l\'écoute de l\'ancien son doit s\'arrêter');
  await page.keyboard.press('Escape');
});
test('SEP17', 'Analyse', 'Calcul hors du fil principal : la page reste réactive ; sans Worker, le calcul de repli donne le même résultat', async () => {
  await stOpen(); await stLoad({ dur: 30 });
  await S(() => { window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.chunkSec = 3; });
  await page.evaluate(() => { window.__gap = 0; let t = performance.now(); window.__gapIv = setInterval(() => { const n = performance.now(); window.__gap = Math.max(window.__gap, n - t); t = n; }, 10); });
  await stRun();
  const gap = await S(() => { clearInterval(window.__gapIv); return window.__gap; });
  expect(gap < 250, `la page s'est figée ${Math.round(gap)} ms pendant le calcul`);
  await stLoad({ dur: 7 }); await stRun();
  const a = await S(() => Object.fromEntries(Object.entries(window.kh.analysis.AN.result.stems).map(([k, b]) => [k, Array.from(b.getChannelData(0).subarray(50000, 50400))])));
  // Worker refusé au démarrage (comme une version bureau qui ne l'autoriserait pas) : repli sur le fil principal
  await page.evaluate(() => { window.__W = window.Worker; window.Worker = function () { throw new Error('interdit'); }; });
  try {
    const f0 = (await stQa()).fallbacks;
    await stLoad({ dur: 7 }); await stRun();
    const b = await S(() => Object.fromEntries(Object.entries(window.kh.analysis.AN.result.stems).map(([k, b]) => [k, Array.from(b.getChannelData(0).subarray(50000, 50400))])));
    const d = Math.max(...Object.keys(a).flatMap(k => a[k].map((v, i) => Math.abs(v - b[k][i]))));
    expect(d < 1e-6, `résultats différents entre Worker et repli (${d})`);
    expect((await stQa()).fallbacks === f0 + 1, 'le repli doit avoir servi');
  } finally { await page.evaluate(() => { window.Worker = window.__W; }); }
  await page.keyboard.press('Escape');
});
test('SEP18', 'Analyse', 'Mémoire : appareil trop petit → séparation indisponible avec la raison ; son trop long → message clair avec la durée maximale', async () => {
  await stOpen();
  await stLoad({ dur: 2 });
  await S(() => { const q = window.kh.analysis.analyzers().find(a => a.id === 'stems').qa; q.mem = 512 * 2 ** 20; window.kh.analysis.loadSource('petit.wav', window.kh.analysis.AN.source.buffer); });
  expect(await page.$eval('[data-an="stems"] [data-role="run"]', b => b.disabled), 'Lancer grisé sur un appareil trop petit');
  expect((await page.textContent('[data-an="stems"] .err')).includes('pas assez de mémoire'), 'raison affichée');
  await stLoad({ dur: 20 });
  await S(() => { window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.budget = 60e6; });
  await clickIn('[data-an="stems"] [data-role="run"]');
  await until(async () => /trop long.*\d+:\d\d au plus/.test(await page.textContent('#toast')), 'message « son trop long » attendu', 5000);
  expect(!(await S(() => window.kh.analysis.AN.result.stems)), 'aucune piste produite');
  await page.keyboard.press('Escape');
});
test('SEP19', 'Analyse', 'Parcours réel : un fichier WAV stéréo choisi dans la fenêtre, séparé, écouté puis ajouté au morceau', async () => {
  const f = path.join(TMP, 'qa-mix.wav');
  if (!fs.existsSync(f)) {   // WAV 16 bits stéréo écrit sur le disque, comme un vrai fichier de l'utilisateur
    const m = stemsMix(44100, { dur: 6 }), n = m.mix[0].length, b = Buffer.alloc(44 + n * 4);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
    b.writeUInt32LE(44100, 24); b.writeUInt32LE(44100 * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
    for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(m.mix[c][i] * 16000))), 44 + i * 4 + c * 2);
    fs.writeFileSync(f, b);
  }
  await stOpen();
  await page.setInputFiles('#analyze input[type=file]', f);
  await until(async () => (await page.textContent('#anSrc')).includes('qa-mix.wav · 0:06'), 'fichier chargé');
  await stRun();
  await page.click('[data-stem="drums"] [data-role=listen]');
  const lv = await S(() => window.qa.level(400)); expect(lv > 0.03, `batterie inaudible (${lv})`);
  await page.click('[data-stem="drums"] [data-role=add]');
  const tr = await S(() => { const p = window.kh.S.project, t = p.tracks[p.tracks.length - 1]; return t.type + ':' + t.name + ':' + t.clips[0].name; });
  expect(tr === 'audio:Batterie:qa-mix · Batterie', tr);
  await page.keyboard.press('Escape');
});
test('SEP20', 'Analyse', 'Au doigt sur un téléphone : séparer, écouter et ajouter une piste en touchant l\'écran', async () => {
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: 'fr-FR' });
  try {
    const pg = await phonePage(ctx2);
    await pg.evaluate(ST_FN);
    await pg.evaluate(() => { const k = window.kh, sr = k.engine.ctx.sampleRate, m = window.__stemsMix(sr, { dur: 5 }), b = k.engine.ctx.createBuffer(2, m.mix[0].length, sr); m.mix.forEach((x, c) => b.copyToChannel(x, c)); k.analysis.showAnalyze(); k.analysis.loadSource('tel.wav', b); });
    await pg.waitForSelector('#analyze[open]');
    // mode rapide choisi au doigt : un profil neuf partirait sur Demucs (177 Mo à télécharger puis plusieurs dizaines de
    // secondes de calcul sur une machine chargée) ; Demucs est vérifié par SEP23-SEP30, ici c'est le geste qui compte
    const fast = pg.locator('label:has(input[name=stMode][value=fast])'); await fast.scrollIntoViewIfNeeded(); await fast.tap();
    expect(await pg.isChecked('input[name=stMode][value=fast]'), 'mode rapide choisi au doigt');
    const run = pg.locator('[data-an="stems"] [data-role="run"]'); await run.scrollIntoViewIfNeeded(); await run.tap();
    await pg.waitForSelector('#stView', { timeout: 60000 });
    const lay = await pg.evaluate(() => { const v = document.getElementById('stView').getBoundingClientRect(), d = document.getElementById('analyze'); return { right: v.right, sw: d.scrollWidth, cw: d.clientWidth }; });
    expect(lay.right <= 390 && lay.sw <= lay.cw + 1, 'la vue déborde sur le téléphone ' + JSON.stringify(lay));
    const l = pg.locator('[data-stem="vocals"] [data-role=listen]'); await l.scrollIntoViewIfNeeded(); await l.tap();
    expect(await l.getAttribute('aria-pressed') === 'true', 'écoute au doigt');
    await l.tap();
    const add = pg.locator('[data-stem="other"] [data-role=add]'); await add.tap();
    expect(await pg.evaluate(() => { const p = window.kh.S.project; return p.tracks[p.tracks.length - 1].name; }) === 'Autres instruments', 'ajout au doigt');
  } finally { await ctx2.close(); }
});
test('SEP21', 'Analyse', 'Séparation en anglais et en espagnol : titre, pistes et boutons traduits', async () => {
  await stOpen(); await stLoad({ dur: 2 }); await stRun(); await page.keyboard.press('Escape');
  for (const [l, title, stem, btn] of [['en', 'Separate the stems', 'Vocals', 'Add all stems'], ['es', 'Separar las pistas', 'Voz', 'Añadir todas las pistas']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await stOpen();
    expect((await page.textContent('[data-an="stems"] h3')).includes(title), `titre en ${l}`);
    expect((await page.textContent('[data-stem="vocals"]')).includes(stem), `nom de piste en ${l}`);
    expect((await page.textContent('#stAddAll')).includes(btn), `bouton en ${l}`);
    await page.keyboard.press('Escape');
  }
  await page.evaluate(() => window.kh.setLang('fr'));
});
test('SEP22', 'Analyse', 'Voix décentrée et voix sans vibrato : la séparation tient encore (gains mesurés)', async () => {
  await stOpen();
  const res = {};
  for (const [k, opt, min] of [['sansVibrato', { noVibrato: true }, 15], ['decentree', { voicePan: 0.3 }, 6]]) {
    await stLoad({ dur: 8, ...opt }); await stRun();
    const sc = await stScores(); res[k] = sc.vocals;
    expect(sc.vocals.gain >= min, `voix ${k} : gain ${sc.vocals.gain} dB (seuil ${min})`);
  }
  stLog('voix SEP22', res);
  await page.keyboard.press('Escape');
});

// ---- HTDemucs (modèle d'apprentissage, qualité maximale) ----
// Le navigateur de la QA n'a pas de carte graphique : le modèle tourne sur le processeur (WebAssembly, un seul cœur), environ une
// à deux minutes par segment de 7,8 s. Les cas gardent donc des sons courts (un ou deux segments). SEP30 lance un navigateur à part
// la vraie carte graphique (WebGPU ; Chromium complet sans fenêtre, « channel: 'chromium' »). Ordre voulu : SEP23 télécharge le modèle, SEP24 et SEP28 s'en servent depuis le cache, SEP25-26-29 l'effacent.
const DM_PART = /\/models\/htdemucs6\/htdemucs_6s\.onnx\.\d$/;
const stDmReset = () => S(async () => { const q = window.kh.analysis.analyzers().find(a => a.id === 'stems').qa; q.killModel(); await q.forgetModel(); });
const stCached = () => S(async () => { const c = await caches.open('kh-models-v1'); return (await c.keys()).filter(r => /htdemucs_6s\.onnx\.\d$/.test(r.url)).length; });
/** Compte les demandes de morceaux du modèle pendant `fn`. */
async function stCountParts(fn) {
  let n = 0; const on = r => { if (DM_PART.test(r.url())) n++; };
  ctx.on('request', on);
  try { await fn(); } finally { ctx.off('request', on); }
  return n;
}
/** Gains de la séparation rapide (traitement du signal) sur le même mélange, pour comparer. */
const stDspScores = () => S(async () => {
  const q = window.kh.analysis.analyzers().find(a => a.id === 'stems').qa, m = window.__st, sr = window.kh.analysis.AN.source.buffer.sampleRate;
  const o = await q.separate(m.mix, sr), r = {};
  for (const s of ['vocals', 'drums', 'bass', 'other']) r[s] = window.__stemScore(m.src[s], o[s], m.mix, sr);
  return r;
});
const DM_TIMEOUT = 8 * 60000;

