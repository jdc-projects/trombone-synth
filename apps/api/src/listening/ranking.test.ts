import { describe, expect, it } from 'vitest';

import { inverse, rank, type Contender, type Total } from './ranking.ts';

const sampled: Contender = { source: 'sampled', release: '' };
const professional: Contender = { source: 'professional', release: 'model-professional-1' };
const mine: Contender = { source: 'mine', release: 'model-mine-1' };
const larger: Contender = { source: 'mine', release: 'model-mine-larger-1' };

const beat = (winner: Contender, loser: Contender, votes: number): Total => ({
  winner,
  loser,
  votes,
});

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
const named = (contender: Contender) => `${contender.source}/${contender.release}`;

/**
 * The fit's own condition, worked out independently: at the answer, each contender's votes won,
 * plus its one win against the stand-in, equal what its strengths expect it to win.
 */
function slopes(totals: Total[], strengths: Map<string, number>): number[] {
  return [...strengths.keys()].map((name) => {
    const own = strengths.get(name) ?? 0;
    let slope = 1 - 2 * sigmoid(own);
    for (const { winner, loser, votes } of totals) {
      if (named(winner) === name) {
        slope += votes * (1 - sigmoid(own - (strengths.get(named(loser)) ?? 0)));
      }
      if (named(loser) === name) {
        slope -= votes * sigmoid(own - (strengths.get(named(winner)) ?? 0));
      }
    }
    return slope;
  });
}

/**
 * The strengths as fitted, before the shift that puts the sampled trombone at 0. The stand-in fixes
 * where 0 is, so the shift is the one at which the slopes sum to nothing.
 */
function fitted(totals: Total[]): Map<string, number> {
  const ranked = rank(totals);
  const shifted = (shift: number) =>
    new Map(ranked.map((entry) => [named(entry), entry.strength + shift]));
  let low = -20;
  let high = 20;
  for (let step = 0; step < 200; step += 1) {
    const middle = (low + high) / 2;
    const total = slopes(totals, shifted(middle)).reduce((sum, slope) => sum + slope, 0);
    if (total > 0) low = middle;
    else high = middle;
  }
  return shifted((low + high) / 2);
}

describe('rank', () => {
  it('has nothing to rank without votes', () => {
    expect(rank([])).toEqual([]);
  });

  const totals = [
    beat(sampled, professional, 8),
    beat(professional, sampled, 2),
    beat(sampled, mine, 5),
    beat(mine, sampled, 5),
    beat(mine, professional, 7),
    beat(professional, mine, 3),
  ];

  it('orders sources by how often they are picked, the sampled trombone at 0', () => {
    const ranked = rank(totals);

    expect(ranked.map(named)).toEqual([
      'sampled/',
      'mine/model-mine-1',
      'professional/model-professional-1',
    ]);
    expect(ranked[0]).toMatchObject({
      strength: 0,
      low: 0,
      high: 0,
      votes: 20,
      overSampled: null,
    });
    expect(ranked[1]?.strength).toBeLessThan(0);
    expect(ranked[2]?.strength).toBeLessThan(ranked[1]?.strength ?? 0);
  });

  it('finds the strengths at which the votes are best explained', () => {
    const strengths = fitted(totals);

    for (const slope of slopes(totals, strengths)) expect(slope).toBeCloseTo(0, 6);
  });

  it('gives each source an interval around its strength and its record against the sampled trombone', () => {
    const [, middle, last] = rank(totals);

    expect(middle).toMatchObject({ votes: 20, overSampled: { picked: 5, of: 10 } });
    expect(last).toMatchObject({ votes: 20, overSampled: { picked: 2, of: 10 } });
    for (const entry of [middle, last]) {
      expect(entry?.low).toBeLessThan(entry?.strength ?? 0);
      expect(entry?.high).toBeGreaterThan(entry?.strength ?? 0);
      expect((entry?.high ?? 0) - (entry?.strength ?? 0)).toBeCloseTo(
        (entry?.strength ?? 0) - (entry?.low ?? 0),
        10,
      );
    }
  });

  it('narrows the intervals as votes come in, keeping the order', () => {
    const more = totals.map((total) => ({ ...total, votes: total.votes * 10 }));
    const width = (ranked: ReturnType<typeof rank>) =>
      (ranked[2]?.high ?? 0) - (ranked[2]?.low ?? 0);

    expect(rank(more).map(named)).toEqual(rank(totals).map(named));
    expect(width(rank(more))).toBeLessThan(width(rank(totals)) / 2);
  });

  it('keeps a source never picked finite, below the rest', () => {
    const ranked = rank([
      beat(sampled, larger, 12),
      beat(mine, larger, 12),
      beat(sampled, mine, 6),
      beat(mine, sampled, 6),
    ]);

    expect(ranked.at(-1)).toMatchObject({ source: 'mine', release: 'model-mine-larger-1' });
    expect(Number.isFinite(ranked.at(-1)?.strength)).toBe(true);
    expect(ranked.at(-1)?.overSampled).toEqual({ picked: 0, of: 12 });
  });

  it('counts two releases of one source apart', () => {
    const ranked = rank([beat(mine, larger, 3), beat(larger, mine, 1)]);

    expect(ranked.map(named)).toEqual(['mine/model-mine-1', 'mine/model-mine-larger-1']);
  });

  it('reads strengths as they are when the sampled trombone has no votes', () => {
    const ranked = rank([beat(mine, professional, 4), beat(professional, mine, 4)]);

    expect(ranked[0]?.strength).toBeCloseTo(0, 10);
    expect(ranked[1]?.strength).toBeCloseTo(0, 10);
    expect(ranked[0]?.high).toBeGreaterThan(0);
  });
});

describe('inverse', () => {
  it('inverts a matrix', () => {
    const product = (a: number[][], b: number[][]) =>
      a.map(
        (row) =>
          b[0]?.map((_, column) =>
            row.reduce((sum, value, k) => sum + value * (b[k]?.[column] ?? 0), 0),
          ) ?? [],
      );
    const matrix = [
      [4, -1, 0],
      [-1, 4, -1],
      [0, -1, 3],
    ];

    const identity = product(matrix, inverse(matrix));
    identity.forEach((row, i) => {
      row.forEach((value, j) => {
        expect(value).toBeCloseTo(i === j ? 1 : 0, 12);
      });
    });
  });
});
