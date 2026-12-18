// Partie 12/37 de la campagne de QA, assemblée par qa/run.cjs (les parties partagent une même portée, dans l'ordre des numéros).
test('DF08', 'Fichiers', 'Commandes de fichiers traduites en anglais et en espagnol', async () => {
  await S(() => window.qa.fakeFiles());
  for (const [l, sa, rc] of [['en', 'Save as…', 'Recent files'], ['es', 'Guardar como…', 'Archivos recientes']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    await page.click('#menu summary'); await page.waitForSelector('#recent .mhead');
    expect((await page.textContent('#bSaveAs')).trim() === sa && (await page.textContent('#recent .mhead')).trim() === rc, `libellés en ${l}`);
    await S(() => { document.getElementById('menu').open = false; });
  }
});

// ============ Gestes : glisser annulé, deuxième doigt, souris relâchée ailleurs (V17) ============
// Un geste annulé par le système (pointercancel : appel, geste du système, doigt parti en défilement) remet tout comme avant ;
// un deuxième doigt ne pilote pas le glissé du premier ; une souris relâchée hors de la fenêtre ne laisse pas le glissé accroché.
/** Envoie un évènement de pointeur : sur l'élément `sel` (null = la fenêtre), au point (x, y). */
const ptr = (type, sel, x, y, o = {}) => page.evaluate(([type, sel, x, y, o]) => {
  const id = o.id ?? 11, el = sel ? document.querySelector(sel) : window, up = type === 'pointerup' || type === 'pointercancel';
  el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: o.kind ?? 'touch', isPrimary: id === 11, bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: up ? 0 : (o.buttons ?? 1), shiftKey: !!o.shift }));
}, [type, sel, x, y, o]);
const center = async sel => { const b = await box(sel); return [b.x + b.width / 2, b.y + b.height / 2]; };
async function openSynthClip() { await page.click(await clipSel(1, 0)); await page.waitForSelector('.pr .note'); }
const notes = () => S(() => JSON.parse(JSON.stringify(window.kh.S.project.tracks[1].clips[0].notes)));

