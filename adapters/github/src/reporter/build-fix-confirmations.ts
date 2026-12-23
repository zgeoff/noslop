import type { Disposition, FixCheck, ReviewResult } from '@noslop/contract';
import type { FixConfirmation } from '../comments/format-summary-comment';
import { buildAnswerRef } from '../dispositions/build-answer-ref';
import { findJudgedReason } from '../dispositions/find-judged-reason';
import type { FindingMarker } from '../markers/finding-marker';

export interface FixConfirmationsInput {
  findings: readonly FindingMarker[];

  dispositions: readonly Disposition[];

  confirmed: readonly string[];

  reported: readonly string[];
  result: ReviewResult;
}

export function buildFixConfirmations(input: FixConfirmationsInput): FixConfirmation[] {
  const latest = new Map(input.dispositions.map((item) => [item.findingID, item]));
  const confirmed = new Set(input.confirmed);
  const reported = new Set(input.reported);
  const checks = new Map((input.result.fixChecks ?? []).map((check) => [check.findingID, check]));

  const unjudged = new Map(
    (input.result.unjudgedFixes ?? []).map((item) => [item.findingID, item.reason]),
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

    if (check !== undefined && isCheckOf(check, disposition)) {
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

    const reason = unjudged.get(finding.id);

    return [
      reason === undefined
        ? { ...item, status: 'unjudged' }
        : { ...item, status: 'unjudged', failure: reason },
    ];
  });
}

function isCheckOf(check: FixCheck, disposition: Disposition): boolean {
  if (check.answer === undefined) {
    return disposition.kind === 'fixed';
  }

  return check.answer.kind === disposition.kind && check.answer.value === disposition.value;
}
