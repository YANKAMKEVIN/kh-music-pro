// Règle du projet : aucun module de code au-delà de 400 lignes (hors textes traduits et feuille de style, plafonnés à part).
// Les fichiers déjà trop longs sont listés dans LIMITES avec leur taille actuelle : elle ne peut que baisser.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const MAX = 400;
const LIMITES = {
  'src/i18n/fr.ts': 2100, 'src/i18n/en.ts': 2100, 'src/i18n/es.ts': 2100, // tables de textes : une ligne par clé
  'src/style.css': 1130,
};
const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|css)$/.test(n)) files.push(p);
  }
})('src');

let bad = 0;
for (const f of files) {
  const lines = readFileSync(f, 'utf8').split('\n').length;
  const lim = LIMITES[f] ?? MAX;
  if (lines > lim) { console.error(`✖ ${f} : ${lines} lignes (limite ${lim})`); bad++; }
}
if (bad) { console.error(`${bad} fichier(s) trop long(s).`); process.exit(1); }
console.log(`✔ ${files.length} fichiers, tous dans leur limite.`);