test('GD01', 'Gestes', 'Note glissée au doigt puis geste annulé par le système : la note revient, rien n’est enregistré, les mouvements suivants n’ont plus d’effet', async () => {
  await openSynthClip(); const n0 = await notes(), [x, y] = await center('.pr .note[data-i="0"]');
  await ptr('pointerdown', '.pr .note[data-i="0"]', x, y); await ptr('pointermove', null, x + 120, y - 60);
  expect(JSON.stringify(await notes()) !== JSON.stringify(n0), 'le glissé ne déplace pas la note');
  await ptr('pointercancel', null, x + 120, y - 60);
  expect(JSON.stringify(await notes()) === JSON.stringify(n0), 'la note doit revenir à sa place après un geste annulé');
  await ptr('pointermove', null, x + 200, y + 40); await ptr('pointermove', null, x + 220, y + 40, { kind: 'mouse', id: 1 });
  expect(JSON.stringify(await notes()) === JSON.stringify(n0), 'le glissé est resté branché après l’annulation');
});
test('GD02', 'Gestes', 'Deux doigts : un deuxième doigt qui bouge ou se lève ailleurs ne pilote ni ne termine le glissé de la note par le premier', async () => {
  await openSynthClip(); const n0 = await notes(), [x, y] = await center('.pr .note[data-i="0"]');
  await ptr('pointerdown', '.pr .note[data-i="0"]', x, y);
  await ptr('pointermove', null, x + 300, y + 100, { id: 12 }); await ptr('pointerup', null, x + 300, y + 100, { id: 12 });
  expect(JSON.stringify(await notes()) === JSON.stringify(n0), 'le deuxième doigt a déplacé la note');
  await ptr('pointermove', null, x + 66, y, { id: 11 }); await ptr('pointerup', null, x + 66, y, { id: 11 }); await sleep(100);
  const n1 = await notes();
  expect(n1[0].s > n0[0].s && n1[0].p === n0[0].p, `le premier doigt doit toujours déplacer la note (${n0[0].s} → ${n1[0].s})`);
  await page.keyboard.press('Control+z'); await sleep(100);
  expect(JSON.stringify(await notes()) === JSON.stringify(n0), 'le glissé terminé doit s’annuler en une fois');
});
test('GD03', 'Gestes', 'Poignée de durée et note en cours de création : un geste annulé ne change pas la durée et ne laisse pas de note', async () => {
  await openSynthClip(); const n0 = await notes(), b = await box('.pr .note[data-i="0"]');
  const hx = b.x + b.width - 2, hy = b.y + b.height / 2;
  await ptr('pointerdown', '.pr .note[data-i="0"]', hx, hy); await ptr('pointermove', null, hx + 90, hy); await ptr('pointercancel', null, hx + 90, hy);
  expect(JSON.stringify(await notes()) === JSON.stringify(n0), 'durée modifiée malgré l’annulation');
  // Création dans le vide : la note apparaît au toucher, puis disparaît si le geste est annulé.
  const g = await box('.pr .pr-grid'), ex = g.x + g.width - 30, ey = g.y + 12;
  await ptr('pointerdown', '.pr .pr-grid', ex, ey);
  expect((await notes()).length === n0.length + 1, 'la note n’apparaît pas au toucher');
  await ptr('pointercancel', null, ex, ey); await sleep(80);
  expect((await notes()).length === n0.length, 'la note en cours de création doit disparaître');
  expect(await page.$$eval('.pr .note.drag', l => l.length) === 0, 'une note reste marquée « en glissé »');
});
test('GD04', 'Gestes', 'Vélocité glissée puis geste annulé : les forces de frappe reviennent ; un deuxième doigt ne les change pas', async () => {
  await openSynthClip(); const n0 = await notes(), v = await box('.vel'), x = v.x + n0[0].s * (v.width / (await S(() => window.kh.S.project.tracks[1].clips[0].patLen))) + 6;
  await ptr('pointerdown', '.vel', x, v.y + 2);
  const top = (await notes())[0].v;
  expect(top > 0.95 && top !== n0[0].v, `la vélocité ne suit pas le doigt (${n0[0].v} → ${top})`);
  await ptr('pointermove', null, x, v.y + v.height - 4, { id: 12 });
  expect((await notes())[0].v === top, 'un deuxième doigt a changé la vélocité');
  await ptr('pointercancel', null, x, v.y + 4); await sleep(80);
  expect(JSON.stringify(await notes()) === JSON.stringify(n0), 'vélocités non rétablies après annulation');
});
test('GD05', 'Gestes', 'Boucle tracée dans la règle (Maj+glisser) puis geste annulé : la boucle reste comme avant', async () => {
  const p0 = await S(() => ({ loop: window.kh.S.project.loop, s: window.kh.S.project.loopStart, l: window.kh.S.project.loopLen }));
  const r = await box('.ruler'), bar = await S(() => window.kh.bar() * window.kh.S.px);
  await ptr('pointerdown', '.ruler', r.x + bar * 6 + 4, r.y + 5, { kind: 'mouse', id: 1, shift: true });
  await ptr('pointermove', null, r.x + bar * 9 + 4, r.y + 5, { kind: 'mouse', id: 1 });
  expect(await S(() => window.kh.S.project.loopStart) === 6, 'le tracé ne suit pas');
  await ptr('pointercancel', null, r.x + bar * 9 + 4, r.y + 5, { kind: 'mouse', id: 1 }); await sleep(80);
  const p1 = await S(() => ({ loop: window.kh.S.project.loop, s: window.kh.S.project.loopStart, l: window.kh.S.project.loopLen }));
  expect(JSON.stringify(p1) === JSON.stringify(p0), `boucle modifiée : ${JSON.stringify(p0)} → ${JSON.stringify(p1)}`);
  expect(await page.$$eval('.ruler .loopr', l => l.length) === (p0.loop ? 1 : 0), 'la zone dessinée reste affichée');
});
test('GD06', 'Gestes', 'Clip glissé vers une autre piste puis geste annulé : il revient à sa place et sur sa piste', async () => {
  await S(() => { const k = window.kh, p = k.S.project; p.tracks.splice(2, 0, JSON.parse(JSON.stringify(p.tracks[1]))); p.tracks[2].id = 'copie'; p.tracks[2].clips = []; k.commit(); });
  const sel = await clipSel(1, 0), id = await S(() => window.kh.S.project.tracks[1].clips[0].id), st0 = await S(() => window.kh.S.project.tracks[1].clips[0].start);
  const [x, y] = await center(sel), lane2 = await box('.lane[data-id="copie"]');
  await ptr('pointerdown', sel, x, y); await ptr('pointermove', null, x + 200, lane2.y + lane2.height / 2);
  expect(await page.$(`.lane[data-id="copie"] .clip[data-id="${id}"]`), 'le clip ne suit pas le doigt vers l’autre piste');
  await ptr('pointercancel', null, x + 200, lane2.y + lane2.height / 2); await sleep(120);
  const r = await S(() => ({ n1: window.kh.S.project.tracks[1].clips.length, n2: window.kh.S.project.tracks[2].clips.length, st: window.kh.S.project.tracks[1].clips[0]?.start }));
  expect(r.n2 === 0 && r.st === st0, `clip pas revenu : ${JSON.stringify(r)}`);
  expect(await page.$(`.lane[data-id="${await S(() => window.kh.S.project.tracks[1].id)}"] .clip[data-id="${id}"]`), 'l’affichage n’a pas remis le clip sur sa piste');
});
test('GD07', 'Gestes', 'Point d’automation créé ou déplacé au doigt puis geste annulé : la courbe revient comme avant', async () => {
  await S(() => { const k = window.kh, tr = k.S.project.tracks[1]; tr.autoShow = 'vol'; tr.auto = { vol: [{ s: 8, v: 0.5 }] }; k.commit(); });
  const lane = `.alane[data-auto="${await S(() => window.kh.S.project.tracks[1].id)}"]`;
  const [x, y] = await center(lane + ' .apt');
  await ptr('pointerdown', lane + ' .apt', x, y); await ptr('pointermove', null, x + 80, y - 10); await ptr('pointercancel', null, x + 80, y - 10); await sleep(80);
  let a = await S(() => window.kh.S.project.tracks[1].auto.vol);
  expect(a.length === 1 && a[0].s === 8 && a[0].v === 0.5, `point déplacé malgré l’annulation : ${JSON.stringify(a)}`);
  const lb = await box(lane);
  await ptr('pointerdown', lane, lb.x + 300, lb.y + 10); await ptr('pointercancel', null, lb.x + 300, lb.y + 10); await sleep(80);
  a = await S(() => window.kh.S.project.tracks[1].auto.vol);
  expect(a.length === 1, `le point en cours de création doit disparaître : ${JSON.stringify(a)}`);
});
test('GD08', 'Gestes', 'Séparation du panneau du bas : un deuxième doigt ne la déplace pas, un geste annulé la libère', async () => {
  const [x, y] = await center('#split'), h0 = await page.$eval('#panel', e => e.getBoundingClientRect().height);
  await ptr('pointerdown', '#split', x, y); await ptr('pointermove', null, x, y - 300, { id: 12 });
  expect(Math.abs(await page.$eval('#panel', e => e.getBoundingClientRect().height) - h0) < 2, 'le deuxième doigt a déplacé la séparation');
  await ptr('pointermove', null, x, y - 60); const h1 = await page.$eval('#panel', e => e.getBoundingClientRect().height);
  expect(h1 > h0 + 30, 'le premier doigt ne déplace pas la séparation');
  await ptr('pointercancel', null, x, y - 60); await ptr('pointermove', null, x, y - 250);
  expect(Math.abs(await page.$eval('#panel', e => e.getBoundingClientRect().height) - h1) < 2, 'la séparation suit encore après l’annulation');
});
test('GD09', 'Gestes', 'Souris relâchée hors de la fenêtre pendant le glissé d’une note : le glissé se termine, il est enregistré et s’annule, la souris ne traîne plus la note', async () => {
  await openSynthClip(); const n0 = await notes(), [x, y] = await center('.pr .note[data-i="0"]');
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 66, y, { steps: 4 });
  // Le relâchement a eu lieu hors de la fenêtre : la souris revient bouton relevé, sans évènement de relâchement.
  await ptr('pointermove', null, x + 70, y, { kind: 'mouse', id: 1, buttons: 0 }); await sleep(80);
  const n1 = await notes();
  expect(n1[0].s > n0[0].s, 'le déplacement fait avant le relâchement doit être gardé');
  await ptr('pointermove', null, x + 300, y + 80, { kind: 'mouse', id: 1, buttons: 0 });
  expect(JSON.stringify(await notes()) === JSON.stringify(n1), 'la note suit encore la souris bouton relevé');
  await page.mouse.up();
  await page.keyboard.press('Control+z'); await sleep(80);
  expect(JSON.stringify(await notes()) === JSON.stringify(n0), 'le glissé doit s’annuler par Ctrl+Z');
});
test('GD10', 'Gestes', 'Sans incident, rien ne change : glisser une note et un clip à la souris déplace et s’annule comme avant', async () => {
  await openSynthClip(); const n0 = await notes(), [x, y] = await center('.pr .note[data-i="0"]');
  await drag(x, y, 66, 0); const n1 = await notes();
  expect(n1[0].s > n0[0].s, 'la note ne se déplace plus à la souris');
  const sel = await clipSel(0, 0), st0 = await S(() => window.kh.S.project.tracks[0].clips[0].start), [cx, cy] = await center(sel);
  await drag(cx, cy, await S(() => window.kh.bar() * window.kh.S.px * 2), 0);
  expect(await S(() => window.kh.S.project.tracks[0].clips[0].start) === st0 + await S(() => window.kh.bar() * 2), 'le clip ne se déplace plus à la souris');
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await sleep(80);
  expect(JSON.stringify(await notes()) === JSON.stringify(n0) && await S(() => window.kh.S.project.tracks[0].clips[0].start) === st0, 'annulation incomplète');
});

