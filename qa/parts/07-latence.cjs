// Partie 8/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('LAT02', 'Latence', 'Le décalage d\'enregistrement recale réellement les prises', async () => {
  const take = async ms => { await S(() => { const k = window.kh; k.S.project.loop = false; k.S.project.tracks[4].clips = []; k.commit(); }); await page.evaluate(v => { window.kh.S.recOffsetMs = v; }, ms);
    await page.click(await headSel(4)); await page.keyboard.press('r'); await sleep(1300); await page.keyboard.press('Space'); await sleep(600); return (await proj()).tracks[4].clips[0].offset; };
  const a = await take(0), b = await take(150), c = await take(0);
  near(b - (a + c) / 2, 0.15, 0.05, `décalage appliqué (${a.toFixed(3)}, ${b.toFixed(3)}, ${c.toFixed(3)})`);
});
test('LAT03', 'Latence', 'Sans le module natif (version web), le son entre et sort toujours par le navigateur', async () => {
  const r = await S(async () => {
    const k = window.kh, e = k.engine; await e.openInput('');
    const res = { io: k.ioBridge(), native: !!e.native, out: e.out === e.ctx.destination, stream: !!e.inp?.stream, src: e.inp?.src instanceof MediaStreamAudioSourceNode, canSet: e.canSetOutput(), rate: e.latency().rate };
    e.closeInput(); return res;
  });
  expect(r.io === null && !r.native && r.out && r.stream && r.src && r.canSet && r.rate > 0, `chemin du navigateur : ${JSON.stringify(r)}`);
});

