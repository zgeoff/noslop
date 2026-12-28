import { resolve } from 'node:path';
import type { Runner } from '@noslop/runner';
import { toSettledResult } from '@zgeoff/std';

export interface WorktreeLockOptions {
  runner: Runner;
  repoDir: string;
}

// git reads every worktree entry of a repo when it adds or removes one, and fails on an entry that
// another add has only half written, with "failed to read .git/worktrees/<name>/commondir"
const tails = new Map<string, Promise<unknown>>();

export async function withWorktreeLock<Result>(
  options: WorktreeLockOptions,
  task: () => Promise<Result>,
): Promise<Result> {
  const key = await readCommonDir(options);

  const previous = tails.get(key) ?? Promise.resolve();
  const result = runAfter(previous, task);
  const tail = toSettledResult(result);

  tails.set(key, tail);

  await tail;

  if (tails.get(key) === tail) {
    tails.delete(key);
  }

  return result;
}

// each folder and each linked worktree of one repo shares the common dir, where git keeps the
// worktree entries; a folder git can't read keeps its own key, and the task's git command reports why
async function readCommonDir(options: WorktreeLockOptions): Promise<string> {
  const result = await options.runner.run(
    ['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'],
    { cwd: options.repoDir },
  );

  return result.exitCode === 0 ? result.stdout.trim() : resolve(options.repoDir);
}

async function runAfter<Result>(
  previous: Promise<unknown>,
  task: () => Promise<Result>,
): Promise<Result> {
  await previous;

  return task();
}
