import type { TreeFiles } from '@zgeoff/testing/fs';
import type { PullRecord } from '@zgeoff/testing/github';
import { github } from './github-network';

export interface StubPullCommit {
  sha: string;
  files?: TreeFiles;
}

export interface StubPullOptions {
  number: number;
  title?: string;
  body?: string;
  user?: string;
  base?: string;
  baseSHA?: string;
  baseFiles?: TreeFiles;

  // Oldest first. The last is the head.
  commits?: readonly StubPullCommit[];
}

// A pull request of example/app whose base and head are commits at the given shas, on a branch named
// change-<number>.
export function seedStubPull(options: StubPullOptions): PullRecord {
  const { base = 'main', baseSHA = 'a'.repeat(40), baseFiles = {}, commits, ...fields } = options;
  const repo = 'example/app';
  const head = `change-${options.number}`;

  github.repos.seed({ fullName: repo });
  github.commits.seed({ repo, sha: baseSHA, files: baseFiles });
  github.branches.seed({ repo, name: base, sha: baseSHA });

  let parent = baseSHA;

  for (const commit of commits ?? [{ sha: 'b'.repeat(40) }]) {
    github.commits.seed({ repo, ...commit, parents: [parent] });

    parent = commit.sha;
  }

  github.branches.seed({ repo, name: head, sha: parent });

  return github.pulls.seed({ ...fields, repo, base, head });
}
