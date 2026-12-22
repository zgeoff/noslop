import type { Criterion, ModelFinding } from '@noslop/contract';
import { CRITERION_SEVERITY } from '@noslop/contract';
import type { SourceLocation } from '../types';

export interface StaticFindingFields {
  identity: string;
  title: string;
  body: string;
  anchor: SourceLocation;
  criterion: Criterion;
  missingChange?: boolean;
  isChangeWide?: boolean;
  fix?: string;
}

export interface StaticFinding extends ModelFinding {
  // The check and the code it reports on, by names that stay the same when lines move.
  identity: string;

  // True for a claim about the whole change, whose anchor can move to another file as the change
  // grows.
  isChangeWide: boolean;
}

export function buildStaticFinding(fields: StaticFindingFields): StaticFinding {
  return {
    title: fields.title,
    body: fields.body,
    anchor: fields.anchor,
    secondLocation: null,
    severity: CRITERION_SEVERITY[fields.criterion],
    criterion: fields.criterion,
    rule: null,
    ruleQuote: null,
    verdict: 'CONFIRMED',
    unverifiedFact: null,
    missingChange: fields.missingChange ?? false,
    fix: fields.fix ?? null,
    identity: fields.identity,
    isChangeWide: fields.isChangeWide ?? false,
  };
}
