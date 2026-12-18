// Partie 25/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('SEP23', 'Analyse', 'Demucs : premier lancement, le modèle se télécharge depuis le site (avancement affiché), se garde dans l\'appareil, et sépare bien mieux que le mode rapide', async () => {
  await stDmReset();
  await stOpen(); await stLoad({ dur: 10, mode: 'best' });
  expect(await page.isChecked('input[name=stMode][value=best]'), 'Qualité maximale cochée');
  expect((await page.textContent('#stModel')).includes('177 Mo'), 'taille du modèle annoncée');
  await page.evaluate(() => { window.__dl = false; window.__dlo = new MutationObserver(() => { if ((document.getElementById('stPhase')?.textContent || '').includes('Téléchargement du modèle')) window.__dl = true; }); window.__dlo.observe(document.getElementById('analyze'), { subtree: true, childList: true, characterData: true }); });
  const n = await stCountParts(() => stRun(DM_TIMEOUT));
  expect(n === 4, `${n} morceaux du modèle demandés (4 attendus)`);
  expect(await S(() => { window.__dlo.disconnect(); return window.__dl; }), 'avancement du téléchargement affiché');
  expect(await stCached() === 4, 'les 4 morceaux du modèle sont gardés dans l\'appareil');
  const meth = await S(() => window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.method);
  expect(meth && meth.kind === 'demucs' && meth.ep === 'wasm', 'méthode ' + JSON.stringify(meth));
  expect((await page.textContent('#stMethod')).includes('Demucs (processeur)'), 'méthode annoncée sous les pistes');
  // six pistes : guitare et piano en plus, nommées dans la vue
  const rows = await page.$$eval('#stView [data-stem]', e => e.map(x => x.dataset.stem + ':' + x.querySelector('.st-name').textContent));
  expect(rows.join() === 'vocals:Voix,drums:Batterie,bass:Basse,guitar:Guitare,piano:Piano,other:Autres instruments', 'lignes de la vue : ' + rows);
  const dm = await stScores(), dsp = await stDspScores();
  stLog('gains SEP23 Demucs', dm); stLog('gains SEP23 rapide', dsp); stLog('durée Demucs (s)', Math.round(meth.sec));
  // « autres » : 16 dB avec le modèle à quatre pistes ; à six pistes (autres + guitare + piano additionnés), au moins 16 sur le Mac
  // mais 15,2 dB (processeur) et 14,7 dB (carte graphique) sous Linux, d'où 14.
  for (const [s, min] of [['vocals', 16], ['drums', 13], ['bass', 16], ['other', 14]]) expect(dm[s].gain >= min, `${s} : gain ${dm[s].gain} dB (seuil ${min})`);
  expect(dm.drums.gain >= dsp.drums.gain + 5 && dm.bass.gain >= dsp.bass.gain + 10, 'Demucs doit nettement battre le mode rapide sur la batterie et la basse');
  await page.keyboard.press('Escape');
});
test('SEP36', 'Analyse', 'Version bureau : la fenêtre dit que le modèle Demucs est déjà dans l\'appareil, sans parler de téléchargement ; dans le navigateur, elle annonce toujours le téléchargement unique (0.35.1)', async () => {
  await page.evaluate(() => { window.khDemucs = { open: async () => ({ ok: true, ep: 'native' }), separate: async () => ({}), take: async () => null, cancel: () => {} }; });
  try {
    await stOpen();
    const d = await page.textContent('#stModel');
    expect(d.includes('gardé dans l\'appareil') && !d.includes('télécharge'), 'version bureau : ' + d);
    await page.keyboard.press('Escape');
  } finally { await page.evaluate(() => { delete window.khDemucs; }); }
  await stOpen();
  const w = await page.textContent('#stModel');
  expect(w.includes('177 Mo') || w.includes('gardé dans l\'appareil'), 'navigateur : ' + w);
  await page.keyboard.press('Escape');
});
test('SEP34', 'Analyse', 'Version bureau : Demucs passe par le moteur natif quand il est là (avancement et mention « moteur natif »), les six pistes arrivent ; Annuler l\'arrête net', async () => {
  await stOpen(); await stLoad({ dur: 4, mode: 'best' });
  // moteur natif simulé : rend le mélange réparti en six pistes, avec un avancement, après un court calcul
  await page.evaluate(() => {
    window.__nat = { opened: 0, cancelled: 0, sent: 0 };
    window.khDemucs = {
      open: async () => { window.__nat.opened++; return { ok: true, ep: 'native' }; },
      separate: (l, r, progress) => new Promise((ok, ko) => {
        window.__nat.sent = l.length; window.__nat.stems = {};
        const names = ['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'];
        for (const n of names) window.__nat.stems[n] = [l.map(v => v / 6), r.map(v => v / 6)];
        let f = 0; const tick = setInterval(() => { if (window.__nat.stop) { clearInterval(tick); ko(new Error('AbortError')); return; } f += 0.25; progress(Math.min(1, f)); if (f >= 1) { clearInterval(tick); ok({ sec: 1.5, names }); } }, window.__nat.slow ? 400 : 120);
      }),
      take: async n => window.__nat.stems[n],
      cancel: () => { window.__nat.cancelled++; window.__nat.stop = true; },
    };
    window.__phases = new Set(); window.__po = new MutationObserver(() => { const p = document.getElementById('stPhase'); if (p) window.__phases.add(p.textContent); });
    window.__po.observe(document.getElementById('analyze'), { subtree: true, childList: true, characterData: true });
  });
  await stRun(30000);
  const r = await S(() => { window.__po.disconnect(); const q = window.kh.analysis.analyzers().find(a => a.id === 'stems').qa; return { m: q.method, ph: [...window.__phases], label: document.getElementById('stMethod').textContent, n: window.__nat, stems: Object.keys(window.kh.analysis.AN.result.stems).sort().join(), len: window.kh.analysis.AN.result.stems.vocals.length, src: window.kh.analysis.AN.source.buffer.length }; });
  expect(r.m.kind === 'demucs' && r.m.ep === 'native' && r.n.opened === 1, 'méthode ' + JSON.stringify(r.m));
  expect(r.ph.some(p => p.includes('moteur natif')), 'avancement : ' + r.ph.join(' | '));
  expect(r.label.includes('Demucs (moteur natif)'), 'mention : ' + r.label);
  expect(r.stems === 'bass,drums,guitar,other,piano,vocals' && r.len === r.src, `pistes ${r.stems}, longueur ${r.len}/${r.src}`);
  // Annuler pendant le calcul natif : le moteur est prévenu, aucune piste, aucun message d'erreur
  await stLoad({ dur: 4, mode: 'best' });
  await page.evaluate(() => { window.__nat.slow = true; window.__nat.stop = false; const ts = document.getElementById('toast'); ts.textContent = ''; ts.className = ''; });
  await page.waitForSelector('#stView', { state: 'detached', timeout: 5000 }).catch(() => {});
  await clickIn('[data-an="stems"] [data-role="run"]');
  await page.waitForFunction(() => (document.getElementById('stPhase')?.textContent || '').includes('moteur natif'));
  await page.click('[data-an="stems"] button:has-text("Annuler")');
  await page.waitForTimeout(800);
  expect(await S(() => window.__nat.cancelled) === 1, 'le moteur natif n\'a pas été prévenu');
  expect(!(await page.$('#stView')) && !(await S(() => document.getElementById('toast').classList.contains('error'))), 'pistes ou message après annulation');
  await page.evaluate(() => { delete window.khDemucs; }); await page.keyboard.press('Escape');
});
test('SEP35', 'Analyse', 'Version bureau, moteur natif indisponible (Mac Intel, fichier manquant) : Demucs passe par le moteur du navigateur, sans message d\'erreur, et le natif n\'est plus retenté dans la séance', async () => {
  await stOpen(); await stLoad({ dur: 4, mode: 'best' });
  await page.evaluate(() => { window.__no = 0; window.khDemucs = { open: async () => { window.__no++; return { ok: false, error: 'runtime: absent' }; }, separate: () => Promise.reject(new Error('jamais')), take: () => Promise.reject(new Error('jamais')), cancel: () => {} }; const ts = document.getElementById('toast'); ts.textContent = ''; ts.className = ''; const q = window.kh.analysis.analyzers().find(a => a.id === 'stems').qa; q.resetNative(); });
  await stRun(DM_TIMEOUT);
  const r = await S(() => { const q = window.kh.analysis.analyzers().find(a => a.id === 'stems').qa; return { m: q.method, err: q.nativeError, toastErr: document.getElementById('toast').classList.contains('error') }; });
  expect(r.m.kind === 'demucs' && r.m.ep !== 'native' && /absent/.test(r.err) && !r.toastErr, JSON.stringify(r));
  await stLoad({ dur: 3, mode: 'best' }); await page.waitForSelector('#stView', { state: 'detached', timeout: 5000 }).catch(() => {}); await stRun(DM_TIMEOUT);
  expect(await S(() => window.__no) === 1, 'le moteur natif a été retenté');
  await page.evaluate(() => { delete window.khDemucs; window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.resetNative(); }); await page.keyboard.press('Escape');
});
test('SEP24', 'Analyse', 'Demucs hors ligne après rechargement : le choix est gardé, le modèle vient de l\'appareil sans réseau ; son mono à 44,1 kHz rendu au taux d\'origine', async () => {
  await S(() => localStorage.setItem('kh-stems-mode', 'best'));
  await page.reload(); await page.waitForSelector('.clip'); await settle(page); await closeWelcome(page);
  await ctx.route(DM_PART, r => r.abort()); await ctx.route('**/models/htdemucs6/manifest.json', r => r.abort()); ignoreErr = /ERR_FAILED|Failed to load resource/;
  try {
    await stOpen(); await stLoad({ dur: 10, mode: 'best', monoCh: true, sr: 44100 });
    await until(async () => (await page.textContent('#stModel')).includes('gardé dans l\'appareil'), 'modèle annoncé comme gardé dans l\'appareil', 5000);
    expect(await page.isChecked('input[name=stMode][value=best]'), 'le choix Qualité maximale est gardé');
    await stRun(DM_TIMEOUT);   // morceaux et manifeste refusés par la route : seul le cache peut servir
    const r = await S(() => { const a = window.kh.analysis.AN, q = window.kh.analysis.analyzers().find(x => x.id === 'stems').qa; return { m: q.method, e: q.lastError, ch: Object.values(a.result.stems).map(b => b.numberOfChannels + '@' + b.sampleRate + ':' + (b.length === a.source.buffer.length)) }; });
    expect(r.m && r.m.kind === 'demucs', 'Demucs attendu hors ligne : ' + JSON.stringify(r));
    expect(r.ch.every(x => x === '1@44100:true'), 'pistes mono au taux du son : ' + r.ch.join(','));
    const sc = await stScores(); stLog('gains SEP24 (mono, Demucs)', sc);
    expect(sc.drums.gain >= 12 && sc.bass.gain >= 10, 'séparation mono par Demucs ' + JSON.stringify(sc));
  } finally { await ctx.unroute(DM_PART); await ctx.unroute('**/models/htdemucs6/manifest.json'); }
  await page.keyboard.press('Escape');
});
test('SEP28', 'Analyse', 'Demucs trop lent pour l\'appareil : arrêt après le premier segment, séparation rapide à la place, avec l\'estimation', async () => {
  await stOpen(); await stLoad({ dur: 14, mode: 'best' });
  await S(() => { window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.maxSec = 1; });
  await stRun(DM_TIMEOUT);
  expect(/trop lent sur cet appareil \(environ \d+ min\).*rapide utilisée/.test(await page.textContent('#toast')), 'message « trop lent » attendu : ' + await page.textContent('#toast'));
  const m = await S(() => window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.method);
  expect(m.kind === 'dsp' && m.why === 'slow', JSON.stringify(m));
  expect((await page.textContent('#stMethod')).includes('mode rapide'), 'méthode annoncée');
  expect(await S(() => Object.keys(window.kh.analysis.AN.result.stems).length) === 4, 'quatre pistes quand même');
  await page.keyboard.press('Escape');
});
test('SEP25', 'Analyse', 'Pas de réseau et pas de modèle gardé : message clair, séparation rapide à la place, sans panne', async () => {
  await stDmReset();
  await ctx.route('**/models/htdemucs6/**', r => r.abort()); ignoreErr = /ERR_FAILED|Failed to load resource/;
  try {
    await stOpen(); await stLoad({ dur: 3, mode: 'best' }); await stRun(DM_TIMEOUT);
    expect((await page.textContent('#toast')).includes('impossible à télécharger'), 'message hors ligne : ' + await page.textContent('#toast'));
    const m = await S(() => window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.method);
    expect(m.kind === 'dsp' && m.why === 'offline', JSON.stringify(m));
    const sc = await stScores(); expect(sc.vocals.gain >= 15, 'la séparation rapide a bien tourné');
  } finally { await ctx.unroute('**/models/htdemucs6/**'); }
  await page.keyboard.press('Escape');
});
test('SEP26', 'Analyse', 'Modèle abîmé pendant le téléchargement : empreinte refusée, rien n\'est gardé, séparation rapide à la place', async () => {
  await stDmReset();
  await ctx.route('**/models/htdemucs6/htdemucs_6s.onnx.2', async r => { const res = await r.fetch(); const b = Buffer.from(await res.body()); b[1000] ^= 0xff; await r.fulfill({ response: res, body: b }); });
  try {
    await stOpen(); await stLoad({ dur: 3, mode: 'best' }); await stRun(DM_TIMEOUT);
    expect((await page.textContent('#toast')).includes('abîmé'), 'message modèle abîmé : ' + await page.textContent('#toast'));
    expect(await stCached() === 0, 'le modèle abîmé ne doit pas rester dans l\'appareil');
    const m = await S(() => window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.method);
    expect(m.kind === 'dsp' && m.why === 'corrupt', JSON.stringify(m));
  } finally { await ctx.unroute('**/models/htdemucs6/htdemucs_6s.onnx.2'); }
  await page.keyboard.press('Escape');
});
test('SEP27', 'Analyse', 'Choix « Rapide » au clic : gardé, aucun téléchargement du modèle ; « Qualité maximale » est le choix par défaut ; en trois langues', async () => {
  await S(() => localStorage.removeItem('kh-stems-mode'));
  await stOpen(); await stLoad({ dur: 3 });
  await S(() => localStorage.removeItem('kh-stems-mode')); await S(() => window.kh.analysis.loadSource('m.wav', window.kh.analysis.AN.source.buffer));
  expect(await page.isChecked('input[name=stMode][value=best]'), 'Qualité maximale par défaut');
  await page.click('input[name=stMode][value=fast]');
  expect(await S(() => localStorage.getItem('kh-stems-mode')) === 'fast', 'choix gardé');
  const n = await stCountParts(() => stRun());
  expect(n === 0, `${n} demandes du modèle en mode rapide`);
  expect((await page.textContent('#stMethod')).includes('mode rapide'), 'méthode annoncée');
  await page.keyboard.press('Escape');
  for (const [l, best, fast] of [['en', 'Best quality (Demucs)', 'Fast'], ['es', 'Calidad máxima (Demucs)', 'Rápido']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await stOpen();
    const txt = await page.textContent('[data-an="stems"] fieldset');
    expect(txt.includes(best) && txt.includes(fast), `choix traduits en ${l} : ${txt}`);
    await page.keyboard.press('Escape');
  }
  await page.evaluate(() => window.kh.setLang('fr'));
  // au clavier : flèche dans le groupe de boutons radio
  await stOpen(); await page.focus('input[name=stMode][value=fast]'); await page.keyboard.press('ArrowUp');
  expect(await S(() => localStorage.getItem('kh-stems-mode')) === 'best', 'choix au clavier');
  await page.keyboard.press('Escape');
});
test('SEP29', 'Analyse', 'Annuler pendant le téléchargement du modèle : arrêt net, pas de pistes, pas de message d\'erreur', async () => {
  await stDmReset();
  await ctx.route(DM_PART, async r => { await sleep(1500); await r.continue().catch(() => {}); });
  ignoreErr = /ERR_FAILED|Failed to load resource|aborted/i;
  try {
    await stOpen(); await stLoad({ dur: 3, mode: 'best' });
    await clickIn('[data-an="stems"] [data-role="run"]');
    await until(async () => (await page.textContent('#stPhase')).includes('Téléchargement') || !!(await page.$('[data-an="stems"] .xprog')), 'calcul lancé', 10000);
    await sleep(300);
    await page.click('[data-an="stems"] button:has-text("Annuler")');
    await page.waitForSelector('[data-an="stems"] [data-role="run"]');
    await sleep(500);
    expect(!(await S(() => window.kh.analysis.AN.result.stems)), 'pas de pistes après annulation');
    expect(!/échoué|impossible|abîmé/.test(await page.textContent('#toast')), 'pas de message d\'erreur : ' + await page.textContent('#toast'));
  } finally { await ctx.unroute(DM_PART); }
  await page.keyboard.press('Escape');
});
test('SEP31', 'Analyse', 'Appareil à moins de 4 Go : Demucs n\'est pas tenté (rien n\'est téléchargé), séparation rapide avec la raison', async () => {
  await stOpen(); await stLoad({ dur: 3, mode: 'best' });
  await S(() => { window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.mem = 3 * 2 ** 30; });
  const n = await stCountParts(() => stRun());
  expect(n === 0, `${n} demandes du modèle`);
  const m = await S(() => window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.method);
  expect(m.kind === 'dsp' && m.why === 'mem', 'méthode ' + JSON.stringify(m));
  expect((await page.textContent('#toast')).includes('Pas assez de mémoire pour Demucs'), 'raison affichée : ' + await page.textContent('#toast'));
  await page.keyboard.press('Escape');
});
test('SEP32', 'Analyse', 'Appareil qui refuse de garder le modèle (espace plein) : Demucs sépare quand même, rien n\'est gardé, pas de message d\'erreur', async () => {
  await stDmReset();
  const cdp = await ctx.newCDPSession(page), origin = new URL(BASE).origin;
  await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: 10 * 2 ** 20 });
  try {
    await stOpen(); await stLoad({ dur: 3, mode: 'best' }); await stRun(DM_TIMEOUT);
    const m = await S(() => window.kh.analysis.analyzers().find(a => a.id === 'stems').qa.method);
    expect(m && m.kind === 'demucs', 'Demucs attendu malgré l\'espace plein : ' + JSON.stringify(m) + ' ' + await page.textContent('#toast'));
    expect(await stCached() === 0, 'rien ne doit être gardé');
    expect(!/échoué|abîmé|impossible/.test(await page.textContent('#toast')), 'pas de message d\'erreur : ' + await page.textContent('#toast'));
  } finally { await cdp.send('Storage.overrideQuotaForOrigin', { origin }); await cdp.detach(); }
  await page.keyboard.press('Escape');
});
test('SEP30', 'Analyse', 'Demucs sur carte graphique (WebGPU, navigateur à part) : même séparation que sur le processeur, temps mesuré', async () => {
  const b2 = await chromium.launch({ channel: 'chromium', executablePath: process.env.KH_CHROMIUM_PATH || undefined, args: ['--enable-unsafe-webgpu', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const c2 = await b2.newContext({ viewport: { width: 1200, height: 900 }, locale: 'fr-FR' }), pg = await c2.newPage();
    await pg.goto(BASE); await pg.waitForSelector('.clip'); await settle(pg); await closeWelcome(pg);
    // même règle que l'application (dm-worker) : une carte logicielle (SwiftShader, CI, conteneur) ne compte pas
    const gpu = await pg.evaluate(async () => { const a = navigator.gpu && await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null); return !!a && !(a.info?.isFallbackAdapter ?? a.isFallbackAdapter) && a.info?.architecture !== 'swiftshader'; });
    if (!gpu) { stLog('SEP30', 'pas de vraie carte graphique visible dans ce navigateur : cas sans objet'); return; }
    await pg.evaluate(ST_FN);
    const r = await pg.evaluate(async () => {
      const k = window.kh, q = k.analysis.analyzers().find(a => a.id === 'stems').qa; q.setMode('best'); q.maxSec = 1e9;
      const sr = k.engine.ctx.sampleRate, m = window.__stemsMix(sr, { dur: 10 }), b = k.engine.ctx.createBuffer(2, m.mix[0].length, sr); m.mix.forEach((x, c) => b.copyToChannel(x, c));
      k.analysis.showAnalyze(); k.analysis.loadSource('gpu.wav', b); await k.analysis.runAnalyzer('stems');
      const st = k.analysis.AN.result.stems, sc = {};
      for (const s of ['vocals', 'drums', 'bass', 'other']) sc[s] = st ? window.__stemScore(m.src[s], [st[s].getChannelData(0), st[s].getChannelData(1)], m.mix, sr).gain : null;
      return { m: q.method, e: q.lastError, sc };
    });
    stLog('SEP30 WebGPU', r);
    expect(r.m && r.m.kind === 'demucs', 'Demucs attendu : ' + JSON.stringify(r));
    expect(r.m.ep === 'webgpu' && r.sc.drums >= 13 && r.sc.bass >= 16 && r.sc.vocals >= 16, 'séparation sur carte graphique ' + JSON.stringify(r.sc));
  } finally { await b2.close(); }
});

// ============ V20 — Tempo qui change en cours de morceau (TM) ============
/** Batterie de test sur une liste de temps (s) : grosse caisse sur chaque temps (accent tous les 4), charleston entre deux temps.
 *  o.half : grosse caisse un temps sur deux seulement (jeu « en demi-temps »), charleston toujours sur chaque croche. */
function tmDrums(sr, dur, beats, o = {}) {
  const x = new Float32Array(Math.ceil(dur * sr)); let seed = 99; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; };
  const hit = (t, kick, acc) => { const a = Math.floor(t * sr); for (let i = 0; i < 0.25 * sr && a + i < x.length; i++) { const u = i / sr; if (kick) x[a + i] += (acc ? 0.8 : 0.55) * Math.sin(2 * Math.PI * (50 * u + 60 * (1 - Math.exp(-u * 30)) / 30)) * Math.exp(-u * 12); if (u < 0.05) x[a + i] += 0.12 * rnd() * Math.exp(-u * 80); } };
  beats.forEach((t, k) => { hit(t, !o.half || k % 2 === 0, k % 4 === 0); if (beats[k + 1]) hit((t + beats[k + 1]) / 2, false, false); });
  return x;
}
/** Temps d'un morceau dont le tempo passe de `segs[i][0]` BPM pendant `segs[i][1]` s ; `ramp` : passage progressif ; `jitter` : jeu humain (s). */
function tmTimes(segs, o = {}) {
  const out = []; let t = o.offset ?? 0.5, seed = 5; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; };
  let start = t;
  for (const [bpm, len, bpm2] of segs) {
    const end = start + len;
    while (t < end) { out.push(t + (o.jitter ? o.jitter * rnd() : 0)); const f = (t - start) / len, b = bpm2 ? bpm + (bpm2 - bpm) * f : bpm; t += 60 / b; }
    start = end;
  }
  return out;
}
async function tmLoad(beats, dur, o = {}) {
  await page.evaluate(([lib, beats, dur, o]) => {
    const f = new Function(lib)(), ctx = window.kh.engine.ctx, sr = ctx.sampleRate, x = f(sr, dur, beats, o), b = ctx.createBuffer(1, x.length, sr);
    b.copyToChannel(x, 0); window.kh.analysis.loadSource('tempo.wav', b);
  }, [`${tmDrums}\nreturn tmDrums;`, beats, dur, o]);
}
const tmView = () => page.$eval('[data-an="vx-tempo"]', e => e.innerText);
test('TM01', 'Analyse', 'Tempo qui change (120 puis 90 BPM) : changement montré à la bonne place, appliqué au morceau en marques de tempo, Ctrl+Z revient', async () => {
  const beats = tmTimes([[120, 20], [90, 22]]); await menu('bAnalyze'); await tmLoad(beats, 43);
  await page.click('[data-an="vx-tempo"] [data-role="run"]'); await page.waitForSelector('[data-role="tempo-map"]');
  const v = await tmView(); expect(/0:2[01] → (89|90|91) BPM/.test(v), 'changement attendu vers 0:20 → 90 : ' + v);
  const r = await S(() => { const R = window.kh.analysis.AN.result; return { n: R.beats.length, b0: R.beat0 }; });
  expect(Math.abs(r.n - beats.length) <= 3, `temps suivis : ${r.n} pour ${beats.length}`);
  await page.click('#vxApplyTempo');
  const p = await S(() => ({ bpm: window.kh.S.project.bpm, tempos: window.kh.S.project.tempos }));
  const m = p.tempos.find(x => Math.abs(x.bpm - 90) <= 1.5);
  expect(Math.abs(p.bpm - 120) <= 1 && m && Math.abs(m.s - 160) <= 4, 'marques de tempo : ' + JSON.stringify(p));
  // la grille du morceau suit le son : le temps 60 (en plein 90 BPM) tombe au bon instant
  const t60 = await S(() => window.kh.timeOf(window.kh.S.project, 240)), want = beats[60] - beats[0];
  expect(Math.abs(t60 - want) < 0.06, `temps 60 à ${t60.toFixed(3)} s au lieu de ${want.toFixed(3)} s`);
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z');
  expect(await S(() => window.kh.S.project.tempos.length === 0 && window.kh.S.project.bpm !== 120 || window.kh.S.project.tempos.length === 0), 'Ctrl+Z retire les marques');
});
test('TM02', 'Analyse', 'Tempo régulier joué à la main (±8 ms) : « Tempo régulier », appliqué sans marque de tempo', async () => {
  await menu('bAnalyze'); await tmLoad(tmTimes([[104, 30]], { jitter: 0.008 }), 31);
  await page.click('[data-an="vx-tempo"] [data-role="run"]'); await page.waitForSelector('[data-role="tempo-steady"]');
  await page.click('#vxApplyTempo');
  const p = await S(() => ({ bpm: window.kh.S.project.bpm, n: window.kh.S.project.tempos.length }));
  expect(Math.abs(p.bpm - 104) <= 1 && p.n === 0, JSON.stringify(p)); await page.keyboard.press('Escape');
});
test('TM03', 'Analyse', 'Jeu en demi-temps (grosse caisse un temps sur deux) au milieu du morceau : pas de faux changement de tempo', async () => {
  await menu('bAnalyze'); await tmLoad(tmTimes([[140, 14], [140, 16]]).map(t => t), 31, {});
  // seconde moitié jouée en demi-temps
  await page.evaluate(([lib, beats]) => {
    const f = new Function(lib)(), ctx = window.kh.engine.ctx, sr = ctx.sampleRate, a = f(sr, 31, beats.filter(t => t < 14.5), {}), b = f(sr, 31, beats.filter(t => t >= 14.5), { half: true }), buf = ctx.createBuffer(1, a.length, sr), x = buf.getChannelData(0);
    for (let i = 0; i < x.length; i++) x[i] = a[i] + b[i]; window.kh.analysis.loadSource('demi.wav', buf);
  }, [`${tmDrums}\nreturn tmDrums;`, tmTimes([[140, 30]])]);
  await vxRunA('vx-tempo'); const v = await tmView();
  expect(v.includes('Tempo régulier'), 'le demi-temps ne doit pas passer pour un changement de tempo : ' + v.replace(/\n+/g, ' | '));
  await page.keyboard.press('Escape');
});
test('TM04', 'Analyse', 'Accélération progressive (100 → 124 BPM) : les notes jouées sur les temps tombent sur les temps de la grille une fois ajoutées', async () => {
  const beats = tmTimes([[100, 36, 124]]); await menu('bAnalyze'); await tmLoad(beats, 37);
  await vxRunA('vx-tempo');
  await S(() => {});
  await page.evaluate(beats => window.kh.analysis.registerAnalyzer({ id: 'qa-beatnotes', order: 99, title: () => 'notes', help: () => '', run: async ctx => { ctx.result.parts = ctx.result.parts.filter(p => p.id !== 'qb'); ctx.result.parts.push({ id: 'qb', kind: 'melody', name: 'Sur les temps', notes: beats.map((t, k) => ({ t, d: 0.2, midi: 60 + (k % 4), vel: 0.8 })) }); } }), beats);
  await vxRunA('qa-beatnotes'); await page.evaluate(() => window.kh.analysis.addPart('qb'));
  const off = await S(() => { const p = window.kh.S.project, n = p.tracks[p.tracks.length - 1].clips[0].notes; return n.map(x => Math.abs(x.s / 4 - Math.round(x.s / 4))); });
  const bad = off.filter(e => e > 0.0625).length;
  expect(off.length >= beats.length - 3 && bad <= 2, `${bad} notes hors des temps sur ${off.length}`);
  await page.keyboard.press('Escape');
});
test('TM05', 'Analyse', 'Changements de tempo traduits en anglais et en espagnol ; bouton Appliquer au clavier (Tab puis Entrée)', async () => {
  await menu('bAnalyze'); await tmLoad(tmTimes([[96, 18], [128, 18]]), 37); await vxRunA('vx-tempo');
  await page.keyboard.press('Escape');
  for (const [l, w] of [['en', 'The tempo changes'], ['es', 'El tempo cambia']]) {
    await page.evaluate(l => window.kh.setLang(l), l); await page.evaluate(() => window.kh.analysis.showAnalyze());
    expect((await tmView()).includes(w), `texte en ${l} : ` + (await tmView()).replace(/\n+/g, ' | ')); await page.keyboard.press('Escape');
  }
  await page.evaluate(() => window.kh.setLang('fr')); await page.evaluate(() => window.kh.analysis.showAnalyze());
  await page.focus('#vxApplyTempo'); await page.keyboard.press('Enter');
  const p = await S(() => window.kh.S.project.tempos.map(x => Math.round(x.bpm)));
  expect(p.some(b => Math.abs(b - 128) <= 2), 'marque à 128 BPM attendue : ' + JSON.stringify(p)); await page.keyboard.press('Escape');
});

