import { expect, test } from 'bun:test';
import { basename } from 'node:path';
import { BUILT_IN_DEFAULTS } from '@noslop/config';
import { buildStubRunner } from '@noslop/runner/test-utils/build-stub-runner';
import { createFixtureRepo } from '@noslop/runner/test-utils/create-fixture-repo';
import { createProcessRunner } from '@noslop/runner/test-utils/create-process-runner';
import { buildFakeIndexFiles } from '../test-utils/build-fake-index-files';
import { loadBaseIndex } from './load-base-index';

function setupTest() {
  const files = buildFakeIndexFiles();

  return { files, cache: { directory: '/cache', files }, runner: createProcessRunner() };
}

test('it gives 2 loads of one base at once the same index and leaves one cache file', async () => {
  const ctx = setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/total.ts': 'export function total(items: number[]): number {\n  return 0;\n}\n',
      },
    },
  ]);

  const options = {
    runner: ctx.runner,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    config: BUILT_IN_DEFAULTS,
    cache: ctx.cache,
  };

  const [first, second] = await Promise.all([loadBaseIndex(options), loadBaseIndex(options)]);

  const files = ctx.files.readPaths().map((path) => basename(path));

  expect(first).toStrictEqual([
    {
      name: 'total',
      location: { path: 'src/total.ts', startLine: 1, endLine: 3 },
      fingerprint: [],
    },
  ]);

  expect(second).toStrictEqual(first);
  expect(files).toSatisfyAll((file: string) => /^base-index-[0-9a-f]{24}\.json$/u.test(file));
  expect(files).toHaveLength(1);
});

test('it reads the index from the cache and runs no git when the cache holds it', async () => {
  const ctx = setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/total.ts': 'export function total(items: number[]): number {\n  return 0;\n}\n',
      },
    },
  ]);

  const options = {
    runner: ctx.runner,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    config: BUILT_IN_DEFAULTS,
    cache: ctx.cache,
  };

  const first = await loadBaseIndex(options);
  const second = await loadBaseIndex({ ...options, runner: buildStubRunner([]).runner });

  expect(second).toStrictEqual(first);
});

test('it writes no cache file when it has no cache', async () => {
  const ctx = setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/a.ts': 'export const a = 1;\n' } },
  ]);

  await loadBaseIndex({
    runner: ctx.runner,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    config: BUILT_IN_DEFAULTS,
    cache: null,
  });

  expect(ctx.files.readPaths()).toStrictEqual([]);
});
