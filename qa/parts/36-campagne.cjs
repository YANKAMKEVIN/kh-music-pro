// Partie 37/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
(async () => {
  // SharedArrayBuffer activé comme dans la version bureau en mode natif (cas NAT et AU, module natif simulé).
  browser = await chromium.launch({ executablePath: process.env.KH_CHROMIUM_PATH || undefined, args: ['--enable-features=SharedArrayBuffer', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${MIC}`, '--autoplay-policy=no-user-gesture-required'] });
  // Écran d'ouverture (V32) déjà vu dans toutes les fenêtres de la campagne : elle n'attend pas 2 s à chaque page et la
  // fenêtre d'accueil arrive tout de suite. Les cas OV demandent une vraie première ouverture (`splash: true`).
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (o = {}) => { const { splash, ...opts } = o; const c = await newContext(opts); if (!splash) await c.addInitScript(() => { try { sessionStorage.setItem('kh-splash', '1'); } catch { } }); return c; };
  ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true, locale: 'fr-FR' });
  await openPage();

  const only = process.argv[2];
  for (const c of cases) {
    if (only && !only.split(',').some(x => c.id.startsWith(x))) continue;
    const t0 = Date.now(), e0 = errors.length; let err = '';
    try { await reset(); await c.fn(); await page.evaluate(() => { window.kh.engine.stop(); }); await sleep(450); }
    catch (e) {
      const lines = String(e.message || e).split('\n'); err = lines[0];
      // Délai dépassé : dire quoi et où (élément attendu, ce qui le gênait, ligne du cas), pour comprendre un échec de GitHub sans le rejouer.
      if (/Timeout/.test(err)) err += ' [' + [lines.find(l => /waiting for|locator\(/.test(l)), ...lines.filter(l => /intercepts pointer|not visible|not stable|outside of the viewport|detached/.test(l)).slice(-1), (String(e.stack).split('\n').find(l => l.includes('run.cjs')) || '').replace(/.*run\.cjs:/, 'ligne ')].filter(Boolean).map(l => l.trim()).join(' ; ').slice(0, 400) + ']';
      if (process.env.KH_STACK) console.log(String(e.stack).split('\n').filter(l => l.includes('run.cjs')).slice(0, 3).join(' / ')); }
    const errs = errors.slice(e0).filter(e => !(ignoreErr && ignoreErr.test(e))); ignoreErr = null;
    if (!err && errs.length) err = 'erreur console : ' + errs[0];
    else if (err && errs.length) err += ' (console : ' + errs.slice(0, 3).join(' | ').slice(0, 400) + ')';   // pour comprendre un échec de GitHub sans le rejouer
    results.push({ ...c, ok: !err, err, ms: Date.now() - t0 });
    console.log(`${err ? 'ÉCHEC' : 'ok   '} ${c.id.padEnd(8)} ${c.title}${err ? '\n        → ' + err : ''}`);
    if (err) { try { await page.keyboard.press('Escape'); await page.setViewportSize({ width: 1500, height: 900 }); } catch { /* ignore */ } }
  }
  await browser.close();

  const pass = results.filter(r => r.ok).length;
  const md = [`# Rapport de QA — KH Music Pro`, '', `${pass} cas réussis sur ${results.length}.`, '',
    '| Cas | Domaine | Cas d\'usage | Résultat |', '|---|---|---|---|',
    ...results.map(r => `| ${r.id} | ${r.cat} | ${r.title} | ${r.ok ? 'OK' : 'ÉCHEC : ' + r.err.replace(/\|/g, '/')} |`)].join('\n');
  if (!only) fs.writeFileSync(path.join(__dirname, 'REPORT.md'), md + '\n');
  console.log(`\n${pass}/${results.length} cas réussis`);
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
