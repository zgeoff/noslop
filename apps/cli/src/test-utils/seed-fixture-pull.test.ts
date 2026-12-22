import { expect, test } from 'bun:test';
import { github } from '@noslop/github/test-utils/github-network';
import { createFixtureRepo } from '@noslop/runner/test-utils/create-fixture-repo';
import { seedFixturePull } from './seed-fixture-pull';

test('it gives GitHub the commits of the fixture repo with their parents and files', async () => {
  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/a.ts': 'export const a = 1;\n' } },
    { message: 'Add b', files: { 'src/b.ts': 'export const b = 1;\n' } },
    { message: 'Add c', parent: 0, files: { 'src/c.ts': 'export const c = 1;\n' } },
    { message: 'Merge main', parent: 1, merged: 2, files: { 'src/c.ts': 'export const c = 1;\n' } },
  ]);

  const pull = seedFixturePull(repo, {
    number: 9,
    baseSHA: repo.commits[0] ?? '',
    baseTip: repo.commits[2] ?? '',
    headSHA: repo.commits[3] ?? '',
  });

  const main = github.branches.read({ repo: 'example/app', name: 'main' });
  const head = github.commits.read({ repo: 'example/app', sha: pull.headSHA });

  expect([pull.baseSHA, main?.sha]).toStrictEqual([repo.commits[0] ?? '', repo.commits[2] ?? '']);

  expect(head).toMatchObject({
    sha: repo.commits[3] ?? '',
    parents: [repo.commits[1] ?? '', repo.commits[2] ?? ''],
    files: {
      'src/a.ts': 'export const a = 1;\n',
      'src/b.ts': 'export const b = 1;\n',
      'src/c.ts': 'export const c = 1;\n',
    },
  });
});
