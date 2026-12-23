import { expect, test } from 'bun:test';
import { createFixtureRepo } from '@noslop/runner/test-utils/create-fixture-repo';
import { createTestRunner } from '@noslop/runner/test-utils/create-test-runner';
import { readGitText } from './read-git-text';

test('it reads the trimmed output of a git command in the repo', async () => {
  const repo = await createFixtureRepo([{ message: 'base', files: { 'a.txt': 'one\n' } }]);

  const text = await readGitText({ runner: createTestRunner(), repoDir: repo.path }, [
    'show',
    'HEAD:a.txt',
  ]);

  expect(text).toBe('one');
});

test('it throws with the git command that failed', async () => {
  const repo = await createFixtureRepo([{ message: 'base', files: { 'a.txt': 'one\n' } }]);

  const read = readGitText({ runner: createTestRunner(), repoDir: repo.path }, ['show', 'HEAD:b']);

  await expect(read).rejects.toThrow('git show HEAD:b failed');
});
