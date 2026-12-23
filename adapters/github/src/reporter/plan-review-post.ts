import type { Finding, ReviewResult } from '@noslop/contract';
import type { SummaryMarker } from '../markers/summary-marker';
import type { UnpostedInput } from './collect-unposted-findings';
import { collectUnpostedFindings } from './collect-unposted-findings';
import { isUnjudgingRun } from './is-unjudging-run';

export interface PostPrior extends UnpostedInput {
  summary: SummaryMarker | null;
  currentHead: string;
}

export interface PostPlan {
  writesSummary: boolean;
  reviewIDs: string[];
  inline: Finding[];
  carried: Finding[];
}

export function planReviewPost(prior: PostPrior, result: ReviewResult): PostPlan {
  const listedReviewIDs = prior.summary?.reviewIDs ?? [];
  const isRepost = listedReviewIDs.includes(result.reviewID);
  const isLatest = listedReviewIDs.at(-1) === result.reviewID;

  if ((isRepost && !isLatest) || (!isRepost && isSuperseded(prior, result))) {
    return { writesSummary: false, reviewIDs: listedReviewIDs, inline: [], carried: [] };
  }

  return {
    writesSummary: true,
    reviewIDs: isRepost ? listedReviewIDs : [...listedReviewIDs, result.reviewID],
    inline: result.findings.filter((finding) => !prior.posted.has(finding.id)),
    carried: collectUnpostedFindings(prior, result),
  };
}

// After a force-push back to an earlier commit, a review that started first can be the one that read
// the current head, so the head decides before the start time does.
function isSuperseded(prior: PostPrior, result: ReviewResult): boolean {
  const isCurrent = result.head === prior.currentHead;

  // a lens review posts its findings over an idle summary, and a stale idle run has none to post
  const isSummaryCurrent =
    prior.summary?.head === prior.currentHead && (!isIdle(prior.summary) || isUnjudgingRun(result));

  return isCurrent === isSummaryCurrent ? isEarlier(result, prior.summary) : isSummaryCurrent;
}

// a run that found nothing to judge read no commit, so its head outranks no review
function isIdle(summary: SummaryMarker): boolean {
  return summary.startedAt === undefined && summary.checked?.length === 0;
}

function isEarlier(result: ReviewResult, summary: SummaryMarker | null): boolean {
  if (summary?.startedAt === undefined) {
    return false;
  }

  return Date.parse(result.startedAt) < Date.parse(summary.startedAt);
}
