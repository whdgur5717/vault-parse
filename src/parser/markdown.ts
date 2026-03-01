import { readFile } from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { toString } from 'mdast-util-to-string';
import type { Root, Heading } from 'mdast';

export interface ParsedDocument {
  path: string;
  title: string;
  content: string;
  rawContent: string;
  frontmatter: Record<string, unknown>;
  links: string[];
  tags: string[];
}

const WIKILINK_REGEX = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g;
const INLINE_TAG_REGEX =
  /(?:^|\s)#([a-zA-Z\uAC00-\uD7A3][\w/\-\uAC00-\uD7A3]*)/g;

const processor = unified().use(remarkParse);

export async function parseMarkdown(filePath: string): Promise<ParsedDocument> {
  const raw = await readFile(filePath, 'utf-8');
  const { data: frontmatter, content } = matter(raw);

  const tree = processor.parse(content);
  const plainText = toString(tree);

  const title = resolveTitle(frontmatter, tree, filePath);
  const links = extractWikilinks(content);
  const tags = extractTags(frontmatter, content);

  return {
    path: filePath,
    title,
    content: plainText,
    rawContent: content,
    frontmatter,
    links,
    tags,
  };
}

function resolveTitle(
  frontmatter: Record<string, unknown>,
  tree: Root,
  filePath: string,
): string {
  if (typeof frontmatter.title === 'string') return frontmatter.title;

  const h1 = tree.children.find(
    (node): node is Heading => node.type === 'heading' && node.depth === 1,
  );
  if (h1) return toString(h1);

  return path.basename(filePath, '.md');
}

function extractWikilinks(content: string): string[] {
  const links: string[] = [];
  for (const match of content.matchAll(WIKILINK_REGEX)) {
    links.push(match[1].trim());
  }
  return [...new Set(links)];
}

function extractTags(
  frontmatter: Record<string, unknown>,
  content: string,
): string[] {
  const tags = new Set<string>();

  if (Array.isArray(frontmatter.tags)) {
    for (const tag of frontmatter.tags) tags.add(String(tag));
  } else if (typeof frontmatter.tags === 'string') {
    tags.add(frontmatter.tags);
  }

  const withoutCodeBlocks = content.replace(/```[\s\S]*?```/g, '');

  for (const match of withoutCodeBlocks.matchAll(INLINE_TAG_REGEX)) {
    tags.add(match[1]);
  }

  return [...tags];
}
