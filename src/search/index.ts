import { embedText } from '../embedder/index.ts';
import { cosineSimilarity } from '../store/cosine.ts';
import type { VectorStore, SearchResult } from '../store/index.ts';
import { buildBM25Index, scoreBM25 } from './bm25.ts';
import { reciprocalRankFusion } from './hybrid.ts';

export type SearchMethod = 'dense' | 'bm25' | 'hybrid';

export interface SearchOptions {
  method?: SearchMethod;
  topK?: number;
  model?: string;
}

export async function search(
  store: VectorStore,
  query: string,
  options?: SearchOptions,
): Promise<SearchResult[]> {
  const method = options?.method ?? 'hybrid';
  const topK = options?.topK ?? 5;

  if (method === 'dense') {
    return denseSearch(store, query, topK, options?.model);
  }
  if (method === 'bm25') {
    return bm25Search(store, query, topK);
  }
  return hybridSearch(store, query, topK, options?.model);
}

async function denseSearch(
  store: VectorStore,
  query: string,
  topK: number,
  model?: string,
): Promise<SearchResult[]> {
  const queryVector = await embedText(query, model);
  return store.search(queryVector, topK);
}

function bm25Search(
  store: VectorStore,
  query: string,
  topK: number,
): SearchResult[] {
  const chunks = store.chunks;
  const texts = chunks.map((c) => c.text);
  const index = buildBM25Index(texts);
  const scores = scoreBM25(index, query);

  return scores
    .map((score, i) => ({ chunk: chunks[i], score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

async function hybridSearch(
  store: VectorStore,
  query: string,
  topK: number,
  model?: string,
): Promise<SearchResult[]> {
  const chunks = store.chunks;

  // Dense: compute cosine similarity for all chunks
  const queryVector = await embedText(query, model);
  const denseRanking = chunks
    .map((chunk, index) => ({
      index,
      score: cosineSimilarity(queryVector, chunk.vector),
    }))
    .sort((a, b) => b.score - a.score);

  // BM25: score all chunks
  const texts = chunks.map((c) => c.text);
  const bm25Index = buildBM25Index(texts);
  const bm25Scores = scoreBM25(bm25Index, query);
  const bm25Ranking = bm25Scores
    .map((score, index) => ({ index, score }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score);

  // Reciprocal Rank Fusion
  const fused = reciprocalRankFusion([denseRanking, bm25Ranking]);

  return fused
    .slice(0, topK)
    .map((r) => ({ chunk: chunks[r.index], score: r.score }));
}
