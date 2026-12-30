// Assistant d'aide : les noms de menus et de boutons cités dans les réponses existent vraiment dans l'interface, dans chaque langue.
import { describe, expect, it } from 'vitest';
import { normalize } from '../../src/model/helpbot';
import { TOPICS } from '../../src/model/helpbot-kb';
import { fr } from '../../src/i18n/fr';
import { en } from '../../src/i18n/en';
import { es } from '../../src/i18n/es';

const UI = { fr, en, es } as Record<string, Record<string, string>>;
const haystack = (l: string) => normalize(Object.values(UI[l]).join(' ').replace(/<[^>]*>/g, ' '));
// Un nom d'interface cité : « Menu ▾ › Élément… », « 🎸 Bouton », ou tout libellé qui finit par « … ».
const isLabel = (s: string) => /[▾›]|…$|^[\p{Extended_Pictographic}➰]/u.test(s);

describe('noms d’interface cités par l’assistant', () => {
  for (const l of ['fr', 'en', 'es'] as const) {
    it(`tous les libellés cités en ${l} existent dans l'interface`, () => {
      const hay = haystack(l);
      const missing: string[] = [];
      for (const tp of TOPICS) {
        for (const m of tp.a[l].matchAll(/<b>([^<]+)<\/b>/g)) {
          if (!isLabel(m[1])) continue;
          for (const part of m[1].split('›')) {
            const lab = normalize(part.replace(/[▾➰]/g, '').replace(/\p{Extended_Pictographic}/gu, '').replace(/\uFE0F/g, '').replace(/…/g, '')).trim();
            if (lab.length > 2 && !hay.includes(lab)) missing.push(`${tp.id}: ${part.trim()}`);
          }
        }
      }
      expect(missing).toEqual([]);
    });
  }
});
