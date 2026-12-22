import type { SummaryMarker } from '../markers/summary-marker';
import { findLensHead } from './find-lens-head';

export interface PostedReview {
  summary: SummaryMarker | null;
  currentHead: string;
}

// A fixes-only run keeps the lens head of the review before it, which can be older than the skipped
// review, so after one the lens head counts only when it is the current head.
export function isReplacedReview(skippedHead: string, posted: PostedReview): boolean {
  const lensHead = findLensHead(posted.summary);

  if (lensHead === null || lensHead === skippedHead || skippedHead === posted.currentHead) {
    return false;
  }

  return posted.summary?.checked === undefined || lensHead === posted.currentHead;
}
