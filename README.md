# vault-parse

Obsidian 볼트를 파싱, 청킹, 임베딩, 하이브리드 검색할 수 있는 CLI 도구.

- Markdown 파서 — frontmatter, wikilink, 태그 추출
- 토큰 기반 청킹 — 섹션 분할 + greedy packing
- 로컬 임베딩 — `@xenova/transformers` (GPU 불필요)
- 하이브리드 검색 — Dense (cosine similarity) + BM25 + Reciprocal Rank Fusion
- 노트 작성 — 볼트에 마크다운 노트 생성

## 설치 및 빌드

```bash
pnpm install
pnpm exec tsdown
```

## CLI 사용법

```bash
# 빌드 후
node dist/index.js <command>

# 개발 중
npx tsx src/index.ts <command>
```

### init

볼트 경로와 임베딩 모델을 설정한다. 설정은 `~/.vault-search/config.json`에 저장된다.

```bash
npx tsx src/index.ts init --path /path/to/obsidian/vault
npx tsx src/index.ts init --path ./my-vault --model Xenova/multilingual-e5-small
```

| 옵션 | 설명 | 기본값 |
|------|------|--------|
| `--path <vaultPath>` | Obsidian 볼트 경로 (필수) | — |
| `--model <model>` | 임베딩 모델 | `Xenova/multilingual-e5-small` |

### index

볼트의 모든 마크다운 파일을 파싱 → 청킹 → 임베딩하여 인덱스(`~/.vault-search/index.json`)를 생성한다.
변경된 파일만 처리하는 증분 인덱싱이 기본이다.

```bash
npx tsx src/index.ts index          # 증분 인덱싱
npx tsx src/index.ts index --full   # 전체 재인덱싱
```

| 옵션 | 설명 |
|------|------|
| `--full` | 전체 재인덱싱 |

### search

인덱스를 기반으로 볼트를 검색한다.

```bash
npx tsx src/index.ts search "검색어"
npx tsx src/index.ts search "query" --method dense
npx tsx src/index.ts search "query" --top 10
```

| 옵션 | 설명 | 기본값 |
|------|------|--------|
| `--method <method>` | `dense` / `bm25` / `hybrid` | `hybrid` |
| `--top <n>` | 결과 수 | `5` |

### stats

인덱스 통계를 출력한다.

```bash
npx tsx src/index.ts stats
```

### write

볼트에 새 마크다운 노트를 작성한다. 작성 후 자동으로 인덱싱한다.
`--content`를 생략하면 stdin에서 읽는다.

```bash
npx tsx src/index.ts write --title "새 노트" --content "내용"
npx tsx src/index.ts write --title "메모" --folder "daily" --tags "dev,idea"
npx tsx src/index.ts write --title "stdin" --no-index < input.txt
echo "파이프 입력" | npx tsx src/index.ts write --title "파이프 노트"
```

| 옵션 | 설명 | 기본값 |
|------|------|--------|
| `--title <title>` | 노트 제목 / 파일명 (필수) | — |
| `--content <text>` | 노트 본문 | stdin |
| `--folder <folder>` | 볼트 내 폴더 | 루트 |
| `--tags <tags>` | 쉼표 구분 태그 | — |
| `--no-index` | 인덱싱 건너뛰기 | — |

## 라이브러리 API

### Parser (`src/parser`)

| 함수 | 시그니처 | 설명 |
|------|----------|------|
| `scanVault` | `(vaultPath: string) => Promise<string[]>` | 볼트 내 `.md` 파일 경로 목록 반환 |
| `parseMarkdown` | `(filePath: string) => Promise<ParsedDocument>` | 단일 마크다운 파일 파싱 |
| `parseVault` | `(vaultPath: string) => Promise<ParsedDocument[]>` | 볼트 전체 스캔 + 파싱 |

### Chunker (`src/chunker`)

| 함수 | 시그니처 | 설명 |
|------|----------|------|
| `chunkDocument` | `(doc: ParsedDocument, options?: ChunkOptions) => Chunk[]` | 문서를 청크로 분할 |
| `chunkDocuments` | `(docs: ParsedDocument[], options?: ChunkOptions) => Chunk[]` | 여러 문서를 한번에 분할 |
| `countTokens` | `(text: string) => number` | 토큰 수 계산 |

`ChunkOptions`: `maxTokens` (기본 512), `minTokens` (기본 20)

### Embedder (`src/embedder`)

| 함수 | 시그니처 | 설명 |
|------|----------|------|
| `embedText` | `(text: string, model?: string, kind?: 'query' \| 'passage') => Promise<number[]>` | 단일 텍스트 임베딩 |
| `embedChunks` | `(chunks: Chunk[], model?: string, onProgress?: (done, total) => void) => Promise<number[][]>` | 청크 배치 임베딩 |

기본 모델: `Xenova/multilingual-e5-small`. `multilingual-e5` 계열은 자동으로 `query:` / `passage:` 접두어를 추가한다.

### VectorStore (`src/store`)

| 메서드 | 설명 |
|--------|------|
| `load()` | `~/.vault-search/index.json`에서 인덱스 로드 |
| `save()` | 인덱스 저장 |
| `addChunks(chunks, vectors)` | 청크 + 벡터 추가 |
| `removeByPath(filePath)` | 특정 파일의 청크 제거 |
| `search(queryVector, topK)` | cosine similarity 검색 |
| `stats` | `{ documents, chunks, model, dimension }` |

### Search (`src/search`)

| 함수 | 시그니처 | 설명 |
|------|----------|------|
| `search` | `(store: VectorStore, query: string, options?: SearchOptions) => Promise<SearchResult[]>` | 하이브리드 검색 |

`SearchOptions`: `method` (`dense` / `bm25` / `hybrid`), `topK`, `model`

### Writer (`src/writer`)

| 함수 | 시그니처 | 설명 |
|------|----------|------|
| `writeNote` | `(options: WriteNoteOptions) => Promise<string>` | 마크다운 노트 생성, 파일 경로 반환 |

`WriteNoteOptions`: `vaultPath`, `title`, `content`, `folder?`, `tags?`
frontmatter에 `date`, `tags` 자동 추가. 동일 파일명 존재 시 자동 넘버링.

## 주요 타입

```typescript
interface ParsedDocument {
  path: string;
  title: string;
  content: string;          // 평문 텍스트
  rawContent: string;       // 원본 마크다운 (frontmatter 제외)
  frontmatter: Record<string, unknown>;
  links: string[];           // [[wikilink]] 목록
  tags: string[];
}

interface Chunk {
  id: string;                // "filepath#index"
  path: string;
  chunkIndex: number;
  text: string;
  heading: string | null;
  tokens: number;
}

interface SearchResult {
  chunk: StoredChunk;        // Chunk + vector
  score: number;
}

type SearchMethod = 'dense' | 'bm25' | 'hybrid';
```

## 기술 스택

| 역할 | 패키지 |
|------|--------|
| 마크다운 파싱 | `unified`, `remark-parse`, `mdast-util-to-string` |
| frontmatter | `gray-matter` |
| 토크나이저 | `gpt-tokenizer` |
| 임베딩 | `@xenova/transformers` |
| 파일 스캔 | `fast-glob` |
| CLI | `commander` |
| 번들링 | `tsdown` |

## License

ISC
