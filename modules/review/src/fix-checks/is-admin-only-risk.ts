import type { Criterion } from '@noslop/contract';
import type { AnsweredFix } from './run-fix-checks';

const ADMIN_ONLY_CRITERIA: ReadonlySet<Criterion> = new Set(['security-defect', 'data-loss']);

// whether the answer asks to accept a risk that only a repo admin accepts, which no call judges
export function isAdminOnlyRisk(fix: AnsweredFix): boolean {
  const criterion = fix.criterion ?? null;

  return (
    fix.reason?.kind === 'accepted-risk' &&
    (fix.lens === 'security' || (criterion !== null && ADMIN_ONLY_CRITERIA.has(criterion)))
  );
}
