import type { Disposition } from '@noslop/contract';
import type { FindingThread } from '@noslop/github';
import { buildAnswerRef, findJudgedReason } from '@noslop/github';
import type { AnsweredFix } from '@noslop/review';

export interface AnsweredFixesInput {
  threads: readonly FindingThread[];
  dispositions: readonly Disposition[];
  confirmed: readonly string[];
}

// The answers a re-check judges: the latest answer of each finding that is `fixed`, or a reason from
// a non-admin, and that no earlier re-check confirmed.
export function collectAnsweredFixes(input: AnsweredFixesInput): AnsweredFix[] {
  const latest = new Map(input.dispositions.map((item) => [item.findingID, item]));
  const confirmed = new Set(input.confirmed);

  return input.threads.flatMap((thread): AnsweredFix[] => {
    const disposition = latest.get(thread.marker.id);

    if (disposition === undefined) {
      return [];
    }

    const reason = findJudgedReason(disposition);

    if (disposition.kind !== 'fixed' && reason === null) {
      return [];
    }

    if (confirmed.has(`${thread.marker.id}:${buildAnswerRef(disposition)}`)) {
      return [];
    }

    return [
      {
        id: thread.marker.id,
        title: thread.marker.title,
        lens: thread.marker.lens,
        criterion: thread.marker.criterion ?? null,
        path: thread.marker.path,
        line: thread.line,
        comment: thread.body.replaceAll(/<!-- noslop:[\s\S]*?-->/gu, '').trim(),
        postedHead: thread.marker.head ?? null,
        commit: reason !== null || disposition.value === '' ? null : disposition.value,
        ...(reason === null ? {} : { reason }),
      },
    ];
  });
}
