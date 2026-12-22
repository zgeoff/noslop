import { github } from '@noslop/github/test-utils/github-network';
import type { FixtureRepo } from '@noslop/runner/test-utils/create-fixture-repo';
import type { PullRecord } from '@zgeoff/testing/github';

export interface FixturePullOptions {
  number: number;
  title?: string;
  body?: string;
  user?: string;
  base?: string;
  baseSHA: string;

  // The tip of the base branch, when it moved past the base commit of the pull request.
  baseTip?: string;
  headSHA: string;
}

// A pull request of example/app, whose commits are those of the fixture repo, on a branch named
// change-<number>.
export function seedFixturePull(fixture: FixtureRepo, options: FixturePullOptions): PullRecord {
  const { base = 'main', baseTip = options.baseSHA, headSHA, ...fields } = options;
  const repo = 'example/app';
  const head = `change-${options.number}`;

  github.repos.seed({ fullName: repo });

  for (const [index, commit] of fixture.history.entries()) {
    const parents =
      index === 0 ? [] : [commit.parent ?? index - 1, ...[commit.merged ?? []].flat()];

    github.commits.seed({
      repo,
      sha: fixture.commits[index] ?? '',
      parents: parents.map((parent) => fixture.commits[parent] ?? ''),
      files: commit.files,
      message: commit.message,
    });
  }

  github.branches.seed({ repo, name: base, sha: baseTip });
  github.branches.seed({ repo, name: head, sha: headSHA });

  return github.pulls.seed({ ...fields, repo, base, head });
}
