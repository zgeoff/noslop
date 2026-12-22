import type { Disposition, PullRequestRef } from '@noslop/contract';
import type { GitHubClient } from '../connection/create-github-connection';
import type { FindingThread } from '../pull-request/read-pull-request-state';
import { findReplyDisposition } from './find-reply-disposition';

export async function readThreadDispositions(
  client: GitHubClient,
  pr: PullRequestRef,
  threads: readonly FindingThread[],
): Promise<Disposition[]> {
  const owners = new Map<string, Promise<boolean>>();

  const dispositions: Disposition[] = [];

  for (const thread of threads) {
    for (const reply of thread.replies) {
      const parsed = findReplyDisposition(reply.body, thread.marker.id);

      if (parsed === null) {
        continue;
      }

      const isOwner = owners.get(reply.author) ?? readIsRepoOwner(client, pr, reply.author);

      owners.set(reply.author, isOwner);

      dispositions.push({
        findingID: thread.marker.id,
        kind: parsed.kind,
        value: parsed.value,
        author: reply.author,
        authorIsOwner: await isOwner,
        source: 'github',
        at: reply.at,
      });
    }
  }

  return dispositions.toSorted((left, right) => left.at.localeCompare(right.at));
}

async function readIsRepoOwner(
  client: GitHubClient,
  pr: PullRequestRef,
  login: string,
): Promise<boolean> {
  try {
    const response = await client.request(
      'GET /repos/{owner}/{repo}/collaborators/{username}/permission',
      { owner: pr.owner, repo: pr.repo, username: login },
    );

    return response.data.permission === 'admin';
  } catch (error) {
    // GitHub answers 404 for an account that is not a user, such as some bots
    if (isNotFound(error)) {
      return false;
    }

    throw error;
  }
}

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'status' in error && error.status === 404;
}