// ---------- Moteur audio natif et plugins du Mac (version bureau macOS ; module natif simulé dans le navigateur) ----------
const natSw = '#audio [data-act=native]';
const waitSw = v => page.waitForFunction(([s, v]) => { const b = document.querySelector(s); return b && b.getAttribute('aria-checked') === v && !b.disabled; }, [natSw, v], { timeout: 5000 });
test('NAT01', 'Moteur natif', 'Sans module natif (site web, Windows, Linux) : ni réglage « moteur audio natif » ni plugins du Mac', async () => {
  await clickIn('#bAudio'); await sleep(200);
  expect(!(await page.$('#audio [data-role=native]')), 'le réglage ne doit pas apparaître sans module natif');
  expect(!/navigateur|chemin natif/.test(await page.textContent('[data-role=latinfo]')), 'la latence ne doit pas parler de chemin sans module natif');
  await page.keyboard.press('Escape'); await tab('mixer'); await page.click('.strip >> nth=1 >> [data-act=rack]');
  expect(!(await page.$('[data-role=aulist]')), 'pas de groupe « Plugins du Mac » sans module natif');
});
test('NAT02', 'Moteur natif', 'Avec le module, moteur arrêté : réglage désactivé, activé au clic, désactivé au clavier ; le son change de chemin et le choix est retenu', async () => {
  await S(() => { window.qa.fakeNative(); });
  await clickIn('#bAudio'); await page.waitForSelector(natSw);
  const b0 = await page.$eval(natSw, b => ({ role: b.getAttribute('role'), on: b.getAttribute('aria-checked'), txt: b.textContent, state: document.querySelector('[data-role=natstate]').textContent, help: document.querySelector('[data-role=native]').textContent }));
  expect(b0.role === 'switch' && b0.on === 'false' && b0.txt === 'Désactivé' && b0.state.includes('navigateur') && b0.help.includes('74 ms'), `état de départ : ${JSON.stringify(b0)}`);
  expect((await page.textContent('[data-role=latinfo]')).includes('· navigateur'), 'la latence doit indiquer le chemin du navigateur');
  await page.click(natSw); await waitSw('true');
  const on = await S(() => { const e = window.kh.engine; return { native: !!e.native, out: e.out === e.native?.sink, state: document.querySelector('[data-role=natstate]').textContent, lat: document.querySelector('[data-role=latinfo]').textContent, saved: localStorage.getItem('kh-native'), toast: document.querySelector('#toast').textContent, calls: window.khNative.calls.map(c => c[0]) }; });
  expect(on.native && on.out && on.saved === '1' && on.state === 'Actif : le son passe par Sortie de test.' && on.lat.includes('chemin natif') && on.calls.includes('ioStart'), `activé : ${JSON.stringify(on)}`);
  expect(on.toast.includes('Moteur audio natif activé'), `message : ${on.toast}`);
  await page.focus(natSw); await page.keyboard.press('Space'); await waitSw('false');
  const off = await S(() => { const e = window.kh.engine; return { native: !!e.native, out: e.out === e.ctx.destination, saved: localStorage.getItem('kh-native'), stopped: window.khNative.calls.some(c => c[0] === 'ioStop'), running: window.khNative.running }; });
  expect(!off.native && off.out && off.saved === '0' && off.stopped && !off.running, `désactivé au clavier : ${JSON.stringify(off)}`);
  await page.keyboard.press('Escape'); await page.keyboard.press('Space'); await sleep(500); expect(await S(async () => window.kh.engine.playing && (await window.qa.level()) > 0.05), 'le son ne passe plus par le navigateur après désactivation');
});
test('NAT03', 'Moteur natif', 'Échec du moteur natif : message clair, le son reste au navigateur, la sortie choisie est gardée', async () => {
  await S(() => { window.qa.fakeNative({ failStart: true }); });
  await clickIn('#bAudio'); await page.waitForSelector(natSw); await page.click(natSw); await waitSw('false');
  const r = await S(() => { const e = window.kh.engine; return { native: !!e.native, out: e.out === e.ctx.destination, err: document.querySelector('[data-role=naterr]')?.textContent ?? '', role: document.querySelector('[data-role=naterr]')?.getAttribute('role'), toast: document.querySelector('#toast').className + ' ' + document.querySelector('#toast').textContent, sink: e.ctx.sinkId }; });
  expect(!r.native && r.out && r.sink === '', `le son doit rester au navigateur : ${JSON.stringify(r)}`);
  expect(r.err === 'Le moteur natif n\'a pas pu démarrer (carte son refusée). Le son passe par le navigateur.' && r.role === 'alert', `message dans les réglages : ${r.err}`);
  expect(r.toast.includes('error') && r.toast.includes('carte son refusée'), `message d'erreur : ${r.toast}`);
  await S(() => { window.khNative.failStart = false; }); await page.click(natSw); await waitSw('true');
  expect(!(await page.$('[data-role=naterr]')), 'le message d\'échec doit disparaître après un essai réussi');
});
test('NAT04', 'Moteur natif', 'Le choix est retenu : au lancement suivant, le moteur natif se rallume tout seul', async () => {
  await S(() => { window.qa.fakeNative(); localStorage.setItem('kh-native', '1'); window.kh.initNative(); });
  await page.waitForFunction(() => !!window.kh.engine.native, null, { timeout: 5000 });
  await S(async () => { await window.kh.engine.stopNative(); localStorage.setItem('kh-native', '0'); window.kh.initNative(); }); await sleep(300);
  expect(await S(() => !window.kh.engine.native), 'désactivé, il ne doit pas se rallumer au lancement');
});
test('NAT05', 'Moteur natif', 'Réglage et plugins du Mac en anglais et en espagnol', async () => {
  await S(() => { window.qa.fakeNative(); });
  for (const [l, title, off, grp] of [['en', 'Native audio engine', 'Off', 'Mac plugins'], ['es', 'Motor de audio nativo', 'Desactivado', 'Plugins del Mac']]) {
    await page.evaluate(l2 => window.kh.setLang(l2), l); await clickIn('#bAudio'); await page.waitForSelector(natSw);
    const r = await page.$eval('#audio', d => ({ h: d.querySelector('[data-role=native] h3').textContent, sw: d.querySelector('[data-act=native]').textContent, label: d.querySelector('[data-act=native]').getAttribute('aria-label') }));
    expect(r.h.includes(title) && r.sw === off && r.label === title, `${l} : ${JSON.stringify(r)}`);
    await page.keyboard.press('Escape'); await S(() => window.kh.showRack(window.kh.S.project.tracks[1].id));
    expect((await page.getAttribute('[data-role=aulist]', 'label')).includes(grp), `${l} : groupe des plugins du Mac`); await page.keyboard.press('Escape');
  }
});
test('NAT06', 'Moteur natif', 'Horloge de Web Audio : sur une carte son externe, le navigateur se cale sur les haut-parleurs du Mac (pas sur la carte du natif) ; sinon sur la sortie du natif ; carte débranchée suivie', async () => {
  await S(() => { window.qa.fakeNative(); });
  const r = await S(async () => {
    const e = window.kh.engine, md = navigator.mediaDevices, enumOrig = md.enumerateDevices, sinkOrig = e.ctx.setSinkId, sinks = [];
    let list = [];
    const dev = (id, label) => ({ kind: 'audiooutput', deviceId: id, label, groupId: id });
    md.enumerateDevices = async () => list;
    e.ctx.setSinkId = async id => { sinks.push(typeof id === 'string' ? id : 'none'); };
    const out = [];
    const step = async (name, opts) => { sinks.length = 0; await e.native.configure(opts); out.push([name, sinks.at(-1) ?? '(inchangée)', e.native.clock]); };
    try {
      list = [dev('default', 'Default - Haut-parleurs MacBook Pro (Built-in)'), dev('sc', 'Scarlett 4i4 USB (1235:8212)'), dev('mb', 'Haut-parleurs MacBook Pro (Built-in)')];
      await e.useNative({ output: 'Scarlett' }); out.push(['démarrage sur la Scarlett', e.native.clock]);
      await step('sortie du Mac choisie', { output: 'MacBook' });
      list[0] = dev('default', 'Default - Scarlett 4i4 USB (1235:8212)');
      await step('sortie du système = la Scarlett', { output: '' });
      await step('réglage « output »', { output: 'Scarlett', clock: 'output' });
      await step('réglage « none »', { clock: 'none' });
      list = [dev('default', 'Default - Scarlett 4i4 USB (1235:8212)'), dev('sc', 'Scarlett 4i4 USB (1235:8212)')];
      await step('Mac sans haut-parleurs intégrés', { output: 'Scarlett', clock: undefined });
      list = [dev('default', 'Default - Haut-parleurs MacBook Pro (Built-in)'), dev('mb', 'Haut-parleurs MacBook Pro (Built-in)')];
      await step('Scarlett débranchée : le natif revient au système', { output: '' });
    } finally { await e.stopNative(); md.enumerateDevices = enumOrig; e.ctx.setSinkId = sinkOrig; }
    return out;
  });
  const want = [['démarrage sur la Scarlett', 'Haut-parleurs MacBook Pro (Built-in)'],
    ['sortie du Mac choisie', 'mb', 'MacBook'],
    ['sortie du système = la Scarlett', 'mb', 'Haut-parleurs MacBook Pro (Built-in)'],
    ['réglage « output »', 'sc', 'Scarlett'],
    ['réglage « none »', 'none', null],
    ['Mac sans haut-parleurs intégrés', 'sc', 'Scarlett'],
    ['Scarlett débranchée : le natif revient au système', '', '']];
  expect(JSON.stringify(r) === JSON.stringify(want), `horloges choisies :\n${JSON.stringify(r)}\nattendu :\n${JSON.stringify(want)}`);
});
test('NAT07', 'Moteur natif', 'Activé par défaut sur Mac (décision du 21/11/2026) : allumé au lancement sans choix retenu, « Désactivé » est retenu, un échec au lancement rend la main au navigateur sans message d\'erreur', async () => {
  // Premier lancement : aucun choix retenu, le moteur natif s'allume tout seul, sans rien retenir.
  const a = await S(async () => { window.qa.fakeNative(); const on = await window.kh.initNative(); const e = window.kh.engine; return { on, native: !!e.native, out: e.out === e.native?.sink, saved: localStorage.getItem('kh-native') }; });
  expect(a.on && a.native && a.out && a.saved === null, `allumage par défaut : ${JSON.stringify(a)}`);
  await clickIn('#bAudio'); await page.waitForSelector(natSw);
  expect(await page.getAttribute(natSw, 'aria-checked') === 'true' && (await page.textContent('[data-role=latinfo]')).includes('chemin natif'), 'le réglage doit montrer le moteur natif actif');
  expect((await page.textContent('[data-role=native]')).includes('Activé par défaut'), 'l\'aide doit dire que le moteur est activé par défaut');
  // Le couper à l'écran : retenu, il ne se rallume plus au lancement suivant.
  await page.click(natSw); await waitSw('false'); await page.keyboard.press('Escape');
  const b = await S(async () => { const on = await window.kh.initNative(); return { on, native: !!window.kh.engine.native, saved: localStorage.getItem('kh-native') }; });
  expect(!b.on && !b.native && b.saved === '0', `désactivé puis relancé : ${JSON.stringify(b)}`);
  // Module présent mais carte son refusée au lancement : repli silencieux sur le navigateur, raison dans les réglages.
  const c = await S(async () => {
    localStorage.removeItem('kh-native'); window.qa.fakeNative({ failStart: true }); document.querySelector('#toast').textContent = '';
    const on = await window.kh.initNative(); const e = window.kh.engine;
    return { on, native: !!e.native, out: e.out === e.ctx.destination, saved: localStorage.getItem('kh-native'), toast: document.querySelector('#toast').textContent };
  });
  expect(!c.on && !c.native && c.out && c.saved === null && !c.toast.includes('carte son refusée'), `échec au lancement : ${JSON.stringify(c)}`);
  await clickIn('#bAudio'); await page.waitForSelector('[data-role=naterr]');
  expect((await page.textContent('[data-role=naterr]')).includes('carte son refusée'), 'la raison de l\'échec doit rester lisible dans les réglages');
  await page.keyboard.press('Escape');
  // Version web (aucun module) : rien ne s'allume.
  const d = await S(async () => { delete window.khNative; localStorage.removeItem('kh-native'); const on = await window.kh.initNative(); return { on, native: !!window.kh.engine.native }; });
  expect(!d.on && !d.native, `sans module : ${JSON.stringify(d)}`);
});
test('MAC01', 'Plugins du Mac', 'Les plugins d\'effet du Mac sont proposés dans la chaîne d\'effets, triés ; en ajouter un affiche ses réglages', async () => {
  await S(() => { window.qa.fakeNative(); });
  await tab('mixer'); await page.click('.strip >> nth=1 >> [data-act=rack]');
  const opts = await page.$$eval('[data-role=aulist] option', o => o.map(x => [x.value, x.textContent]));
  expect(JSON.stringify(opts) === JSON.stringify([['au:aufx:dely:appl', 'Delay'], ['au:aufx:lpas:appl', 'Lowpass']]), `plugins proposés (effets seulement, triés) : ${JSON.stringify(opts)}`);
  await page.selectOption('[data-role=fxadd]', 'au:aufx:lpas:appl');
  await page.waitForSelector('#fx [data-au=params] input[type=range]', { timeout: 5000 });
  const ins = (await insertsOf(1))[0], card = await page.$eval('#fx .fxcard', c => ({ t: c.querySelector('strong').textContent, labels: [...c.querySelectorAll('[data-au=params] .lb')].map(e => e.textContent), vals: [...c.querySelectorAll('[data-au=params] .val')].map(e => e.textContent) }));
  expect(ins.type === 'au' && ins.url === 'aufx:lpas:appl' && ins.name === 'Lowpass', `effet ajouté : ${JSON.stringify(ins)}`);
  expect(card.t === '1. 🍎 Lowpass' && card.labels.join() === 'Cutoff Frequency,Resonance,Filter Type,Bypass' && card.vals.join() === '6.90 kHz,0.0 dB', `carte : ${JSON.stringify(card)}`);
  expect(await S(() => window.khNative.calls.some(c => c[0] === 'open' && c[1] === 'aufx:lpas:appl')), 'le plugin doit être créé par le module natif');
});
test('MAC02', 'Plugins du Mac', 'Les curseurs d\'un plugin du Mac pilotent le plugin, s\'enregistrent dans le projet, s\'annulent et reviennent aux réglages d\'origine', async () => {
  await S(() => { window.qa.fakeNative(); const k = window.kh, i = k.newInsert('au'); i.url = 'aufx:lpas:appl'; i.name = 'Lowpass'; k.S.project.tracks[1].inserts = [i]; k.commit(); k.showRack(k.S.project.tracks[1].id); });
  try { await page.waitForSelector('#fx [data-au=params] input[type=range]', { timeout: 5000 }); }
  catch { throw new Error('réglages non affichés : ' + JSON.stringify(await S(() => ({ open: document.querySelector('#fx').open, card: document.querySelector('#fx .fxcard')?.textContent, calls: window.khNative?.calls, live: window.kh.liveWams.size, toast: document.querySelector('#toast').textContent, ctx: window.kh.engine.ctx.state })))); }
  await setSlider('#fx', 'Cutoff Frequency', 0.598); await sleep(100);   // curseur logarithmique : position 0,598 ≈ 1 kHz
  const r = await S(() => ({ p: window.kh.S.project.tracks[1].inserts[0].p, set: window.khNative.calls.filter(c => c[0] === 'set').map(c => c.slice(2)) }));
  expect(Math.abs(r.p['0'] - 1000) < 25 && r.set.some(([a, v]) => a === 0 && Math.abs(v - r.p['0']) < 1e-9), `réglage envoyé au plugin et enregistré : ${JSON.stringify(r)}`);
  expect((await page.textContent('#fx [data-addr="0"] .val')).endsWith('kHz') || (await page.textContent('#fx [data-addr="0"] .val')).endsWith('Hz'), 'valeur affichée en Hz');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await sleep(150);
  expect((await insertsOf(1))[0].p['0'] === undefined, `annuler doit défaire le réglage : ${JSON.stringify((await insertsOf(1))[0].p)}`);
  await S(() => window.kh.showRack(window.kh.S.project.tracks[1].id)); await page.waitForSelector('#fx [data-act=aureset]');
  await setSlider('#fx', 'Resonance', 12); await page.click('#fx [data-act=aureset]'); await sleep(100);
  const p = (await insertsOf(1))[0].p; expect(p['0'] === 6900 && p['1'] === 0, `réglages d'origine : ${JSON.stringify(p)}`);
  expect(await S(() => window.khNative.calls.filter(c => c[0] === 'set').slice(-4).some(c => c[2] === 0 && c[3] === 6900)), 'les réglages d\'origine doivent être renvoyés au plugin');
});
test('MAC03', 'Plugins du Mac', 'Projet avec un plugin du Mac ouvert sans module natif : mention « indisponible ici », son tel quel, aucun message d\'erreur', async () => {
  await S(() => { const k = window.kh, i = k.newInsert('au'); i.url = 'aufx:lpas:appl'; i.name = 'Lowpass'; i.p = { 0: 300 }; k.S.project.tracks[1].inserts = [i]; k.commit(); }); await sleep(400);
  expect(!(await page.textContent('#toast')).includes('Impossible'), `aucun message d'échec attendu : ${await page.textContent('#toast')}`);
  await S(() => window.kh.showRack(window.kh.S.project.tracks[1].id));
  expect((await page.textContent('#fx [data-au=unavailable]')).includes('indisponible ici'), 'mention « indisponible ici » absente');
  expect((await page.textContent('#fx .fxcard strong')).includes('🍎 Lowpass'), 'le nom du plugin doit rester affiché');
  await page.keyboard.press('Escape'); await page.keyboard.press('Space'); await sleep(600);
  expect(await S(async () => window.kh.engine.playing && (await window.qa.level()) > 0.05), 'le son doit passer tel quel');
});
test('MAC04', 'Plugins du Mac', 'Plugin du Mac qui ne se charge pas : message clair, le son passe sans lui ; huit effets au plus', async () => {
  await S(() => { window.qa.fakeNative({ failOpen: true }); });
  await tab('mixer'); await page.click('.strip >> nth=1 >> [data-act=rack]'); await page.selectOption('[data-role=fxadd]', 'au:aufx:dely:appl'); await sleep(400);
  expect((await page.textContent('#toast')).includes('Impossible de charger ce plugin du Mac'), `message : ${await page.textContent('#toast')}`);
  await S(() => { window.khNative.failOpen = false; });
  await S(() => { const k = window.kh, t = k.S.project.tracks[1]; for (let i = 0; i < 7; i++) t.inserts.push(k.newInsert('gain')); k.commit(); });
  expect((await insertsOf(1)).length === 8, 'huit effets attendus'); await page.selectOption('[data-role=fxadd]', 'au:aufx:lpas:appl'); await sleep(100);
  expect((await insertsOf(1)).length === 8 && (await page.textContent('#toast')).length > 0, 'un neuvième effet doit être refusé');
  await S(() => { window.kh.S.project.tracks[1].inserts = []; window.kh.commit(); });
});

