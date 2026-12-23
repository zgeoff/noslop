import type { Disposition, FixCheck, ReviewResult } from '@noslop/contract';
import { isCheckOf } from '../dispositions/is-check-of';

// the findings a review still reports: raised again, rejected as fixed, or dropped as answered
export function collectReported(
  result: ReviewResult,
  dispositions: readonly Disposition[],
): string[] {
  const latest = new Map(dispositions.map((item) => [item.findingID, item]));

  const rejected = (result.fixChecks ?? []).filter((check) => isRejectedFix(check, latest));

  const answered = result.dropped.flatMap((item) =>
    item.answeredID === undefined ? [] : [item.answeredID],
  );

  return [
    ...new Set([
      ...result.findings.map((finding) => finding.id),
      ...rejected.map((check) => check.findingID),
      ...answered,
    ]),
  ];
}

// a refused reason says nothing about the code, and a refused fix says nothing about a later answer
function isRejectedFix(check: FixCheck, latest: ReadonlyMap<string, Disposition>): boolean {
  if (check.fixed || (check.answer !== undefined && check.answer.kind !== 'fixed')) {
    return false;
  }

  const disposition = latest.get(check.findingID);

  return disposition === undefined || isCheckOf(check.answer, disposition);
}
