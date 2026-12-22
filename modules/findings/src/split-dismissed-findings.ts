import type { DismissedFinding, Finding } from '@noslop/contract';
import { collectTitleBasedIDs } from './ids/collect-title-based-ids';

export interface QuotedFinding<Item> {
  finding: Item;
  code: string | null;
}

export interface DismissedFindingsInput {
  findings: readonly QuotedFinding<Finding>[];
  dismissed: readonly QuotedFinding<DismissedFinding>[];

  maxLines: number;
}

export interface DismissedFindingsSplit {
  kept: Finding[];

  dismissed: { finding: Finding; answeredID: string }[];
}

export function splitDismissedFindings(input: DismissedFindingsInput): DismissedFindingsSplit {
  const kept: Finding[] = [];
  const dismissed: DismissedFindingsSplit['dismissed'] = [];

  for (const item of input.findings) {
    // the IDs cost a hash each, so one set serves every answer
    const titleBasedIDs =
      item.finding.lens === 'static' && !isOwnIDOnly(item.finding) && input.dismissed.length > 0
        ? collectTitleBasedIDs(item.finding)
        : null;

    const answered = input.dismissed.find((earlier) =>
      isAnsweredBy(item, earlier, titleBasedIDs, input.maxLines),
    );

    if (answered === undefined) {
      kept.push(item.finding);
    } else {
      dismissed.push({ finding: item.finding, answeredID: answered.finding.id });
    }
  }

  return { kept, dismissed };
}

function isOwnIDOnly(finding: Finding): boolean {
  return finding.severity === 'P1' || finding.criterion === 'security-defect';
}

function isAnsweredBy(
  item: QuotedFinding<Finding>,
  answered: QuotedFinding<DismissedFinding>,
  titleBasedIDs: ReadonlySet<string> | null,
  maxLines: number,
): boolean {
  const finding = item.finding;
  const earlier = answered.finding;

  if (finding.id === earlier.id) {
    return true;
  }

  if (isOwnIDOnly(finding)) {
    return false;
  }

  const isSameRule =
    finding.anchor.path === earlier.path &&
    finding.criterion === earlier.criterion &&
    (finding.rule ?? null) === earlier.rule;

  if (!isSameRule) {
    return false;
  }

  // the ID of a static finding holds while its code does, so another ID belongs to another finding
  if (titleBasedIDs?.has(earlier.id) === false) {
    return false;
  }

  return isNearby(finding, earlier, maxLines) || hasSameCode(item.code, answered.code);
}

function isNearby(finding: Finding, earlier: DismissedFinding, maxLines: number): boolean {
  if (earlier.startLine === null || earlier.endLine === null) {
    return false;
  }

  const gap = Math.max(
    earlier.startLine - finding.anchor.endLine,
    finding.anchor.startLine - earlier.endLine,
    0,
  );

  return gap <= maxLines;
}

function hasSameCode(code: string | null, other: string | null): boolean {
  const left = normalizeCode(code);

  return left !== '' && left === normalizeCode(other);
}

function normalizeCode(code: string | null): string {
  return (code ?? '')
    .split('\n')
    .map((line) => line.trim().replaceAll(/\s+/gu, ' '))
    .filter((line) => line !== '')
    .join('\n');
}