test('MAC05', 'Plugins du Mac', 'Supprimer la piste ou ouvrir un autre projet libère ses plugins du Mac ; un effet retiré pendant son chargement n\'est pas signalé en échec', async () => {
  await S(() => { window.qa.fakeNative(); const k = window.kh, i = k.newInsert('au'); i.url = 'aufx:lpas:appl'; i.name = 'Lowpass'; k.S.project.tracks[1].inserts = [i]; k.commit(); });
  await page.waitForFunction(() => window.khNative.calls.some(c => c[0] === 'open'), null, { timeout: 5000 });
  await S(() => { const k = window.kh; k.S.project.tracks.splice(1, 1); k.commit(); }); await sleep(250);
  expect(await S(() => window.khNative.calls.some(c => c[0] === 'close') && window.kh.liveWams.size === 0), `plugin non libéré : ${JSON.stringify(await S(() => window.khNative.calls))}`);
  await S(() => { const k = window.kh, i = k.newInsert('au'); i.url = 'aufx:dely:appl'; i.name = 'Delay'; k.S.project.tracks[1].inserts = [i]; k.commit(); k.S.project.tracks[1].inserts = []; k.commit(); }); await sleep(400);
  expect(!(await page.textContent('#toast')).includes('Impossible'), `un effet retiré pendant son chargement ne doit pas être signalé en échec : ${await page.textContent('#toast')}`);
  expect(await S(() => window.khNative.calls.filter(c => c[0] === 'close').length === 2), 'le plugin chargé après coup doit être libéré');
});

