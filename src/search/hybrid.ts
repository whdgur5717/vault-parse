export interface RankedResult {
  index: number;
  score: number;
}

/**
 * Reciprocal Rank Fusion: combines multiple rankings into one.
 * score = sum of 1 / (k + rank) across all rankings.
 */
export function reciprocalRankFusion(
  rankings: RankedResult[][],
  k: number = 60,
): RankedResult[] {
  const scores = new Map<number, number>();

  for (const ranking of rankings) {
    for (let rank = 0; rank < ranking.length; rank++) {
      const { index } = ranking[rank];
      scores.set(index, (scores.get(index) ?? 0) + 1 / (k + rank + 1));
    }
  }

  return [...scores.entries()]
    .map(([index, score]) => ({ index, score }))
    .sort((a, b) => b.score - a.score);
}