// ============ Clips audio qui suivent le tempo (V17) ============
// Piste de clics : un coup bref (1 kHz, 8 ms) toutes les 0,5 s pendant 4 s, c'est-à-dire des noires à 120 BPM.
const CLICKS = (() => { const sr = 44100, n = sr * 4, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const k = i % (sr / 2); b.writeInt16LE(k < sr * 0.008 ? Math.round(Math.sin(2 * Math.PI * 1000 * k / sr) * 20000) : 0, 44 + i * 2); }
  const f = path.join(TMP, 'qa-clics.wav'); fs.writeFileSync(f, b); return f; })();
/** Importe un fichier sur la piste audio (menu Projet > Importer), puis isole cette piste (les autres sont coupées). */
async function importSolo(file) {
  await page.click(await headSel(4)); const [fc] = await Promise.all([page.waitForEvent('filechooser'), menu('bImport')]); await fc.setFiles(file); await sleep(600);
  await S(() => { const k = window.kh, p = k.S.project; p.tracks.forEach((t, i) => { t.mute = i !== 4; }); p.tracks[4].rev = 0; p.tracks[4].dly = 0; p.loop = false; k.commit(); });
  await page.click(await clipSel(4, 0)); await page.waitForSelector('[data-act=warp]');
}
async function typeTempo(v) { await page.click('#bpm', { clickCount: 3 }); await page.keyboard.type(String(v)); await page.keyboard.press('Tab'); await sleep(150); }
/** Durée (s) pendant laquelle le rendu dépasse -40 dB, et fréquence par passages à zéro sur la première seconde sonore. */
const toneStats = () => S(async () => {
  const b = await window.kh.renderOffline(window.kh.S.project, false), d = b.getChannelData(0), sr = b.sampleRate; let first = -1, last = -1;
  for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > 0.01) { if (first < 0) first = i; last = i; }
  let z = 0; for (let i = first + 1; i < Math.min(d.length, first + sr * 0.8); i++) if (d[i - 1] < 0 && d[i] >= 0) z++;
  return { dur: (last - first) / sr, freq: z / 0.8 };
});
const onsetsNow = () => S(() => window.qa.onsets(window.kh.S.project, 0.05, 0.1));