test('MAC06', 'Plugins du Mac', 'Fréquences d\'un plugin du Mac sur une échelle logarithmique : le milieu du curseur tombe vers 470 Hz, valeur lue au lecteur d\'écran', async () => {
  await S(() => { window.qa.fakeNative(); const k = window.kh, i = k.newInsert('au'); i.url = 'aufx:lpas:appl'; i.name = 'Lowpass'; k.S.project.tracks[1].inserts = [i]; k.commit(); k.showRack(k.S.project.tracks[1].id); });
  await page.waitForSelector('#fx [data-au=params] input[type=range]', { timeout: 5000 });
  const sc = await page.$$eval('#fx [data-au=params] .sl', l => l.filter(e => e.querySelector('input')).map(e => e.dataset.scale + ':' + e.querySelector('input').value));
  expect(sc[0].startsWith('log:') && Math.abs(+sc[0].split(':')[1] - Math.log(690) / Math.log(2205)) < 0.002 && sc[1].startsWith('lin:'), `échelles : ${sc}`);
  await setSlider('#fx', 'Cutoff Frequency', 0.5); await sleep(100);
  const r = await page.$eval('#fx [data-addr="0"]', e => ({ v: e.querySelector('.val').textContent, aria: e.querySelector('input').getAttribute('aria-valuetext') }));
  const p = (await insertsOf(1))[0].p['0'];
  near(p, Math.sqrt(10 * 22050), 1, 'valeur au milieu du curseur (moyenne géométrique de 10 Hz et 22 kHz)');
  expect(r.v === '470 Hz' && r.aria === '470 Hz', `affichage et lecteur d'écran : ${JSON.stringify(r)}`);
  await setSlider('#fx', 'Cutoff Frequency', 0); await sleep(50); expect((await insertsOf(1))[0].p['0'] === 10, 'bas du curseur : 10 Hz');
  await setSlider('#fx', 'Cutoff Frequency', 1); await sleep(50); expect((await insertsOf(1))[0].p['0'] === 22050, 'haut du curseur : 22 050 Hz');
});

