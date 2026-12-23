import type { Disposition, FixCheck } from '@noslop/contract';

type JudgedAnswer = FixCheck['answer'];

// a verdict or a refusal holds only for the answer it read, and one that names no answer read a fix
export function isCheckOf(
  judged: JudgedAnswer,
  disposition: Pick<Disposition, 'kind' | 'value'>,
): boolean {
  if (judged === undefined) {
    return disposition.kind === 'fixed';
  }

  return judged.kind === disposition.kind && judged.value === disposition.value;
}
