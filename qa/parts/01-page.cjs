// Partie 2/38 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
const results = [];
let ctx;
/** Ouvre l'application dans un nouvel onglet du même profil (mêmes données enregistrées) ; sert aussi après un plantage simulé. */
async function openPage(ready) {
  page = ready || await ctx.newPage();
  page.on('pageerror', e => errors.push('PAGE ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  page.on('dialog', d => (d.type() === 'confirm' && refuseConfirm ? d.dismiss() : d.accept(dialogText)));
  await page.addInitScript(PAGE_HELPERS);
  await page.goto(BASE); await page.waitForSelector('.clip'); await settle(page);
  await closeWelcome(page);
}
/**
 * Page qui vient de s'ouvrir : polices et instruments du projet arrivent encore et peuvent déplacer ce qui est à l'écran ou
 * occuper la page. On attend qu'ils soient là (et deux images affichées) avant de mesurer une place ou de toucher l'écran :
 * une mesure prise trop tôt envoyait parfois le doigt à côté de sa cible sur un serveur de GitHub chargé.
 */
async function settle(pg) { await pg.evaluate(async () => { await document.fonts.ready; await window.kh.engine.prepare(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }); }
/** Premier lancement d'un profil neuf : l'accueil s'ouvre ; on le referme par « Commencer ». */
async function closeWelcome(pg) { await pg.waitForSelector('#boot', { state: 'detached' }); if (await pg.$('#welcome')) { await pg.click('#bWelGo'); await pg.waitForSelector('#welcome', { state: 'detached' }); } }
let page, browser, dialogText, refuseConfirm = false, ignoreErr = null, errors = [];
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const near = (a, b, tol, msg) => expect(Math.abs(a - b) <= tol, `${msg} (attendu ≈ ${b}, obtenu ${typeof a === 'number' ? +a.toFixed(4) : a})`);

async function reset() {
  // Module natif simulé (cas NAT et AU) : on le retire, moteur natif arrêté, choix oublié.
  await page.evaluate(async () => { const k = window.kh; if (k.engine.native) await k.engine.stopNative(); delete window.khNative; delete window.khMenu; try { localStorage.removeItem('kh-native'); } catch { } });
  // Pont des fichiers simulé (cas DF) : retiré, menu reconstruit sans les commandes de la version bureau.
  await page.evaluate(() => { if (window.khFiles) { delete window.khFiles; window.kh.S.file = { path: '', name: '' }; window.kh.setLang('fr'); } });
  await page.evaluate(() => {
    const k = window.kh; k.engine.stop(); k.engine.stop(); k.engine.pos = 0;
    k.setLang('fr');
    k.S.project = k.demoProject(); k.S.project.countIn = false;
    Object.assign(k.S, { tab: 'editor', drumView: 'seq', px: 11, epx: 28, snap: 4, synthOpen: false, grid: '16', tuneAmt: 1, quant: { str: 1, swing: 0, hum: 0.5 }, ctlShow: false, ctlKind: 'pb' }); k.engine.ctlNow.clear(); k.kb.chord = 1; k.kb.octave = 0; k.kb.arp = 'off'; k.kb.arpRate = 2; k.kb.repeat = 0; k.S.kbShow = false; if (k.engine.padAt0) k.engine.padAt = k.engine.padAt0;
    { const bt = document.getElementById('bot'); if (bt) bt.hidden = true; }   // assistant d'aide (V40)
    document.querySelectorAll('dialog[open]').forEach(d => d.close()); if (document.querySelector('.tour')) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    k.S.selMore.clear(); k.S.padEdit = -1; k.S.recOffsetMs = 0; try { localStorage.removeItem('kh-rec-offset'); localStorage.removeItem('kh-wam-trust'); } catch { }
    k.meters.clipped.clear();
    Object.assign(k.mixSect, { eq: true, fx: true, send: true, dyn: true }); try { localStorage.removeItem('kh-mix-sect'); } catch { }
    k.learn.on = false; k.learn.target = ''; k.learn.map = {}; try { localStorage.removeItem('kh-midimap'); } catch { }
    for (const f of [...k.engine.fxOn]) k.engine.fx(f, false);
    k.engine.closeInput(); Object.assign(k.S, { inputDevice: '', inputGain: 1, inputMonitor: false }); if (k.engine.playAt0) k.engine.playAt = k.engine.playAt0;
    k.S.selTrack = k.S.project.tracks[0].id; k.S.selClip = k.S.project.tracks[0].clips[0].id;
    if (k.v27) { k.v27.fine.tab = 'sound'; k.v27.fine.note = 0; }
    if (k.v29) { const o = k.v29.out; o.clockOut.send = false; o.clockOut.port = ''; o.clockIn.follow = false; o.clockReset(); o.mout.latency = 0; k.v29.surfaces.surf.on = true; k.v29.surfaces.surf.picked = {}; ['kh-clock', 'kh-surfaces', 'kh-midiout-lat'].forEach(x => { try { localStorage.removeItem(x); } catch { } }); o.extAllOff([]); o.resetMidiAccess(); if (window.__realMIDI) { navigator.requestMIDIAccess = window.__realMIDI; delete window.__realMIDI; } window.midiSent = []; k.S.videoShow = true; }
    if (k.v28) { k.S.stepView = false; Object.assign(k.S.mt, { strum: 0.25, dir: 'up', k: 5, n: 8, div: 2, rot: 0, vary: 0.4, rp: 2, rv: 0.2, rt: 0, seed: 1 }); k.kb.mem = []; Object.assign(k.v28.mpe, { on: false, range: 48 }); try { localStorage.removeItem('kh-mpe'); } catch { } k.v28.capLog.clear(); document.body.classList.remove('learning'); if (k.engine.noteOn0) { k.engine.noteOn = k.engine.noteOn0; delete k.engine.noteOn0; } }
    k.analysis.reset(); k.analysis.bp.off = true;   // cas PO et VX : calcul maison (repli) ; les cas BP remettent le modèle de notes
    k.resetHistory(); k.commit();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    document.querySelector('main').style.gridTemplateRows = '';
  });
}
const S = fn => page.evaluate(fn);
const proj = () => page.evaluate(() => JSON.parse(JSON.stringify(window.kh.S.project)));
const box = async sel => {
  const el = await page.$(sel); expect(el, `élément introuvable : ${sel}`);
  let b = await el.boundingBox();
  if (b.y < 0 || b.y + b.height > 900) { await el.evaluate(e => e.scrollIntoView({ block: 'center', inline: 'nearest' })); b = await el.boundingBox(); }
  return b;
};
async function drag(x0, y0, dx, dy) {
  await page.mouse.move(x0, y0); await page.mouse.down();
  await page.mouse.move(x0 + dx / 2, y0 + dy / 2, { steps: 4 }); await page.mouse.move(x0 + dx, y0 + dy, { steps: 4 });
  await page.mouse.up(); await sleep(80);
}
const tab = name => page.click(`#tabs [data-tab=${name}]`);
const clipSel = (ti, ci) => page.evaluate(([a, b]) => `.clip[data-id="${window.kh.S.project.tracks[a].clips[b].id}"]`, [ti, ci]);
const headSel = ti => page.evaluate(a => `.head[data-id="${window.kh.S.project.tracks[a].id}"] .ticon`, ti);
async function pick(triggerSel, file) {
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click(triggerSel)]);
  await fc.setFiles(file); await sleep(500);
}
/** Nouveau projet vide, par la fenêtre des projets. */
async function newBlank() { await menu('bNew'); await page.click('[data-tpl=empty]'); await sleep(150); }
/** Ouvre, par de vrais clics, les menus déroulants (V18) qui contiennent un élément, du plus extérieur au plus intérieur. */
async function reveal(sel, pg = page) {
  const el = await pg.$(sel); if (!el) throw new Error('introuvable : ' + sel);
  const n = await el.evaluate(e => { let k = 0; for (let d = e.parentElement?.closest('details'); d; d = d.parentElement?.closest('details')) k++; return k; });
  for (let i = n - 1; i >= 0; i--) {   // du menu le plus extérieur au plus intérieur
    const sum = await el.evaluateHandle((e, i) => { let d = e.parentElement?.closest('details'); for (let k = 0; k < i; k++) d = d.parentElement.closest('details'); return d.open ? null : d.querySelector(':scope > summary'); }, i);
    const s = sum.asElement(); if (s) await s.click();
  }
}
async function clickIn(sel) { await reveal(sel); await page.click(sel); }
async function selectIn(sel, v) { await reveal(sel); await page.selectOption(sel, v); }
async function menu(id) { await clickIn('#' + id); }
/** Action rangée dans le menu ⋯ d'une piste (V18) : ouvre le menu de la n-ième tête de piste, puis clique. */
async function headAct(n, sel) { await clickIn(`.head >> nth=${n} >> ${sel}`); }
async function setRange(sel, v) {
  await page.$eval(sel, (el, val) => { el.value = String(val); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, v);
}

/** Règle un curseur désigné par son libellé, dans la zone donnée. */
/** Ouvre un menu du panneau s'il ne l'est pas déjà (un menu reste ouvert après un choix qui redessine l'écran). */
async function openMenu(act) {
  const sel = `details:has(> summary[data-act=${act}])`;
  if (!(await page.$(sel + '[open]'))) await page.click(`[data-act=${act}]`);
  await page.waitForSelector(sel + '[open]');
}
async function setSlider(scope, label, v) {
  await page.locator(scope).first().evaluate((root, [label, v]) => {
    const sl = [...root.querySelectorAll('.sl')].find(e => e.querySelector('.lb').textContent === label);
    if (!sl) throw new Error('curseur introuvable : ' + label);
    const el = sl.querySelector('input'); el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
  }, [label, v]);
}

/** Fenêtres maison (question ou accord, à la place de celles du navigateur) : répondre `text` et valider, ou refuser. */
async function answer(text, pg = page) { await pg.waitForSelector('dialog.ask[open]'); if (text !== undefined) await pg.fill('dialog.ask input', text); await pg.click('dialog.ask [data-act=ok]'); await sleep(80); }
async function refuse(pg = page) { await pg.waitForSelector('dialog.ask[open]'); await pg.click('dialog.ask [data-act=cancel]'); await sleep(80); }

const cases = [];
const test = (id, cat, title, fn) => cases.push({ id, cat, title, fn });