test('MAC07', 'Plugins du Mac', 'Réglages à choix d\'un plugin du Mac : liste des valeurs par leur nom, interrupteur marche/arrêt au clavier', async () => {
  await S(() => { window.qa.fakeNative(); const k = window.kh, i = k.newInsert('au'); i.url = 'aufx:lpas:appl'; i.name = 'Lowpass'; k.S.project.tracks[1].inserts = [i]; k.commit(); k.showRack(k.S.project.tracks[1].id); });
  await page.waitForSelector('#fx [data-kind=list] select', { timeout: 5000 });
  const opts = await page.$$eval('#fx [data-kind=list] option', o => o.map(x => x.textContent + '=' + x.value));
  expect(opts.join() === 'Low Pass=0,Band Pass=1,High Pass=2', `valeurs proposées : ${opts}`);
  await page.selectOption('#fx [data-kind=list] select', '2'); await sleep(100);
  expect((await insertsOf(1))[0].p['2'] === 2 && await S(() => window.khNative.calls.some(c => c[0] === 'set' && c[2] === 2 && c[3] === 2)), 'choix « High Pass » non appliqué');
  expect(await page.$eval('#fx [data-kind=list] select', e => e.selectedOptions[0].textContent) === 'High Pass', 'le choix doit rester affiché');
  const sw = '#fx [data-kind=switch] button';
  expect(await page.$eval(sw, b => b.getAttribute('role') + ':' + b.getAttribute('aria-checked') + ':' + b.textContent) === 'switch:false:Désactivé', 'interrupteur au départ');
  await page.focus(sw); await page.keyboard.press('Enter'); await sleep(100);
  expect((await insertsOf(1))[0].p['3'] === 1 && await page.$eval(sw, b => b.getAttribute('aria-checked') + ':' + b.textContent) === 'true:Activé', 'interrupteur au clavier');
  await page.keyboard.press('Escape'); await page.evaluate(() => window.kh.setLang('en')); await S(() => window.kh.showRack(window.kh.S.project.tracks[1].id));
  expect(await page.textContent(sw) === 'On', 'interrupteur en anglais');
});

