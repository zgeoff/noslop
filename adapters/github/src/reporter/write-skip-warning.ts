import type { ReporterContext } from '@noslop/contract';

export function writeSkipWarning(
  logger: ReporterContext['logger'],
  head: string,
  unposted: number,
): void {
  if (unposted === 0) {
    return;
  }

  logger.warn(
    'skipped the review of {head}, because a later one already posted; {count} of its findings are not on the pull request',
    { head: head.slice(0, 12), count: unposted },
  );
}
