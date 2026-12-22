import type { Depth, FindingLens, Tokens } from '@noslop/contract';
import type { Case } from './corpus/case';
import type { ReportedFinding } from './runs/collect-matches';

export interface CaseReview {
  findings: ReportedFinding[];
  failed: boolean;
  tokens: Tokens;
  durationMs: number;
  calls: number;

  depth: Depth | null;

  failedLenses?: FindingLens[] | undefined;

  dropped?: DroppedFinding[] | undefined;

  fixChecks?: CaseFixCheck[] | undefined;
}

export interface CaseFixCheck {
  findingID: string;

  fixed: boolean | null;
  reason: string;
}

export interface DroppedFinding {
  lens: string;
  title: string;
  reason: string;
  rule: string | null;
  ruleQuote: string | null;
}

export interface CaseReviewer {
  id: string;

  needsWorktree?: boolean;

  // The entries at the root of a repo that the reviewer's CLI would load as its own settings. The
  // eval removes them from the worktree it makes for the reviewer.
  agentConfigPaths?: readonly string[];
  reviewCase: (corpusCase: Case, worktree: string) => Promise<CaseReview>;
}

export interface CaseRun {
  caseID: string;
  review: CaseReview;
}