test('MAC08', 'Plugins du Mac', 'Préréglages d\'usine d\'un plugin du Mac : en charger un recopie ses réglages dans le projet ; toucher un réglage repasse en réglages personnels ; annulable', async () => {
  await S(() => { window.qa.fakeNative(); const k = window.kh, i = k.newInsert('au'); i.url = 'aufx:lpas:appl'; i.name = 'Lowpass'; k.S.project.tracks[1].inserts = [i]; k.commit(); k.showRack(k.S.project.tracks[1].id); });
  await page.waitForSelector('#fx [data-role=aupreset]', { timeout: 5000 });
  const opts = await page.$$eval('#fx [data-role=aupreset] option', o => o.map(x => x.textContent));
  expect(opts.join() === '— Réglages personnels —,Small Room,Large Hall', `préréglages proposés : ${opts}`);
  await page.selectOption('#fx [data-role=aupreset]', '1'); await sleep(150);
  const a = (await insertsOf(1))[0];
  expect(a.preset === 1 && a.p['0'] === 1200 && a.p['1'] === 6 && a.p['2'] === 1, `réglages du préréglage recopiés : ${JSON.stringify(a)}`);
  expect((await page.textContent('#toast')).includes('Préréglage « Large Hall » chargé'), `message : ${await page.textContent('#toast')}`);
  expect(await page.$eval('#fx [data-role=aupreset]', e => e.selectedOptions[0].textContent) === 'Large Hall' && await page.textContent('#fx [data-addr="0"] .val') === '1.20 kHz', 'affichage après chargement');
  await setSlider('#fx', 'Resonance', 3); await sleep(100);
  const b = (await insertsOf(1))[0];
  expect(b.preset === undefined && await page.$eval('#fx [data-role=aupreset]', e => e.value) === '', 'toucher un réglage doit repasser en réglages personnels');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await sleep(150);
  expect((await insertsOf(1))[0].preset === 1, 'annuler doit revenir au préréglage');
  await S(() => { const k = window.kh; k.S.project.tracks[1].inserts = []; k.commit(); window.qa.fakeNative({ noPresets: true }); const i = k.newInsert('au'); i.url = 'aufx:lpas:appl'; i.name = 'Lowpass'; k.S.project.tracks[1].inserts = [i]; k.commit(); k.showRack(k.S.project.tracks[1].id); });
  await page.waitForSelector('#fx [data-au=params]', { timeout: 5000 });
  expect(!(await page.$('#fx [data-role=aupreset]')), 'sans préréglage d\'usine, pas de liste');
});

test('MAC09', 'Plugins du Mac', 'Compensation de la latence déclarée par les plugins du Mac : les autres pistes et les bus sont retardés d\'autant, l\'export reste calé', async () => {
  const r = await S(async () => {
    const k = window.kh, f = window.qa.fakeNative(); f.lat = { lpas: 0.01, dely: 0.004 };
    const p = k.S.project, au = sub => { const i = k.newInsert('au'); i.url = `aufx:${sub}:appl`; i.name = sub; return i; };
    const bus = k.newBus(1); p.buses.push(bus);
    p.tracks[1].inserts = [au('lpas')]; p.tracks[2].inserts = [au('dely')]; p.tracks[2].out = bus.id; p.tracks[3].out = bus.id; k.commit();
    for (let i = 0; i < 50 && k.liveWams.size < 2; i++) await new Promise(r => setTimeout(r, 100));
    const d = id => Math.round(k.engine.mix.tracks.get(id).pdc.delayTime.value * 1e4) / 10;
    const live = { t: p.tracks.map(t => d(t.id)), bus: d(bus.id), max: k.engine.mix.pdcMax };
    p.tracks[1].inserts[0].on = false; k.commit();
    const off = { t: p.tracks.map(t => d(t.id)), bus: d(bus.id), max: k.engine.mix.pdcMax };
    p.tracks[1].inserts[0].on = true; p.tracks[1].mute = true; k.commit();
    const muted = k.engine.mix.pdcMax;
    p.buses = []; for (const t of p.tracks) { t.inserts = []; t.out = ''; t.mute = false; } k.commit();
    return { live, off, muted, n: k.liveWams.size };
  });
  expect(JSON.stringify(r.live.t) === '[10,0,0,4,10]' && r.live.bus === 6 && Math.abs(r.live.max - 0.01) < 1e-9, `retards (ms) avec plugins : ${JSON.stringify(r.live)}`);
  expect(JSON.stringify(r.off.t) === '[4,4,0,4,4]' && r.off.bus === 0 && Math.abs(r.off.max - 0.004) < 1e-9, `retards (ms), plugin de 10 ms coupé : ${JSON.stringify(r.off)}`);
  near(r.muted, 0.01, 1e-9, 'une piste muette compte toujours (couper une piste ne décale pas les autres)');
  // Export : piste avec un plugin qui déclare 10 ms (le plugin simulé laisse passer le son sans retard) et piste sans plugin.
  const ex = await S(async () => {
    const k = window.kh; window.khNative.lat = { lpas: 0.01 };
    const mk = withAu => { const p = window.qa.only(0, (_p, t) => { t.clips[0].start = 4; }); if (withAu) { const i = k.newInsert('au'); i.url = 'aufx:lpas:appl'; i.name = 'lpas'; p.tracks[0].inserts = [i]; } return p; };
    const a = (await window.qa.onsets(mk(false), 0.05))[0], b = (await window.qa.onsets(mk(true), 0.05))[0];
    return { a, b, pdc: k.lastRender.pdc };
  });
  near(ex.pdc, 0.01, 1e-9, 'retard de compensation à l\'export');
  near(ex.a - ex.b, 0.01, 0.0005, `export recalé sur la grille : le retard propre du plugin est retiré (${JSON.stringify(ex)})`);
});

