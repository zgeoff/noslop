import { resolve } from 'node:path';
import { toSettledResult } from '@zgeoff/std';

// git reads every worktree entry of a repo when it adds or removes one, and fails on an entry that
// another add has only half written, with "failed to read .git/worktrees/<name>/commondir"
const tails = new Map<string, Promise<unknown>>();

export async function withWorktreeLock<Result>(
  repoDir: string,
  task: () => Promise<Result>,
): Promise<Result> {
  const key = resolve(repoDir);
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

async function runAfter<Result>(
  previous: Promise<unknown>,
  task: () => Promise<Result>,
): Promise<Result> {
  await previous;

  return task();
}
