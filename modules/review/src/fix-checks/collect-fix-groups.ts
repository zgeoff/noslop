import { isAdminOnlyRisk } from '@noslop/contract';
import { isSameTitle } from '@noslop/findings';
import type { AnsweredFix } from './run-fix-checks';

export interface FixGroup {
  fix: AnsweredFix;

  repeats: AnsweredFix[];
}

export interface FixGrouping {
  minSharedWords: number;

  commitShas: ReadonlyMap<string, string>;

  locations: ReadonlyMap<string, string>;
}

export function collectFixGroups(fixes: readonly AnsweredFix[], grouping: FixGrouping): FixGroup[] {
  const groups: FixGroup[] = [];

  for (const fix of fixes) {
    // the repeat test is not transitive, so an answer joins a group only as a repeat of each member
    const group = groups.find((other) =>
      [other.fix, ...other.repeats].every((member) => isRepeatedFix(member, fix, grouping)),
    );

    if (group === undefined) {
      groups.push({ fix, repeats: [] });
    } else {
      group.repeats.push(fix);
    }
  }

  return groups;
}

// two model calls on one defect can give two verdicts, so the answers to a finding that a later
// review posted again under a new title share one call; one review's Assemble already kept apart
// the findings it posted, and a shared verdict on 2 places would confirm a fix at one of them
function isRepeatedFix(first: AnsweredFix, later: AnsweredFix, grouping: FixGrouping): boolean {
  const location = grouping.locations.get(first.id);

  return (
    first.lens !== 'static' &&
    first.lens === later.lens &&
    first.reason?.kind === later.reason?.kind &&
    first.reason?.text === later.reason?.text &&
    (first.reason?.kind !== 'accepted-risk' || isAdminOnlyRisk(first) === isAdminOnlyRisk(later)) &&
    first.path === later.path &&
    first.postedHead !== null &&
    later.postedHead !== null &&
    first.postedHead !== later.postedHead &&
    location !== undefined &&
    location === grouping.locations.get(later.id) &&
    toCommitKey(first.commit, grouping) === toCommitKey(later.commit, grouping) &&
    isSameTitle(first.title, later.title, grouping.minSharedWords)
  );
}

function toCommitKey(commit: string | null, grouping: FixGrouping): string | null {
  return commit === null ? null : (grouping.commitShas.get(commit) ?? commit);
}
