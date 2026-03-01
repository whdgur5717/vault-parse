import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { toString } from 'mdast-util-to-string';


export interface Section {
  heading: string | null;
  text: string;
}

const processor = unified().use(remarkParse);

export function splitBySections(rawContent: string): Section[] {
  const tree = processor.parse(rawContent);
  const sections: Section[] = [];

  let currentHeading: string | null = null;
  let currentNodes: typeof tree.children = [];

  for (const node of tree.children) {
    if (node.type === 'heading') {
      if (currentNodes.length > 0) {
        sections.push({
          heading: currentHeading,
          text: nodesToText(currentNodes),
        });
      }
      currentHeading = toString(node);
      currentNodes = [];
    } else {
      currentNodes.push(node);
    }
  }

  if (currentNodes.length > 0) {
    sections.push({
      heading: currentHeading,
      text: nodesToText(currentNodes),
    });
  }

  return sections;
}

function nodesToText(nodes: ReturnType<typeof processor.parse>['children']): string {
  return nodes.map((n) => toString(n)).join('\n');
}

const SENTENCE_BOUNDARY = /(?<=[.!?。]\s)|(?<=\n)/;

export function splitBySentences(text: string): string[] {
  return text
    .split(SENTENCE_BOUNDARY)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
