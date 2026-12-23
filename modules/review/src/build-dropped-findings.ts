import type { DroppedFinding } from '@noslop/contract';
import type { AssembledFindings, DismissedFindingsSplit } from '@noslop/findings';
import type { FilteredFinding } from './filter/split-filtered-findings';

export interface DroppedFindingsInput {
  assembled: AssembledFindings['dropped'];
  filtered: readonly FilteredFinding[];
  ruleQuotes: ReadonlyMap<string, string>;
  dismissed: DismissedFindingsSplit['dismissed'];
}

export function buildDroppedFindings(input: DroppedFindingsInput): DroppedFinding[] {
  return [
    ...input.assembled.map((item): DroppedFinding => ({
      lens: item.raw.lens,
      callID: item.raw.callID,
      title: item.raw.finding.title,
      anchor: item.raw.finding.anchor,
      criterion: item.raw.finding.criterion,
      reason: item.reason,
      rule: item.raw.finding.rule,
      ruleQuote: item.raw.finding.ruleQuote,
    })),
    ...input.filtered.map((item): DroppedFinding => ({
      lens: item.finding.lens,
      callID: item.finding.callID,
      title: item.finding.title,
      anchor: item.finding.anchor,
      criterion: item.finding.criterion,
      reason: 'not-worth-fixing',
      rule: item.finding.rule ?? null,
      ruleQuote: input.ruleQuotes.get(item.finding.id) ?? null,
      why: item.why,
    })),
    ...input.dismissed.map((item): DroppedFinding => ({
      lens: item.finding.lens,
      callID: item.finding.callID,
      title: item.finding.title,
      anchor: item.finding.anchor,
      criterion: item.finding.criterion,
      reason: 'answered-not-a-defect',
      rule: item.finding.rule ?? null,
      ruleQuote: null,
      answeredID: item.answeredID,
    })),
  ];
}
