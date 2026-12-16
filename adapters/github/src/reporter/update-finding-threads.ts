import type { PullRequestRef, ReporterContext } from '@noslop/contract';
import type { GitHubConnection } from '../connection/create-github-connection';
import { withWriteRetry } from '../connection/with-write-retry';
import type { ReviewThread } from '../pull-request/read-review-threads';
import { readReviewThreads } from '../pull-request/read-review-threads';
import { writeThreadResolution } from '../pull-request/write-thread-resolution';
import type { FindingCommentChange, ThreadResolution } from './collect-thread-resolutions';
import { collectThreadResolutions } from './collect-thread-resolutions';
import type { PacedWrite } from './types';

export interface FindingThreadUpdate {
  connection: GitHubConnection;
  write: PacedWrite;
  logger: ReporterContext['logger'];
  pr: PullRequestRef;
}

// GitHub refuses a resolve to an App without Contents write, and the check stays the gate, so a
// failure leaves the thread as it is; a failed reopen of a restored comment holds its restore until
// the next review, unless GitHub refused the permission
export async function updateFindingThreads(
  update: FindingThreadUpdate,
  comments: readonly FindingCommentChange[],
): Promise<Set<number>> {
  const held = new Set<number>();

  if (comments.length === 0) {
    return held;
  }

  const connection = update.connection;
  let threads: ReviewThread[];

  try {
    threads = await readReviewThreads(connection.client, update.pr);
  } catch (error) {
    update.logger.warn('could not read the review threads, so each stays as it is: {failure}', {
      failure: formatThreadFailure(error),
    });

    return isForbidden(error)
      ? held
      : new Set(comments.flatMap((comment) => (comment.isRestored ? [comment.commentID] : [])));
  }

  // GitHub refuses each later call of a mutation it refused once, so the rest skip the call
  const refusals = new Map<boolean, unknown>();

  for (const resolution of collectThreadResolutions(comments, threads)) {
    const refusal = refusals.get(resolution.isResolved);
    const failure = refusal === undefined ? await writeResolution(update, resolution) : refusal;

    if (failure === null) {
      continue;
    }

    update.logger.warn('the review thread of {id} stays {state}: {failure}', {
      id: resolution.findingID,
      state: resolution.isResolved ? 'open' : 'resolved',
      failure: formatThreadFailure(failure),
    });

    if (isForbidden(failure)) {
      refusals.set(resolution.isResolved, failure);
    } else if (!resolution.isResolved) {
      held.add(resolution.commentID);
    }
  }

  return held;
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

// a failed write comes back as its error, so the caller decides what each failure leaves undone
async function writeResolution(
  update: FindingThreadUpdate,
  resolution: ThreadResolution,
): Promise<unknown> {
  const connection = update.connection;

  try {
    await update.write(() =>
      withWriteRetry('resolve of a review thread', 'repeatable', connection.sleep, () =>
        writeThreadResolution(connection.client, resolution.threadID, resolution.isResolved),
      ),
    );

    return null;
  } catch (error) {
    return error;
  }
}