const tmGrid = () => S(() => { const R = window.kh.analysis.AN.result; return { beats: R.beats, secs: R.tempoSecs, b0: R.beat0 }; });
test('TM06', 'Analyse', 'Batteur peu régulier (±25 ms) à 110 BPM : un seul tempo, grille de temps parfaitement régulière, aucune marque de tempo', async () => {
  await menu('bAnalyze'); await tmLoad(tmTimes([[110, 40]], { jitter: 0.025 }), 41); await vxRunA('vx-tempo');
  const g = await tmGrid(), iv = g.beats.slice(1).map((b, i) => b - g.beats[i]);
  expect(g.secs.length === 1 && Math.abs(g.secs[0].bpm - 110) < 1, 'tronçons : ' + JSON.stringify(g.secs));
  expect(Math.max(...iv) - Math.min(...iv) < 0.001, `temps irréguliers : ${Math.min(...iv).toFixed(4)} à ${Math.max(...iv).toFixed(4)} s`);
  expect((await tmView()).includes('Tempo régulier'), 'annoncé régulier');
  await page.click('#vxApplyTempo');
  const p = await S(() => ({ bpm: window.kh.S.project.bpm, n: window.kh.S.project.tempos.length }));
  expect(Math.abs(p.bpm - 110) < 1 && p.n === 0, JSON.stringify(p)); await page.keyboard.press('Escape');
});
test('TM07', 'Analyse', 'Changement de tempo joué à la main (120 puis 90 BPM, ±15 ms) : une seule marque de tempo, pas un morcellement', async () => {
  const beats = tmTimes([[120, 24], [90, 26]], { jitter: 0.015 }); await menu('bAnalyze'); await tmLoad(beats, 51); await vxRunA('vx-tempo');
  await page.click('#vxApplyTempo');
  const p = await S(() => ({ bpm: window.kh.S.project.bpm, tempos: window.kh.S.project.tempos }));
  expect(p.tempos.length === 1 && Math.abs(p.tempos[0].bpm - 90) < 1.5 && Math.abs(p.bpm - 120) < 1.5 && Math.abs(p.tempos[0].s - 192) <= 8, 'marques : ' + JSON.stringify(p));
  await page.keyboard.press('Escape');
});
test('TM08', 'Analyse', 'Notes jouées régulièrement sur un batteur peu régulier : une fois ajoutées, elles restent régulières (pas d\'accélérations ni de ralentis)', async () => {
  await menu('bAnalyze'); await tmLoad(tmTimes([[100, 30]], { jitter: 0.03 }), 31); await vxRunA('vx-tempo');
  // un instrument parfaitement régulier (croches à 100 BPM), indépendant des à-coups du batteur
  await page.evaluate(() => window.kh.analysis.registerAnalyzer({ id: 'qa-reg', order: 99, title: () => 'notes', help: () => '', run: async ctx => { ctx.result.parts = ctx.result.parts.filter(p => p.id !== 'qr'); ctx.result.parts.push({ id: 'qr', kind: 'melody', name: 'Régulier', notes: Array.from({ length: 80 }, (_, k) => ({ t: 0.5 + k * 0.3, d: 0.15, midi: 60 + (k % 5), vel: 0.8 })) }); } }));
  await vxRunA('qa-reg'); await page.click('#vxApplyTempo'); await page.evaluate(() => window.kh.analysis.addPart('qr'));
  const st = await S(() => { const p = window.kh.S.project, n = p.tracks[p.tracks.length - 1].clips[0].notes.map(x => x.s).sort((a, b) => a - b); return n.slice(1).map((s, i) => s - n[i]); });
  const lo = Math.min(...st), hi = Math.max(...st);
  expect(st.length >= 75 && hi - lo <= 0.26, `écarts entre notes de ${lo} à ${hi} pas (attendu : presque constants)`);
  await page.keyboard.press('Escape');
});
test('TM09', 'Analyse', 'Intro suivie à moitié tempo puis morceau au tempo normal : ramenée à la même pulsation, un seul tempo', async () => {
  const r = await S(() => {
    const B = []; let t = 1; for (let k = 0; k < 24; k++) { B.push(t + (k % 3 - 1) * 0.02); t += 60 / 57.5; } for (let k = 0; k < 200; k++) { B.push(t + (k % 5 - 2) * 0.004); t += 60 / 115; }
    const g = window.kh.analysis.steadyGrid(B); return { n: g.beats.length, secs: g.secs, first: g.beats[1] - g.beats[0] };
  });
  expect(r.secs.length === 1 && Math.abs(r.secs[0].bpm - 115) < 0.5 && Math.abs(r.n - 248) <= 2 && Math.abs(r.first - 60 / 115) < 0.01, JSON.stringify(r));
});
test('TM10', 'Analyse', 'Ralenti réel de fin de morceau (115 puis 87 BPM) : il est gardé (ce n\'est ni une moitié ni un double)', async () => {
  const r = await S(() => {
    const B = []; let t = 1; for (let k = 0; k < 120; k++) { B.push(t); t += 60 / 115; } for (let k = 0; k < 60; k++) { B.push(t); t += 60 / 87; }
    return window.kh.analysis.steadyGrid(B).secs;
  });
  expect(r.length === 2 && Math.abs(r[0].bpm - 115) < 0.5 && Math.abs(r[1].bpm - 87) < 0.5 && Math.abs(r[1].beat - 120) <= 2, JSON.stringify(r));
});

