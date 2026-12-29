// Types et fabrique de la base de réponses de l'assistant d'aide (V40).
export type HelpLang = 'fr' | 'en' | 'es';
/** [français, english, español] */
export type Tri = [string, string, string];

export interface Topic {
  id: string;
  /** Mots-clés des trois langues mêlés (début de mots, sans accents), séparés par des virgules : une question dans une autre langue que celle de l'appli est comprise aussi. */
  kw: string;
  /** La question telle qu'elle s'affiche en bouton de suggestion. */
  q: Record<HelpLang, string>;
  /** La réponse ; seules les balises <b>, <i> et <kbd> sont permises. */
  a: Record<HelpLang, string>;
  /** Sujets liés, proposés en « voir aussi ». */
  see?: string[];
  /** Bouton d'action sous la réponse : lancer la visite guidée ou ouvrir l'aide et ses raccourcis. */
  act?: 'tour' | 'help';
}

/** Fabrique d'un sujet : mots-clés, question et réponse, chacun en français, anglais, espagnol. */
export const topic = (id: string, kw: string, q: Tri, a: Tri, more: { see?: string[]; act?: Topic['act'] } = {}): Topic => ({
  id, kw, q: { fr: q[0], en: q[1], es: q[2] }, a: { fr: a[0], en: a[1], es: a[2] }, ...more,
});
