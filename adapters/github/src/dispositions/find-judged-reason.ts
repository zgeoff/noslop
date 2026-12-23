import type { Disposition } from '@noslop/contract';

export interface JudgedReason {
  kind: 'not-a-defect' | 'accepted-risk';
  text: string;
}

// A reason from a repo admin counts at once, and a deferral is checked against its issue, so
// neither has a reason for a re-check to judge.
export function findJudgedReason(disposition: Disposition): JudgedReason | null {
  const kind = disposition.kind;

  if (disposition.authorIsOwner || (kind !== 'not-a-defect' && kind !== 'accepted-risk')) {
    return null;
  }

  return { kind, text: disposition.value };
}
