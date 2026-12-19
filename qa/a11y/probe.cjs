const { chromium } = require('playwright');
(async () => {
  const phone = !!process.env.PHONE;
  const b = await chromium.launch();
  const page = await (await b.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1500, height: 900 }, hasTouch: phone, isMobile: phone, locale: 'fr-FR' })).newPage();
  await page.goto(process.env.KH_URL); await page.waitForSelector('.clip');
  if (await page.$eval('#help', d => d.open)) await page.click('#help button.accent');
  const r = await page.evaluate(() => {
    const out = { small: {}, noname: [], nofocus: [], total: 0 };
    const sel = 'button,[role=button],[role=tab],input,select,a[href],[tabindex],[role=slider],[role=switch],[role=menuitem]';
    for (const e of document.querySelectorAll(sel)) {
      const r = e.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') continue;
      out.total++;
      if (r.width < 24 || r.height < 24) { const k = (e.id ? '#' + e.id : e.className || e.tagName).toString().slice(0, 40); out.small[k] = (out.small[k] || 0) + 1; }
      const name = (e.getAttribute('aria-label') || e.getAttribute('title') || e.textContent || e.labels?.[0]?.textContent || '').trim();
      if (!name && !e.getAttribute('aria-labelledby')) out.noname.push((e.id || e.className || e.tagName).toString().slice(0, 40));
    }
    // éléments cliquables non focalisables
    for (const e of document.querySelectorAll('.clip, .lane, .tkhead, .pad, [data-act]')) if (e.tabIndex < 0 && !e.closest('[tabindex],button') && e.tagName !== 'BUTTON') out.nofocus.push((e.className || e.tagName).toString().slice(0, 30));
    out.nofocus = [...new Set(out.nofocus)];
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
