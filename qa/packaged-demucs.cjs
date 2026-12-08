/* Vérifie Demucs en natif dans l'application empaquetée (celle de l'installateur), pas dans la version de développement :
 * ONNX Runtime est bien rangé hors de l'archive de l'application, ses fichiers pour ce système sont là, le processus à part
 * démarre, ouvre le modèle et sépare un court mélange par le moteur natif.
 * Usage : node qa/packaged-demucs.cjs <exécutable de l'application>
 *   Mac : "release/mac-arm64/KH Music Pro.app/Contents/MacOS/KH Music Pro" ; Linux : release/linux-unpacked/kh-music-pro ;
 *   Windows : "release/win-unpacked/KH Music Pro.exe". */
const { _electron: electron } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const { stemsMix } = require('./stems-mix.cjs');
const exe = process.argv[2];

(async () => {
  let ok = true;
  const check = (c, m) => { console.log((c ? '  ok   ' : '  ÉCHEC ') + m); if (!c) ok = false; };
  if (!exe || !fs.existsSync(exe)) { console.log('exécutable introuvable : ' + exe); process.exit(1); }
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'kh-pkg-dm-'));
  const app = await electron.launch({ executablePath: exe, args: ['--no-sandbox', '--user-data-dir=' + prof], env: { ...process.env, KH_NATIVE: '' } });
  try {
    const win = await app.firstWindow();
    await win.waitForSelector('.clip', { timeout: 60000 });
    const res = await app.evaluate(({ app }) => process.resourcesPath);
    const unpacked = path.join(res, 'app.asar.unpacked', 'node_modules', 'onnxruntime-node', 'bin', 'napi-v6');
    const plats = fs.existsSync(unpacked) ? fs.readdirSync(unpacked) : [];
    check(plats.length === 1, `ONNX Runtime rangé hors de l'archive, pour ce seul système (${plats.join(', ') || 'rien'})`);
    const o = await win.evaluate(() => window.khDemucs.open());
    check(o && o.ok && o.ep === 'native', 'moteur natif ouvert : ' + JSON.stringify(o));
    const r = await win.evaluate(async src => {
      const mk = eval('(' + src + ')'), m = mk(44100, { dur: 6 });
      const t = performance.now(), s = await window.khDemucs.separate(m.mix[0], m.mix[1], () => {});
      const v = await window.khDemucs.take('vocals');
      let e = 0; for (const x of v[0]) e += x * x;
      return { names: s.names, sec: s.sec, wall: (performance.now() - t) / 1000, len: v[0].length, want: m.mix[0].length, energy: e };
    }, stemsMix.toString());
    console.log('        ' + JSON.stringify(r));
    check(r.names.length === 6 && r.len === r.want && r.energy > 1, 'six pistes séparées par le moteur natif, de la bonne longueur, avec du son');
  } catch (e) { check(false, String(e.message || e).split('\n')[0]); }
  finally { await app.close().catch(() => {}); }
  process.exit(ok ? 0 : 1);
})();
