import type { FixCheck } from '@noslop/contract';
import type { AnsweredFix } from './run-fix-checks';

export function toJudgedAnswer(fix: AnsweredFix): NonNullable<FixCheck['answer']> {
  return fix.reason === undefined
    ? { kind: 'fixed', value: fix.commit ?? '' }
    : { kind: fix.reason.kind, value: fix.reason.text };
}
