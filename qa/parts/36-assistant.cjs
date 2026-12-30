// Partie 37/38 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
// V40 : assistant d'aide (panneau 💬). Il répond hors ligne, sans rien envoyer, dans les trois langues.
const botSay = () => page.$$eval('#bot .bot-msg.ai', ms => ms.map(m => ({ topic: m.dataset.topic, text: m.textContent })));
const botAsk = async q => { await page.fill('#bot .bot-in', q); await page.press('#bot .bot-in', 'Enter'); await sleep(60); };

test('BOT01', 'Assistant d’aide', 'Le bouton 💬 ouvre l’assistant (focus dans le champ, accueil, six suggestions) ; Échap le ferme et rend le focus au bouton', async () => {
  expect(await page.getAttribute('#bBot', 'aria-label') === await page.getAttribute('#bBot', 'title') && (await page.getAttribute('#bBot', 'aria-label')).length > 10, 'le bouton doit avoir un nom');
  await clickIn('#bBot'); await page.waitForSelector('#bot:not([hidden])');
  expect(await S(() => document.activeElement.classList.contains('bot-in')), 'le focus doit aller dans le champ de question');
  expect(await page.getAttribute('#bBot', 'aria-expanded') === 'true', 'bouton déplié');
  expect((await botSay()).length === 1, 'un seul message d’accueil');
  expect(await page.$$eval('#bot .bot-chip', c => c.length) === 6, 'six suggestions de départ');
  expect(await page.$eval('#bot', e => e.getAttribute('role') + e.getAttribute('aria-modal')) === 'dialogfalse', 'fenêtre non modale : on peut continuer à travailler derrière');
  await page.keyboard.press('Escape');
  expect(await page.$eval('#bot', e => e.hidden), 'Échap doit fermer');
  expect(await S(() => document.activeElement.id) === 'bBot', 'le focus revient au bouton');
  expect(await page.getAttribute('#bBot', 'aria-expanded') === 'false', 'bouton replié');
});

test('BOT02', 'Assistant d’aide', 'Une question trouve la bonne réponse, propose des sujets voisins qui se suivent d’un clic, et avoue quand elle ne sait pas', async () => {
  await clickIn('#bBot');
  await botAsk('comment enregistrer ma voix avec le micro ?');
  let m = await botSay(); expect(m.at(-1).topic === 'record' && /Audio/.test(m.at(-1).text) && /R/.test(m.at(-1).text), 'réponse « enregistrer » : ' + JSON.stringify(m.at(-1)));
  expect(await page.$$eval('#bot .bot-msg.me', x => x.at(-1).textContent.includes('enregistrer ma voix')), 'la question reste affichée');
  await page.click('#bot .bot-chip'); await sleep(60);
  m = await botSay(); expect(m.length === 3 && m.at(-1).topic !== 'record', 'un sujet voisin répond : ' + m.map(x => x.topic));
  await botAsk('quelle est la capitale de la Mongolie'); m = await botSay();
  expect(m.at(-1).topic === 'none' && /pas de réponse sûre/.test(m.at(-1).text), 'aveu d’ignorance : ' + m.at(-1).topic);
  const sug = await page.$eval('#bot .bot-msg.ai:last-of-type a.bot-suggest', a => a.href); expect(sug.startsWith('https://github.com/YANKAMKEVIN/kh-music-pro/issues/new?') && sug.includes(encodeURIComponent('Mongolie')), 'lien pour proposer la question : ' + sug);
  expect(await page.$$eval('#bot .bot-chip', c => c.length) === 6, 'les suggestions de départ reviennent');
  await botAsk('merci'); m = await botSay(); expect(m.at(-1).topic === 'thanks', 'remerciement');
  await page.click('[data-act=botclear]'); expect((await botSay()).length === 1, '↺ efface la conversation');
});

