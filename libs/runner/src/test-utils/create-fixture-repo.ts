import { mkdir, rename } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import type { TestCommit, TestRepo } from '@zgeoff/testing/git';
import { createGitRepo, readGitEnv } from '@zgeoff/testing/git';

export interface FixtureRepo extends TestRepo {
  // What the repo was built from, in the order of its commits.
  readonly history: readonly TestCommit[];
}

// A git repo in a temp folder that the kit removes after the test. Git runs with the kit's own
// config and a home folder of its own, so no hook or user setting reaches it.
export async function createFixtureRepo(commits: readonly TestCommit[]): Promise<FixtureRepo> {
  const home = createTempDir('git-home');

  const repo = await createGitRepo(readGitEnv(home.path), commits);

  return { ...repo, history: commits };
}

// The same repo at a path the test picks, for a test whose files reach the repo's neighbours, such as
// a symlink that leaves the repo. The test's own folder removes it.
export async function createFixtureRepoAt(
  path: string,
  commits: readonly TestCommit[],
): Promise<FixtureRepo> {
  const repo = await createFixtureRepo(commits);

  await mkdir(dirname(path), { recursive: true });
  await rename(repo.path, path);

  return { ...repo, path };
}
