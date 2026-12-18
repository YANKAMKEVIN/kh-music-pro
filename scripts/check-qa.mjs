// Contrôle de la structure de la campagne de QA (qa/parts) : parties numérotées sans trou, lanceur en dernier,
// 400 lignes au plus par partie, identifiants de cas uniques.
import { readdirSync, readFileSync } from 'node:fs';

const dir = 'qa/parts';
const files = readdirSync(dir).filter(f => /^\d+-.*\.cjs$/.test(f)).sort();
const errors = [];
files.forEach((f, i) => {
  if (+f.split('-')[0] !== i) errors.push(`numérotation : ${f} devrait porter le numéro ${String(i).padStart(2, '0')}`);
});
if (!files.at(-1)?.endsWith('-campagne.cjs')) errors.push('la dernière partie doit être *-campagne.cjs (le lanceur)');
const ids = new Map();
for (const f of files) {
  const text = readFileSync(`${dir}/${f}`, 'utf8');
  const lines = text.split('\n').length;
  if (lines > 400) errors.push(`${f} : ${lines} lignes (limite 400)`);
  for (const m of text.matchAll(/^test\('([^']+)'/gm)) {
    if (ids.has(m[1])) errors.push(`cas ${m[1]} en double (${ids.get(m[1])} et ${f})`);
    ids.set(m[1], f);
  }
}
if (errors.length) { console.error(errors.map(e => '✖ ' + e).join('\n')); process.exit(1); }
console.log(`✔ QA : ${files.length} parties, ${ids.size} cas aux identifiants uniques.`);
