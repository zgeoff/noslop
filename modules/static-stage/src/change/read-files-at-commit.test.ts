import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFixtureRepo } from '@noslop/runner/test-utils/create-fixture-repo';
import { createTestRunner } from '@noslop/runner/test-utils/create-test-runner';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { readFilesAtCommit } from './read-files-at-commit';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), `${readRunFolderPrefix('')}noslop-cat-file-`));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return { directory, runner: createTestRunner() };
}

test('it reads each file at the commit and leaves out a path the commit lacks', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: { 'src/a.ts': 'export const a = 1;\n\n', 'src/é b.ts': 'export const b = "é";\n' },
    },
  ]);

  const files = await readFilesAtCommit(ctx.runner, repo.path, repo.commits[0] ?? '', [
    'src/a.ts',
    'src/é b.ts',
    'src/missing.ts',
  ]);

  expect([...files]).toStrictEqual([
    ['src/a.ts', 'export const a = 1;\n\n'],
    ['src/é b.ts', 'export const b = "é";\n'],
  ]);
});

test('it gives each file its own text and no text for a submodule before, between or after them', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: { 'src/b.ts': 'export const b = 1;\n', 'src/d.ts': 'export const d = 1;\n' },
    },
  ]);

  const entries = ['a', 'c', 'e'].flatMap((name) => [
    '--cacheinfo',
    `160000,${'2'.repeat(40)},src/${name}`,
  ]);

  await ctx.runner.run(['git', 'update-index', '--add', ...entries], { cwd: repo.path });

  const tree = await ctx.runner.run(['git', 'write-tree'], { cwd: repo.path });

  const files = await readFilesAtCommit(ctx.runner, repo.path, tree.stdout.trim(), [
    'src/a',
    'src/b.ts',
    'src/c',
    'src/d.ts',
    'src/e',
  ]);

  expect([...files]).toStrictEqual([
    ['src/b.ts', 'export const b = 1;\n'],
    ['src/d.ts', 'export const d = 1;\n'],
  ]);
});

test('it reads an empty file and a file that holds the line git writes for a submodule', async () => {
  const ctx = await setupTest();

  const text = `a\0${'2'.repeat(40)} submodule\0b\n`;

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'a.txt': '', 'b.txt': text, 'c.txt': 'c\n' } },
  ]);

  const files = await readFilesAtCommit(ctx.runner, repo.path, repo.commits[0] ?? '', [
    'a.txt',
    'b.txt',
    'c.txt',
  ]);

  expect([...files]).toStrictEqual([
    ['a.txt', ''],
    ['b.txt', text],
    ['c.txt', 'c\n'],
  ]);
});
