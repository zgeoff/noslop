import { expect, test } from 'bun:test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createFixtureRepo } from '@noslop/runner/test-utils/create-fixture-repo';
import { createTestRunner } from '@noslop/runner/test-utils/create-test-runner';
import { createTempDir } from '@zgeoff/testing/fs';
import { readWorktreeLockKey } from './read-worktree-lock-key';

function setupTest() {
  return { runner: createTestRunner() };
}

test('it reads the same key for a repo, a folder in it and a linked worktree of it', async () => {
  const ctx = setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'a.ts': 'export const a = 1;\n' } },
  ]);

  const subfolder = join(repo.path, 'src');
  const linked = join(createTempDir('linked').path, 'worktree');

  await mkdir(subfolder);

  await ctx.runner.run(['git', 'worktree', 'add', '--detach', linked], { cwd: repo.path });

  const keys = await Promise.all([
    readWorktreeLockKey(ctx.runner, repo.path),
    readWorktreeLockKey(ctx.runner, subfolder),
    readWorktreeLockKey(ctx.runner, linked),
  ]);

  expect(keys).toStrictEqual([
    join(repo.path, '.git'),
    join(repo.path, '.git'),
    join(repo.path, '.git'),
  ]);
});

test('it reads another key for another repo', async () => {
  const ctx = setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'a.ts': 'export const a = 1;\n' } },
  ]);

  const otherRepo = await createFixtureRepo([
    { message: 'base', files: { 'a.ts': 'export const a = 1;\n' } },
  ]);

  const keys = await Promise.all([
    readWorktreeLockKey(ctx.runner, repo.path),
    readWorktreeLockKey(ctx.runner, otherRepo.path),
  ]);

  expect(keys).toStrictEqual([join(repo.path, '.git'), join(otherRepo.path, '.git')]);
});

test('it reads the folder itself as the key of a folder outside any repo', async () => {
  const ctx = setupTest();
  const folder = createTempDir('no-repo').path;

  const key = await readWorktreeLockKey(ctx.runner, folder);

  expect(key).toBe(folder);
});

test('it reads the folder itself as the key of a folder that does not exist', async () => {
  const ctx = setupTest();
  const folder = join(createTempDir('gone').path, 'missing');

  const key = await readWorktreeLockKey(ctx.runner, folder);

  expect(key).toBe(folder);
});