// ============ V20 — Notes par le modèle Basic Pitch (BP) ============
/** Son « piano » de test : notes [midi, début, durée] à timbre harmonique amorti. */
async function bpLoad(notes, dur, name = 'piano.wav') {
  await page.evaluate(([notes, dur, name]) => {
    const k = window.kh, ctx = k.engine.ctx, sr = ctx.sampleRate, b = ctx.createBuffer(1, Math.ceil(dur * sr), sr), x = b.getChannelData(0);
    for (const [m, t0, d] of notes) { const f = 440 * 2 ** ((m - 69) / 12); for (let i = 0; i < d * sr && Math.floor(t0 * sr) + i < x.length; i++) { const u = i / sr; x[Math.floor(t0 * sr) + i] += 0.2 * Math.exp(-u * 3) * Math.min(1, u / 0.005) * (Math.sin(2 * Math.PI * f * u) + 0.5 * Math.sin(4 * Math.PI * f * u) + 0.25 * Math.sin(6 * Math.PI * f * u)); } }
    k.analysis.bp.off = false; k.analysis.loadSource(name, b);
  }, [notes, dur, name]);
}
const bpPart = id => page.evaluate(id => (window.kh.analysis.AN.result.parts.find(p => p.id === id)?.notes || []).filter(n => n.d >= 0.15), id);
const bpHit = (ref, got, tol = 0.06) => ref.filter(([m, t]) => got.some(g => g.midi === m && Math.abs(g.t - t) <= tol)).length;
test('BP01', 'Analyse', 'Piano → notes par le modèle : gamme et accord retrouvés à 60 ms près, sans fausse note tenue', async () => {
  const ref = [60, 62, 64, 65, 67, 69, 71, 72].map((m, i) => [m, 0.2 + i * 0.5, 0.45]).concat([[60, 4.5, 1.2], [64, 4.5, 1.2], [67, 4.5, 1.2]]);
  await menu('bAnalyze'); await bpLoad(ref, 6);
  await page.click('[data-an="piano-notes"] [data-role="run"]'); await page.waitForSelector('[data-an="piano-notes"] [data-role="summary"]', { timeout: 120000 });
  const got = await bpPart('piano'), used = await S(() => ({ model: window.kh.analysis.analyzers().find(a => a.id === 'piano-notes').po.lastRun().model, backend: window.kh.analysis.bp.backend }));
  expect(used.model && used.backend, 'le modèle doit avoir servi : ' + JSON.stringify(used));
  expect(bpHit(ref, got) === ref.length && got.length <= ref.length + 1, `${bpHit(ref, got)}/${ref.length} notes, ${got.length} trouvées : ` + JSON.stringify(got.map(n => [n.midi, +n.t.toFixed(2)])));
  await page.keyboard.press('Escape');
});
test('BP02', 'Analyse', 'Sans le modèle (fichier absent), le piano se replie sur le calcul maison et trouve quand même les notes', async () => {
  const ref = [[60, 0.3, 0.6], [64, 1.0, 0.6], [67, 1.7, 0.6]];
  await menu('bAnalyze'); await bpLoad(ref, 3); await S(() => { window.kh.analysis.bp.off = true; });
  await vxRunA('piano-notes'); const got = await bpPart('piano');
  expect(!(await S(() => window.kh.analysis.analyzers().find(a => a.id === 'piano-notes').po.lastRun().model)) && bpHit(ref, got, 0.08) === 3, 'repli : ' + JSON.stringify(got));
  await page.keyboard.press('Escape');
});
