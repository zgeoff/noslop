import type { PullRequestRef, ReviewResult } from '@noslop/contract';
import { match } from 'ts-pattern';
import type { GitHubClient } from '../connection/create-github-connection';
import type { SummaryMarker } from '../markers/summary-marker';
import type { OpenState } from './build-reviewed-change';
import { buildReviewedChange } from './build-reviewed-change';
import { readReviewedKey } from './read-reviewed-key';
import type { SummaryChange } from './types';

export interface PriorRun extends OpenState {
  previous: SummaryMarker | null;
}

export function readSummaryChange(
  client: GitHubClient,
  pr: PullRequestRef,
  result: ReviewResult,
  run: PriorRun,
): Promise<SummaryChange> {
  const readOwnChange = async (failedCalls: number): Promise<SummaryChange> => {
    const key = await readReviewedKey(client, pr, result);

    return {
      head: result.head,
      ...(key === null ? {} : { key }),
      failedCalls,
      isBaseMoved: key === null,
    };
  };

  return match(
    buildReviewedChange(result, run.previous, { hasNoOpenFinding: run.hasNoOpenFinding }),
  )
    .with({ kind: 'own' }, (own) => readOwnChange(own.failedCalls))
    .with({ kind: 'idle' }, async (idle) => {
      const change = await readOwnChange(idle.failedCalls);

      return { ...change, isIdle: true };
    })
    .with({ kind: 'kept' }, (kept) =>
      Promise.resolve({
        head: kept.head,
        ...(kept.key === undefined ? {} : { key: kept.key }),
        failedCalls: kept.failedCalls,
        isBaseMoved: false,
      }),
    )
    .exhaustive();
}