// ============ V15 : banque généraliste ============
const NEW_BANK_PRESETS = ['r_honky', 'r_epiano', 'r_clavinet', 'r_drawbar', 'r_church', 'r_steel', 'r_overdrive', 'r_slap', 'r_violin', 'r_contrabass', 'r_trumpet', 'r_trombone', 'r_marimba', 'r_vibes', 'r_steelpan', 'r_air', 'r_cinema', 'r_synthchoir'];
test('BN01', 'Banque généraliste', 'Les 18 nouveaux sons sont classés par famille et nommés dans les trois langues', async () => {
  await page.click(await headSel(1));
  for (const lang of ['fr', 'en', 'es']) {
    await page.evaluate(l => window.kh.setLang(l), lang);
    const groups = await page.$$eval('[data-role=preset] optgroup', gs => gs.map(g => ({ label: g.label, ids: [...g.children].map(o => o.value), names: [...g.children].map(o => o.textContent) })));
    expect(groups.length === 21 && groups.every(g => g.label && !g.label.startsWith('cat.')), `familles manquantes en ${lang}`);
    const all = groups.flatMap(g => g.ids); expect(all.length === 121 && new Set(all).size === 121, `catalogue : ${all.length} en ${lang}`);   // 57 avec la guitare FreePats (V20), 80 avec les synthés de la V25, 96 avec l’orchestre de la V36, 107 avec ses onze ajouts, 120 avec la V38, 121 avec la kora (V39)
    for (const id of NEW_BANK_PRESETS) {
      const g = groups.find(g => g.ids.includes(id));
      expect(g && g.names[g.ids.indexOf(id)] && !g.names[g.ids.indexOf(id)].startsWith('ins.'), `${id} non traduit en ${lang}`);
    }
  }
  await S(() => window.kh.setLang('fr'));
});
test('BN02', 'Banque généraliste', 'Chaque nouveau son se choisit et se joue au clavier en direct', async () => {
  await page.click(await headSel(1));
  for (const id of NEW_BANK_PRESETS) {
    await page.selectOption('[data-role=preset]', id);
    expect(await S(() => window.kh.engine.prepare()), `${id} : chargement échoué`);
    await sleep(850); // laisser finir la préécoute pour mesurer uniquement la note tenue
    expect((await proj()).tracks[1].synth.preset === id, `${id} non appliqué`);
    await page.keyboard.down('a'); const level = await S(() => window.qa.level(220)); await page.keyboard.up('a');
    expect(level > 0.005, `${id} muet au clavier (${level})`);
  }
});
test('BN03', 'Banque généraliste', 'Les banques sont chargées uniquement au choix du son et réutilisées ensuite', async () => {
  await reset(); await sleep(750); await page.reload(); await page.waitForSelector('.clip'); await reset();
  const urls = []; const onRequest = req => { if (req.url().includes('/banks/')) urls.push(req.url()); }; page.on('request', onRequest);
  try {
    await page.click(await headSel(1)); await page.selectOption('[data-role=preset]', 'epiano'); await sleep(200);
    expect(urls.length === 0, 'des échantillons sont chargés pour un son synthétisé');
    await page.selectOption('[data-role=preset]', 'r_slap'); expect(await S(() => window.kh.engine.prepare()), 'chargement');
    expect(urls.length === 25 && urls.every(u => u.includes('/slap_bass_1/')), `fichiers chargés : ${urls.length}`);
    await page.selectOption('[data-role=preset]', 'epiano'); await page.selectOption('[data-role=preset]', 'r_slap');
    await S(() => window.kh.engine.prepare()); await sleep(200); near(urls.length, 25, 0, 'pas de deuxième téléchargement');
  } finally { page.off('request', onRequest); }
});
test('BN04', 'Banque généraliste', 'Un projet avec les 18 nouveaux sons survit au fichier .khm et au rechargement', async () => {
  await page.evaluate(ids => { const k = window.kh, p = k.S.project, base = JSON.stringify(p.tracks[1]);
    p.tracks = ids.map((id, i) => { const t = JSON.parse(base); t.id = 'bank-track-' + i; t.name = id; t.synth = k.makeSynth(id); t.rev = 0;
      t.clips = [{ id: 'bank-clip-' + i, name: id, start: i * 4, len: 4, offset: 0, patLen: 4, notes: [{ p: 60, s: 0, l: 2, v: 0.8 }] }]; return t; });
    k.S.selTrack = p.tracks[0].id; k.S.selClip = p.tracks[0].clips[0].id; k.commit();
  }, NEW_BANK_PRESETS);
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'banque-v15.khm'); await dl.saveAs(f);
  const saved = JSON.parse(fs.readFileSync(f, 'utf8')); expect(saved.project.tracks.map(t => t.synth.preset).join() === NEW_BANK_PRESETS.join(), 'fichier incomplet');
  await newBlank(); await page.setInputFiles('#fProj', f);
  await page.waitForFunction(() => window.kh.S.project.tracks.length === 18);
  // Attendre l'écriture effective dans IndexedDB : le délai de 500 ms déclenche
  // la sauvegarde, mais ne garantit pas que ses transactions soient terminées.
  await until(() => page.evaluate(async () => {
    const p = await new Promise((resolve, reject) => {
      const request = indexedDB.open('khmusicpro', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction('kv', 'readonly'), kv = tx.objectStore('kv');
        tx.oncomplete = () => db.close(); tx.onerror = () => { db.close(); reject(tx.error); };
        const current = kv.get('current');
        current.onsuccess = () => { if (current.result !== window.kh.S.pid) { resolve(null); return; } const project = kv.get('proj:' + current.result); project.onsuccess = () => resolve(project.result ? JSON.parse(project.result) : null); };
      };
    });
    return p?.tracks.length === 18 && p.tracks[0].synth.preset === 'r_honky' && p.tracks[17].synth.preset === 'r_synthchoir';
  }), 'Le projet importé n’est pas encore sauvegardé');
  const importedPid = await S(() => window.kh.S.pid);
  await page.reload(); await page.waitForSelector('.head');
  const reopened = await S(() => ({ pid: window.kh.S.pid, presets: window.kh.S.project.tracks.map(t => t.synth?.preset), clips: document.querySelectorAll('.clip').length }));
  expect(reopened.pid === importedPid && reopened.clips === 18, `projet rouvert (attendu ${importedPid}) : ${JSON.stringify(reopened)}`);
  expect((await proj()).tracks.map(t => t.synth.preset).join() === NEW_BANK_PRESETS.join(), 'les sons ne sont pas conservés');
  const result = await S(() => window.qa.stats(window.kh.S.project)); expect(result.bad === 0 && result.rms > 0.005 && result.peak <= 0.97, `rendu du projet : ${JSON.stringify(result)}`);
});
test('BN05', 'Banque généraliste', 'Un nouveau son indisponible signale l’échec puis peut être rechargé', async () => {
  await reset(); await sleep(750); await page.reload(); await page.waitForSelector('.clip'); await reset();
  await page.route('**/banks/drawbar_organ/**', r => r.abort()); ignoreErr = /ERR_FAILED/;
  try {
    await page.click(await headSel(1)); await page.selectOption('[data-role=preset]', 'r_drawbar');
    expect(!(await S(() => window.kh.engine.prepare())), 'un chargement bloqué devrait échouer');
    expect((await page.textContent('#toast')).includes('Impossible'), 'échec non signalé');
  } finally { await page.unroute('**/banks/drawbar_organ/**'); }
  await page.selectOption('[data-role=preset]', 'epiano'); await page.selectOption('[data-role=preset]', 'r_drawbar');
  expect(await S(() => window.kh.engine.prepare()), 'la banque ne se recharge pas après échec');
  await sleep(850); await page.keyboard.down('a'); const level = await S(() => window.qa.level(220)); await page.keyboard.up('a');
  expect(level > 0.005, 'orgue muet après rétablissement');
});
test('BN06', 'Banque généraliste', 'Sur téléphone, le sélecteur de sons et ses familles restent accessibles au doigt', async () => {
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const pg = await ctx2.newPage(); await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg);
    await closeWelcome(pg);
    await pg.tap('.head >> nth=1');
    await pg.selectOption('[data-role=preset]', 'r_steelpan');
    expect(await pg.evaluate(() => window.kh.engine.prepare()), 'chargement sur téléphone');
    const b = await pg.locator('[data-role=preset]').boundingBox(); expect(b && b.x >= 0 && b.x + b.width <= 390, `sélecteur hors écran : ${JSON.stringify(b)}`);
    expect(await pg.$eval('[data-role=preset]', e => e.selectedOptions[0].textContent === 'Steel drum'), 'son non sélectionné');
    await pg.screenshot({ path: path.join(__dirname, 'shots/v15-phone.png') });
  } finally { await ctx2.close(); }
});

