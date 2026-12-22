import type { ReporterContext } from '@noslop/contract';
import { formatFindingLine } from './format-finding-line';
import type { SkippedReview } from './types';

export function writeSkipWarning(
  logger: ReporterContext['logger'],
  head: string,
  skipped: SkippedReview,
): void {
  if (skipped.unposted.length === 0) {
    return;
  }

  const cause = skipped.isReplaced
    ? 'a review of a newer push replaced it'
    : 'a later one already posted';

  const findings = skipped.unposted.map((finding) => formatFindingLine(finding)).join('; ');

  logger.warn(
    `skipped the review of {head}, because ${cause}; {count} of its findings are not on the pull request, so review again with --full: {findings}`,
    { head: head.slice(0, 12), count: skipped.unposted.length, findings },
  );
}
