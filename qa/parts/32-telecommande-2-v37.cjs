// Partie 33/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('RM03', 'Télécommande 2 (V37)', 'Transport : boucle, annuler et rétablir (grisés quand impossible), tempo −/+ et « Tap » ; début et repères depuis l’onglet Repères', async () => {
  await rmReset();
  await S(() => { const p = window.kh.S.project; p.bpm = 100; p.markers = [{ s: 32, name: 'Couplet' }, { s: 96, name: 'Refrain' }]; window.kh.commit(); });
  const rp = await openRemote();
  try {
    await rp.click('[data-act=loop]'); await sleep(150); expect(await S(() => window.kh.S.project.loop), 'boucle allumée');
    await rp.waitForSelector('[data-act=loop][aria-pressed=true]');
    await rp.click('[data-act=tup]'); await rp.click('[data-act=tup]'); await sleep(150); expect(await S(() => window.kh.S.project.bpm) === 102, 'tempo +2');
    await rp.click('[data-act=tdown]'); await sleep(150); expect(await S(() => window.kh.S.project.bpm) === 101, 'tempo −1');
    // Appuis rapides : les deux + comptent, même avant la réponse de l'application.
    await rp.evaluate(() => { const b = document.querySelector('[data-act=tup]'); b.click(); b.click(); b.click(); }); await sleep(250);
    expect(await S(() => window.kh.S.project.bpm) === 104, 'trois + rapides : ' + await S(() => window.kh.S.project.bpm));
    // Tap : appuis espacés de 500 ms par une horloge de la page (les clics du pilote de test ont un délai variable).
    await rp.evaluate(() => new Promise(res => { let n = 0; const b = document.querySelector('[data-act=tap]'); const go = () => { b.click(); if (++n < 4) setTimeout(go, 500); else res(); }; go(); }));
    await sleep(200); near(await S(() => window.kh.S.project.bpm), 120, 8, 'tempo tapé toutes les 500 ms');
    await rp.waitForFunction(() => !document.querySelector('[data-act=undo]').disabled);
    const bpmTap = await S(() => window.kh.S.project.bpm);
    await rp.click('[data-act=undo]'); await sleep(200);
    expect(await S(() => window.kh.S.project.bpm) !== bpmTap, 'annuler depuis la télécommande');
    await rp.waitForFunction(() => !document.querySelector('[data-act=redo]').disabled);
    await rp.click('[data-act=redo]'); await sleep(200);
    expect(await S(() => window.kh.S.project.bpm) === bpmTap, 'rétablir depuis la télécommande');
    await rp.waitForFunction(() => document.querySelector('[data-act=redo]').disabled, null, { timeout: 2000 });
    await rp.click('[data-tab=marks]');
    expect((await rp.innerText('[data-panel=marks]')).includes('Couplet') && (await rp.innerText('[data-panel=marks]')).includes('Refrain'), 'repères listés');
    await rp.click('[data-mark="1"]'); await sleep(150); near(await S(() => window.kh.engine.currentStep()), 96, 0.5, 'aller au refrain');
    await rp.click('[data-act=home]'); await sleep(150); near(await S(() => window.kh.engine.currentStep()), 0, 0.5, 'retour au début');
    await rp.waitForFunction(() => document.querySelector('[data-role=pos]').textContent === '1.1');
    await S(() => { window.kh.S.project.markers = []; window.kh.commit(); });
    await rp.waitForFunction(() => /Pas de repère/.test(document.querySelector('[data-panel=marks]').textContent));
  } finally { await rp.close(); await S(() => { const p = window.kh.S.project; p.loop = false; p.markers = []; window.kh.commit(); }); }
});
test('RM04', 'Télécommande 2 (V37)', 'Jouer, batterie : 16 pads nommés comme dans l’application (1 en bas à gauche) ; un pad sonne ; avec ● la frappe s’enregistre, plus forte touchée vers le bas', async () => {
  await rmReset();
  const rp = await openRemote();
  try {
    await rp.click('[data-tab=play]');
    expect(await rp.$$eval('[data-sel]', e => e.length) === await S(() => window.kh.S.project.tracks.slice(0, 16).filter(t => t.type === 'synth' || t.type === 'drums').length), 'une puce par piste jouable');
    await rp.click('[data-sel="0"]'); await rp.waitForSelector('.pads');
    const pads = await rp.$$eval('.pad', e => e.map(p => ({ r: +p.dataset.pad, label: p.getAttribute('aria-label'), y: p.getBoundingClientRect().top, x: p.getBoundingClientRect().left })));
    expect(pads.length === 16, '16 pads');
    const p0 = pads.find(p => p.r === 0), p15 = pads.find(p => p.r === 15);
    expect(p0.y > p15.y && p0.x <= Math.min(...pads.map(p => p.x)) + 1, 'pad 1 en bas à gauche');
    const names = await S(() => { const t = window.kh.S.project.tracks[0]; return Array.from({ length: 16 }, (_, r) => window.kh.padName(t, r)); });
    expect(pads.sort((a, b) => a.r - b.r).every((p, i) => p.label === names[i]), 'noms des pads : ' + pads.map(p => p.label).join());
    // Un pad sonne (application à l'arrêt).
    const lvlP = S(() => window.qa.level(500)); await rp.click('[data-pad="0"]'); expect(await lvlP > 0.05, 'le pad sonne dans l’application');
    // Enregistrement : deux frappes, une en haut du pad (douce), une en bas (forte).
    await rp.click('[data-act=rec]'); await rp.waitForFunction(() => document.querySelector('[data-act=rec]').getAttribute('aria-pressed') === 'true', null, { timeout: 3000 });
    await sleep(300);
    const b = await (await rp.$('[data-pad="1"]')).boundingBox();
    await rp.mouse.click(b.x + b.width / 2, b.y + 4); await sleep(450); await rp.mouse.click(b.x + b.width / 2, b.y + b.height - 4); await sleep(400);
    await rp.click('[data-act=stop]'); await sleep(400);
    const hits = await S(() => window.kh.S.project.tracks[0].clips.flatMap(c => c.drums?.[1] ?? []).filter(v => v > 0));
    expect(hits.length >= 2 && Math.min(...hits) < 0.5 && Math.max(...hits) > 0.85, 'frappes enregistrées avec leur force : ' + JSON.stringify(hits.slice(0, 8)));
  } finally { await rp.close(); await S(() => window.kh.engine.stop()); }
});
test('RM05', 'Télécommande 2 (V37)', 'Jouer, clavier : une touche tient la note jusqu’au relâcher ; glissando d’une touche à l’autre ; accord à deux doigts ; octaves ; avec ● les notes s’enregistrent à la bonne hauteur', async () => {
  await rmReset();
  const rp = await openRemote();
  const voices = () => S(() => [...window.kh.engine.voices.keys()].filter(k => k.startsWith(window.kh.S.project.tracks[1].id + ':')).map(k => +k.split(':')[1]).sort((a, b) => a - b));
  const ptr = (type, id, sel, fy = 0.85) => rp.$eval(sel, (el, [type, id, fy]) => { const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent(type, { pointerId: id, bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height * fy, pointerType: 'touch', isPrimary: id === 1 })); }, [type, id, fy]);
  try {
    await rp.click('[data-tab=play]'); await rp.click('[data-sel="1"]'); await rp.waitForSelector('.keys');
    expect(await S(() => window.kh.S.selTrack === window.kh.S.project.tracks[1].id), 'la basse devient la piste choisie dans l’application');
    expect(/Do4/.test(await rp.innerText('[data-role=oct]')) && await rp.$('[data-key="60"]'), 'octave Do4 au départ');
    await ptr('pointerdown', 1, '[data-key="60"]'); await sleep(250);
    expect(JSON.stringify(await voices()) === '[60]', 'Do4 tenu : ' + JSON.stringify(await voices()));
    expect(await rp.$eval('[data-key="60"]', e => e.classList.contains('down')), 'touche enfoncée affichée');
    await ptr('pointermove', 1, '[data-key="62"]'); await sleep(200);
    expect(JSON.stringify(await voices()) === '[62]', 'glissando : Ré4 remplace Do4 : ' + JSON.stringify(await voices()));
    await ptr('pointerdown', 2, '[data-key="65"]'); await sleep(200);
    expect(JSON.stringify(await voices()) === '[62,65]', 'deux doigts : ' + JSON.stringify(await voices()));
    await ptr('pointerup', 1, '[data-key="62"]'); await ptr('pointerup', 2, '[data-key="65"]'); await sleep(250);
    expect((await voices()).length === 0 && !(await rp.$('.key.down')), 'relâché : plus de note tenue');
    await rp.click('[data-act=octup]');
    expect(/Do5/.test(await rp.innerText('[data-role=oct]')) && await rp.$('[data-key="72"]') && !(await rp.$('[data-key="60"]')), 'octave au-dessus');
    await rp.click('[data-act=octdown]'); await rp.waitForSelector('[data-key="60"]');
    // Enregistrement
    await rp.click('[data-act=rec]'); await rp.waitForFunction(() => document.querySelector('[data-act=rec]').getAttribute('aria-pressed') === 'true', null, { timeout: 3000 });
    await sleep(300);
    for (const k of [60, 64, 67]) { await ptr('pointerdown', 3, `[data-key="${k}"]`); await sleep(260); await ptr('pointerup', 3, `[data-key="${k}"]`); await sleep(120); }
    await rp.click('[data-act=stop]'); await sleep(400);
    const got = await S(() => window.kh.S.project.tracks[1].clips.flatMap(c => c.notes ?? []).filter(n => [60, 64, 67].includes(n.p)).map(n => n.p));
    expect([60, 64, 67].every(p => got.includes(p)), 'notes enregistrées : ' + JSON.stringify(got));
  } finally { await rp.close(); await S(() => window.kh.engine.stop()); }
});
test('RM06', 'Télécommande 2 (V37)', 'Aucune note ne reste coincée : fenêtre de la télécommande quittée ou fermée pendant qu’une touche est tenue', async () => {
  await rmReset();
  const rp = await openRemote();
  const held = () => S(() => window.kh.engine.voices.size);
  try {
    await rp.click('[data-tab=play]'); await rp.click('[data-sel="1"]'); await rp.waitForSelector('.keys');
    await rp.$eval('[data-key="60"]', el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height * 0.8, pointerType: 'touch' })); });
    await sleep(200); expect(await held() >= 1, 'note tenue');
    await rp.evaluate(() => window.dispatchEvent(new Event('blur'))); await sleep(250);
    expect(await held() === 0, 'la fenêtre perd la main : note relâchée');
    await rp.$eval('[data-key="62"]', el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 8, bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height * 0.8, pointerType: 'touch' })); });
    await sleep(200); expect(await held() >= 1, 'seconde note tenue');
    await rp.$eval('.keys', el => el.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 8, bubbles: true })));
    await sleep(200); expect(await held() === 0, 'geste annulé par le système : note relâchée');
  } finally { await rp.close(); }
});
test('RM07', 'Télécommande 2 (V37)', 'Au doigt sur téléphone (390 px) et tablette (1024 px) : tout ce qui se touche fait 44 px, rien ne déborde, les onglets ne cachent rien, touches du clavier assez larges', async () => {
  for (const vp of [{ width: 390, height: 844 }, { width: 1024, height: 768 }]) {
    const c2 = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: vp.width < 600, locale: 'fr-FR' });
    try {
      const ap = await c2.newPage(); await ap.addInitScript(PAGE_HELPERS); await ap.goto(BASE); await ap.waitForSelector('.clip'); await settle(ap);
      await ap.evaluate(() => { const p = window.kh.S.project; p.markers = [{ s: 0, name: 'Intro' }, { s: 64, name: 'Refrain très long pour voir la coupe' }]; window.kh.session.ensureSession(p); window.kh.commit(); });
      const rp = await openRemote(c2);
      for (const tb of ['live', 'mix', 'play', 'marks']) {
        await rp.click(`[data-tab=${tb}]`);
        if (tb === 'play') {
          await rp.click('[data-sel="1"]'); await rp.waitForSelector('.keys');
          const keyW = await rp.$$eval('.key.white', e => Math.min(...e.map(k => k.getBoundingClientRect().width)));
          const blackW = await rp.$$eval('.key.black', e => Math.min(...e.map(k => k.getBoundingClientRect().width)));
          expect(keyW >= 44 && blackW >= 26, `${vp.width} px : touches ${keyW} / ${blackW} px`);
          if (vp.width > 900) expect(await rp.$$eval('.key.white', e => e.length) >= 15, 'tablette : deux octaves');
        }
        await rp.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished)));
        const small = await rp.$$eval('button, input', e => e.filter(b => { if (!b.offsetParent || b.classList.contains('black')) return false; const r = b.getBoundingClientRect(); return r.height < 43.5 || (r.width < 43.5 && b.type !== 'range'); }).map(b => (b.textContent || b.outerHTML).slice(0, 40)));
        expect(!small.length, `${vp.width} px, ${tb} : trop petits ${small.slice(0, 4)}`);
        expect(await rp.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${vp.width} px, ${tb} : la page déborde en largeur`);
        // 2.1 : les onglets ne recouvrent jamais le panneau (ils sont dessous sur téléphone, à côté du transport sur tablette).
        const hidden = await rp.evaluate(() => { scrollTo(0, document.documentElement.scrollHeight); const t = document.querySelector('.tabs').getBoundingClientRect(), p = document.querySelector('[data-panel]:not([hidden])').getBoundingClientRect(); return p.bottom > t.top + 1 && p.top < t.bottom - 1 && p.right > t.left + 1 && p.left < t.right - 1; });
        expect(!hidden, `${vp.width} px, ${tb} : les onglets cachent le bas du panneau`);
      }
    } finally { await c2.close(); }
  }
});
test('RM08', 'Télécommande 2 (V37)', 'Ordres mal formés ou hors limites ignorés (note, pad, piste, repère, panoramique, volume général) ; l’application reste intacte', async () => {
  await rmReset();
  const before = await S(() => JSON.stringify(window.kh.S.project));
  const rp = await openRemote();
  try {
    for (const c of [{ t: 'on', m: 'x', v: 1 }, { t: 'on', m: 60 }, { t: 'pad', r: 99, v: 1 }, { t: 'sel', i: 999 }, { t: 'mark', i: 5 }, { t: 'pan', i: 1, v: 'a' }, { t: 'mvol', v: null }, { t: 'solo', i: -4 }, { t: 'nope' }, null, 'texte', { t: 'off', m: Infinity }])
      await rmSend(rp, c);
    await sleep(400);
    const r = await S(() => ({ voices: window.kh.engine.voices.size, playing: window.kh.engine.playing }));
    expect(r.voices === 0 && !r.playing, 'rien ne joue : ' + JSON.stringify(r));
    expect(await S(() => JSON.stringify(window.kh.S.project)) === before, 'projet inchangé');
    // Valeurs hors limites ramenées dans les bornes.
    await rmSend(rp, { t: 'pan', i: 1, v: 7 }); await rmSend(rp, { t: 'mvol', v: 9 }); await sleep(700);
    const v = await S(() => ({ pan: window.kh.S.project.tracks[1].pan, m: window.kh.S.project.master }));
    expect(v.pan === 1 && v.m === 1.25, 'bornes : ' + JSON.stringify(v));
  } finally { await rp.close(); await page.keyboard.press('Control+z'); }
});
// ============ Télécommande 2.1 : écran plein, tempo au doigt, console, pads colorés, liaison perdue ============
/** Application + télécommande dans un contexte au format d'un téléphone ou d'une tablette ; `prep` prépare le projet. */
async function deviceRemote(vp, prep, opts = {}) {
  const c2 = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: vp.width < 700 || vp.height < 500, locale: opts.locale || 'fr-FR' });
  const ap = await c2.newPage(); await ap.addInitScript(PAGE_HELPERS); await ap.goto(BASE); await ap.waitForSelector('.clip'); await settle(ap);
  if (prep) await ap.evaluate(prep);
  const rp = await openRemote(c2);
  return { c2, ap, rp };
}
/** Boîtes des grandes zones de la télécommande, et la page défile-t-elle ? */
const layoutOf = rp => rp.evaluate(() => {
  const box = s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height }; };
  return { head: box('header'), trans: box('.transport'), panel: box('[data-panel]:not([hidden])'), tabs: box('.tabs'), vw: innerWidth, vh: innerHeight,
    sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight };
});
const prepBig = () => { const k = window.kh, p = k.S.project; k.session.ensureSession(p); while (p.scenes.length < 14) p.scenes.push({ id: 'qa' + p.scenes.length, name: 'Scène ' + (p.scenes.length + 1) }); k.session.ensureSession(p);
  p.markers = Array.from({ length: 18 }, (_, i) => ({ s: i * 16, name: 'Repère ' + (i + 1) })); k.commit(); };

test('RM09', 'Télécommande 2.1', 'Téléphone debout (S24 360×700 et 360×780, 412×915) : rien ne déborde, rien sous les onglets ; 16 pads entiers ; clavier sur deux rangées ; tranches du mixeur hautes ; Live et Repères défilent dans leur panneau', async () => {
  for (const vp of [{ width: 360, height: 700 }, { width: 360, height: 780 }, { width: 412, height: 915 }]) {
    const { c2, rp } = await deviceRemote(vp, prepBig);
    try {
      for (const tb of ['live', 'mix', 'play', 'marks']) {
        await rp.click(`[data-tab=${tb}]`); await sleep(120);
        const L = await layoutOf(rp), tag = `${vp.width}×${vp.height} ${tb}`;
        expect(L.sw <= L.vw + 1 && L.sh <= L.vh + 1, `${tag} : la page déborde (${L.sw}×${L.sh} pour ${L.vw}×${L.vh})`);
        expect(L.head.top >= 0 && L.head.bottom <= L.trans.top + 1 && L.trans.bottom <= L.panel.top + 1 && L.panel.bottom <= L.tabs.top + 1 && L.tabs.bottom <= L.vh + 1, `${tag} : zones qui se chevauchent ` + JSON.stringify(L));
        expect(L.panel.h > vp.height * 0.5, `${tag} : panneau trop petit (${L.panel.h} px)`);
      }
      await rp.click('[data-tab=play]'); await rp.click('[data-sel="0"]'); await rp.waitForSelector('.pads');
      const P = await rp.evaluate(() => { const pn = document.querySelector('[data-panel=play]').getBoundingClientRect(); return [...document.querySelectorAll('.pad')].map(p => { const r = p.getBoundingClientRect(); return { r: +p.dataset.pad, ok: r.top >= pn.top - 1 && r.bottom <= pn.bottom + 1 && r.left >= pn.left - 1 && r.right <= pn.right + 1, w: r.width, h: r.height }; }); });
      expect(P.length === 16 && P.every(p => p.ok && p.w >= 44 && p.h >= 44), `${vp.width}×${vp.height} : pads coupés ou trop petits ` + JSON.stringify(P.filter(p => !p.ok || p.h < 44).slice(0, 3)));
      await rp.click('[data-sel="1"]'); await rp.waitForSelector('.keys');
      const K = await rp.evaluate(() => ({ rows: document.querySelectorAll('.keys').length, keys: [...document.querySelectorAll('.keys')].map(k => [...k.querySelectorAll('[data-key]')].map(b => +b.dataset.key)), label: document.querySelector('[data-role=oct]').textContent, bottom: Math.max(...[...document.querySelectorAll('.keys')].map(k => k.getBoundingClientRect().bottom)), pb: document.querySelector('[data-panel=play]').getBoundingClientRect().bottom }));
      expect(K.rows === 2, `${vp.width}×${vp.height} : deux rangées de clavier (${K.rows})`);
      expect(Math.min(...K.keys[0]) === 72 && Math.min(...K.keys[1]) === 60 && Math.max(...K.keys[1]) === 71, 'rangée du haut = octave au-dessus : ' + JSON.stringify(K.keys.map(k => [Math.min(...k), Math.max(...k)])));
      expect(/Do4\s*–\s*Si5/.test(K.label) && K.bottom <= K.pb + 1, `étiquette ${K.label}, clavier entier dans son panneau`);
      await rp.click('[data-tab=mix]');
      const fh = await rp.$eval('.fwrap', e => e.getBoundingClientRect().height);
      expect(fh >= 200, `${vp.width}×${vp.height} : course des faders ${fh} px`);
      // Live : 14 scènes défilent dans le panneau, noms des pistes toujours visibles.
      await rp.click('[data-tab=live]');
      const lv = await rp.evaluate(async () => { const p = document.querySelector('[data-panel=live]'), h0 = document.querySelector('.grid .head').getBoundingClientRect().top; p.scrollTop = 99999; await new Promise(r => requestAnimationFrame(r)); const last = document.querySelector('[data-scene="13"]').getBoundingClientRect(), pr = p.getBoundingClientRect(); return { can: p.scrollHeight > p.clientHeight, top: p.scrollTop, lastIn: last.bottom <= pr.bottom + 1 && last.top >= pr.top, head: Math.abs(document.querySelector('.grid .head').getBoundingClientRect().top - h0) < 2 }; });
      expect(lv.can && lv.top > 0 && lv.lastIn && lv.head, 'Live : défilement dans le panneau, en-tête collé : ' + JSON.stringify(lv));
      await rp.click('[data-tab=marks]');
      const mk = await rp.evaluate(async () => { const p = document.querySelector('[data-panel=marks]'); p.scrollTop = 99999; await new Promise(r => requestAnimationFrame(r)); const last = document.querySelector('[data-mark="17"]').getBoundingClientRect(), pr = p.getBoundingClientRect(); return { top: p.scrollTop, lastIn: last.bottom <= pr.bottom + 1 }; });
      expect(mk.top > 0 && mk.lastIn, 'Repères : 18 repères, le dernier atteint en faisant défiler : ' + JSON.stringify(mk));
      await rp.tap('[data-mark="17"]'); await sleep(200);
    } finally { await c2.close(); }
  }
});
test('RM10', 'Télécommande 2.1', 'Téléphone couché (780×360, 915×412) : pads en deux rangées de huit (1 à 8 en bas), clavier et transport à vue, mixeur complet en défilant ; tout fait 44 px', async () => {
  for (const vp of [{ width: 780, height: 360 }, { width: 915, height: 412 }]) {
    const { c2, rp } = await deviceRemote(vp);
    try {
      await rp.click('[data-tab=play]'); await rp.click('[data-sel="0"]'); await rp.waitForSelector('.pads');
      const P = await rp.evaluate(() => { const pn = document.querySelector('[data-panel=play]').getBoundingClientRect(); return [...document.querySelectorAll('.pad')].map(p => { const r = p.getBoundingClientRect(); return { r: +p.dataset.pad, x: r.left, y: r.top, h: r.height, ok: r.bottom <= pn.bottom + 1 && r.top >= pn.top - 1 }; }); });
      const rowsY = [...new Set(P.map(p => Math.round(p.y)))];
      expect(rowsY.length === 2 && P.every(p => p.ok && p.h >= 44), `${vp.width}×${vp.height} : deux rangées entières de pads ` + JSON.stringify(rowsY));
      const bottom = P.filter(p => p.r < 8).sort((a, b) => a.r - b.r), top = P.filter(p => p.r >= 8);
      expect(bottom.every((p, i) => i === 0 || p.x > bottom[i - 1].x) && Math.min(...bottom.map(p => p.y)) > Math.max(...top.map(p => p.y)), 'pads 1 à 8 en bas, de gauche à droite');
      await rp.click('[data-sel="1"]'); await rp.waitForSelector('.keys');
      const K = await rp.evaluate(() => { const k = document.querySelector('.keys').getBoundingClientRect(), t = document.querySelector('.transport').getBoundingClientRect(); return { h: k.height, gap: t.top - k.bottom, n: document.querySelectorAll('.keys').length }; });
      expect(K.n === 1 && K.h >= 90 && K.gap >= 0, `${vp.width}×${vp.height} : clavier ${JSON.stringify(K)}`);
      const L = await layoutOf(rp); expect(L.sw <= L.vw + 1 && L.sh <= L.vh + 1 && L.tabs.bottom <= L.vh + 1, 'rien ne déborde ' + JSON.stringify(L));
      await rp.click('[data-tab=mix]');
      const ok = await rp.evaluate(async () => { const p = document.querySelector('[data-panel=mix]'); p.scrollTop = 9999; await new Promise(r => requestAnimationFrame(r)); const s = document.querySelector('[data-solo="0"]').getBoundingClientRect(), pr = p.getBoundingClientRect(); return s.bottom <= pr.bottom + 1 && s.top >= pr.top - 1; });
      expect(ok, 'mixeur couché : boutons M/S atteints en faisant défiler');
      await rp.tap('[data-solo="0"]'); await sleep(200);
      const small = await rp.$$eval('button, input', e => e.filter(b => { if (!b.offsetParent || b.classList.contains('black')) return false; const r = b.getBoundingClientRect(); return r.height < 43.5 || (r.width < 43.5 && b.type !== 'range'); }).map(b => (b.getAttribute('aria-label') || b.textContent).slice(0, 30)));
      expect(!small.length, 'trop petits : ' + small.slice(0, 4));
    } finally { await c2.close(); }
  }
});
test('RM11', 'Télécommande 2.1', 'Tempo au doigt sur téléphone : un bouton BPM ; toucher ouvre −/+/Tap ; glisser vers le haut accélère, vers le bas ralentit, un seul « annuler » par glissé ; appui long sur + fait défiler', async () => {
  const { c2, ap, rp } = await deviceRemote({ width: 360, height: 780 }, () => { window.kh.S.project.bpm = 100; window.kh.commit(); });
  const bpm = () => ap.evaluate(() => window.kh.S.project.bpm);
  try {
    expect(await rp.isVisible('[data-role=bpm]') && !(await rp.isVisible('[data-act=tup]')), 'tempo replié : seul le bouton BPM est visible');
    expect(/100/.test(await rp.innerText('[data-role=bpm]')), 'BPM affiché');
    await rp.tap('[data-role=bpm]'); await rp.waitForSelector('[data-act=tup]', { state: 'visible' });
    expect(await rp.getAttribute('[data-role=bpm]', 'aria-expanded') === 'true', 'réglage ouvert');
    const L = await layoutOf(rp); expect(L.sw <= L.vw + 1 && L.panel.bottom <= L.tabs.top + 1, 'réglage ouvert : rien ne déborde');
    await rp.tap('[data-act=tup]'); await sleep(200); expect(await bpm() === 101, 'tempo +1 au doigt : ' + await bpm());
    await rp.tap('[data-act=tclose]'); await rp.waitForSelector('[data-act=tup]', { state: 'hidden' });
    // Glisser : 40 px vers le haut = +10.
    const drag = (dy, id) => rp.$eval('[data-role=bpm]', async (el, [dy, id]) => {
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, ev = (t, yy) => el.dispatchEvent(new PointerEvent(t, { pointerId: id, bubbles: true, clientX: x, clientY: yy, pointerType: 'touch', button: 0 }));
      ev('pointerdown', y); for (let i = 1; i <= 8; i++) { ev('pointermove', y + dy * i / 8); await new Promise(r => setTimeout(r, 30)); } ev('pointerup', y + dy);
    }, [dy, id]);
    await drag(-40, 11); await sleep(1500);
    expect(await bpm() === 111, 'glissé vers le haut : ' + await bpm());
    expect(await rp.getAttribute('[data-role=bpm]', 'aria-expanded') === 'false', 'un glissé n’ouvre pas le réglage');
    await drag(24, 12); await sleep(1500); expect(await bpm() === 105, 'glissé vers le bas : ' + await bpm());
    const ctrlZ = () => rmSend(rp, { t: 'undo' });   // annuler (même historique que Ctrl+Z dans l'application)
    await ctrlZ(); await sleep(200); expect(await bpm() === 111, 'Ctrl+Z : tout le glissé vers le bas revient d’un coup : ' + await bpm());
    await ctrlZ(); await sleep(200); expect(await bpm() === 101, 'Ctrl+Z : glissé vers le haut annulé d’un coup : ' + await bpm());
    // Appui long sur + : défile.
    await rp.tap('[data-role=bpm]'); await rp.waitForSelector('[data-act=tup]', { state: 'visible' });
    await rp.$eval('[data-act=tup]', el => el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 13, bubbles: true, button: 0, pointerType: 'touch' })));
    await sleep(1300);
    await rp.$eval('[data-act=tup]', el => el.dispatchEvent(new PointerEvent('pointerup', { pointerId: 13, bubbles: true, pointerType: 'touch' })));
    await sleep(800); const held = await bpm();
    expect(held >= 108, 'appui long sur + : ' + held);
    await sleep(500); expect(await bpm() === held, 'relâché : le défilement s’arrête');
    // En espagnol aussi
    expect(/Tempo/.test(await rp.getAttribute('[data-role=bpm]', 'aria-label')), 'bouton nommé');
  } finally { await c2.close(); }
});
test('RM12', 'Télécommande 2.1', 'Mixeur façon console : valeur en dB qui suit le volume, double appui = 0 dB, crête des vumètres qui tient, curseurs dessinés (pas ceux du système)', async () => {
  await rmReset();
  await S(() => { const p = window.kh.S.project; p.tracks[0].vol = 1; p.tracks[1].vol = 0.5; p.tracks[2].vol = 0; window.kh.commit(); });
  const rp = await openRemote();
  try {
    await rp.click('[data-tab=mix]');
    const db = i => rp.textContent(`[data-db="${i}"]`);
    expect(/^0\.0 dB$/.test(await db(0)) && /^−6\.0 dB$/.test(await db(1)) && await db(2) === '−∞', 'dB : ' + [await db(0), await db(1), await db(2)]);
    await rp.$eval('[data-vol="1"]', e => { e.value = '1.5'; e.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(await db(1) === '+3.5 dB', 'dB suit le doigt : ' + await db(1));
    await rp.dblclick('[data-vol="1"]'); await sleep(700);
    expect(await S(() => window.kh.S.project.tracks[1].vol) === 1 && await db(1) === '0.0 dB', 'double appui : retour à 0 dB');
    await rp.dblclick('[data-role=mvol]'); await sleep(700); expect(await S(() => window.kh.S.project.master) === 1, 'général à 0 dB');
    expect(await rp.$eval('[data-vol="0"]', e => getComputedStyle(e).appearance) === 'none', 'curseur dessiné');
    await rp.click('[data-act=play]');
    await rp.waitForFunction(() => [...document.querySelectorAll('[data-meter]')].some(m => +m.style.getPropertyValue('--p') > 0.2), null, { timeout: 4000 });
    const pk = await rp.$$eval('[data-meter]', ms => ms.map(m => [+m.style.getPropertyValue('--l'), +m.style.getPropertyValue('--p')]));
    expect(pk.every(([l, p]) => p >= l - 1e-6), 'la crête est toujours au-dessus du niveau : ' + JSON.stringify(pk));
    expect(await rp.$eval('[data-meter="m"] em', e => getComputedStyle(e).opacity > 0), 'trait de crête visible');
    await rp.click('[data-act=stop]');
    await rp.waitForFunction(() => [...document.querySelectorAll('[data-meter]')].every(m => +m.style.getPropertyValue('--p') === 0), null, { timeout: 3000 });
  } finally { await rp.close(); await S(() => { window.kh.engine.stop(); const p = window.kh.S.project; p.tracks[2].vol = 0.8; window.kh.commit(); }); }
});
test('RM13', 'Télécommande 2.1', 'Pads colorés par famille (grosses caisses, caisses claires, charleys, toms, cymbales, percussions) ; kit percussions ; onde partie du doigt ; note jouée affichée sur la touche ; icônes dessinées partout', async () => {
  await rmReset();
  const rp = await openRemote();
  try {
    await rp.click('[data-tab=play]'); await rp.click('[data-sel="0"]'); await rp.waitForSelector('.pads');
    const fam = await rp.$$eval('.pad', e => Object.fromEntries(e.map(p => [p.dataset.pad, [p.dataset.fam, getComputedStyle(p).borderTopColor]])));
    expect(fam[0][0] === 'kick' && fam[8][0] === 'kick' && fam[1][0] === 'snare' && fam[3][0] === 'hat' && fam[4][0] === 'hat' && fam[5][0] === 'tom' && fam[13][0] === 'cym' && fam[15][0] === 'perc', 'familles : ' + JSON.stringify(fam));
    expect(fam[0][1] !== fam[1][1] && fam[1][1] !== fam[3][1] && fam[3][1] !== fam[5][1] && fam[0][1] === fam[8][1], 'couleurs différentes par famille, mêmes dans une famille');
    const b = await (await rp.$('[data-pad="5"]')).boundingBox();
    await rp.mouse.click(b.x + 12, b.y + 20);
    const rip = await rp.$eval('[data-pad="5"]', e => [e.style.getPropertyValue('--rx'), e.style.getPropertyValue('--ry'), e.classList.contains('hit')]);
    expect(Math.abs(parseFloat(rip[0]) - 12) < 2 && Math.abs(parseFloat(rip[1]) - 20) < 2 && rip[2], 'onde partie du doigt : ' + rip);
    await S(() => { window.kh.S.project.tracks[0].kit = 'percussion'; window.kh.commit(); });
    await rp.waitForFunction(() => [...document.querySelectorAll('.pad')].every(p => p.dataset.fam === 'perc') && /Tumba|Conga/.test(document.querySelector('[data-pad="0"]').textContent));
    // Clavier : la note jouée s'affiche sur la touche.
    await rp.click('[data-sel="1"]'); await rp.waitForSelector('.keys');
    await rp.$eval('[data-key="64"]', el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 5, bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height * .85, pointerType: 'touch' })); });
    const after = await rp.$eval('[data-key="64"]', el => getComputedStyle(el, '::after').content);
    expect(/Mi4/.test(after), 'note affichée : ' + after);
    await rp.$eval('[data-key="64"]', el => el.dispatchEvent(new PointerEvent('pointerup', { pointerId: 5, bubbles: true, pointerType: 'touch' })));
    // Icônes : transport, onglets, octaves, puces ; aucun caractère-symbole qui change d'allure selon le téléphone.
    const ic = await rp.evaluate(() => [...document.querySelectorAll('.transport button, .tabs button, [data-act=octup], [data-act=octdown], .chip')].map(b => ({ svg: !!b.querySelector('svg'), txt: /[■▶●⟲♪↶↷▦⫼♫⚑◀◼❚]/.test(b.textContent) })));
    expect(ic.every(x => x.svg && !x.txt), 'icônes dessinées : ' + JSON.stringify(ic.filter(x => !x.svg || x.txt)));
    await rp.click('[data-act=play]'); await rp.waitForSelector('[data-act=play] [data-icon=pause]');
    await rp.click('[data-act=play]'); await rp.waitForSelector('[data-act=play] [data-icon=play]');
  } finally { await rp.close(); await S(() => { window.kh.engine.stop(); window.kh.S.project.tracks[0].kit = undefined; window.kh.commit(); }); }
});
test('RM14', 'Télécommande 2.1', 'Liaison réseau perdue (version bureau) : l’écran reste en place, grisé, avec un bandeau, la note tenue est relâchée ; tout revient au retour de la liaison', async () => {
  await rmReset();
  const state = await S(() => { window.kh.S.selTrack = window.kh.S.project.tracks[1].id; return JSON.stringify(window.kh.v29.remote.remoteState()); });
  const c2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'fr-FR' });
  try {
    const rp = await c2.newPage();
    // Faux serveur de la version bureau (le vrai est couvert par tests/unit/remote-server.test.ts) : répond à « hello » par l'état.
    await rp.addInitScript(st => {
      window.__sent = []; window.__ws = [];
      window.WebSocket = class { constructor(url) { this.readyState = 0; if (!/\/ws\?pin=/.test(url)) return; window.__ws.push(this); setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 20); }
        addEventListener() { }   // liaison du serveur de développement : ignorée
        send(m) { const c = JSON.parse(m); window.__sent.push(c); if (c.t === 'hello') setTimeout(() => this.onmessage?.({ data: st }), 10); }
        close() { this.readyState = 3; this.onclose?.({ code: 1006 }); } };
    }, state);
    await rp.goto(BASE + 'remote.html?pin=1234'); await rp.waitForSelector('[data-act=play]');
    expect(await rp.isHidden('[data-role=banner]'), 'pas de bandeau quand tout va bien');
    await rp.click('[data-tab=play]'); await rp.waitForSelector('[data-key="60"]');
    await rp.$eval('[data-key="60"]', el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 3, bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height * .8, pointerType: 'touch' })); });
    expect(await rp.evaluate(() => window.__sent.some(c => c.t === 'on' && c.m === 60)), 'note envoyée');
    await rp.evaluate(() => window.__ws[0].close());
    await rp.waitForSelector('[data-role=banner]', { state: 'visible' });
    const off = await rp.evaluate(() => ({ cls: document.getElementById('rm').classList.contains('offline'), keys: !!document.querySelector('[data-key="60"]'), inert: document.querySelector('[data-panel=play]').inert && document.querySelector('.transport').inert,
      tabs: !document.querySelector('.tabs').inert, off: window.__sent.some(c => c.t === 'off' && c.m === 60), down: !!document.querySelector('.key.down'), txt: document.querySelector('[data-role=banner]').textContent }));
    expect(off.cls && off.keys && off.inert && off.tabs, 'écran gardé, grisé, commandes en pause : ' + JSON.stringify(off));
    expect(!off.down, 'touche relâchée à l’écran à la coupure');
    expect(/Liaison perdue/.test(off.txt), 'bandeau : ' + off.txt);
    // Nouvel essai au bout de 2 s : l'état revient, le bandeau disparaît.
    await rp.waitForFunction(() => window.__ws.length >= 2, null, { timeout: 4000 });
    await rp.waitForSelector('[data-role=banner]', { state: 'hidden', timeout: 3000 });
    const back = await rp.evaluate(() => ({ cls: document.getElementById('rm').classList.contains('offline'), inert: document.querySelector('.transport').inert, tab: document.querySelector('[data-tab=play]').getAttribute('aria-selected') }));
    expect(!back.cls && !back.inert && back.tab === 'true', 'liaison revenue, même onglet : ' + JSON.stringify(back));
    await rp.click('[data-act=metro]'); expect(await rp.evaluate(() => window.__sent.some(c => c.t === 'metro')), 'commandes de nouveau actives');
    // Côté application : une note tenue par une télécommande qui s'en va est relâchée (version bureau : un client de moins).
    const bp = await openRemote();
    try {
      await rmSend(bp, { t: 'on', m: 64, v: 0.8 }); await sleep(250);
      expect(await S(() => window.kh.engine.voices.size) >= 1, 'note tenue par la télécommande');
      await S(() => window.kh.v29.remote.remoteGone()); await sleep(250);
      expect(await S(() => window.kh.engine.voices.size) === 0, 'télécommande partie : note relâchée dans l’application');
    } finally { await bp.close(); }
  } finally { await c2.close(); await S(() => { window.kh.S.selTrack = window.kh.S.project.tracks[0].id; }); }
});
test('VI01', 'Vidéo (V29)', 'Importer une vidéo : fenêtre flottante, l’image suit la tête de lecture (arrêt, lecture, départ décalé), retrouvée après rechargement', async () => {
  await makeVideo(VIDEO);
  await S(() => { const p = window.kh.S.project; p.bpm = 120; p.loop = false; p.tempos = []; window.kh.engine.seek(0); });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#bVideo')]); await fc.setFiles(VIDEO);
  await page.waitForSelector('#video video[src]', { timeout: 8000, state: 'attached' }).catch(() => { throw new Error('vidéo non affichée après l’import'); });
  const v = (await proj()).video; expect(v && v.at === 0 && v.dur > 2 && v.dur < 3.2, 'vidéo enregistrée : ' + JSON.stringify(v));
  const vt = () => page.$eval('#video video', e => e.currentTime);
  await S(() => window.kh.engine.seek(8));
  await sleep(400); near(await vt(), 1, 0.06, 'à l’arrêt, pas 8 = 1 s');
  await page.fill('#video [data-role=vidat]', '0.5'); await page.dispatchEvent('#video [data-role=vidat]', 'change'); await sleep(300);
  near(await vt(), 0.5, 0.06, 'départ décalé de 0,5 s');
  await S(() => { window.kh.engine.seek(4); window.kh.engine.play(); }); await sleep(1000);
  const [a, step] = await S(() => [document.querySelector('#video video').currentTime, window.kh.engine.currentStep()]);
  near(a, step * 0.125 - 0.5, 0.15, 'en lecture, l’image suit'); expect(!(await page.$eval('#video video', e => e.paused)), 'la vidéo joue');
  await S(() => window.kh.engine.stop()); await sleep(200); expect(await page.$eval('#video video', e => e.paused), 'arrêtée avec le morceau');
  await S(() => window.kh.engine.seek(0)); await sleep(200);
  expect(await page.$eval('#video video', e => e.style.visibility) === 'hidden', 'avant son départ, pas d’image');
  await page.click('#video [data-act=vidhide]'); expect(!(await page.$('#video')), 'masquée');
  await page.click('#bVideo'); await page.waitForSelector('#video'); expect(!!(await page.$('#video')), 'réaffichée par le bouton');
  await S(() => window.kh.store.saveNow()); await page.reload(); await page.waitForSelector('.clip'); await settle(page); await closeWelcome(page);
  await page.waitForSelector('#video video[src]', { timeout: 8000, state: 'attached' }).catch(async () => { throw new Error('après rechargement, pas d’image : ' + JSON.stringify(await page.evaluate(() => [window.kh.S.videoShow, window.kh.S.project.video, document.querySelector('#video')?.textContent.slice(0, 120), document.querySelectorAll('video').length, document.querySelector('#video .vidbox')?.innerHTML.slice(0, 200)]))); }); expect((await proj()).video.at === 0.5, 'retrouvée après rechargement');
});
