import { pipeline, type FeatureExtractionPipeline } from '@xenova/transformers';
import type { Chunk } from '../chunker/types.ts';

const DEFAULT_MODEL = 'Xenova/multilingual-e5-small';

let extractorPromise: Promise<FeatureExtractionPipeline> | null = null;
let loadedModel: string | null = null;

function getExtractor(
  model: string = DEFAULT_MODEL,
): Promise<FeatureExtractionPipeline> {
  if (!extractorPromise || loadedModel !== model) {
    loadedModel = model;
    extractorPromise = pipeline('feature-extraction', model);
  }
  return extractorPromise;
}

/**
 * multilingual-e5 계열은 입력에 접두어가 필요하다.
 * - 검색 질의: "query: ..."
 * - 문서/패시지: "passage: ..."
 * 다른 모델은 접두어 없이 그대로 넣는다.
 */
function needsPrefix(model: string): boolean {
  return model.includes('multilingual-e5');
}

export async function embedText(
  text: string,
  model?: string,
  kind: 'query' | 'passage' = 'query',
): Promise<number[]> {
  const m = model ?? DEFAULT_MODEL;
  const input = needsPrefix(m) ? `${kind}: ${text}` : text;
  const extractor = await getExtractor(m);
  const output = await extractor(input, { pooling: 'mean', normalize: true });
  return Array.from(output.data as Float32Array);
}

export async function embedChunks(
  chunks: Chunk[],
  model?: string,
  onProgress?: (done: number, total: number) => void,
): Promise<number[][]> {
  const vectors: number[][] = [];
  for (let i = 0; i < chunks.length; i++) {
    vectors.push(await embedText(chunks[i].text, model, 'passage'));

    onProgress?.(i + 1, chunks.length);
  }
  return vectors;
}
