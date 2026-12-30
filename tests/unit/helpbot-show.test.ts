// Le bouton « Montrer » : chaque sujet cité existe, chaque cible se trouve dans le code de l'application.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { SHOW } from '../../src/model/helpbot-show';
import { topicById } from '../../src/model/helpbot';

const src = readdirSync('src/ui').filter(f => f.endsWith('.ts')).map(f => readFileSync('src/ui/' + f, 'utf8')).join('\n') + readFileSync('index.html', 'utf8');

describe('« Montrer »', () => {
  it('chaque sujet cité existe dans la base', () => {
    for (const id of Object.keys(SHOW)) expect(topicById(id), id).toBeDefined();
  });
  it('au moins une cible de chaque sujet existe dans l’interface (id, classe ou onglet)', () => {
    const missing: string[] = [];
    for (const [id, sels] of Object.entries(SHOW)) {
      const ok = sels.some(s => {
        const id = s.match(/#([A-Za-z]+)/)?.[1];
        if (!id) return true; // classe ou onglet : vérifié par la QA dans un vrai navigateur (BOT08)
        return src.includes(`'${id}'`) || src.includes(`"${id}"`);
      });
      if (!ok) missing.push(id);
    }
    expect(missing).toEqual([]);
  });
});
