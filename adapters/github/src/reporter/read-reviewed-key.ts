import type { PullRequestRef, ReviewResult } from '@noslop/contract';
import type { GitHubClient } from '../connection/create-github-connection';
import type { NetChangeKey } from '../markers/net-change-key';
import { readNetChangeKey } from '../markers/read-net-change-key';

// The key of the change the review read, or null when the pull request's merge base is no longer the
// one the review started from. The files read comes first, so a base branch that changes between the
// two reads shows in the second.
export async function readReviewedKey(
  client: GitHubClient,
  pr: PullRequestRef,
  result: Pick<ReviewResult, 'base' | 'head'>,
): Promise<NetChangeKey | null> {
  const key = await readNetChangeKey(client, pr, result.head);
  const mergeBase = await readMergeBase(client, pr, result.head);

  return mergeBase === result.base ? key : null;
}

async function readMergeBase(
  client: GitHubClient,
  pr: PullRequestRef,
  head: string,
): Promise<string | null> {
  const pull = await client.request('GET /repos/{owner}/{repo}/pulls/{pull_number}', {
    owner: pr.owner,
    repo: pr.repo,
    pull_number: pr.number,
  });

  try {
    const compare = await client.request('GET /repos/{owner}/{repo}/compare/{basehead}', {
      owner: pr.owner,
      repo: pr.repo,
      basehead: `${pull.data.base.sha}...${head}`,
      per_page: 1,
    });

    return compare.data.merge_base_commit.sha;
  } catch (error) {
    // GitHub answers 404 or 422 when the two commits share no history or one is gone
    if (isMissingCommit(error)) {
      return null;
    }

    throw error;
  }
}

function isMissingCommit(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    (error.status === 404 || error.status === 422)
  );
}
