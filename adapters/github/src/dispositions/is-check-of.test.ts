import { expect, test } from 'bun:test';
import { isCheckOf } from './is-check-of';

test.each([
  ['the same answer', { kind: 'fixed' as const, value: 'abc1234' }, true],
  ['another value', { kind: 'fixed' as const, value: 'def5678' }, false],
  ['another kind', { kind: 'not-a-defect' as const, value: 'abc1234' }, false],
  ['no answer, against a fix', undefined, true],
])('it matches %s', (_, judged, expected) => {
  expect(isCheckOf(judged, { kind: 'fixed', value: 'abc1234' })).toBe(expected);
});
