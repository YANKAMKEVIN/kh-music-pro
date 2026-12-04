// V30 — Calcul réparti : file de tâches bornée, ordre gardé, erreur remontée ; coût estimé des pistes.
import { describe, expect, it } from 'vitest';
import { pool, renderLanes } from '../../src/audio/pool';

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
describe('V30 — calcul réparti', () => {
  it('cœurs moins un, de 1 à 4', () => {
    expect([1, 2, 3, 4, 5, 8, 64].map(n => renderLanes(n))).toEqual([1, 1, 2, 3, 4, 4, 4]);
  });
  it('au plus N tâches à la fois, résultats dans l’ordre', async () => {
    let cur = 0, peak = 0; const seen: number[] = [];
    const r = await pool([30, 5, 20, 1, 10, 2], 3, async (ms, i) => { cur++; peak = Math.max(peak, cur); await wait(ms); cur--; return i * 10; }, d => seen.push(d));
    expect(r).toEqual([0, 10, 20, 30, 40, 50]);
    expect(peak).toBe(3);
    expect(seen).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it('liste vide et une seule voie', async () => {
    expect(await pool([], 4, async x => x)).toEqual([]);
    let cur = 0, peak = 0;
    await pool([1, 2, 3], 1, async x => { cur++; peak = Math.max(peak, cur); await wait(1); cur--; return x; });
    expect(peak).toBe(1);
  });
  it('une erreur arrête la suite et remonte', async () => {
    const started: number[] = [];
    await expect(pool([1, 2, 3, 4, 5], 1, async x => { started.push(x); if (x === 2) throw new Error('boom'); return x; })).rejects.toThrow('boom');
    expect(started).toEqual([1, 2]);
  });
});
