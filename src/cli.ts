import { Command } from 'commander';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { scanVault } from './parser/scanner.ts';
import { parseMarkdown } from './parser/markdown.ts';
import { chunkDocuments } from './chunker/index.ts';
import { embedChunks } from './embedder/index.ts';
import { VectorStore } from './store/index.ts';
import { search } from './search/index.ts';
import type { SearchMethod } from './search/index.ts';
import { writeNote } from './writer/index.ts';

const CONFIG_DIR = path.join(process.env.HOME ?? '.', '.vault-search');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');

interface Config {
  vaultPath: string;
  model: string;
}

async function loadConfig(): Promise<Config | null> {
  try {
    const data = await readFile(CONFIG_FILE, 'utf-8');
    return JSON.parse(data) as Config;
  } catch {
    return null;
  }
}

async function saveConfig(config: Config): Promise<void> {
  await mkdir(CONFIG_DIR, { recursive: true });
  await writeFile(CONFIG_FILE, JSON.stringify(config, null, 2));
}

const program = new Command();

program
  .name('vault')
  .description('Obsidian vault semantic search')
  .version('1.0.0');

// ── vault init ──────────────────────────────────────────────

program
  .command('init')
  .description('Initialize vault search configuration')
  .requiredOption('--path <vaultPath>', 'Path to Obsidian vault')
  .option('--model <model>', 'Embedding model', 'Xenova/multilingual-e5-small')
  .action(async (options: { path: string; model: string }) => {
    const config: Config = {
      vaultPath: path.resolve(options.path),
      model: options.model,
    };
    await saveConfig(config);
    console.log(`Initialized vault search for: ${config.vaultPath}`);
    console.log(`Model: ${config.model}`);
    console.log('Run `vault index` to build the search index.');
  });

// ── vault index ─────────────────────────────────────────────

program
  .command('index')
  .description('Build or update search index (incremental)')
  .option('--full', 'Force full re-index')
  .action(async (options: { full?: boolean }) => {
    const config = await loadConfig();
    if (!config) {
      console.error(
        'No vault configured. Run `vault init --path <vaultPath>` first.',
      );
      process.exit(1);
    }

    const store = new VectorStore();
    const isFullRebuild = options.full || !(await store.load());

    if (isFullRebuild) {
      console.log('Building full index...');
    }

    // Scan vault
    console.log(`Scanning vault: ${config.vaultPath}`);
    const filePaths = await scanVault(config.vaultPath);
    console.log(`Found ${String(filePaths.length)} markdown files`);

    // Determine which files need processing
    const toProcess: string[] = [];

    if (isFullRebuild) {
      toProcess.push(...filePaths);
    } else {
      for (const fp of filePaths) {
        const fileStat = await stat(fp);
        const storedMtime = store.getMtime(fp);
        if (storedMtime === undefined || fileStat.mtimeMs !== storedMtime) {
          toProcess.push(fp);
        }
      }

      // Remove chunks for deleted files
      const fileSet = new Set(filePaths);
      for (const stored of store.allPaths()) {
        if (!fileSet.has(stored)) {
          store.removeByPath(stored);
        }
      }
    }

    if (toProcess.length === 0) {
      console.log('Index is up to date.');
      return;
    }

    console.log(`Processing ${String(toProcess.length)} files...`);

    // Remove old chunks for changed files (incremental update)
    if (!isFullRebuild) {
      for (const fp of toProcess) {
        store.removeByPath(fp);
      }
    }

    // Parse & chunk
    const docs = await Promise.all(toProcess.map(parseMarkdown));
    const chunks = chunkDocuments(docs);
    console.log(`Created ${String(chunks.length)} chunks`);

    // Embed
    console.log(`Generating embeddings with ${config.model}...`);
    console.log('  (First run downloads the model — this may take a moment)');
    const vectors = await embedChunks(
      chunks,
      config.model,
      (done, total) => {
        process.stdout.write(
          `\r  Embedding: ${String(done)}/${String(total)}`,
        );
      },
    );
    console.log();

    store.setModel(config.model, vectors[0]?.length ?? 0);
    store.addChunks(chunks, vectors);

    // Save file mtimes
    for (const fp of toProcess) {
      const fileStat = await stat(fp);
      store.setMtime(fp, fileStat.mtimeMs);
    }

    await store.save();
    console.log('Index saved.');

    const stats = store.stats;
    console.log(`  Documents: ${String(stats.documents)}`);
    console.log(`  Chunks: ${String(stats.chunks)}`);
    console.log(`  Dimensions: ${String(stats.dimension)}`);
  });

