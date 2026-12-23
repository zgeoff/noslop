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

export interface FilteredFindingsInput {
  findings: readonly Finding[];

  staticIDs: ReadonlySet<string>;
  verdicts: readonly FilterVerdict[];
}

export interface FilteredFindingsSplit {
  kept: Finding[];
  dropped: FilteredFinding[];
}

export function splitFilteredFindings(input: FilteredFindingsInput): FilteredFindingsSplit {
  const judged = input.findings.filter((finding) => !input.staticIDs.has(finding.id));

  const byID = new Map(input.verdicts.map((verdict) => [verdict.id, verdict]));

  const dropped = judged.flatMap((finding): FilteredFinding[] => {
    const verdict = byID.get(finding.id);
    const why = verdict?.why.trim() ?? '';

    return verdict?.verdict === 'drop' && why !== '' ? [{ finding, why }] : [];
  });

  const droppedIDs = new Set(dropped.map((item) => item.finding.id));

  const undropped = input.findings.filter((finding) => !droppedIDs.has(finding.id));

  const originals = collectOriginals(
    judged.filter((finding) => !droppedIDs.has(finding.id)),
    byID,
  );

  const merged = new Set(mergeGroupedFindings(undropped, collectDuplicateGroups(originals)));

  // a finding whose own verdict is missing or can't be applied stays, even when a worse one repeats it
  const isJudged = (id: string) => byID.get(id)?.verdict === 'keep' || originals.has(id);

  return {
    kept: undropped.filter((finding) => merged.has(finding) || !isJudged(finding.id)),
    dropped,
  };
}

// the finding that each duplicate repeats, by the ID of the duplicate
function collectOriginals(
  findings: readonly Finding[],
  verdicts: ReadonlyMap<string, FilterVerdict>,
): Map<string, string> {
  const paths = new Map(findings.map((finding) => [finding.id, finding.anchor.path]));

  return new Map(
    findings.flatMap((finding) => {
      const verdict = verdicts.get(finding.id);
      const of = verdict?.of ?? null;

      const isRepeat =
        verdict?.verdict === 'duplicate' &&
        of !== null &&
        of !== finding.id &&
        paths.get(of) === finding.anchor.path;

      return isRepeat ? [[finding.id, of] as const] : [];
    }),
  );
}

function collectDuplicateGroups(originals: ReadonlyMap<string, string>): string[][] {
  let groups: string[][] = [];

  for (const [id, of] of originals) {
    // a chain of duplicates, or several of one finding, make one group
    const joined = groups.filter((group) => group.includes(id) || group.includes(of));

    groups = [
      ...groups.filter((group) => !joined.includes(group)),
      [...new Set([...joined.flat(), id, of])],
    ];
  }

  return groups;
}
