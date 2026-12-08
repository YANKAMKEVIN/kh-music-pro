/* QA de Demucs en natif dans la vraie version bureau (V34) : la séparation passe par ONNX Runtime dans le processus
 * principal, donne le même son que le moteur du navigateur (à l'arrondi près), sépare aussi bien, et va plus vite.
 * Usage : npm run build, puis node qa/desktop-demucs.cjs (sous Linux sans écran : xvfb-run -a node qa/desktop-demucs.cjs).
 * DM_DUR (secondes de son, 20 par défaut) ; DM_SKIP_WASM=1 pour ne pas refaire la séparation dans le navigateur. */
const { _electron: electron } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { stemsMix, stemScore } = require('./stems-mix.cjs');

const DUR = Number(process.env.DM_DUR) || 20;

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'kh-dm-'));
  const app = await electron.launch({ args: [path.join(__dirname, '..', 'electron', 'main.cjs'), '--no-sandbox', '--user-data-dir=' + prof], env: { ...process.env, LANG: 'fr_FR.UTF-8', LANGUAGE: 'fr' } });
  const results = [], errors = [], info = {};
  try {
    const win = await app.firstWindow();
    win.on('pageerror', e => errors.push(e.message));
    await win.waitForSelector('.clip', { timeout: 30000 });
    await win.waitForSelector('#boot', { state: 'detached', timeout: 10000 });
    if (await win.waitForSelector('#welcome[open]', { timeout: 10000 }).catch(() => null)) { await win.click('#bWelGo'); await win.waitForSelector('#welcome', { state: 'detached' }); }
    await win.evaluate(() => window.kh.setLang('fr'));
    await win.evaluate(`window.__stemsMix = ${stemsMix}; window.__stemScore = ${stemScore}; 0`);
    const S = (fn, a) => win.evaluate(fn, a);
    const expect = (c, m) => { if (!c) throw new Error(m); };
    async function check(id, title, fn) {
      let err = '';
      try { await fn(); } catch (e) { err = String(e.message || e).split('\n')[0]; }
      results.push({ id, title, ok: !err, err });
      console.log(`${err ? 'ÉCHEC' : 'ok   '} ${id.padEnd(8)} ${title}${err ? '\n        → ' + err : ''}`);
    }
    /** Charge le mélange de test et lance la séparation Demucs ; rend la méthode et les pistes (copies). */
    const separate = async ep => {
      await S(({ dur, ep }) => {
        const k = window.kh, q = k.analysis.analyzers().find(a => a.id === 'stems').qa;
        Object.assign(q, { mem: undefined, budget: undefined, mainThread: false, chunkSec: undefined, maxSec: 1e6, ep }); q.setMode('best');
        const sr = k.engine.ctx.sampleRate, m = window.__stemsMix(sr, { dur });
        window.__st = m;
        const b = k.engine.ctx.createBuffer(2, m.mix[0].length, sr); m.mix.forEach((x, c) => b.copyToChannel(x, c));
        k.analysis.showAnalyze(); k.analysis.loadSource('mélange.wav', b);
      }, { dur: DUR, ep });
      // pendant le calcul : l'avancement annonce le moteur natif
      await S(() => { window.__phases = new Set(); window.__po = new MutationObserver(() => { const p = document.getElementById('stPhase'); if (p) window.__phases.add(p.textContent); }); window.__po.observe(document.getElementById('analyze'), { subtree: true, childList: true, characterData: true }); });
      await win.waitForSelector('#stView', { state: 'detached', timeout: 5000 }).catch(() => {});
      const t0 = Date.now();
      await win.click('[data-an="stems"] [data-role="run"]');
      await win.waitForSelector('#stView', { timeout: 30 * 60000 });
      const wall = (Date.now() - t0) / 1000;
      return S(wall => {
        window.__po.disconnect();
        const q = window.kh.analysis.analyzers().find(a => a.id === 'stems').qa, st = window.kh.analysis.AN.result.stems, m = window.__st, sc = {};
        for (const s of ['vocals', 'drums', 'bass', 'other']) {
          const e = Array.from({ length: 2 }, (_, c) => Float32Array.from(st[s].getChannelData(c)));
          if (s === 'other') for (const x of ['guitar', 'piano']) if (st[x]) e.forEach((d, c) => { const g = st[x].getChannelData(c); for (let i = 0; i < d.length; i++) d[i] += g[i]; });
          sc[s] = window.__stemScore(m.src[s], e, m.mix, st[s].sampleRate).gain;
        }
        window.__last = Object.fromEntries(Object.entries(st).map(([k, b]) => [k, [Float32Array.from(b.getChannelData(0)), Float32Array.from(b.getChannelData(1))]]));
        return { method: q.method, nativeError: q.nativeError, sc, wall, phases: [...window.__phases], label: document.getElementById('stMethod')?.textContent || '' };
      }, wall);
    };

    let nat = null;
    await check('DMN01', `Séparation de ${DUR} s par le moteur natif : six pistes, annoncée « moteur natif », sans repli`, async () => {
      expect(await S(() => typeof window.khDemucs?.open === 'function'), 'pont khDemucs absent');
      nat = await separate('auto');
      info.native = { sec: nat.method?.sec, wall: nat.wall, sc: nat.sc };
      console.log(`        natif : ${JSON.stringify(info.native)}`);
      expect(nat.method?.kind === 'demucs' && nat.method.ep === 'native', 'méthode ' + JSON.stringify(nat.method) + ' ' + nat.nativeError);
      expect(nat.label.includes('moteur natif'), 'mention sous les pistes : ' + nat.label);
      expect(nat.phases.some(p => p.includes('moteur natif')), 'avancement : ' + nat.phases.join(' | '));
      expect(await S(() => Object.keys(window.kh.analysis.AN.result.stems).sort().join()) === 'bass,drums,guitar,other,piano,vocals', 'six pistes');
    });
    await check('DMN02', 'Qualité du moteur natif : voix, batterie et basse bien séparées (mêmes seuils que dans le navigateur)', async () => {
      expect(nat, 'pas de séparation native');
      for (const [s, min] of [['vocals', 16], ['drums', 13], ['bass', 16], ['other', 14]]) expect(nat.sc[s] >= min, `${s} : ${nat.sc[s]} dB (seuil ${min})`);
    });
    if (!process.env.DM_SKIP_WASM) {
      await check('DMN03', 'Même son que le moteur du navigateur (processeur) : écart inaudible (plus de 40 dB sous chaque piste) ; le natif est plus rapide', async () => {
        await S(() => { window.__nat = window.__last; });
        const web = await separate('wasm');
        info.web = { sec: web.method?.sec, wall: web.wall };
        console.log(`        navigateur : ${JSON.stringify(info.web)}`);
        expect(web.method?.ep === 'wasm', 'méthode ' + JSON.stringify(web.method));
        const d = await S(() => {
          const out = {};
          for (const s in window.__nat) {
            let e = 0, p = 0; for (let c = 0; c < 2; c++) { const a = window.__nat[s][c], b = window.__last[s][c]; for (let i = 0; i < a.length; i++) { const x = a[i] - b[i]; e += x * x; p += b[i] * b[i]; } }
            out[s] = +(10 * Math.log10(p / (e + 1e-20))).toFixed(1);   // rapport signal/écart en dB
          }
          return out;
        });
        console.log(`        écart natif/navigateur (dB, plus c'est haut mieux c'est) : ${JSON.stringify(d)}`);
        // arrondis différents d'un moteur à l'autre : l'écart reste à plus de 40 dB sous chaque piste (inaudible)
        for (const s in d) expect(d[s] >= 40, `${s} : le natif diffère du navigateur (${d[s]} dB)`);
        expect(nat.method.sec < web.method.sec, `natif ${nat.method.sec} s, navigateur ${web.method.sec} s`);
        info.speedup = +(web.method.sec / nat.method.sec).toFixed(1);
        console.log(`        gain de vitesse : × ${info.speedup}`);
      });
    }
    await check('DMN05', 'Annuler pendant le calcul natif : arrêt net, pas de pistes, pas de message d\'erreur ; la séparation suivante repasse par le moteur natif', async () => {
      await S(({ dur }) => {
        const k = window.kh, q = k.analysis.analyzers().find(a => a.id === 'stems').qa;
        Object.assign(q, { maxSec: 1e6, ep: 'auto' }); q.setMode('best');
        const sr = k.engine.ctx.sampleRate, m = window.__stemsMix(sr, { dur }), b = k.engine.ctx.createBuffer(2, m.mix[0].length, sr); m.mix.forEach((x, c) => b.copyToChannel(x, c));
        k.analysis.showAnalyze(); k.analysis.loadSource('long.wav', b);
        const ts = document.getElementById('toast'); ts.textContent = ''; ts.className = '';
      }, { dur: 60 });
      await win.waitForSelector('#stView', { state: 'detached', timeout: 5000 }).catch(() => {});
      await win.click('[data-an="stems"] [data-role="run"]');
      await win.waitForFunction(() => (document.getElementById('stPhase')?.textContent || '').includes('moteur natif'), null, { timeout: 60000 });
      await win.waitForTimeout(1500);
      await win.click('[data-an="stems"] button:has-text("Annuler")');
      await win.waitForTimeout(1500);
      expect(!(await win.$('#stView')), 'des pistes sont apparues après l\'annulation');
      expect(!(await S(() => document.getElementById('toast').classList.contains('error'))), 'message d\'erreur après l\'annulation');
      const again = await separate('auto');
      expect(again.method?.ep === 'native', 'après annulation : ' + JSON.stringify(again.method) + ' ' + again.nativeError);
    });
    await check('DMN04', 'Moteur natif en panne : la séparation se fait quand même avec le moteur du navigateur, sans message d\'erreur', async () => {
      await app.evaluate(({ ipcMain }) => { ipcMain.removeHandler('kh:dm-separate'); ipcMain.handle('kh:dm-separate', () => { throw new Error('panne simulée'); }); });
      await S(() => { const q = window.kh.analysis.analyzers().find(a => a.id === 'stems').qa; q.resetNative(); const ts = document.getElementById('toast'); ts.textContent = ''; ts.className = ''; });
      const r = await separate('auto');
      expect(r.method?.kind === 'demucs' && r.method.ep !== 'native', 'méthode ' + JSON.stringify(r.method));
      expect(/panne simulée/.test(r.nativeError), 'cause gardée : ' + r.nativeError);
      expect(!(await S(() => document.getElementById('toast').classList.contains('error'))), 'aucun message d\'erreur');
    });
  } catch (e) { errors.push(String(e.message || e)); }
  finally { await app.close().catch(() => {}); }
  const ok = results.filter(r => r.ok).length;
  console.log(`${ok}/${results.length} vérifications de Demucs en natif`);
  if (errors.length) console.log('erreurs : ' + errors.join(' | '));
  fs.writeFileSync(path.join(__dirname, 'desktop-demucs.json'), JSON.stringify({ dur: DUR, ...info, results }, null, 2) + '\n');
  process.exit(ok === results.length && results.length > 0 && !errors.length ? 0 : 1);
})();
