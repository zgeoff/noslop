import type { PullRequestRef, ReviewResult } from '@noslop/contract';
import { match } from 'ts-pattern';
import type { GitHubClient } from '../connection/create-github-connection';
import type { NetChangeKey } from '../markers/net-change-key';
import type { SummaryMarker } from '../markers/summary-marker';
import { buildReviewedChange } from './build-reviewed-change';
import { readReviewedKey } from './read-reviewed-key';

export interface SummaryChange {
  head: string;
  key?: NetChangeKey;
  failedCalls: number;
  isBaseMoved: boolean;
}

export function readSummaryChange(
  client: GitHubClient,
  pr: PullRequestRef,
  result: ReviewResult,
  previous: SummaryMarker | null,
): Promise<SummaryChange> {
  return match(buildReviewedChange(result, previous))
    .with({ kind: 'own' }, async (own) => {
      const key = await readReviewedKey(client, pr, result);

      return {
        head: result.head,
        ...(key === null ? {} : { key }),
        failedCalls: own.failedCalls,
        isBaseMoved: key === null,
      };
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
