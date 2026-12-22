import { randomUUID } from 'node:crypto';
import type { Runner } from '@noslop/runner';

export async function readFilesAtCommit(
  runner: Runner,
  repoDir: string,
  commit: string,
  paths: readonly string[],
): Promise<Map<string, string>> {
  const tree = { runner, repoDir, commit };

  const blobPaths = await readBlobPaths(tree, paths);

  const files = new Map<string, string>();

  if (blobPaths.length === 0) {
    return files;
  }

  const marker = `NOSLOP-${randomUUID()}`;

  const output = await runCatFile(tree, `--batch=${marker}`, blobPaths);

  let cursor = 0;

  for (const path of blobPaths) {
    const start = output.indexOf('\0', cursor) + 1;
    const next = output.indexOf(`\0${marker}\0`, start);
    const end = next === -1 ? output.length - 1 : next;

    files.set(path, output.slice(start, end));

    cursor = end + 1;
  }

  return files;
}

interface CommitTree {
  runner: Runner;
  repoDir: string;
  commit: string;
}

// a submodule or a missing path answers a content read with a line that a file's own text could
// also hold, so only the paths that name a file reach that read
async function readBlobPaths(tree: CommitTree, paths: readonly string[]): Promise<string[]> {
  if (paths.length === 0) {
    return [];
  }

  const output = await runCatFile(tree, '--batch-check=%(objecttype)', paths);

  const types = output.split('\0');

  return paths.filter((_, index) => types[index] === 'blob');
}

async function runCatFile(
  tree: CommitTree,
  mode: string,
  paths: readonly string[],
): Promise<string> {
  const result = await tree.runner.run(['git', 'cat-file', mode, '-Z'], {
    cwd: tree.repoDir,
    stdin: paths.map((path) => `${tree.commit}:${path}\0`).join(''),
  });

  if (result.exitCode !== 0) {
    throw new Error(`git cat-file failed: ${result.stderr.trim()}`);
  }

  return result.stdout;
}