test('BOT03', 'Assistant d’aide', 'Ce qu’on écrit reste dans l’appareil (aucune requête), n’est jamais pris pour du HTML, et les touches tapées ne jouent ni ne lancent rien', async () => {
  const reqs = []; const on = r => { if (!r.url().startsWith('blob:') && !r.url().startsWith('data:')) reqs.push(r.url()); };
  await clickIn('#bBot'); page.on('request', on);
  try {
    await botAsk('<img src=x onerror="window.__xss=1"> export'); await sleep(150);
    expect(await S(() => window.__xss === undefined), 'du HTML tapé a été exécuté');
    expect(await page.$$eval('#bot .bot-msg.me img', i => i.length) === 0, 'la question doit s’afficher comme du texte');
    const pos = await S(() => window.kh.engine.pos), playing = await S(() => window.kh.engine.playing), rec = await S(() => !!window.kh.engine.recording);
    await page.type('#bot .bot-in', ' r l m 1', { delay: 15 });
    expect(await S(() => window.kh.engine.playing) === playing && await S(() => !!window.kh.engine.recording) === rec && await S(() => window.kh.engine.pos) === pos, 'les lettres tapées dans le champ ont agi sur le morceau');
    expect(await page.$eval('#bot .bot-in', e => e.value) === ' r l m 1', 'le champ garde ce qu’on tape');
    await page.fill('#bot .bot-in', ''); await sleep(100);
  } finally { page.off('request', on); }
  expect(reqs.length === 0, 'requêtes envoyées pendant la discussion : ' + reqs.join(', '));
});

test('BOT04', 'Assistant d’aide', 'Les trois langues : textes du panneau, suggestions et réponses suivent la langue de l’application, et une question dans une autre langue est comprise', async () => {
  for (const [l, title, q, topic] of [['en', 'KH Music Pro assistant', 'how do I export an mp3?', 'export'], ['es', 'Asistente KH Music Pro', '¿cómo cambio el tempo?', 'tempo'], ['fr', 'Assistant KH Music Pro', 'comment annuler ?', 'undo']]) {
    await S(`window.kh.setLang('${l}')`); await sleep(100);
    await clickIn('#bBot');
    expect((await page.textContent('#botTitle')).includes(title), `titre en ${l}`);
    expect(/[A-Za-zÀ-ÿ]/.test(await page.getAttribute('#bot .bot-in', 'placeholder')), 'invite');
    await botAsk(q); const m = await botSay(); expect(m.at(-1).topic === topic, `${l} : « ${q} » → ${m.at(-1).topic}`);
    const chips = await page.$$eval('#bot .bot-chip', c => c.map(x => x.textContent));
    expect(chips.length > 0 && chips.every(x => x.length > 8), `suggestions en ${l} : ${chips}`);
    await page.keyboard.press('Escape');
  }
  await S(`window.kh.setLang('en')`); await sleep(100); await clickIn('#bBot');
  await botAsk('comment enregistrer ma voix'); expect((await botSay()).at(-1).topic === 'record' && /microphone/.test((await botSay()).at(-1).text), 'question en français, réponse dans la langue de l’appli (anglais)');
  await page.keyboard.press('Escape');
});

test('BOT05', 'Assistant d’aide', 'Sous « Par où commencer ? », le bouton lance la visite guidée ; sous les raccourcis, il ouvre l’aide', async () => {
  await clickIn('#bBot'); await botAsk('par où commencer ?');
  await page.click('[data-act=bottour]'); await page.waitForSelector('.tour');
  expect(await page.$eval('#bot', e => e.hidden), 'l’assistant se range pendant la visite');
  await page.keyboard.press('Escape'); await page.waitForSelector('.tour', { state: 'detached' });
  await clickIn('#bBot'); await botAsk('quels sont les raccourcis clavier ?');
  await page.click('[data-act=bothelp]'); await page.waitForSelector('#help[open]');
  await page.keyboard.press('Escape');
});

