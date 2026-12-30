// Assistant d'aide (V40) : répond aux questions sur ce que fait KH Music Pro et oriente vers la bonne fonction.
// Tout se passe dans l'appareil, sans serveur, sans clé d'API et sans envoyer la question nulle part : la question est
// comparée aux mots-clés d'une base de réponses écrites à la main (src/model/helpbot-*.ts), vérifiées sur le README.
// Logique pure, testable sans écran.
import { TOPICS } from './helpbot-kb';
import type { Topic } from './helpbot-types';
import { textScore } from './helpbot-index';

export type { HelpLang, Topic } from './helpbot-types';

export interface HelpAnswer {
  /** `topic` : une réponse de la base ; `hello`, `thanks` : politesse ; `none` : rien de sûr trouvé. */
  kind: 'topic' | 'hello' | 'thanks' | 'none';
  topic?: Topic;
  /** Autres sujets proches, à proposer en « voir aussi » (au plus trois). */
  more: Topic[];
}

/** Minuscules, sans accents ni ponctuation : « Écho ? » et « echo » se valent. */
export function normalize(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();
}
const words = (s: string) => normalize(s).split(' ').filter(Boolean);

/** Un mot-clé vaut s'il est le début d'un mot de la question (« enregistr » attrape « enregistrer », « enregistrement »). Les mots de trois lettres ou moins doivent être identiques. */
const hit = (kw: string, tok: string) => (kw.length <= 3 ? tok === kw : tok.startsWith(kw) || typo(kw, tok));

/** Distance d'édition au plus 1 (une lettre en trop, en moins ou changée) : « enregistrment » ou « exproter » sont compris. */
function oneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
/** Faute de frappe : seulement pour les mots longs (8 lettres ou plus), sur le début du mot tapé. */
const typo = (kw: string, tok: string) => kw.length >= 8 && tok.length >= kw.length - 1 && (oneEdit(kw, tok.slice(0, kw.length)) || oneEdit(kw, tok.slice(0, kw.length - 1)) || oneEdit(kw, tok));

/** Points d'un sujet pour une question : chaque mot-clé compte 2 points par mot qui le compose, plus des bonus (mot exact, mot long). */
export function score(topic: Topic, question: string): number {
  const toks = words(question);
  if (!toks.length) return 0;
  let total = 0;
  for (const kw of topic.kw.split(',')) {
    const parts = words(kw);
    if (!parts.length) continue;
    const found = parts.map(p => toks.find(tk => hit(p, tk)));
    if (found.some(f => f === undefined)) continue;
    // 2 points par mot, 1 si un mot est exact, 1 de plus pour un mot long (7 lettres ou plus), donc rare : « sidechain » pèse plus que « basse ».
    total += parts.length * 2 + (parts.some((p, i) => p === found[i]) ? 1 : 0) + (parts.some(p => p.length >= 7) ? 1 : 0);
  }
  return total;
}

const HELLO = /^(bonjour|bonsoir|salut|coucou|hello|hi|hey|hola|buenas|yo)\b/;
const THANKS = /\b(merci|thanks|thank you|gracias)\b/;

/** Poids du second avis (texte entier des réponses) face aux mots-clés écrits à la main. */
export const TEXT_WEIGHT = 0.5;

/** Cherche la meilleure réponse. `minScore` : en dessous, on préfère avouer qu'on ne sait pas que de répondre à côté. */
export function ask(question: string, minScore = 3): HelpAnswer {
  const q = normalize(question);
  const ranked = TOPICS.map(t => ({ t, s: score(t, question) + TEXT_WEIGHT * textScore(t, question) })).filter(x => x.s >= minScore).sort((a, b) => b.s - a.s);
  if (!ranked.length) {
    if (THANKS.test(q)) return { kind: 'thanks', more: [] };
    if (HELLO.test(q) && q.split(' ').length <= 4) return { kind: 'hello', more: [] };
    return { kind: 'none', more: [] };
  }
  const best = ranked[0];
  const near = ranked.slice(1).filter(x => x.s >= best.s * 0.5).map(x => x.t);
  const linked = (best.t.see ?? []).map(id => TOPICS.find(t => t.id === id)).filter((t): t is Topic => !!t);
  const more = [...near, ...linked].filter((t, i, a) => t !== best.t && a.indexOf(t) === i).slice(0, 3);
  return { kind: 'topic', topic: best.t, more };
}

/** Questions proposées à l'ouverture : celles qui reviennent le plus. */
export const STARTERS = ['start', 'record', 'export', 'save', 'mixer', 'midi'];
export const topicById = (id: string) => TOPICS.find(t => t.id === id);