// ============ V15.1 : notes longues et navigateur de sons ============
const HELD = ['r_drawbar', 'r_church', 'r_strings', 'r_cello', 'r_violin', 'r_contrabass', 'r_choir', 'r_air', 'r_cinema', 'r_synthchoir'];
const heldProject = (id, midi = 60, hold = true) => page.evaluate(([id, midi, hold]) => window.qa.only(1, (p, tr) => {
  p.bpm = 120; p.loop = false; tr.rev = 0; tr.dly = 0; tr.synth = window.kh.makeSynth(id); tr.synth.hold = hold;
  tr.clips = [{ id: 'held-note', name: id, start: 0, len: 80, offset: 0, patLen: 80, notes: [{ p: midi, s: 0, l: 80, v: 0.8 }] }];
}), [id, midi, hold]);
const soundRow = id => `#sounds [data-sound="${id}"]`;
const masterRms = () => S(() => { const a = window.kh.engine.mix.analyser, d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((e, v) => e + v * v, 0) / d.length); });
async function closeSounds(pg = page) { await pg.keyboard.press('Escape'); await pg.waitForSelector('#sounds', { state: 'detached' }); }
async function soundsOpen() { await page.click(await headSel(1)); await page.click('[data-act=sound-browser]'); await page.waitForSelector('#sounds'); }

test('LH01', 'Notes longues', 'Les dix instruments à maintien restent audibles dans trois registres après huit secondes', async () => {
  for (const id of HELD) for (const midi of [36, 60, 84]) {
    const p = await heldProject(id, midi);
    const w = await page.evaluate(p => window.qa.wins(p, [[0.5, 0.9], [5.1, 5.5], [8.1, 8.5], [11.5, 12]]), p);
    expect(w.slice(0, 3).every(x => Number.isFinite(x.l) && x.l > 0.001), `${id}/${midi} : son interrompu (${JSON.stringify(w)})`);
    expect(w[3].l < Math.max(w[1].l, w[2].l) * 0.03 + 1e-5, `${id}/${midi} : la note ne s'arrête pas`);
  }
});
