// Mesure finale : questions écrites après les réglages et jamais utilisées pour régler le moteur.
import { describe, expect, it } from 'vitest';
import { ask } from '../../src/model/helpbot';
import { FINAL } from './helpbot-final';

describe('jeu de mesure final', () => {
  it('détaille les échecs et exige au moins 60 %', () => {
    const got = (q: string) => { const a = ask(q); return a.kind === 'topic' ? a.topic!.id : a.kind; };
    const bad = FINAL.filter(([q, id]) => got(q) !== id).map(([q, id]) => `${q} → ${got(q)} (attendu ${id})`);
    console.log(`FINAL ${FINAL.length - bad.length}/${FINAL.length}\n` + bad.join('\n'));
    expect(1 - bad.length / FINAL.length).toBeGreaterThanOrEqual(0.6);
  });
});
