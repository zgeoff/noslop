import type { Disposition } from '@noslop/contract';
import { isAdminOnlyRisk } from '@noslop/contract';
import { buildAnswerRef } from '../dispositions/build-answer-ref';
import { findJudgedReason } from '../dispositions/find-judged-reason';
import type { FindingMarker } from '../markers/finding-marker';
import { isDeferrable } from './is-deferrable';

interface UnjudgedAnswer {
  id: string;
  commit: string;
  reason: string;
}

export interface AnswerEvidence {
  reported: readonly string[];

  confirmed: readonly string[];

  rejected: readonly string[];

  unjudged: readonly UnjudgedAnswer[];

  existingIssues: ReadonlySet<string>;

  unread: ReadonlySet<string>;
}

export interface AnswerRefusal {
  reason: string;

  isUnjudged: boolean;
}

export function findAnswerRefusal(
  finding: FindingMarker,
  disposition: Disposition | undefined,
  evidence: AnswerEvidence,
): AnswerRefusal | null {
  if (disposition === undefined) {
    return buildRefusal('no disposition');
  }

  if (disposition.kind === 'fixed') {
    return findFixedRefusal(finding, disposition.value, evidence);
  }

  if (disposition.kind === 'deferred') {
    return findDeferredRefusal(finding, disposition.value, evidence);
  }

  return findReasonRefusal(finding, disposition, evidence);
}

function buildRefusal(reason: string): AnswerRefusal {
  return { reason, isUnjudged: false };
}

function findFixedRefusal(
  finding: FindingMarker,
  commit: string,
  evidence: AnswerEvidence,
): AnswerRefusal | null {
  const fix = commit === '' ? 'the fix' : `the commit ${commit}`;
  const isConfirmed = evidence.confirmed.includes(`${finding.id}:${commit}`);

  const unjudged = evidence.unjudged.find(
    (item) => item.id === finding.id && item.commit === commit,
  );

  if (unjudged !== undefined && !isConfirmed) {
    return { reason: `the fix check could not judge ${fix}: ${unjudged.reason}`, isUnjudged: true };
  }

  if (evidence.unread.has(finding.id) && !isConfirmed) {
    return buildRefusal(`no fix check has read ${fix} yet`);
  }

  if (evidence.reported.includes(finding.id)) {
    return buildRefusal('the re-review still finds it');
  }

  return isConfirmed ? null : buildRefusal(`no fix check has confirmed ${fix} yet`);
}

function findDeferredRefusal(
  finding: FindingMarker,
  issue: string,
  evidence: AnswerEvidence,
): AnswerRefusal | null {
  if (finding.writtenByChange) {
    return buildRefusal(
      'the change wrote this code, so it takes fixed, not-a-defect or accepted-risk',
    );
  }

  if (!isDeferrable(finding)) {
    return buildRefusal(
      'a P1, a security finding or a risk-class finding blocks the merge and cannot be deferred',
    );
  }

  return evidence.existingIssues.has(issue)
    ? null
    : buildRefusal(`the issue ${issue} does not exist or is this pull request`);
}

// a report of the same finding says nothing about an accepted reason, since no lens reads replies
function findReasonRefusal(
  finding: FindingMarker,
  disposition: Disposition,
  evidence: AnswerEvidence,
): AnswerRefusal | null {
  if (findJudgedReason(disposition) === null) {
    return null;
  }

  if (disposition.kind === 'accepted-risk' && isAdminOnlyRisk(finding)) {
    return buildRefusal('only a repo admin accepts the risk of a security defect or a data loss');
  }

  const ref = buildAnswerRef(disposition);

  if (evidence.confirmed.includes(`${finding.id}:${ref}`)) {
    return null;
  }

  const unjudged = evidence.unjudged.find((item) => item.id === finding.id && item.commit === ref);

  if (unjudged !== undefined) {
    return {
      reason: `the re-check could not judge the reason: ${unjudged.reason}`,
      isUnjudged: true,
    };
  }

  // a rerun judges a refused reason again, so the check never sends its reader to one
  return evidence.rejected.includes(`${finding.id}:${ref}`)
    ? buildRefusal('a re-check did not accept the reason: post a new reason, or fix the code')
    : buildRefusal('no re-check has accepted the reason yet');
}