test('WP01', 'Tempo', 'Clip audio qui suit le tempo : bouton activé à la souris, tempo tapé au clavier, le son s’étire sans changer de hauteur, à l’export comme à l’écoute', async () => {
  await importSolo(TONE);
  await typeTempo(60); let r = await toneStats();
  near(r.dur, 1, 0.05, 'sans suivi du tempo, le son garde sa durée'); 
  await typeTempo(120); await page.click('[data-act=warp]'); await sleep(150);
  expect(await page.$eval('[data-act=warp]', b => b.getAttribute('aria-checked')) === 'true', 'interrupteur non activé');
  expect(await S(() => window.kh.S.project.tracks[4].clips[0].srcBpm) === 120, 'tempo d’origine non retenu');
  await typeTempo(60); r = await toneStats();
  near(r.dur, 2, 0.06, 'à 60 BPM, le son de 1 s doit durer 2 s'); near(r.freq, 440, 8, 'la hauteur ne doit pas changer');
  // À l'écoute : 1,5 s après le départ, le son est encore là (il serait fini sans le suivi du tempo).
  await page.click('#bPlay'); await sleep(1500); const on = await masterRms(); await page.click('#bStop');
  expect(on > 0.01, `à l’écoute, le clip étiré doit encore sonner à 1,5 s (niveau ${on.toFixed(4)})`);
  // L'export par le bouton : le fichier WAV contient bien 2 s de son.
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#bExport')]); const f = path.join(TMP, 'warp.wav'); await dl.saveAs(f);
  const w = EMP.readWav(fs.readFileSync(f)), d = w.ch[0]; let a = -1, z = -1; for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > 0.01) { if (a < 0) a = i; z = i; }
  near((z - a) / w.sr, 2, 0.06, 'durée du son dans le WAV exporté');
});
test('WP02', 'Tempo', 'Changement de tempo au milieu d’un clip qui suit le tempo : chaque coup tombe sur son temps, avant et après le changement', async () => {
  await importSolo(CLICKS); await page.click('[data-act=warp]');
  await S(() => { const k = window.kh, p = k.S.project; p.tempos = [{ s: 16, bpm: 90 }]; k.commit(); });
  const o = await onsetsNow(), want = await S(() => Array.from({ length: 8 }, (_, i) => window.kh.timeOf(window.kh.S.project, i * 4)));
  near(o.length, 8, 0, 'nombre de coups');
  want.forEach((t, i) => near(o[i], t, 0.012, `coup n° ${i + 1}`));
  // Sans suivi : les coups gardent leur espacement d'origine et se décalent après le changement.
  await page.click('[data-act=warp]'); const o2 = await onsetsNow();
  expect(Math.abs(o2[6] - want[6]) > 0.2, 'sans suivi du tempo, les coups ne devraient pas suivre le changement');
});
test('WP03', 'Tempo', 'Tempo d’origine saisi (boucle jouée à 60 BPM dans un morceau à 120) : le clip se raccourcit et se cale sur la grille', async () => {
  await importSolo(CLICKS); await page.click('[data-act=warp]');
  near(await S(() => window.kh.S.project.tracks[4].clips[0].len), 32, 0, 'longueur avant');
  await page.fill('[data-role=warpbpm]', '60'); await page.keyboard.press('Tab'); await sleep(200);
  near(await S(() => window.kh.S.project.tracks[4].clips[0].len), 16, 0, 'longueur en pas après le tempo d’origine à 60');
  const o = await onsetsNow();
  near(o.length, 8, 0, 'les huit coups restent'); for (let i = 0; i < 8; i++) near(o[i], i * 0.25, 0.012, `coup n° ${i + 1} (deux fois plus serré)`);
  await page.keyboard.press('Control+z'); await sleep(100);
  near(await S(() => window.kh.S.project.tracks[4].clips[0].len), 32, 0, 'Ctrl+Z rétablit la longueur');
});
test('WP04', 'Tempo', 'Au tempo d’origine, suivre le tempo ne change rien au son : rendu identique échantillon par échantillon', async () => {
  await importSolo(TONE);
  const r = await S(async () => { const k = window.kh, p = k.S.project, a = await k.renderOffline(p, false); p.tracks[4].clips[0].warp = true; p.tracks[4].clips[0].srcBpm = p.bpm;
    const b = await k.renderOffline(p, false), x = a.getChannelData(0), y = b.getChannelData(0); let m = 0; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - y[i])); return { m }; });
  expect(r.m < 1e-6, `écart ${r.m}`);
});
test('WP05', 'Tempo', 'Scinder et rogner un clip qui suit le tempo : les coups restent sur les temps', async () => {
  await importSolo(CLICKS); await page.click('[data-act=warp]'); await typeTempo(60);
  await S(() => window.kh.engine.seek(16)); await page.keyboard.press('Control+e'); await sleep(150);
  const cl = await S(() => window.kh.S.project.tracks[4].clips.map(c => ({ s: c.start, l: c.len, o: c.offset })));
  expect(cl.length === 2 && Math.abs(cl[1].o - 2) < 1e-6, `seconde moitié : ${JSON.stringify(cl)}`);
  const o = await onsetsNow(); near(o.length, 8, 0, 'coups après scission'); for (let i = 0; i < 8; i++) near(o[i], i, 0.015, `coup n° ${i + 1} à 60 BPM`);
  // Rognage du bord gauche de la seconde moitié, d'une noire, à la souris.
  const sel = await clipSel(4, 1), b = await box(sel), px = await S(() => window.kh.S.px);
  await S(() => { window.kh.S.snap = 4; }); await drag(b.x + 3, b.y + b.height / 2, 4 * px, 0);
  const c1 = await S(() => window.kh.S.project.tracks[4].clips[1]);
  near(c1.start, 20, 0, 'début rogné'); near(c1.offset, 2.5, 1e-6, 'le son avance d’une noire du tempo d’origine (0,5 s)');
  const o2 = await onsetsNow(); near(o2.length, 7, 0, `un coup en moins (${o2.map(x => x.toFixed(3)).join(' ')})`); near(o2[4], 5, 0.015, 'le coup suivant reste sur son temps');
});
test('WP06', 'Tempo', 'Au clavier : activer le suivi du tempo avec Entrée, l’annuler ; le réglage voyage dans le fichier projet', async () => {
  await importSolo(TONE);
  await page.focus('[data-act=warp]'); await page.keyboard.press('Enter'); await sleep(150);
  expect(await S(() => window.kh.S.project.tracks[4].clips[0].warp) === true, 'Entrée n’active pas le suivi');
  expect(await page.evaluate(() => document.activeElement?.dataset.act) === 'warp', 'le focus doit rester sur l’interrupteur');
  await page.keyboard.press('Control+z'); await sleep(100);
  expect(!(await S(() => window.kh.S.project.tracks[4].clips[0].warp)), 'Ctrl+Z n’annule pas');
  await page.keyboard.press('Control+y'); await S(() => { window.kh.S.project.tracks[4].clips[0].srcBpm = 93; window.kh.commit(); });
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'warp.khm'); await dl.saveAs(f);
  await S(() => { window.kh.S.project = window.kh.demoProject(); window.kh.commit(); });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), menu('bOpen')]); await fc.setFiles(f); await sleep(600);
  const c = await S(() => window.kh.S.project.tracks[4].clips[0]);
  expect(c.warp === true && c.srcBpm === 93, `réglage perdu au fichier : ${JSON.stringify({ warp: c.warp, srcBpm: c.srcBpm })}`);
});
test('WP07', 'Tempo', 'Suivi du tempo traduit en anglais et en espagnol', async () => {
  await importSolo(TONE);
  for (const [l, txt] of [['en', 'Follows tempo'], ['es', 'Sigue el tempo']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    expect((await page.textContent('[data-act=warp]')).includes(txt), `libellé en ${l}`);
  }
});

// ============ Automation de n'importe quel réglage (V17) ============
/** Piste 1 en orgue tenu (son continu), un effet « Gain » ajouté par la fenêtre des effets, puis la courbe d'automation ouverte. */
async function gainAutoSetup() {
  await S(() => { const k = window.kh, p = k.S.project, tr = p.tracks[1]; p.tracks.forEach((t, i) => { t.mute = i !== 1; }); p.loop = false;
    tr.synth = k.makeSynth('r_drawbar'); tr.rev = 0; tr.dly = 0; tr.clips = [{ id: 'orgue', name: 'Orgue', start: 0, len: 64, offset: 0, patLen: 64, notes: [{ p: 60, s: 0, l: 64, v: 0.8 }] }]; k.commit(); });
  await S(() => window.kh.engine.prepare());
  await tab('mixer'); await page.click('.strip >> nth=1 >> [data-act=rack]');
  await page.selectOption('[data-role=fxadd]', 'gain'); await page.keyboard.press('Escape'); await tab('editor');
  await page.click(`.head[data-id="${await S(() => window.kh.S.project.tracks[1].id)}"] .autob`);
  const ins = await S(() => window.kh.S.project.tracks[1].inserts[0].id);
  return { ins, key: `ins:${ins}:gain`, lane: `.alane[data-auto="${await S(() => window.kh.S.project.tracks[1].id)}"]` };
}
/** Pose un point dans la courbe : au pas `s`, à la hauteur `frac` (0 = bas, 1 = haut), au clic de souris. */
async function autoPoint(lane, s, frac) { const b = await box(lane), px = await S(() => window.kh.S.px); await page.mouse.click(b.x + s * px + 1, b.y + 8 + (1 - frac) * (b.height - 16)); await sleep(80); }

test('AX01', 'Automation', 'Automatiser le réglage d’un effet : le choisir dans la liste, tracer la courbe à la souris ; l’export suit la courbe', async () => {
  const { key, lane } = await gainAutoSetup();
  const opts = await page.$$eval('[data-role=autoparam] optgroup', g => g.map(x => [x.label, [...x.querySelectorAll('option')].map(o => o.textContent)]));
  const g = opts.find(o => o[0] === '1. Gain');   // suite (21/11/2026) : la tranche et l'instrument ont aussi leurs groupes
  expect(opts[0][0] === 'Piste' && g && g[1].join() === 'Gain', `réglages proposés : ${JSON.stringify(opts)}`);
  await page.selectOption('[data-role=autoparam]', key);
  await autoPoint(lane, 0, 0.1); await autoPoint(lane, 63, 0.9);
  const pts = await page.evaluate(k => window.kh.S.project.tracks[1].auto[k], key);
  expect(pts?.length === 2 && pts[0].v < 0.2 && pts[1].v > 0.8, `courbe tracée : ${JSON.stringify(pts)}`);
  // Gain de -19 dB au début à +19 dB à la fin : le niveau monte d'environ 38 dB sur la note tenue.
  const w = await page.evaluate(() => window.qa.wins(window.kh.S.project, [[0.4, 0.8], [3.4, 3.8], [7.0, 7.4]]));
  const lv = w.map(x => 20 * Math.log10(x.l + 1e-9));
  expect(lv[1] - lv[0] > 12 && lv[2] - lv[1] > 12, `le niveau doit suivre la courbe : ${lv.map(v => v.toFixed(1)).join(' → ')} dB`);
});
test('AX02', 'Automation', 'À l’écoute : pendant la lecture, l’effet suit la courbe ; à l’arrêt, il revient à son réglage fixe', async () => {
  const { key, lane } = await gainAutoSetup();
  await page.selectOption('[data-role=autoparam]', key);
  await autoPoint(lane, 0, 0.05); await autoPoint(lane, 63, 0.05); await autoPoint(lane, 24, 0.95);
  await page.keyboard.press('Space'); await sleep(700); const lo = await masterRms(); await sleep(2200); const hi = await masterRms();
  await page.keyboard.press('Space'); await sleep(200);
  expect(hi > lo * 8, `pendant la lecture, le niveau doit monter avec la courbe (${lo.toFixed(4)} → ${hi.toFixed(4)})`);
  // À l'arrêt : le réglage fixe (0 dB) revient ; on joue une note à la main pour l'entendre.
  await S(() => window.kh.engine.noteOn(window.kh.S.project.tracks[1], 60)); await sleep(500); const man = await masterRms(); await S(() => window.kh.engine.noteOff(window.kh.S.project.tracks[1], 60));
  expect(man > lo * 2.5 && man < hi * 0.6, `à l’arrêt, l’effet doit revenir à son réglage fixe (${man.toFixed(4)} ; courbe basse ${lo.toFixed(4)}, haute ${hi.toFixed(4)})`);
});
test('AX03', 'Automation', 'Retirer l’effet retire ses courbes ; Annuler ramène l’effet et ses courbes ; le tout voyage dans le fichier projet', async () => {
  const { key, lane } = await gainAutoSetup();
  await page.selectOption('[data-role=autoparam]', key); await autoPoint(lane, 8, 0.8);
  await tab('mixer'); await page.click('.strip >> nth=1 >> [data-act=rack]'); await page.click('#fx [data-act=fxdel]'); await page.keyboard.press('Escape');
  let tr = await S(() => window.kh.S.project.tracks[1]);
  expect(!tr.inserts.length && !Object.keys(tr.auto ?? {}).some(k => k.startsWith('ins:')) && tr.autoShow === 'vol', `courbes restées : ${JSON.stringify(tr.auto)}`);
  await page.keyboard.press('Control+z'); await sleep(100);
  tr = await S(() => window.kh.S.project.tracks[1]);
  expect(tr.inserts.length === 1 && tr.auto?.[key]?.length === 1, 'Annuler doit ramener l’effet et sa courbe');
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'auto-fx.khm'); await dl.saveAs(f);
  const saved = JSON.parse(fs.readFileSync(f, 'utf8')).project.tracks[1];
  expect(saved.auto?.[key]?.length === 1 && saved.autoShow === key, 'courbe d’effet absente du fichier');
});
test('AX04', 'Automation', 'Plugin du Mac : ses réglages apparaissent dans la liste ; automatisé, il reçoit les valeurs au fil de la lecture', async () => {
  await S(() => { window.qa.fakeNative(); });
  await tab('mixer'); await page.click('.strip >> nth=1 >> [data-act=rack]');
  await page.selectOption('[data-role=fxadd]', 'au:aufx:lpas:appl'); await page.waitForSelector('#fx [data-au=params] input[type=range]', { timeout: 5000 });
  await page.keyboard.press('Escape'); await tab('editor');
  const tid = await S(() => window.kh.S.project.tracks[1].id), ins = await S(() => window.kh.S.project.tracks[1].inserts[0].id);
  await page.click(`.head[data-id="${tid}"] .autob`);
  const labels = await page.$$eval('[data-role=autoparam] optgroup:last-of-type option', o => o.map(x => x.textContent));   // après Piste, Tranche et Instrument
  expect(labels.join() === 'Cutoff Frequency,Resonance,Filter Type,Bypass', `réglages du plugin proposés : ${labels.join()}`);
  await page.selectOption('[data-role=autoparam]', `ins:${ins}:0`);
  const lane = `.alane[data-auto="${tid}"]`; await autoPoint(lane, 0, 0); await autoPoint(lane, 32, 1);
  await S(() => { window.khNative.calls.length = 0; });
  await page.keyboard.press('Space'); await sleep(2600); await page.keyboard.press('Space'); await sleep(300);
  const sets = await S(() => window.khNative.calls.filter(c => c[0] === 'set' && c[2] === 0).map(c => c[3]));
  expect(sets.length >= 4, `le plugin doit recevoir plusieurs valeurs pendant la lecture (${sets.length})`);
  expect(sets[0] < 50 && Math.max(...sets) > 150 && sets.slice(0, -1).every((v, i) => i === 0 || v >= sets[i - 1] - 1), `valeurs envoyées (fréquence de coupure, montante) : ${sets.map(v => Math.round(v)).join(', ')}`);
  expect(Math.abs(sets[sets.length - 1] - 6900) < 1, `à l’arrêt, le réglage fixe doit revenir (${sets[sets.length - 1]})`);
});
test('AX05', 'Automation', 'Écho automatisé (dosage) à l’export : la traîne n’apparaît que là où la courbe monte', async () => {
  await S(() => { const k = window.kh, p = k.S.project, tr = p.tracks[1]; p.tracks.forEach((t, i) => { t.mute = i !== 1; }); p.loop = false; p.bpm = 120;
    Object.assign(tr.synth = k.makeSynth('lead'), { engine: 'sub', wave: 'sine', mix2: 0, cutoff: 12000, envAmt: 0, a: 0.002, d: 0.03, s: 0, r: 0.02 }); tr.rev = 0; tr.dly = 0;
    tr.clips = [{ id: 'bips', name: 'Bips', start: 0, len: 64, offset: 0, patLen: 64, notes: [{ p: 72, s: 0, l: 1, v: 0.9 }, { p: 72, s: 32, l: 1, v: 0.9 }] }];
    const i = k.newInsert('delay'); i.p.mix = 0; tr.inserts = [i]; tr.auto = { [`ins:${i.id}:mix`]: [{ s: 0, v: 0 }, { s: 31, v: 0 }, { s: 32, v: 1 }] }; k.commit(); });
  const w = await page.evaluate(() => window.qa.wins(window.kh.S.project, [[0.5, 1.2], [4.5, 5.2]]));
  expect(w[0].l < 0.002 && w[1].l > w[0].l * 10 + 0.002, `traîne d’écho : sans ${w[0].l.toFixed(4)}, avec ${w[1].l.toFixed(4)}`);
});
test('AX06', 'Automation', 'Liste des réglages traduite (anglais, espagnol)', async () => {
  await gainAutoSetup();
  for (const [l, tr] of [['en', 'Track'], ['es', 'Pista']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    expect(await page.$eval('[data-role=autoparam] optgroup', g => g.label) === tr, `groupe en ${l}`);
  }
});

// ============ Gel de piste : transformer une piste en audio (V17) ============
/** Niveau (dB) par fenêtre de 0,5 s du rendu complet du projet, et rendu brut pour comparer. */
const levels = () => S(async () => { let a = 0x2545f491; const rnd = Math.random; Math.random = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  let b; try { b = await window.kh.renderOffline(window.kh.S.project, false); } finally { Math.random = rnd; }   // graine fixe : rendus comparables
  const d = b.getChannelData(0), sr = b.sampleRate, W = sr / 2, out = [];
  for (let s = 0; s + W <= d.length; s += W) { let q = 0; for (let i = s; i < s + W; i++) q += d[i] * d[i]; out.push(10 * Math.log10(q / W + 1e-12)); } return out; });
const lvDiff = (a, b) => { let m = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] > -60 || b[i] > -60) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
const freezeBtn = async ti => `.head[data-id="${await page.evaluate(i => window.kh.S.project.tracks[i].id, ti)}"] [data-act=freeze]`;