test('BOT06', 'Assistant d’aide', 'Sur téléphone : le bouton est dans ☰, le panneau tient dans l’écran, tout ce qu’on touche fait au moins 44 px', async () => {
  await page.setViewportSize({ width: 390, height: 800 });
  try {
    await page.click('#more > summary'); await clickIn('#bBot'); await page.waitForSelector('#bot:not([hidden])');
    const r = await page.$eval('#bot', e => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: innerWidth, h: innerHeight }; });
    expect(r.l >= 0 && r.r <= r.w && r.t >= 0 && r.b <= r.h, 'le panneau déborde : ' + JSON.stringify(r));
    const small = await page.$$eval('#bot button, #bot input', els => els.filter(e => { const b = e.getBoundingClientRect(); return b.height < 43.5 || b.width < 43.5; }).map(e => e.className + ' ' + Math.round(e.getBoundingClientRect().width) + '×' + Math.round(e.getBoundingClientRect().height)));
    expect(small.length === 0, 'zones tactiles trop petites : ' + small.join(' ; '));
    await botAsk('comment exporter ?'); expect((await botSay()).at(-1).topic === 'export', 'la question marche aussi au doigt');
  } finally { await page.keyboard.press('Escape'); await page.setViewportSize({ width: 1500, height: 900 }); }
});

test('BOT07', 'Assistant d’aide', 'Accessibilité : le panneau ouvert, avec une réponse affichée, passe l’audit axe (WCAG 2.1 AA) et la conversation est annoncée aux lecteurs d’écran', async () => {
  const axeSrc = require('fs').readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
  await clickIn('#bBot'); await botAsk('comment mixer mes pistes ?');
  expect(await page.$eval('#bot .bot-log', e => e.getAttribute('role') + e.getAttribute('aria-live')) === 'logpolite', 'le journal est annoncé');
  await page.evaluate(axeSrc);
  const v = await page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] })).violations.map(x => `${x.id} (${x.nodes.length}) ${x.nodes[0].target.join(' ')}`));
  expect(v.length === 0, 'violations : ' + v.join(' | '));
  await page.keyboard.press('Escape');
});

test('BOT08', 'Assistant d’aide', 'Le bouton « Me le montrer » entoure le vrai bouton dont parle la réponse (halo), qui s’efface tout seul ; sur téléphone il montre le menu ☰', async () => {
  await clickIn('#bBot'); await page.click('[data-act=botclear]');
  try {
    await botAsk('comment enregistrer ma voix avec le micro ?');
    expect(await page.$('#bot [data-act=botshow]') !== null, 'la réponse « enregistrer » doit proposer « Me le montrer »');
    await page.click('#bot .bot-msg.ai:last-of-type [data-act=botshow]');
    expect(await page.$eval('#bRec', e => e.classList.contains('bot-spot')), 'le bouton ● doit être entouré');
    expect(/entouré/.test(await page.$eval('#bot .bot-shown', e => e.textContent)), 'l’annonce doit le dire');
    await botAsk('quelle est la capitale de la Mongolie');
    expect(await page.$('#bot .bot-msg.ai:last-of-type [data-act=botshow]') === null, 'pas de « Montrer » quand on ne sait pas');
    await page.click('[data-act=botclear]'); await botAsk('comment changer la langue');
    await page.click('#bot .bot-msg.ai:last-of-type [data-act=botshow]');
    expect(await page.$eval('#lang', e => e.classList.contains('bot-spot')) && await page.$$eval('.bot-spot', e => e.length) === 1, 'un seul halo à la fois, sur la langue');
    await page.setViewportSize({ width: 390, height: 800 }); await sleep(150);
    await page.fill('#bot .bot-in', 'comment ajouter un marqueur'); await page.press('#bot .bot-in', 'Enter'); await sleep(60);
    await page.click('#bot .bot-msg.ai:last-of-type [data-act=botshow]'); await sleep(100);
    expect(await page.$$eval('.bot-spot', e => e.length) === 1 && await page.$eval('#bot', e => e.hidden), 'sur téléphone : le panneau se replie et une cible est entourée');
    await sleep(6300);
    expect(await page.$$eval('.bot-spot', e => e.length) === 0, 'le halo s’efface tout seul');
  } finally { await page.setViewportSize({ width: 1500, height: 900 }); await page.evaluate(() => document.querySelectorAll('.bot-spot').forEach(e => e.classList.remove('bot-spot'))); await page.keyboard.press('Escape'); }
});
