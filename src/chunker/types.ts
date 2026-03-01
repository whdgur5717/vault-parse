export interface Chunk {
  id: string;
  path: string;
  chunkIndex: number;
  text: string;
  heading: string | null;
  tokens: number;
}

export interface ChunkOptions {
  maxTokens?: number;
  minTokens?: number;
}
