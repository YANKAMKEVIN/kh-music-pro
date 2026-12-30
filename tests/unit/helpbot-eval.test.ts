// Mesure honnête de l'assistant : la part des questions indépendantes de la base qui trouvent le bon sujet.
import { describe, expect, it } from 'vitest';
import { ask } from '../../src/model/helpbot';
import { EVAL } from './helpbot-eval';

const got = (q: string) => { const a = ask(q); return a.kind === 'topic' ? a.topic!.id : a.kind; };

describe('évaluation indépendante', () => {
  it('au moins 90 % des questions trouvent le bon sujet, et le détail des échecs est donné', () => {
    const bad = EVAL.filter(([q, id]) => got(q) !== id).map(([q, id]) => `${q} → ${got(q)} (attendu ${id})`);
    const rate = 1 - bad.length / EVAL.length;
    if (bad.length) console.log(`ECHECS ${bad.length}/${EVAL.length}\n` + bad.join('\n'));
    expect(rate).toBeGreaterThanOrEqual(0.9);
  });
});
