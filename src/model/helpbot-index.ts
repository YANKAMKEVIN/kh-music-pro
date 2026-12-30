// Second avis de l'assistant : au lieu des seuls mots-clés choisis à la main, on regarde aussi tous les mots des
// réponses et des questions types (dans les trois langues). Un mot rare (« arpegiateur ») compte beaucoup, un mot
// courant (« piste », « son ») très peu. Les mots sont comparés par leur début (cinq lettres), donc « enregistrer »,
// « enregistrement » et « enregistrés » se valent. Logique pure.
import { TOPICS } from './helpbot-kb';
import { normalize } from './helpbot-text';
import type { Topic } from './helpbot-types';

/** Mots vides, dans les trois langues : ils ne disent rien du sujet. */
const STOP = new Set(('le la les un une des du de d l et ou en au aux a ai as est es sont ce cet cette ces mon ma mes ton ta tes son sa ses je tu il elle on nous vous ils pour par sur sous dans avec sans que qui quoi ne pas plus se si y ' +
  'comment faire fait puis peux peut veux voudrais dois utiliser mettre est ce quel quelle quels quelles ou pourquoi ' +
  'the a an of to in on for and or is are do does did can could how what which why where my your it its this that with from at by be as i you me we ' +
  'el la los las un una unos unas de del y o en con por para es son que como mi tu su lo se al puedo puede quiero hay cual donde cuando').split(' '));

const stem = (w: string) => w.slice(0, 5);
const tokens = (s: string) => normalize(s).split(' ').filter(w => w.length >= 3 && !STOP.has(w)).map(stem);

interface Doc { tf: Map<string, number>; len: number }
const plain = (h: string) => h.replace(/<[^>]*>/g, ' ');

let built: { docs: Map<Topic, Doc>; idf: Map<string, number>; avg: number } | null = null;
function build() {
  if (built) return built;
  const docs = new Map<Topic, Doc>();
  const df = new Map<string, number>();
  let total = 0;
  for (const t of TOPICS) {
    const tf = new Map<string, number>();
    const text = [t.kw.replace(/,/g, ' '), t.kw.replace(/,/g, ' '), ...Object.values(t.q), ...Object.values(t.a).map(plain)].join(' ');
    const toks = tokens(text);
    for (const k of toks) tf.set(k, (tf.get(k) ?? 0) + 1);
    docs.set(t, { tf, len: toks.length });
    total += toks.length;
    for (const k of tf.keys()) df.set(k, (df.get(k) ?? 0) + 1);
  }
  const n = TOPICS.length;
  const idf = new Map<string, number>();
  for (const [k, d] of df) idf.set(k, Math.log(1 + (n - d + 0.5) / (d + 0.5)));
  built = { docs, idf, avg: total / n };
  return built;
}

/** Points d'un sujet d'après le texte entier (BM25 simplifié), ramenés à une échelle voisine de celle des mots-clés. */
export function textScore(topic: Topic, question: string): number {
  const { docs, idf, avg } = build();
  const d = docs.get(topic)!;
  const seen = new Set<string>();
  let s = 0;
  let n = 0;
  for (const k of tokens(question)) {
    if (seen.has(k)) continue;
    seen.add(k);
    const f = d.tf.get(k) ?? 0;
    if (!f) continue;
    n++;
    s += (idf.get(k) ?? 0) * ((f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.len / avg)));
  }
  // Un seul mot en commun, c'est souvent un hasard : on n'en tient compte que s'il est vraiment rare.
  return n >= 2 || s >= 2.2 ? s : 0;
}
