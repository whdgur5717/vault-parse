import { scanVault } from './scanner.ts';
import { parseMarkdown } from './markdown.ts';
import type { ParsedDocument } from './markdown.ts';

export { scanVault } from './scanner.ts';
export { parseMarkdown } from './markdown.ts';
export type { ParsedDocument } from './markdown.ts';

export async function parseVault(vaultPath: string): Promise<ParsedDocument[]> {
  const files = await scanVault(vaultPath);
  return Promise.all(files.map(parseMarkdown));
}
