/**
 * Standings from pairwise totals by a Bradley–Terry fit: each source has a strength θ, and one is
 * picked over another with probability 1 / (1 + e^-(θ₁ - θ₂)).
 *
 * Every source also counts one win and one loss against a stand-in of strength 0. With few votes,
 * or a source never yet picked, the plain fit runs off to infinity; this keeps every strength
 * finite and pulls sparse ones gently towards the middle, and its effect fades as votes come in.
 * The intervals come from the curvature of the fit (its observed information).
 */

export interface Contender {
  source: string;
  release: string;
}

export interface Total {
  winner: Contender;
  loser: Contender;
  votes: number;
}

export interface Ranked extends Contender {
  strength: number;
  low: number;
  high: number;
  votes: number;
  overSampled: { picked: number; of: number } | null;
}

const Z_95 = 1.959_963_984_540_054;
const STEPS = 100;
const SETTLED = 1e-10;

const keyOf = ({ source, release }: Contender) => `${source}\u0000${release}`;
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
const isSampled = (contender: Contender) => contender.source === 'sampled';

/** The inverse of a symmetric positive-definite matrix, by Gauss–Jordan elimination. */
export function inverse(matrix: number[][]): number[][] {
  const size = matrix.length;
  const rows = matrix.map((row, index) => [
    ...row,
    ...Array.from({ length: size }, (_, column) => (column === index ? 1 : 0)),
  ]);
  for (let column = 0; column < size; column += 1) {
    const pivotRow = rows[column] as number[];
    const pivot = pivotRow[column] as number;
    for (let index = 0; index < 2 * size; index += 1) {
      pivotRow[index] = (pivotRow[index] as number) / pivot;
    }
    for (const [index, row] of rows.entries()) {
      const factor = row[column] as number;
      if (index === column || factor === 0) continue;
      for (let cell = 0; cell < 2 * size; cell += 1) {
        row[cell] = (row[cell] as number) - factor * (pivotRow[cell] as number);
      }
    }
  }
  return rows.map((row) => row.slice(size));
}

/** Every contender's standing, strongest first, the sampled trombone at 0 when it has votes. */
export function rank(totals: Total[]): Ranked[] {
  const contenders = new Map<string, Contender>();
  for (const { winner, loser } of totals) {
    contenders.set(keyOf(winner), winner);
    contenders.set(keyOf(loser), loser);
  }
  const list = [...contenders.values()];
  const index = new Map(list.map((contender, position) => [keyOf(contender), position]));
  const size = list.length;
  if (size === 0) return [];

  // wins[i][j]: votes for i over j.
  const wins = list.map(() => Array.from({ length: size }, () => 0));
  for (const { winner, loser, votes } of totals) {
    const row = wins[index.get(keyOf(winner)) as number] as number[];
    const column = index.get(keyOf(loser)) as number;
    row[column] = (row[column] as number) + votes;
  }
  const won = (i: number, j: number) => (wins[i] as number[])[j] as number;
  const met = (i: number, j: number) => won(i, j) + won(j, i);

  const theta = list.map(() => 0);
  let information: number[][] = [];
  for (let step = 0; step < STEPS; step += 1) {
    const gradient = list.map((_, i) => {
      const own = sigmoid(theta[i] as number);
      let value = 1 - 2 * own;
      for (let j = 0; j < size; j += 1) {
        if (j === i) continue;
        value += won(i, j) - met(i, j) * sigmoid((theta[i] as number) - (theta[j] as number));
      }
      return value;
    });
    information = list.map((_, i) =>
      list.map((__, j) => {
        if (i === j) {
          const own = sigmoid(theta[i] as number);
          let value = 2 * own * (1 - own);
          for (let k = 0; k < size; k += 1) {
            if (k === i) continue;
            const p = sigmoid((theta[i] as number) - (theta[k] as number));
            value += met(i, k) * p * (1 - p);
          }
          return value;
        }
        const p = sigmoid((theta[i] as number) - (theta[j] as number));
        return -met(i, j) * p * (1 - p);
      }),
    );
    const covariance = inverse(information);
    let largest = 0;
    for (let i = 0; i < size; i += 1) {
      const move = (covariance[i] as number[]).reduce(
        (sum, value, j) => sum + value * (gradient[j] as number),
        0,
      );
      theta[i] = (theta[i] as number) + move;
      largest = Math.max(largest, Math.abs(move));
    }
    if (largest < SETTLED) break;
  }

  const covariance = inverse(information);
  const variance = (i: number, j: number) => (covariance[i] as number[])[j] as number;
  const reference = list.findIndex(isSampled);
  const base = reference === -1 ? 0 : (theta[reference] as number);

  return list
    .map((contender, i) => {
      const strength = (theta[i] as number) - base;
      const spread =
        reference === -1
          ? variance(i, i)
          : variance(i, i) + variance(reference, reference) - 2 * variance(i, reference);
      const margin = Z_95 * Math.sqrt(Math.max(spread, 0));
      let votes = 0;
      for (let j = 0; j < size; j += 1) if (j !== i) votes += met(i, j);
      const against = list
        .map((other, j) => ({ other, j }))
        .filter(({ other, j }) => j !== i && isSampled(other));
      const of = against.reduce((sum, { j }) => sum + met(i, j), 0);
      const picked = against.reduce((sum, { j }) => sum + won(i, j), 0);
      return {
        ...contender,
        strength,
        low: strength - margin,
        high: strength + margin,
        votes,
        overSampled: isSampled(contender) || of === 0 ? null : { picked, of },
      };
    })
    .sort((first, second) => second.strength - first.strength);
}
