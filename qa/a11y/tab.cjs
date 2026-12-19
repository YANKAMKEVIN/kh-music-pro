const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const page = await (await b.newContext({ viewport: { width: 1500, height: 900 }, locale: 'fr-FR' })).newPage();
  await page.goto(process.env.KH_URL); await page.waitForSelector('.clip');
  if (await page.$eval('#help', d => d.open)) await page.click('#help button.accent');
  await page.click('#bWelGo').catch(() => {}); await page.waitForTimeout(300); await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
  const seen = []; let vis = 0;
  for (let i = 0; i < 400; i++) { await page.keyboard.press('Tab'); const r = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return { k: (e.id ? '#' + e.id : e.tagName + '.' + (e.className || '')).toString().slice(0, 30), outline: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 || s.boxShadow !== 'none', inview: r.bottom > 0 && r.top < innerHeight }; }); if (!r) { seen.push('BODY'); continue; } if (!r.outline) vis++; seen.push(r.k + (r.outline ? '' : ' [sans repère]')); }
  const noMark = seen.filter(x => x.includes('sans repère')); console.log('Tab: 400 pas ; sans repère de focus :', noMark.length, [...new Set(noMark)].slice(0, 15), ' ; retours au body :', seen.filter(x => x === 'BODY').length);
  console.log(seen.slice(0, 25).join(' > '));
  await b.close();
})();
