import type { Finding } from '@noslop/contract';
import { mergeGroupedFindings } from './merge-grouped-findings';

export interface FilterVerdict {
  id: string;
  verdict: 'keep' | 'duplicate' | 'drop';

  of: string | null;
  why: string;
}

export interface FilteredFinding {
  finding: Finding;
  why: string;
}

export interface FilteredFindingsSplit {
  kept: Finding[];
  dropped: FilteredFinding[];
}

export function splitFilteredFindings(
  findings: readonly Finding[],
  verdicts: readonly FilterVerdict[],
): FilteredFindingsSplit {
  const judged = findings.filter((finding) => finding.lens !== 'static');

  const byID = new Map(verdicts.map((verdict) => [verdict.id, verdict]));

  const dropped = judged.flatMap((finding): FilteredFinding[] => {
    const verdict = byID.get(finding.id);
    const why = verdict?.why.trim() ?? '';

    return verdict?.verdict === 'drop' && why !== '' ? [{ finding, why }] : [];
  });

  const droppedIDs = new Set(dropped.map((item) => item.finding.id));

  const keptIDs = new Set(
    judged.filter((finding) => !droppedIDs.has(finding.id)).map((finding) => finding.id),
  );

  const groups = collectDuplicateGroups(keptIDs, byID);

  return {
    kept: mergeGroupedFindings(
      findings.filter((finding) => !droppedIDs.has(finding.id)),
      groups,
    ),
    dropped,
  };
}

function collectDuplicateGroups(
  ids: ReadonlySet<string>,
  verdicts: ReadonlyMap<string, FilterVerdict>,
): string[][] {
  let groups: string[][] = [];

  for (const id of ids) {
    const verdict = verdicts.get(id);
    const of = verdict?.of ?? null;

    if (verdict?.verdict !== 'duplicate' || of === null || of === id || !ids.has(of)) {
      continue;
    }

    // a chain of duplicates, or several of one finding, make one group
    const joined = groups.filter((group) => group.includes(id) || group.includes(of));

    groups = [
      ...groups.filter((group) => !joined.includes(group)),
      [...new Set([...joined.flat(), id, of])],
    ];
  }

  return groups;
}
