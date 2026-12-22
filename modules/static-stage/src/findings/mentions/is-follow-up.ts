import type { ProseToken } from './split-prose';

const FOLLOW_UPS = new Set(['followup', 'followups']);
const UPS = new Set(['up', 'ups']);

export function isFollowUp(tokens: readonly ProseToken[], index: number): boolean {
  const text = tokens[index]?.text ?? '';

  return (
    FOLLOW_UPS.has(text) ||
    (UPS.has(text) && tokens[index - 1]?.text === '-' && tokens[index - 2]?.text === 'follow')
  );
}
