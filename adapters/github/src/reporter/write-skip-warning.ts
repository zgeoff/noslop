import type { ReporterContext } from '@noslop/contract';
import type { SkippedReview } from './types';

export function writeSkipWarning(
  logger: ReporterContext['logger'],
  head: string,
  skipped: SkippedReview,
): void {
  if (skipped.unposted === 0 || skipped.isReplaced) {
    return;
  }

  logger.warn(
    'skipped the review of {head}, because a later one already posted; {count} of its findings are not on the pull request',
    { head: head.slice(0, 12), count: skipped.unposted },
  );
}
