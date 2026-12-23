import { expect, test } from 'bun:test';
import { github } from './github-network';
import { seedStubPull } from './seed-stub-pull';

test('it seeds a pull request with one empty commit on its base by default', () => {
  const pull = seedStubPull({ number: 5 });

  expect(pull).toMatchObject({
    number: 5,
    base: 'main',
    baseSHA: 'a'.repeat(40),
    headSHA: 'b'.repeat(40),
  });

  const head = github.commits.read({ repo: 'example/app', sha: pull.headSHA });

  expect(head?.parents).toStrictEqual(['a'.repeat(40)]);
});

test('it chains the commits from the base, with the last as the head', () => {
  const pull = seedStubPull({
    number: 5,
    baseFiles: { 'src/a.ts': 'export const a = 0;\n' },
    commits: [
      { sha: 'c'.repeat(40), files: { 'src/a.ts': 'export const a = 1;\n' } },
      { sha: 'd'.repeat(40) },
    ],
  });

  const first = github.commits.read({ repo: 'example/app', sha: 'c'.repeat(40) });
  const head = github.commits.read({ repo: 'example/app', sha: pull.headSHA });

  expect(first?.parents).toStrictEqual(['a'.repeat(40)]);

  expect(head).toMatchObject({
    sha: 'd'.repeat(40),
    parents: ['c'.repeat(40)],
    files: { 'src/a.ts': 'export const a = 1;\n' },
  });
});
