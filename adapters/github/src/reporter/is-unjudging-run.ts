import type { ReviewResult } from '@noslop/contract';

// a `--fixes-only` run that had no answer to judge read no commit
export function isUnjudgingRun(result: ReviewResult): boolean {
  const judged = (result.fixChecks ?? []).length + (result.unjudgedFixes ?? []).length;

  return result.fixesOnly === true && judged === 0;
}
