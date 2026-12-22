import type { Finding, ReviewResult } from '@noslop/contract';
import type { SummaryMarker } from '../markers/summary-marker';
import type { UnpostedInput } from './collect-unposted-findings';
import { collectUnpostedFindings } from './collect-unposted-findings';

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

// The summary names another head than the current one after a force-push back to an earlier commit, and
// after a fixes-only run that judged nothing. A review of the current head then replaces it.
function isSuperseded(prior: PostPrior, result: ReviewResult): boolean {
  const isBackAtHead =
    result.head === prior.currentHead &&
    prior.summary !== null &&
    prior.summary.head !== prior.currentHead;

  return !isBackAtHead && isEarlier(result, prior.summary);
}

function isEarlier(result: ReviewResult, summary: SummaryMarker | null): boolean {
  if (summary?.startedAt === undefined) {
    return false;
  }

  return Date.parse(result.startedAt) < Date.parse(summary.startedAt);
}
