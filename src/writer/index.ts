import { writeFile, mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';

export interface WriteNoteOptions {
  vaultPath: string;
  title: string;
  content: string;
  folder?: string;
  tags?: string[];
}

async function uniquePath(filePath: string): Promise<string> {
  const dir = path.dirname(filePath);
  const ext = path.extname(filePath);
  const base = path.basename(filePath, ext);

  let candidate = filePath;
  let suffix = 1;

  while (true) {
    try {
      await access(candidate);
      candidate = path.join(dir, `${base}-${String(suffix)}${ext}`);
      suffix++;
    } catch {
      return candidate;
    }
  }
}

export async function writeNote(
  options: WriteNoteOptions,
): Promise<string> {
  const { vaultPath, title, content, folder, tags } = options;

  const dir = folder ? path.join(vaultPath, folder) : vaultPath;
  await mkdir(dir, { recursive: true });

  const filePath = await uniquePath(path.join(dir, `${title}.md`));

  const data: Record<string, unknown> = {
    date: new Date().toISOString().slice(0, 10),
  };
  if (tags && tags.length > 0) data.tags = tags;

  const body = matter.stringify(`\n${content}\n`, data);

  await writeFile(filePath, body, 'utf-8');
  return filePath;
}
