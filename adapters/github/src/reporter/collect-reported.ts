import type { ReviewResult } from '@noslop/contract';

// the findings a review still reports: raised again, rejected by a re-check, or dropped as answered
export function collectReported(result: ReviewResult): string[] {
  const rejected = (result.fixChecks ?? []).filter((check) => !check.fixed);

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
