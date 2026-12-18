/* Coût de chaque effet : pour chaque type d'effet, un projet d'une piste de synthé avec 6 exemplaires de l'effet,
 * rendu 4 s hors-ligne ; on affiche la part d'un cœur que cela demande (1 = temps réel exactement, 0,5 = deux fois plus vite que le temps réel).
 * Usage : bash qa/with-server.sh node qa/bench/cout-effets.cjs   (écrit qa/bench/cout-effets.json) */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

// Types d'effets : les clés de FX (src/model/automation.ts), de PRO_FX (profx.ts) et de STUDIO_FX (studiofx.ts).
const read = f => fs.readFileSync(path.join(__dirname, '../../src/model', f), 'utf8');
const keys = (text, start, re) => { const i = text.indexOf(start); return [...text.slice(i, i + 14000).matchAll(re)].map(m => m[1]); };
const NAMES = [...new Set([
  ...keys(read('automation.ts'), 'export const FX:', /^  ([a-z0-9]+): \[/gm),
  ...keys(read('profx.ts'), 'export const PRO_FX', /^  ([a-z0-9]+): [\[a-zA-Z]/gm),
  ...keys(read('studiofx.ts'), 'export const STUDIO_FX', /^  ([a-z0-9]+): [\[a-zA-Z]/gm),
])].filter(n => n !== 'wam');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.KH_CHROMIUM_PATH || undefined, args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  await ctx.addInitScript(() => { try { sessionStorage.setItem('kh-splash', '1'); } catch { } });
  const page = await ctx.newPage();
  await page.goto(process.env.KH_URL || 'http://localhost:5173/');
  await page.waitForSelector('.clip');
  const res = await page.evaluate(async names => {
    const k = window.kh;
    const out = [];
    const base = () => { const p = k.demoProject(); p.tracks = [p.tracks[1]]; p.tracks[0].inserts = []; p.loop = false; return p; };
    const ref = []; for (let i = 0; i < 3; i++) ref.push((await k.measureLoad(base(), 0, 4)).ratio);
    const r0 = Math.min(...ref);
    for (const type of names) {
      const p = base();
      for (let i = 0; i < 6; i++) p.tracks[0].inserts.push(k.newInsert(type));
      let best = Infinity;
      try { for (let i = 0; i < 2; i++) best = Math.min(best, (await k.measureLoad(p, 0, 4)).ratio); } catch (e) { out.push({ type, error: String(e) }); continue; }
      out.push({ type, ratio: +best.toFixed(4), perFx: +((best - r0) / 6).toFixed(4) });
    }
    // Coût de chaque son d'instrument (une piste du morceau de démonstration, sans effet) : les voix des synthés pèsent plus que les effets.
    const snd = [];
    for (const [name, preset] of Object.entries(k.PRESETS)) {
      const p = base(); p.tracks[0].synth = k.makeSynth(name);
      let best = Infinity;
      try { for (let i = 0; i < 2; i++) best = Math.min(best, (await k.measureLoad(p, 0, 4)).ratio); } catch (e) { continue; }
      snd.push({ name, engine: preset.p.engine, ratio: +best.toFixed(4) });
    }
    return { base: +r0.toFixed(4), fx: out, snd };
  }, NAMES);
  await browser.close();
  res.snd.sort((a, b) => b.ratio - a.ratio);
  res.fx.sort((a, b) => (b.perFx ?? -1) - (a.perFx ?? -1));
  fs.writeFileSync(path.join(__dirname, 'cout-effets.json'), JSON.stringify({ date: new Date().toISOString().slice(0, 10), ...res }, null, 1) + '\n');
  console.log('base (piste sans effet) :', res.base);
  console.log('--- instruments (une piste) ---');
  for (const x of res.snd.slice(0, 12)) console.log(x.name.padEnd(14), x.engine.padEnd(10), (x.ratio * 100).toFixed(2) + ' % d\'un cœur');
  console.log('… plus léger :', res.snd.slice(-3).map(x => x.name + ' ' + (x.ratio * 100).toFixed(2) + ' %').join(', '));
  console.log('--- effets (par exemplaire) ---');
  for (const f of res.fx) console.log((f.type).padEnd(14), f.error ? 'ERREUR ' + f.error : `${(f.perFx * 100).toFixed(2)} % d'un cœur par exemplaire`);
})().catch(e => { console.error(e); process.exit(1); });
