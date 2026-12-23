import { createHash } from 'node:crypto';
import type { Disposition } from '@noslop/contract';

// Names one answer to a finding in the summary marker: the sha a `fixed` answer gives, or the kind
// and a hash of the reason, so another reason needs a new verdict. A sha holds no `:`.
export function buildAnswerRef(answer: Pick<Disposition, 'kind' | 'value'>): string {
  if (answer.kind === 'fixed') {
    return answer.value;
  }

  const hash = createHash('sha256').update(answer.value).digest('hex').slice(0, 16);

  return `${answer.kind}:${hash}`;
}
