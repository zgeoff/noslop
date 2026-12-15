import type { PullRequestRef, ReporterContext } from '@noslop/contract';
import type { GitHubConnection } from '../connection/create-github-connection';
import { withWriteRetry } from '../connection/with-write-retry';
import type { ReviewThread } from '../pull-request/read-review-threads';
import { readReviewThreads } from '../pull-request/read-review-threads';
import { writeThreadResolution } from '../pull-request/write-thread-resolution';
import type { FindingCommentChange } from './collect-thread-resolutions';
import { collectThreadResolutions } from './collect-thread-resolutions';
import type { PacedWrite } from './types';

export interface FindingThreadUpdate {
  connection: GitHubConnection;
  write: PacedWrite;
  logger: ReporterContext['logger'];
  pr: PullRequestRef;
}

// GitHub refuses to resolve a thread for an App without the Contents write permission, and the
// check stays the gate, so a refusal leaves the thread as it is and the post goes on
export async function updateFindingThreads(
  update: FindingThreadUpdate,
  comments: readonly FindingCommentChange[],
): Promise<void> {
  if (comments.length === 0) {
    return;
  }

  const connection = update.connection;
  let threads: ReviewThread[];

  try {
    threads = await readReviewThreads(connection.client, update.pr);
  } catch (error) {
    update.logger.warn('could not read the review threads, so each stays as it is: {failure}', {
      failure: formatThreadFailure(error),
    });

    return;
  }

  for (const resolution of collectThreadResolutions(comments, threads)) {
    try {
      await update.write(() =>
        withWriteRetry('resolve of a review thread', 'repeatable', connection.sleep, () =>
          writeThreadResolution(connection.client, resolution.threadID, resolution.isResolved),
        ),
      );
    } catch (error) {
      update.logger.warn('the review thread of {id} stays {state}: {failure}', {
        id: resolution.findingID,
        state: resolution.isResolved ? 'open' : 'resolved',
        failure: formatThreadFailure(error),
      });

      // a permission GitHub refused stays refused for the rest of the post
      if (isForbidden(error)) {
        return;
      }
    }
  }
}

function formatThreadFailure(error: unknown): string {
  if (isForbidden(error)) {
    return 'GitHub refused it as FORBIDDEN, because the App needs the Contents write permission to resolve a review thread';
  }

  return error instanceof Error ? error.message : String(error);
}

// GitHub answers a refused GraphQL request with HTTP 200 and the reason's type in `errors`
function isForbidden(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('errors' in error)) {
    return false;
  }

  const errors: unknown = error.errors;

  return (
    Array.isArray(errors) &&
    errors.some(
      (item: unknown) =>
        typeof item === 'object' && item !== null && 'type' in item && item.type === 'FORBIDDEN',
    )
  );
}
