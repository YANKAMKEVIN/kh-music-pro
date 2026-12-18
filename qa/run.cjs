/* Campagne de QA de KH Music Pro : un cas d'usage = un test de bout en bout dans un vrai navigateur.
 * Usage : `npm run qa:all` (lance le serveur, joue tout), ou `npm run dev` puis `npm run qa -- TP,SG` (un sous-ensemble).
 * Le rapport est écrit dans qa/REPORT.md.
 *
 * Le code de la campagne est rangé dans qa/parts/NN-domaine.cjs : 37 parties de moins de 400 lignes, qui partagent
 * une même portée (outils, état de la page, puis les cas par domaine, enfin le lanceur). Ce fichier les assemble dans
 * l'ordre des numéros et les exécute. Pour ajouter des cas : les mettre dans la partie de leur domaine, ou créer une
 * partie avec le bon numéro avant `*-campagne.cjs` (le lanceur doit rester la dernière). */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = path.join(__dirname, 'parts');
const parts = fs.readdirSync(dir).filter(f => /^\d+-.*\.cjs$/.test(f)).sort();
// La première ligne de chaque partie est un commentaire d'en-tête : on la retire pour garder les mêmes numéros de ligne qu'avant le découpage.
const source = parts.map(f => fs.readFileSync(path.join(dir, f), 'utf8').split('\n').slice(1).join('\n')).join('');
vm.runInThisContext(`(function (require, __dirname) {${source}\n})`, { filename: path.join(__dirname, 'run.cjs') })(require, __dirname);
