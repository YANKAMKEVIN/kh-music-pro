// Normalisation commune des questions et des textes de l'assistant.
/** Minuscules, sans accents ni ponctuation : « Écho ? » et « echo » se valent. */
export function normalize(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();
}
