/**
 * BM25 sparse search implementation.
 *
 * Tokenizer: whitespace + Unicode punctuation split → lowercase.
 * Works reasonably for Korean (어절 단위) and English.
 */

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[\s\p{P}]+/u)
    .filter((t) => t.length > 0);
}

export interface BM25Index {
  k1: number;
  b: number;
  avgDl: number;
  docCount: number;
  /** document frequency: how many docs contain the term */
  df: Map<string, number>;
  /** term frequencies per doc: docTf[i].get(term) = count */
  docTf: Map<string, number>[];
  docLengths: number[];
}

export function buildBM25Index(
  texts: string[],
  k1: number = 1.5,
  b: number = 0.75,
): BM25Index {
  const docTf: Map<string, number>[] = [];
  const docLengths: number[] = [];
  const df = new Map<string, number>();

  for (const text of texts) {
    const tokens = tokenize(text);
    docLengths.push(tokens.length);

    const tf = new Map<string, number>();
    const seen = new Set<string>();
    for (const token of tokens) {
      tf.set(token, (tf.get(token) ?? 0) + 1);
      if (!seen.has(token)) {
        df.set(token, (df.get(token) ?? 0) + 1);
        seen.add(token);
      }
    }
    docTf.push(tf);
  }

  const totalLen = docLengths.reduce((a, b) => a + b, 0);
  const avgDl = docLengths.length > 0 ? totalLen / docLengths.length : 0;

  return { k1, b, avgDl, docCount: texts.length, df, docTf, docLengths };
}

export function scoreBM25(index: BM25Index, query: string): number[] {
  const queryTokens = tokenize(query);
  const scores = new Array<number>(index.docCount).fill(0);

  for (const qt of queryTokens) {
    const docFreq = index.df.get(qt) ?? 0;
    if (docFreq === 0) continue;

    const idf = Math.log(
      (index.docCount - docFreq + 0.5) / (docFreq + 0.5) + 1,
    );

    for (let i = 0; i < index.docCount; i++) {
      const tf = index.docTf[i].get(qt) ?? 0;
      if (tf === 0) continue;

      const dl = index.docLengths[i];
      const tfNorm =
        (tf * (index.k1 + 1)) /
        (tf + index.k1 * (1 - index.b + (index.b * dl) / index.avgDl));
      scores[i] += idf * tfNorm;
    }
  }

  return scores;
}