test('FZ01', 'Gel de piste', 'Geler une piste d’un clic : son rendu en audio sur une nouvelle piste juste en dessous, l’originale coupée, le morceau sonne pareil', async () => {
  await S(() => { const k = window.kh, tr = k.S.project.tracks[1]; tr.vol = 0.7; tr.pan = -0.4; tr.rev = 0.3; k.commit(); });
  const before = await levels(), n0 = await S(() => window.kh.S.project.tracks.length);
  await clickIn(await freezeBtn(1)); await page.waitForFunction(n => window.kh.S.project.tracks.length === n + 1, n0, { timeout: 30000 });
  const r = await S(() => { const t = window.kh.S.project.tracks; return { o: { frozen: t[1].frozen, mute: t[1].mute }, a: { type: t[2].type, from: t[2].frozenFrom === t[1].id, vol: t[2].vol, pan: t[2].pan, rev: t[2].rev, clips: t[2].clips.length, start: t[2].clips[0].start } }; });
  expect(r.o.frozen && r.o.mute && r.a.type === 'audio' && r.a.from && r.a.clips === 1 && r.a.start === 0, `état après gel : ${JSON.stringify(r)}`);
  expect(r.a.vol === 0.7 && r.a.pan === -0.4 && r.a.rev === 0.3, 'la piste audio doit reprendre volume, panoramique et envois');
  expect(await page.$eval(await freezeBtn(1), b => b.getAttribute('aria-pressed')) === 'true', 'le bouton doit montrer la piste gelée');
  const after = await levels(), d = lvDiff(before, after);
  expect(d < 1, `le morceau gelé doit sonner comme avant (écart max ${d.toFixed(2)} dB par demi-seconde)`);
});
test('FZ02', 'Gel de piste', 'Dégeler : la piste audio disparaît, l’originale revient audible ; Ctrl+Z annule le gel comme le dégel', async () => {
  const before = await levels();
  await clickIn(await freezeBtn(1)); await page.waitForFunction(() => window.kh.S.project.tracks[1].frozen, null, { timeout: 30000 });
  await clickIn(await freezeBtn(1)); await sleep(150);
  let r = await S(() => ({ n: window.kh.S.project.tracks.length, f: window.kh.S.project.tracks[1].frozen, m: window.kh.S.project.tracks[1].mute, any: window.kh.S.project.tracks.some(t => t.frozenFrom) }));
  expect(r.n === 5 && !r.f && !r.m && !r.any, `dégel incomplet : ${JSON.stringify(r)}`);
  const dd = lvDiff(before, await levels());
  expect(dd < 0.01, `après dégel, le son doit être exactement celui d’origine (écart ${dd.toFixed(2)} dB)`);
  await page.keyboard.press('Control+z'); await sleep(100);
  expect(await S(() => window.kh.S.project.tracks[1].frozen && window.kh.S.project.tracks.length === 6), 'Ctrl+Z doit ramener l’état gelé');
  await page.keyboard.press('Control+z'); await sleep(100);
  expect(await S(() => !window.kh.S.project.tracks[1].frozen && window.kh.S.project.tracks.length === 5), 'un second Ctrl+Z doit annuler le gel');
});
test('FZ03', 'Gel de piste', 'Une piste avec un effet et une automation de filtre se gèle avec son traitement : même son, mais un réglage de l’originale ne change plus rien', async () => {
  await S(() => { const k = window.kh, tr = k.S.project.tracks[1], i = k.newInsert('delay'); i.p.mix = 0.6; tr.inserts = [i]; tr.auto = { filter: [{ s: 0, v: -0.8 }, { s: 32, v: 0.5 }] }; k.commit(); });
  const before = await levels();
  await clickIn(await freezeBtn(1)); await page.waitForFunction(() => window.kh.S.project.tracks[1].frozen, null, { timeout: 30000 });
  expect(lvDiff(before, await levels()) < 1, 'effet ou automation absents du rendu gelé');
  await S(() => { const k = window.kh; k.S.project.tracks[1].inserts = []; k.commit(); });
  expect(lvDiff(before, await levels()) < 1, 'la piste gelée ne doit plus dépendre des réglages de l’originale');
});
test('FZ04', 'Gel de piste', 'Au clavier : le bouton de gel s’atteint et s’actionne avec Entrée ; le gel voyage dans le fichier projet', async () => {
  const sel = await freezeBtn(0);
  await reveal(sel); await page.focus(sel); await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.kh.S.project.tracks[0].frozen, null, { timeout: 30000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), menu('bSave')]); const f = path.join(TMP, 'gel.khm'); await dl.saveAs(f);
  const j = JSON.parse(fs.readFileSync(f, 'utf8')), at = j.project.tracks[1];
  expect(j.project.tracks[0].frozen && at.frozenFrom === j.project.tracks[0].id && j.buffers[at.clips[0].bufferId], 'piste gelée ou son rendu absents du fichier');
});
test('FZ05', 'Gel de piste', 'Bouton de gel traduit (anglais, espagnol), absent des pistes audio', async () => {
  expect(!(await page.$(`.head[data-id="${await S(() => window.kh.S.project.tracks[4].id)}"] [data-act=freeze]`)), 'une piste audio n’a pas de bouton de gel');
  for (const [l, w] of [['en', 'Freeze'], ['es', 'Congelar']]) {
    await page.evaluate(l => window.kh.setLang(l), l);
    expect((await page.getAttribute(await freezeBtn(1), 'title')).startsWith(w), `info-bulle en ${l}`);
  }
});

