import type { ParsedDocument } from '../parser/markdown.ts';
import type { Chunk, ChunkOptions } from './types.ts';
import { countTokens } from './tokenizer.ts';
import { splitBySections, splitBySentences } from './splitter.ts';

export type { Chunk, ChunkOptions } from './types.ts';
export { countTokens } from './tokenizer.ts';

const DEFAULT_MAX_TOKENS = 512;
const DEFAULT_MIN_TOKENS = 20;

export function chunkDocument(
  doc: ParsedDocument,
  options?: ChunkOptions,
): Chunk[] {
  const maxTokens = options?.maxTokens ?? DEFAULT_MAX_TOKENS;
  const minTokens = options?.minTokens ?? DEFAULT_MIN_TOKENS;

  const sections = splitBySections(doc.rawContent);
  const chunks: Chunk[] = [];

  for (const section of sections) {
    const tokens = countTokens(section.text);

    if (tokens < minTokens) continue;

    if (tokens <= maxTokens) {
      chunks.push(makeChunk(doc.path, chunks.length, section.text, section.heading, tokens));
    } else {
      const subChunks = greedyPack(section.text, maxTokens, minTokens);
      for (const sub of subChunks) {
        chunks.push(makeChunk(doc.path, chunks.length, sub.text, section.heading, sub.tokens));
      }
    }
  }

  return chunks;
}

export function chunkDocuments(
  docs: ParsedDocument[],
  options?: ChunkOptions,
): Chunk[] {
  return docs.flatMap((doc) => chunkDocument(doc, options));
}

function makeChunk(
  filePath: string,
  index: number,
  text: string,
  heading: string | null,
  tokens: number,
): Chunk {
  return {
    id: `${filePath}#${String(index)}`,
    path: filePath,
    chunkIndex: index,
    text,
    heading,
    tokens,
  };
}

interface PackedChunk {
  text: string;
  tokens: number;
}

function greedyPack(
  text: string,
  maxTokens: number,
  minTokens: number,
): PackedChunk[] {
  const sentences = splitBySentences(text);
  const result: PackedChunk[] = [];

  let buffer = '';
  let bufferTokens = 0;

  for (const sentence of sentences) {
    const sentenceTokens = countTokens(sentence);
    const candidate = buffer ? `${buffer}\n${sentence}` : sentence;
    const candidateTokens = countTokens(candidate);

    if (candidateTokens <= maxTokens) {
      buffer = candidate;
      bufferTokens = candidateTokens;
    } else {
      if (bufferTokens >= minTokens) {
        result.push({ text: buffer, tokens: bufferTokens });
      }
      // If a single sentence exceeds maxTokens, include it as-is
      if (sentenceTokens > maxTokens) {
        result.push({ text: sentence, tokens: sentenceTokens });
        buffer = '';
        bufferTokens = 0;
      } else {
        buffer = sentence;
        bufferTokens = sentenceTokens;
      }
    }
  }

  if (buffer && bufferTokens >= minTokens) {
    result.push({ text: buffer, tokens: bufferTokens });
  }

  return result;
}
