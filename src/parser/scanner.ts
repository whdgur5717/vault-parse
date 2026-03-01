import fg from 'fast-glob';

const IGNORE_DIRS = ['.obsidian', '.trash', 'node_modules', '.git'];

/**
 * 볼트 폴더를 재귀 탐색해서 .md 파일 경로 목록을 반환한다.
 */
export async function scanVault(vaultPath: string): Promise<string[]> {
  const ignorePatterns = IGNORE_DIRS.map((dir) => `**/${dir}/**`);

  const files = await fg('**/*.md', {
    cwd: vaultPath,
    absolute: true,
    ignore: ignorePatterns,
  });

  return files.sort();
}
