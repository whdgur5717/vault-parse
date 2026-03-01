import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { cosineSimilarity } from './cosine.ts';
import type { Chunk } from '../chunker/types.ts';

export interface StoredChunk extends Chunk {
  vector: number[];
}

export interface SearchResult {
  chunk: StoredChunk;
  score: number;
}

interface VectorIndex {
  model: string;
  dimension: number;
  chunks: StoredChunk[];
  fileMtimes: Record<string, number>;
}

const DEFAULT_INDEX_DIR = path.join(process.env.HOME ?? '.', '.vault-search');
const INDEX_FILE = 'index.json';

export class VectorStore {
  private index: VectorIndex;
  private indexPath: string;

  constructor(indexDir?: string) {
    this.indexPath = path.join(indexDir ?? DEFAULT_INDEX_DIR, INDEX_FILE);
    this.index = { model: '', dimension: 0, chunks: [], fileMtimes: {} };
  }

  async load(): Promise<boolean> {
    try {
      const data = await readFile(this.indexPath, 'utf-8');
      this.index = JSON.parse(data) as VectorIndex;
      return true;
    } catch {
      return false;
    }
  }

  async save(): Promise<void> {
    await mkdir(path.dirname(this.indexPath), { recursive: true });
    await writeFile(this.indexPath, JSON.stringify(this.index));
  }

  setModel(model: string, dimension: number): void {
    this.index.model = model;
    this.index.dimension = dimension;
  }

  addChunks(chunks: Chunk[], vectors: number[][]): void {
    for (let i = 0; i < chunks.length; i++) {
      this.index.chunks.push({ ...chunks[i], vector: vectors[i] });
    }
  }

  setMtime(filePath: string, mtime: number): void {
    this.index.fileMtimes[filePath] = mtime;
  }

  getMtime(filePath: string): number | undefined {
    return this.index.fileMtimes[filePath];
  }

  allPaths(): string[] {
    return Object.keys(this.index.fileMtimes);
  }

  removeByPath(filePath: string): void {
    this.index.chunks = this.index.chunks.filter((c) => c.path !== filePath);
    this.index.fileMtimes = Object.fromEntries(
      Object.entries(this.index.fileMtimes).filter(([k]) => k !== filePath),
    );
  }

  search(queryVector: number[], topK: number = 5): SearchResult[] {
    return this.index.chunks
      .map((chunk) => ({
        chunk,
        score: cosineSimilarity(queryVector, chunk.vector),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }

  get chunks(): StoredChunk[] {
    return this.index.chunks;
  }

  get model(): string {
    return this.index.model;
  }

  get stats() {
    const paths = new Set(this.index.chunks.map((c) => c.path));
    return {
      documents: paths.size,
      chunks: this.index.chunks.length,
      model: this.index.model,
      dimension: this.index.dimension,
    };
  }
}
