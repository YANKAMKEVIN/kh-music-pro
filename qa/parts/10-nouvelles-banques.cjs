// Partie 11/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('GT02', 'Nouvelles banques', 'Guitare FreePats : jouée doucement, elle sonne moins fort et plus sombre que jouée fort ; nom traduit en trois langues ; crédits', async () => {
  const lv = await page.evaluate(async () => {
    const k = window.kh, out = {};
    for (const v of [0.4, 1]) {
      const p = await window.qa.only(1, (p, t) => { p.bpm = 120; t.rev = 0; t.synth = k.makeSynth('r_fsbsguitar'); const c = t.clips[0]; c.len = 16; c.patLen = 16; c.notes = [{ p: 57, s: 0, l: 8, v }]; });
      const b = await k.renderOffline(p, false), x = b.getChannelData(0), n = Math.floor(b.sampleRate * 0.5);
      let e = 0, d = 0; for (let i = 1; i < n; i++) { e += x[i] * x[i]; d += (x[i] - x[i - 1]) ** 2; }
      out[v] = { db: 10 * Math.log10(e / n), bright: d / e };
    }
    return out;
  });
  expect(lv[1].db - lv[0.4].db > 4 && lv[1].bright > lv[0.4].bright, JSON.stringify(lv));
  await page.click(await headSel(1));
  for (const [l, w] of [['en', 'Expressive electric guitar'], ['es', 'Guitarra eléctrica expresiva'], ['fr', 'Guitare électrique expressive']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await page.click(await headSel(1));
    await page.selectOption('[data-role=preset]', 'r_fsbsguitar');
    expect((await page.textContent('[data-role=preset] option:checked')).includes(w), 'nom en ' + l);
  }
  expect(await S(() => window.kh.engine.prepare()), 'guitare chargée');
  expect(/FreePats FSBS/.test(require('fs').readFileSync(require('path').join(__dirname, '../src/ui/top.ts'), 'utf8')) && /FSBS Electric Guitar Clean/.test(require('fs').readFileSync(require('path').join(__dirname, '../public/banks/CREDITS.txt'), 'utf8')), 'crédits FreePats');
});
test('BX04', 'Nouvelles banques', 'Les seize percussions sont audibles, sans silence dans les nuances hautes des pads à peu de couches', async () => {
  const r=await S(async()=>{
    const k=window.kh;await k.banks.loadBank('percussion');const bad=[];
    for(let row=0;row<16;row++) {
      for(const v of [0.1,0.5,1]) if(!k.banks.expressiveSample('percussion',row,v)) bad.push('pad '+row+' force '+v);
      const p=window.qa.only(0,(p,tr)=>{tr.kit='percussion';tr.rev=0;tr.dly=0;const c=tr.clips[0];c.len=16;c.drums=c.drums.map((r,i)=>r.map((_,s)=>i===row&&s===0?1:0));});
      const x=await window.qa.stats(p);if(x.bad||x.rms<0.0005||x.peak>0.97)bad.push({row,...x});
    }
    return bad;
  });
  expect(!r.length,JSON.stringify(r));
});
test('BX05', 'Nouvelles banques', 'Un son importé reste prioritaire sur un pad de percussions et sa réinitialisation rend le bon instrument', async()=>{
  await page.selectOption('[data-role=kit]','percussion');await S(()=>window.kh.engine.prepare());await page.click('[data-view=pads]');
  await pick('.pad[data-pad="1"] [data-act=padload]',TONE);
  expect((await page.textContent('.pad[data-pad="1"]')).includes('qa-tone'),'sample non appliqué');
  await page.click('.pad[data-pad="1"] [data-act=padreset]');
  expect((await page.textContent('.pad[data-pad="1"]')).includes('Conga'),'nom de percussion non rétabli');
});
test('BX06', 'Nouvelles banques', 'Les trois choix survivent au fichier projet, au rechargement et à un rendu complet',async()=>{
  await page.click(await headSel(1));await page.selectOption('[data-role=preset]','r_wurli');
  await page.click(await headSel(2));await page.selectOption('[data-role=preset]','r_fashionbass');
  await page.click(await headSel(0));await page.selectOption('[data-role=kit]','percussion');await S(()=>window.kh.engine.prepare());
  const [dl]=await Promise.all([page.waitForEvent('download'),menu('bSave')]);const f=path.join(TMP,'ensemble.khm');await dl.saveAs(f);
  await page.setInputFiles('#fProj',f);await sleep(750);await page.reload();await page.waitForSelector('.clip');
  const r=await S(async()=>{const k=window.kh,p=k.S.project;return{ids:[p.tracks[0].kit,p.tracks[1].synth.bank,p.tracks[2].synth.bank],stats:await window.qa.stats(p)};});
  expect(r.ids.join()==='percussion,wurli,fashionbass'&&r.stats.rms>0.005&&!r.stats.bad,JSON.stringify(r));
});
test('BX07', 'Nouvelles banques', 'Les répétitions de basse et de percussions restent indépendantes des préécoutes',async()=>{
  for(const mode of ['bass','percussion']) {
    const delta=await page.evaluate(async mode=>{
      const k=window.kh,p=window.qa.only(mode==='bass'?1:0,(p,tr)=>{
        tr.rev=0;tr.dly=0;tr.chorus=0;const c=tr.clips[0];c.len=16;c.patLen=16;
        if(mode==='bass'){tr.synth=k.makeSynth('r_fashionbass');c.notes=[0,4,8,12].map(s=>({p:40,s,l:2,v:0.8}));}
        else{tr.kit='percussion';c.drums=c.drums.map((r,i)=>r.map((_,s)=>i===1&&s%4===0?0.8:0));}
      });
      const a=await k.renderOffline(p,false);await k.engine.audition(k.makeSynth('r_fashionbass'),40);k.engine.stopAudition();
      const b=await k.renderOffline(p,false);let d=0;for(let i=0;i<a.length;i++)d=Math.max(d,Math.abs(a.getChannelData(0)[i]-b.getChannelData(0)[i]));
      // Écart entre les deux prises alternées de la note jouée : ce que la préécoute changerait si elle décalait les répétitions.
      const t0=k.banks.sampleFor(mode==='bass'?'fashionbass':'percussion',mode==='bass'?40:1,0.8,0).s,t1=k.banks.sampleFor(mode==='bass'?'fashionbass':'percussion',mode==='bass'?40:1,0.8,1).s;
      const x=t0.buf.getChannelData(0),y=t1.buf.getChannelData(0),i0=Math.round(t0.off*t0.buf.sampleRate),i1=Math.round(t1.off*t1.buf.sampleRate);let takes=0;
      for(let i=0;i<22050&&i0+i<x.length&&i1+i<y.length;i++)takes=Math.max(takes,Math.abs(x[i0+i]*t0.gain-y[i1+i]*t1.gain));
      return {d,takes};
    },mode);
    // Le rendu hors ligne de Chromium n'est pas identique au bit près d'une fois sur l'autre, même sans préécoute : l'ordre dans
    // lequel il additionne les sons varie, et le compresseur et le limiteur amplifient ces arrondis jusqu'à 6e-5 environ (-85 dBFS,
    // inaudible ; mesuré entre deux rendus successifs sans rien entre eux). Une préécoute qui décalerait les répétitions ferait jouer
    // l'autre prise, dont l'écart se mesure en dixièmes. Seuil : 1e-3 (-60 dBFS), à plus de 15 fois ce bruit et au moins 100 fois
    // sous l'écart entre prises, vérifié ci-dessous pour que le contrôle garde son pouvoir de détection.
    expect(delta.takes>0.1,mode+' : les deux prises alternées sont trop proches pour que le contrôle ait un sens ('+delta.takes+')');
    expect(delta.d<1e-3,mode+' : la préécoute a changé le rendu ('+delta.d+')');
  }
});
test('BX08', 'Nouvelles banques', 'Une banque de percussions incomplète est refusée puis se recharge après réessai',async()=>{
  await S(()=>window.kh.banks.forgetBank('percussion'));await page.route('**/banks/percussion/0_0_0.mp3',r=>r.abort());ignoreErr=/ERR_FAILED/;
  try {const r=await S(async()=>{const k=window.kh;return{ok:await k.engine.loadBank('percussion'),partial:!!k.banks.expressiveSample('percussion',1,1)};});expect(!r.ok&&!r.partial,JSON.stringify(r));}
  finally {await page.unroute('**/banks/percussion/0_0_0.mp3');}
  expect(await S(()=>window.kh.engine.loadBank('percussion')),'réessai impossible');
});
test('BX09', 'Nouvelles banques', 'Les percussions restent accessibles au doigt sur un écran de téléphone',async()=>{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const pg=await ctx.newPage();
  try {
    await pg.goto(BASE);await pg.waitForSelector('.clip'); await settle(pg);await pg.evaluate(()=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close());window.kh.setLang('fr');});
    await pg.click('.head >> nth=0 >> .tname');await pg.selectOption('[data-role=kit]','percussion');await pg.evaluate(()=>window.kh.engine.prepare());await pg.click('[data-view=pads]');
    expect(await pg.locator('.pad').count()===16,'pads manquants');
    await pg.locator('.pad[data-pad="15"]').scrollIntoViewIfNeeded();await pg.locator('.pad[data-pad="15"]').tap();
    expect((await pg.locator('.pad[data-pad="15"]').innerText()).includes('Triangle'),'dernier pad inaccessible');
  } finally {await ctx.close();}
});
// ============ Empreinte sonore de référence (V17) ============
// Chaque projet type est exporté par le vrai bouton « Exporter » (même fichier WAV que l'utilisateur), puis mesuré
// et comparé à son empreinte (qa/empreintes/*.json) : niveau, spectre, enveloppe, clics, coupures, saturation.
// Les bruits (caisse claire, réverbération) tirent des nombres au hasard : on fixe la graine pendant l'export pour un rendu identique d'une fois sur l'autre.
const EMP = require('./empreinte.cjs');
async function exportPrint(name, build, arg, tol) {
  await page.evaluate(build, arg);
  await S(() => { const k = window.kh; k.resetHistory(); k.commit(); });
  await S(() => { let a = 0x2545f491; window.__rnd ??= Math.random; Math.random = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; });
  let dl;
  try { [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#bExport')]); }
  finally { await S(() => { if (window.__rnd) Math.random = window.__rnd; }); }
  const f = path.join(TMP, name + '.wav'); await dl.saveAs(f);
  const r = EMP.check(name, EMP.readWav(fs.readFileSync(f)), tol);
  expect(!r.problems.length, `${name} : ${r.problems.join(' ; ')}`);
  return { ...r, file: f };
}
/** Projet de notes tenues : quatre instruments à maintien, l'un après l'autre, chacun huit secondes. */
const HELD_PRINT = () => { const k = window.kh, p = k.templateProject('empty'), demo = k.demoProject(), base = demo.tracks.find(t => t.type === 'synth');
  p.name = 'Notes tenues'; p.bpm = 120; p.loop = false; p.countIn = false;
  p.tracks = [['r_strings', 60], ['r_church', 48], ['r_choir', 64], ['r_cello', 43]].map(([id, m], i) => { const tr = JSON.parse(JSON.stringify(base));
    Object.assign(tr, { id: 'held' + i, name: id, rev: 0.15, dly: 0, chorus: 0, auto: {}, inserts: [], synth: k.makeSynth(id) });
    tr.clips = [{ id: 'hc' + i, name: id, start: i * 72, len: 72, offset: 0, patLen: 72, notes: [{ p: m, s: 0, l: 64, v: 0.8 }, { p: m + 7, s: 16, l: 48, v: 0.6 }] }]; return tr; });
  k.S.project = p; k.S.selTrack = p.tracks[0].id; k.S.selClip = p.tracks[0].clips[0].id; };
test('EM01', 'Empreinte sonore', 'La démo exportée par le bouton Exporter garde son empreinte : niveau, spectre, enveloppe, ni clic, ni coupure, ni saturation', async () => {
  const r = await exportPrint('demo', () => { const k = window.kh; k.S.project = k.demoProject(); k.S.project.countIn = false; });
  expect(r.fp.dur > 10 && r.fp.lufs > -30, `export trop court ou trop faible : ${r.fp.dur} s, ${r.fp.lufs} LUFS`);
});
test('EM02', 'Empreinte sonore', 'Notes tenues (cordes, orgue d’église, chœur, violoncelle, huit secondes chacune) : empreinte conservée, aucun trou pendant la tenue', async () => {
  const r = await exportPrint('notes-tenues', HELD_PRINT);
  // En plus de la référence : chaque note reste présente sur toute sa tenue (aucune tranche de 250 ms ne tombe sous -45 dB).
  for (let i = 0; i < 4; i++) { const a = Math.round((i * 9 + 0.3) * 4), b = Math.round((i * 9 + 7.7) * 4), seg = r.fp.env.slice(a, b), lo = Math.min(...seg);
    expect(lo > -45, `instrument ${i + 1} : la tenue tombe à ${lo} dB entre ${(a / 4).toFixed(1)} et ${(b / 4).toFixed(1)} s`); }
});
for (const tpl of ['trap', 'house', 'lofi']) test('EM03-' + tpl, 'Empreinte sonore', `Le modèle « ${tpl} » exporté garde son empreinte`, async () => {
  await exportPrint('modele-' + tpl, t => { const k = window.kh; k.S.project = k.templateProject(t); k.S.project.countIn = false; }, tpl);
});
test('EM04', 'Empreinte sonore', 'L’empreinte repère vraiment les défauts : un clic, une coupure de 30 ms, une saturation et une piste devenue muette sont signalés', async () => {
  const r = await exportPrint('demo', () => { const k = window.kh; k.S.project = k.demoProject(); k.S.project.countIn = false; });
  const a = EMP.readWav(fs.readFileSync(r.file)), sr = a.sr, copy = () => ({ sr, ch: a.ch.map(c => Float32Array.from(c)) });
  // Défauts fabriqués dans le fichier exporté, au milieu du morceau.
  const click = copy(), at = Math.round(sr * 5.37); for (const c of click.ch) { c[at] += 0.6; c[at + 1] -= 0.6; }   // hors des attaques de la batterie
  const gap = copy(); for (const c of gap.ch) c.fill(0, sr * 6, sr * 6 + Math.round(sr * 0.03));
  const sat = copy(); for (const c of sat.ch) for (let i = sr * 3; i < sr * 3 + 2000; i++) c[i] = Math.max(-1, Math.min(1, c[i] * 6));
  const pb = (x, word) => { const l = EMP.compare(r.fp, EMP.fingerprint(x)); expect(l.some(m => m.includes(word)), `défaut non signalé (${word}) : ${l.join(' ; ') || 'aucun écart'}`); };
  pb(click, 'clics'); pb(gap, 'coupures'); pb(sat, 'saturation');
  expect(!EMP.compare(r.fp, EMP.fingerprint(copy())).length, 'le même fichier doit être conforme à lui-même');
  // Une piste muette dans le projet : l'export change de niveau ou de spectre.
  const muted = await page.evaluate(async () => { const k = window.kh, p = k.demoProject(); p.tracks[0].mute = true; const b = await k.renderOffline(p); return { sr: b.sampleRate, ch: [Array.from(b.getChannelData(0)), Array.from(b.getChannelData(1))] }; });
  const l = EMP.compare(r.fp, EMP.fingerprint({ sr: muted.sr, ch: muted.ch.map(c => Float32Array.from(c)) }));
  expect(l.length, 'une piste de batterie coupée n’a pas été remarquée');
});
test('EM05', 'Empreinte sonore', 'Geste réel dans la durée : une touche du piano roll tenue huit secondes à la souris sonne sans trou ni chute, puis s’arrête', async () => {
  await organOnTrack1(); const b = await prKey(60);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
  // Mesure toutes les 50 ms pendant la tenue (après l'attaque) : niveau du mixage principal.
  const lv = await S(async () => { await new Promise(r => setTimeout(r, 600)); const a = window.kh.engine.mix.analyser, d = new Float32Array(a.fftSize), out = [];
    for (let i = 0; i < 150; i++) { a.getFloatTimeDomainData(d); out.push(Math.sqrt(d.reduce((e, v) => e + v * v, 0) / d.length)); await new Promise(r => setTimeout(r, 50)); } return out; });
  await page.mouse.up(); await sleep(650); const off = await masterRms();
  const dbs = lv.map(v => 20 * Math.log10(v + 1e-9)), lo = Math.min(...dbs), hi = Math.max(...dbs); let jump = 0;
  for (let i = 1; i < dbs.length; i++) jump = Math.max(jump, Math.abs(dbs[i] - dbs[i - 1]));
  expect(lo > -50, `la note tenue tombe à ${lo.toFixed(1)} dB`); expect(hi - lo < 10, `niveau instable pendant la tenue : de ${lo.toFixed(1)} à ${hi.toFixed(1)} dB`);
  expect(jump < 6, `saut de ${jump.toFixed(1)} dB entre deux mesures (trou ou hoquet)`); expect(off < lv[0] * 0.03, `la note ne s’arrête pas (${off})`);
});

// ============ Ne jamais perdre un morceau (V17) ============
async function renameByTyping(name) { await page.click('#pname', { clickCount: 3 }); await page.keyboard.type(name); await page.keyboard.press('Tab'); }
/** Plantage réel de l'onglet (le processus de la page est tué, sans fermeture propre), puis réouverture dans le même profil. */
async function crashAndReopen() {
  // L'onglet suivant est créé avant le plantage : le profil reste ouvert, comme une application qu'on relance.
  const next = await ctx.newPage(), cdp = await page.context().newCDPSession(page);
  cdp.send('Page.crash').catch(() => { /* la page meurt pendant l'appel : la réponse n'arrive jamais */ });
  await sleep(1200); page.close().catch(() => { }); await sleep(200);
  await openPage(next);
}
test('SV01', 'Sauvegarde', 'Plantage de l’onglet juste après une modification au clavier : le morceau revient tel quel, un message le dit et mène aux versions', async () => {
  await renameByTyping('Morceau sauvé QA'); await sleep(900);   // la sauvegarde automatique part 0,5 s après la modification
  await crashAndReopen();
  await page.waitForSelector('dialog#crash[open]', { timeout: 15000 });   // jusqu'à 8 s si le système libère lentement l'onglet planté
  const txt = await page.textContent('dialog#crash');
  expect(txt.includes('Morceau sauvé QA'), `le message ne nomme pas le morceau : ${txt}`);
  expect((await proj()).name === 'Morceau sauvé QA', 'le morceau n’a pas été retrouvé');
  expect(await page.evaluate(() => document.activeElement?.dataset.act) === 'crashok', 'le focus doit être sur « Continuer »');
  await page.click('dialog#crash [data-act=crashvers]');
  await page.waitForSelector('#lib[open] [data-ver]');
  const why = await page.textContent('#lib');
  expect(why.includes('récupérée après une fermeture inattendue'), 'la version d’ouverture devrait être marquée « récupérée »');
  await page.keyboard.press('Escape');
});
test('SV02', 'Sauvegarde', 'Une fermeture normale (rechargement) n’affiche pas de message de récupération', async () => {
  await renameByTyping('Fermeture propre QA'); await sleep(900);
  await page.reload(); await page.waitForSelector('.clip'); await sleep(9000);   // au-delà de la seconde vérification (8 s)
  expect(!(await page.$('dialog#crash')), 'message de récupération affiché à tort');
  expect((await proj()).name === 'Fermeture propre QA', 'morceau non retrouvé');
});
test('SV03', 'Sauvegarde', 'Versions : revenir à un état antérieur depuis le menu Projet, l’état remplacé reste gardé et Ctrl+Z annule la restauration', async () => {
  await S(() => { window.kh.store.versioning.every = 0; });
  try {
    await renameByTyping('Version A'); await sleep(800);
    await renameByTyping('Version B'); await sleep(800);
    await menu('bVersions'); await page.waitForSelector('#lib[open] [data-ver]');
    const rows = await page.$$eval('#lib [data-ver] strong + small', l => l.map(e => e.textContent));
    const iA = rows.findIndex(r => r.startsWith('Version A'));
    expect(iA > 0 && rows[0].startsWith('Version B'), `liste des versions inattendue : ${rows.join(' | ')}`);
    await page.locator('#lib [data-act=verrestore]').nth(iA).click(); await sleep(400);
    expect((await proj()).name === 'Version A', 'la version A n’a pas été restaurée');
    expect(await page.$eval('#pname', e => e.value) === 'Version A', 'le nom affiché n’a pas suivi');
    await page.keyboard.press('Control+z'); await sleep(200);
    expect((await proj()).name === 'Version B', 'Ctrl+Z doit revenir à l’état d’avant la restauration');
    const list = await S(() => window.kh.store.listVersions());
    expect(list.some(v => v.name === 'Version B'), 'l’état remplacé doit rester parmi les versions');
  } finally { await S(() => { window.kh.store.versioning.every = 120000; }); }
});
test('SV04', 'Sauvegarde', 'Au clavier seul : ouvrir les versions, garder une version, en restaurer une avec Tab et Entrée', async () => {
  await S(() => { window.kh.store.versioning.every = 0; });
  try {
    await renameByTyping('Clavier A'); await sleep(800); await renameByTyping('Clavier B'); await sleep(800);
    await S(() => window.kh.showVersions()); await page.waitForSelector('#lib[open] [data-act=versnap]');
    expect(await page.evaluate(() => document.activeElement?.dataset.act) === 'versnap', 'le focus doit arriver dans la liste des versions');
    const n0 = (await S(() => window.kh.store.listVersions())).length;
    await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    const n1 = (await S(() => window.kh.store.listVersions())).length;
    expect(n1 === n0, 'rien n’a changé : aucune version en double ne doit être créée');   // état identique au dernier instantané
    await page.focus('#lib [data-act=versnap]'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
    const target = await page.evaluate(() => document.activeElement?.closest('[data-ver]')?.querySelector('small')?.textContent ?? '');
    expect(target.startsWith('Clavier A'), `Tab doit mener au bouton Restaurer de la version précédente (obtenu : ${target})`);
    await page.keyboard.press('Enter'); await sleep(400);
    expect((await proj()).name === 'Clavier A', 'restauration au clavier sans effet');
  } finally { await S(() => { window.kh.store.versioning.every = 120000; }); }
});
test('SV05', 'Sauvegarde', 'Les versions anciennes sont éclaircies : seules les plus récentes restent, sans laisser de données orphelines', async () => {
  const r = await S(async () => {
    const st = window.kh.store, k = window.kh, v0 = { ...st.versioning };
    Object.assign(st.versioning, { keep: 3, days: 2 });
    try {
      const ts = [];
      for (let i = 0; i < 6; i++) { k.S.project.name = 'Éclairci ' + i; await st.snapshot('manual'); const l = await st.listVersions(); ts.push(l[l.length - 1].t); }
      const list = await st.listVersions(); let gone = 0;
      for (const t of ts.slice(0, 3)) { try { await st.restoreVersion(t); } catch { gone++; } }
      return { n: list.length, names: list.map(v => v.name), gone };
    } finally { Object.assign(st.versioning, { keep: v0.keep, days: v0.days }); }
  });
  expect(r.n === 3 && r.names.join() === 'Éclairci 3,Éclairci 4,Éclairci 5', `versions gardées : ${r.names.join(', ')}`);
  expect(r.gone === 3, `${3 - r.gone} version(s) retirée(s) de la liste mais encore présentes dans le stockage`);
});
test('SV06', 'Sauvegarde', 'Sauvegarde automatique illisible au démarrage : la dernière version lisible est rouverte, avec le message de récupération', async () => {
  await S(() => { window.kh.store.versioning.every = 0; });
  await renameByTyping('Lisible QA'); await sleep(900);
  await S(() => { window.kh.store.versioning.every = 120000; });
  // Abîme la sauvegarde du projet courant, comme un disque plein ou une écriture interrompue.
  await S(() => new Promise((ok, ko) => { const r = indexedDB.open('khmusicpro', 1); r.onsuccess = () => { const db = r.result, tx = db.transaction('kv', 'readwrite'), st = tx.objectStore('kv');
    st.get('current').onsuccess = e => { st.put('{"tracks": [ abîmé', 'proj:' + e.target.result); }; tx.oncomplete = () => { db.close(); ok(); }; tx.onerror = () => ko(tx.error); }; }));
  await crashAndReopen();
  await page.waitForSelector('dialog#crash[open]', { timeout: 15000 });
  expect((await proj()).name === 'Lisible QA', `morceau rouvert : ${(await proj()).name}`);
  await page.click('dialog#crash [data-act=crashok]');
});
test('SV07', 'Sauvegarde', 'Supprimer un projet de la bibliothèque supprime aussi ses versions', async () => {
  const r = await S(async () => {
    const k = window.kh, st = k.store; k.S.project.name = 'À supprimer QA'; await st.snapshot('manual'); await st.saveNow();
    const pid = k.S.pid; k.createFromTemplate('empty'); await st.saveNow();
    const before = (await st.listVersions(pid)).length;
    return { pid, before };
  });
  expect(r.before >= 1, 'aucune version avant suppression');
  await S(() => window.kh.showLibrary()); await page.waitForSelector(`#lib li[data-pid="${r.pid}"]`);
  await page.click(`#lib li[data-pid="${r.pid}"] [data-act=libdel]`); await answer(); await sleep(400);
  const after = await page.evaluate(pid => window.kh.store.listVersions(pid), r.pid);
  expect(!after.length, `il reste ${after.length} version(s)`);
  await page.keyboard.press('Escape');
});
test('SV08', 'Sauvegarde', 'Versions et message de récupération traduits en anglais et en espagnol', async () => {
  for (const [l, menuTxt, restore] of [['en', 'Song versions…', 'Restore'], ['es', 'Versiones de la canción…', 'Restaurar']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    expect((await page.textContent('#bVersions')).trim() === menuTxt, `menu en ${l}`);
    await S(async () => { window.kh.store.versioning.every = 0; window.kh.S.project.name = 'Lang ' + Math.random(); window.kh.commit(); await window.kh.store.saveNow(); window.kh.store.versioning.every = 120000; });
    await S(() => window.kh.showVersions()); await page.waitForSelector('#lib[open] [data-act=verrestore]');
    expect((await page.textContent('#lib [data-act=verrestore]')).trim() === restore, `bouton Restaurer en ${l}`);
    await page.keyboard.press('Escape');
  }
});
test('SV09', 'Sauvegarde', 'Plantage reconnu en retard (le système libère l’onglet planté après le redémarrage) : le message arrive quand même et la version rouverte est marquée « récupérée »', async () => {
  await renameByTyping('Morceau tardif QA'); await sleep(900);
  // Un onglet « planté » dont le système n'a pas encore libéré le verrou : une autre page de la même adresse le tient.
  const holder = await ctx.newPage();
  try {
    await holder.goto(new URL('/icon.svg', page.url()).href);
    await holder.evaluate(() => {
      // Traces d'onglets plantés par les cas précédents (SV01, SV06) : sous Linux, leur verrou peut être libéré en retard.
      for (const k of Object.keys(localStorage)) if (k.startsWith('kh-open:')) localStorage.removeItem(k);
      localStorage.setItem('kh-open:zombie', JSON.stringify({ t: Date.now() })); navigator.locks.request('kh-tab:zombie', () => new Promise(() => { })); });
    await sleep(200);
    await page.reload(); await page.waitForSelector('.clip'); await sleep(1500);
    expect(!(await page.$('dialog#crash[open]')), 'tant que le verrou est tenu, aucun message ne doit apparaître');
  } finally { await holder.close(); }   // le système libère enfin le verrou
  await page.waitForSelector('dialog#crash[open]', { timeout: 15000 });
  expect((await page.textContent('dialog#crash')).includes('Morceau tardif QA'), 'le message doit nommer le morceau');
  await page.click('dialog#crash [data-act=crashvers]');
  await page.waitForSelector('#lib[open] [data-ver]');
  const vers = await S(() => window.kh.store.listVersions());
  expect(vers[vers.length - 1]?.why === 'crash' && vers[vers.length - 1]?.name === 'Morceau tardif QA', `la version rouverte doit être marquée « récupérée » (dernière : ${JSON.stringify(vers[vers.length - 1])})`);
  expect(vers.filter(v => v.name === 'Morceau tardif QA' && v.why === 'open').length === 0, 'pas de doublon « ouverture » de la même version');
  expect((await page.textContent('#lib')).includes('récupérée après une fermeture inattendue'), 'la liste doit afficher « récupérée »');
  await page.keyboard.press('Escape');
});

// ============ Fichiers de projet de la version bureau (V17) ============
// Pont simulé dans le navigateur (qa.fakeFiles) ; le vrai pont, avec les fenêtres du système, est vérifié par qa/desktop-files.cjs.
const DFS = () => page.evaluate(() => ({ calls: window.khFiles.calls, disk: Object.fromEntries(Object.entries(window.khFiles.disk).map(([k, v]) => [k, JSON.parse(v).project.name])), recents: window.khFiles.recents, edited: window.khFiles.editedLog, file: window.kh.S.file }));
async function lastToast() { await sleep(150); return page.textContent('#toast'); }
test('DF01', 'Fichiers', 'Navigateur : pas de commandes de la version bureau ; bureau : « Enregistrer sous… » et la liste des fichiers récents apparaissent dans le menu Projet', async () => {
  await page.click('#menu summary');
  expect(!(await page.$('#bSaveAs')) && !(await page.$('#recent')), 'commandes de la version bureau visibles dans le navigateur');
  await page.keyboard.press('Escape'); await S(() => { document.getElementById('menu').open = false; });
  await S(() => window.qa.fakeFiles());
  await page.click('#menu summary'); await page.waitForSelector('#recent .mnone');
  expect(await page.isVisible('#bSaveAs'), '« Enregistrer sous… » absent');
  expect((await page.textContent('#recent')).includes('Aucun fichier récent'), 'liste des récents vide non annoncée');
});
test('DF02', 'Fichiers', 'Bureau : Cmd+S la première fois demande où enregistrer ; ensuite Cmd+S réécrit le même fichier sans rien demander, le titre suit', async () => {
  await S(() => { const f = window.qa.fakeFiles(); f.next.saveAs = '/Users/kh/Musique/Mon titre.khm'; });
  await page.keyboard.press('Meta+s'); await sleep(300);
  let r = await DFS();
  expect(r.calls.join() === 'saveAs' && r.file.path === '/Users/kh/Musique/Mon titre.khm', `premier enregistrement : ${JSON.stringify(r)}`);
  expect((await lastToast()).includes('Mon titre'), 'le message doit nommer le fichier');
  expect((await page.title()).startsWith('Mon titre'), `titre de la fenêtre : ${await page.title()}`);
  expect(r.edited.at(-1) === false, 'le document doit être marqué comme enregistré');
  await renameByTyping('Titre modifié'); await sleep(100);
  expect((await DFS()).edited.at(-1) === true, 'une modification doit marquer le document comme modifié');
  await page.keyboard.press('Meta+s'); await sleep(300);
  r = await DFS();
  expect(r.calls.join() === 'saveAs,save', `Cmd+S doit réécrire sans fenêtre : ${r.calls.join()}`);
  expect(r.disk['/Users/kh/Musique/Mon titre.khm'] === 'Titre modifié', 'le fichier n’a pas été mis à jour');
  await page.keyboard.press('Meta+Shift+s'); await sleep(300);
  expect((await DFS()).calls.at(-1) === 'saveAs', 'Cmd+Maj+S doit rouvrir la fenêtre « Enregistrer sous »');
});
test('DF03', 'Fichiers', 'Bureau : Cmd+O ouvre un projet du disque ; rouvrir le même fichier ne crée pas de doublon dans la bibliothèque ; annuler ne change rien', async () => {
  await S(() => { const f = window.qa.fakeFiles(), p = window.kh.demoProject(); p.name = 'Depuis le disque';
    f.disk['/Users/kh/Projets/Disque.khm'] = JSON.stringify({ format: 'kh-music-pro', version: 1, project: p, buffers: {} }); });
  const before = await proj();
  await page.keyboard.press('Meta+o'); await sleep(300);
  expect((await proj()).name === before.name, 'une ouverture annulée ne doit rien changer');
  await S(() => { window.khFiles.next.open = '/Users/kh/Projets/Disque.khm'; });
  await menu('bOpen'); await sleep(500);
  expect((await proj()).name === 'Depuis le disque', 'projet non ouvert');
  const n1 = await S(() => window.kh.S.pid);
  await S(() => window.kh.createFromTemplate('empty')); await sleep(200);
  await page.keyboard.press('Meta+o'); await sleep(500);
  const n2 = await S(() => window.kh.S.pid);
  expect(n1 === n2, 'le même fichier rouvert doit reprendre le même projet de la bibliothèque');
  expect((await DFS()).file.name === 'Disque', 'fichier lié non retenu');
});
test('DF04', 'Fichiers', 'Bureau : fichiers récents dans le menu, du plus récent au plus ancien ; un clic rouvre ; un fichier disparu est signalé et retiré', async () => {
  await S(() => { const f = window.qa.fakeFiles(); for (const n of ['Un', 'Deux', 'Trois']) { const p = window.kh.demoProject(); p.name = 'Récent ' + n; f.disk[`/m/${n}.khm`] = JSON.stringify({ format: 'kh-music-pro', version: 1, project: p, buffers: {} }); f.recents.unshift(`/m/${n}.khm`); } });
  await page.click('#menu summary'); await page.waitForSelector('#recent .rfile');
  const names = await page.$$eval('#recent .rfile', l => l.map(e => e.textContent.replace('🎵 ', '')));
  expect(names.join() === 'Trois,Deux,Un', `ordre des récents : ${names.join()}`);
  await page.click('#recent .rfile[data-path="/m/Un.khm"]'); await sleep(400);
  expect((await proj()).name === 'Récent Un', 'le fichier récent ne s’est pas ouvert');
  await S(() => { delete window.khFiles.disk['/m/Deux.khm']; window.khFiles.recents.unshift('/m/Deux.khm'); window.khFiles.recent = async () => window.khFiles.recents.map(window.khFiles.info); });
  await page.click('#menu summary'); await page.waitForSelector('#recent .rfile[data-path="/m/Deux.khm"]');
  await page.click('#recent .rfile[data-path="/m/Deux.khm"]');
  const msg = await lastToast();
  expect(msg.includes('introuvable') && msg.includes('Deux'), `message attendu pour un fichier disparu : ${msg}`);
  expect((await proj()).name === 'Récent Un', 'le projet ouvert ne doit pas changer');
  expect(!(await DFS()).recents.includes('/m/Deux.khm'), 'le fichier disparu doit sortir de la liste');
  await page.click('#menu summary'); await page.click('#bRecentClear'); await sleep(200);
  expect((await page.textContent('#recent')).includes('Aucun fichier récent'), 'la liste ne s’est pas effacée');
});
test('DF05', 'Fichiers', 'Bureau : un échec d’écriture (disque plein, dossier protégé) est expliqué, le projet reste dans l’application', async () => {
  await S(() => { const f = window.qa.fakeFiles(); f.next.saveAs = '/protégé/x.khm'; f.failSave = true; });
  await renameByTyping('Pas perdu'); await page.keyboard.press('Meta+s');
  const msg = await lastToast();
  expect(msg.includes('Impossible d') && msg.includes('reste gardé'), `message : ${msg}`);
  expect((await proj()).name === 'Pas perdu' && !(await DFS()).file.path, 'le projet doit rester ouvert, sans fichier lié');
});
test('DF06', 'Fichiers', 'Bureau, au clavier seul : ouvrir le menu Projet, atteindre un fichier récent avec Tab et l’ouvrir avec Entrée', async () => {
  await S(() => { const f = window.qa.fakeFiles(), p = window.kh.demoProject(); p.name = 'Au clavier'; f.disk['/k/Clavier.khm'] = JSON.stringify({ format: 'kh-music-pro', version: 1, project: p, buffers: {} }); f.recents = ['/k/Clavier.khm']; });
  await page.focus('#menu summary'); await page.keyboard.press('Enter'); await page.waitForSelector('#recent .rfile');
  for (let i = 0; i < 20 && (await page.evaluate(() => document.activeElement?.className)) !== 'rfile'; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.dataset.path) === '/k/Clavier.khm', 'Tab n’atteint pas le fichier récent');
  await page.keyboard.press('Enter'); await sleep(400);
  expect((await proj()).name === 'Au clavier', 'Entrée n’a pas ouvert le fichier');
});
test('DF07', 'Fichiers', 'Fichier ouvert depuis le Finder (double-clic sur un .khm) : le projet s’ouvre et le fichier est lié', async () => {
  await S(() => { const f = window.qa.fakeFiles(); window.kh.listenSystemOpen(); const p = window.kh.demoProject(); p.name = 'Du Finder'; f.sys({ path: '/f/Finder.khm', name: 'Finder', text: JSON.stringify({ format: 'kh-music-pro', version: 1, project: p, buffers: {} }) }); });
  await sleep(300);
  expect((await proj()).name === 'Du Finder' && (await DFS()).file.path === '/f/Finder.khm', 'fichier du Finder non ouvert');
});