// ── vault search ────────────────────────────────────────────

program
  .command('search <query>')
  .description('Search the vault')
  .option('--method <method>', 'Search method: dense | bm25 | hybrid', 'hybrid')
  .option('--top <n>', 'Number of results', '5')
  .action(async (query: string, options: { method: string; top: string }) => {
    const config = await loadConfig();
    if (!config) {
      console.error('Run `vault init` first.');
      process.exit(1);
    }

    const store = new VectorStore();
    const loaded = await store.load();
    if (!loaded) {
      console.error('No index found. Run `vault index` first.');
      process.exit(1);
    }

    const method = options.method as SearchMethod;
    const topK = parseInt(options.top, 10);

    const results = await search(store, query, {
      method,
      topK,
      model: config.model,
    });

    console.log(`\nResults for "${query}" (${method}):\n`);
    for (const [i, result] of results.entries()) {
      const relPath = path.relative(config.vaultPath, result.chunk.path);
      console.log(`${String(i + 1)}. [${result.score.toFixed(4)}] ${relPath}`);
      if (result.chunk.heading) {
        console.log(`   Section: ${result.chunk.heading}`);
      }
      const preview = result.chunk.text.slice(0, 150);
      console.log(
        `   ${preview}${result.chunk.text.length > 150 ? '...' : ''}`,
      );
      console.log();
    }
  });

// ── vault stats ─────────────────────────────────────────────

program
  .command('stats')
  .description('Show vault index statistics')
  .action(async () => {
    const store = new VectorStore();
    const loaded = await store.load();
    if (!loaded) {
      console.error('No index found. Run `vault index` first.');
      process.exit(1);
    }

    const stats = store.stats;
    console.log('Vault Search Statistics:');
    console.log(`  Model:      ${stats.model}`);
    console.log(`  Documents:  ${String(stats.documents)}`);
    console.log(`  Chunks:     ${String(stats.chunks)}`);
    console.log(`  Dimensions: ${String(stats.dimension)}`);
  });

// ── vault write ─────────────────────────────────────────────

program
  .command('write')
  .description('Write a new markdown note to the vault')
  .requiredOption('--title <title>', 'Note title (used as filename)')
  .option('--content <text>', 'Note body text')
  .option('--folder <folder>', 'Folder inside vault (default: root)')
  .option('--tags <tags>', 'Comma-separated tags')
  .option('--no-index', 'Skip indexing after write')
  .action(
    async (options: {
      title: string;
      content?: string;
      folder?: string;
      tags?: string;
      index: boolean;
    }) => {
      const config = await loadConfig();
      if (!config) {
        console.error(
          'No vault configured. Run `vault init --path <vaultPath>` first.',
        );
        process.exit(1);
      }

      let content = options.content ?? '';
      if (!content && !process.stdin.isTTY) {
        const chunks: Buffer[] = [];
        for await (const chunk of process.stdin) {
          chunks.push(chunk as Buffer);
        }
        content = Buffer.concat(chunks).toString('utf-8').trimEnd();
      }

      const tags = options.tags
        ? options.tags.split(',').map((t) => t.trim())
        : undefined;

      const filePath = await writeNote({
        vaultPath: config.vaultPath,
        title: options.title,
        content,
        folder: options.folder,
        tags,
      });

      const relPath = path.relative(config.vaultPath, filePath);
      console.log(`Written: ${relPath}`);

      if (options.index) {
        const store = new VectorStore();
        await store.load();

        store.removeByPath(filePath);

        const doc = await parseMarkdown(filePath);
        const chunks = chunkDocuments([doc]);

        if (chunks.length > 0) {
          const vectors = await embedChunks(chunks, config.model);
          store.addChunks(chunks, vectors);
        }

        const fileStat = await stat(filePath);
        store.setMtime(filePath, fileStat.mtimeMs);
        store.setModel(config.model, store.stats.dimension);
        await store.save();
        console.log(`Indexed: ${String(chunks.length)} chunk(s)`);
      }
    },
  );

program.parse();
