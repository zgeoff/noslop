import type { Disposition, ReviewResult } from '@noslop/contract';
import type { FixConfirmation } from '../comments/format-summary-comment';
import { buildAnswerRef } from '../dispositions/build-answer-ref';
import { findJudgedReason } from '../dispositions/find-judged-reason';
import { isCheckOf } from '../dispositions/is-check-of';
import type { FindingMarker } from '../markers/finding-marker';

export interface FixConfirmationsInput {
  findings: readonly FindingMarker[];

  dispositions: readonly Disposition[];

  confirmed: readonly string[];

  rejected: readonly string[];

  reported: readonly string[];
  result: ReviewResult;
}

export function buildFixConfirmations(input: FixConfirmationsInput): FixConfirmation[] {
  const latest = new Map(input.dispositions.map((item) => [item.findingID, item]));
  const confirmed = new Set(input.confirmed);
  const rejected = new Set(input.rejected);
  const reported = new Set(input.reported);
  const checks = new Map((input.result.fixChecks ?? []).map((check) => [check.findingID, check]));

  const unjudged = new Map(
    (input.result.unjudgedFixes ?? []).map((item) => [item.findingID, item]),
  );

  return input.findings.flatMap((finding): FixConfirmation[] => {
    const disposition = latest.get(finding.id);
    const isFix = disposition?.kind === 'fixed';

    if (disposition === undefined || (!isFix && findJudgedReason(disposition) === null)) {
      return [];
    }

    const item = {
      id: finding.id,
      title: finding.title,
      kind: disposition.kind,
      commit: isFix ? disposition.value : '',
      ref: buildAnswerRef(disposition),
    };

    const check = checks.get(finding.id);

    if (check !== undefined && isCheckOf(check.answer, disposition)) {
      return [
        check.fixed
          ? { ...item, status: 'fixed' }
          : { ...item, status: 'not-fixed', failure: check.reason },
      ];
    }

    // only a fix fails when a review finds its defect again, since no lens reads a reason
    if (isFix && reported.has(finding.id)) {
      return [{ ...item, status: 'not-fixed' }];
    }

    if (confirmed.has(`${finding.id}:${item.ref}`)) {
      return [{ ...item, status: 'fixed' }];
    }

    if (!isFix && rejected.has(`${finding.id}:${item.ref}`)) {
      return [{ ...item, status: 'not-fixed' }];
    }

    const refusal = unjudged.get(finding.id);

    return [
      refusal !== undefined && isCheckOf(refusal.answer, disposition)
        ? { ...item, status: 'unjudged', failure: refusal.reason }
        : { ...item, status: 'unjudged' },
    ];
  });
}
