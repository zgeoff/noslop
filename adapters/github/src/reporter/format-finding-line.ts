import type { Finding } from '@noslop/contract';

// A path and a title come from the change under review, and a raw control character such as a
// terminal escape would act on the reader's terminal.
export function formatFindingLine(finding: Finding): string {
  return `${finding.anchor.path}:${finding.anchor.startLine} ${finding.title}`.replaceAll(
    /\p{Cc}/gu,
    (char) => `\\x${(char.codePointAt(0) ?? 0).toString(16).padStart(2, '0')}`,
  );
}
