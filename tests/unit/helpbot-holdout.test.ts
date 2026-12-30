// Mesure finale sur des questions jamais utilisées pour régler le moteur.
import { describe, expect, it } from 'vitest';
import { ask } from '../../src/model/helpbot';
import { HOLD } from './helpbot-holdout';

describe('jeu de contrôle', () => {
  it('au moins 70 % des questions inédites trouvent le bon sujet', () => {
    const got = (q: string) => { const a = ask(q); return a.kind === 'topic' ? a.topic!.id : a.kind; };
    const bad = HOLD.filter(([q, id]) => got(q) !== id).map(([q, id]) => `${q} → ${got(q)} (attendu ${id})`);
    console.log(`HOLD ${HOLD.length - bad.length}/${HOLD.length}\n` + bad.join('\n'));
    expect(1 - bad.length / HOLD.length).toBeGreaterThanOrEqual(0.7);
  });
});
