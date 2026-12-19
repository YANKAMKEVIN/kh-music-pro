// Audit d'accessibilité (axe-core) de la vue principale et des fenêtres : node qa/a11y/audit.cjs  (avec qa/with-server.sh)
const { chromium } = require('playwright');
const axeSrc = require('fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await (await b.newContext({ viewport: process.env.PHONE ? { width: 390, height: 844 } : { width: 1500, height: 900 }, hasTouch: !!process.env.PHONE, isMobile: !!process.env.PHONE, locale: 'fr-FR' })).newPage();
  await page.goto(process.env.KH_URL); await page.waitForSelector('.clip');
  const run = async (name) => {
    await page.evaluate(axeSrc);
    const r = await page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] }));
    const by = {}; for (const v of r.violations) by[v.id] = { impact: v.impact, n: v.nodes.length, ex: v.nodes.slice(0, 2).map(n => n.target.join(' ')) };
    console.log(name, JSON.stringify(by, null, 1));
  };
  if (await page.$eval('#help', d => d.open)) { await run('aide'); await page.click('#help button.accent'); }
  await run('principale');
  const phone = !!process.env.PHONE;
  for (const tab of ['editor', 'mixer', 'live']) { await page.click(`[data-tab=${tab}]`).catch(() => {}); await page.waitForTimeout(300); await run('onglet ' + tab); }
  // Chaque bouton de la barre d'en-tête et de la barre d'actions : s'il ouvre une fenêtre, on l'audite.
  const btns = await page.$$eval('#top button, #abar button', els => els.map((e, i) => (e.id ? '#' + e.id : e.dataset.act ? `[data-act="${e.dataset.act}"]` : null)).filter(Boolean));
  for (const sel of [...new Set(btns)]) {
    await page.click(sel, { timeout: 1500 }).catch(() => {}); await page.waitForTimeout(250);
    const open = await page.$('dialog[open]');
    if (open) { await run('fenêtre via ' + sel); await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
    if (await page.$('dialog[open]')) await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
  }
  await b.close();
})();
