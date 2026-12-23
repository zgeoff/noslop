import { expect, test } from 'bun:test';
import { buildAnswerRef } from './build-answer-ref';

test('it names a fixed answer by its sha', () => {
  expect(buildAnswerRef({ kind: 'fixed', value: 'abc1234' })).toBe('abc1234');
});

test('it names a reason answer by its kind and a hash of the reason', () => {
  expect(buildAnswerRef({ kind: 'not-a-defect', value: 'the lock is held' })).toMatch(
    /^not-a-defect:[0-9a-f]{16}$/u,
  );
});

test.each([
  ['another reason', { kind: 'not-a-defect' as const, value: 'the caller retries' }],
  ['another kind', { kind: 'accepted-risk' as const, value: 'the lock is held' }],
])('it names an answer with %s apart', (_name, other) => {
  expect(buildAnswerRef(other)).not.toBe(
    buildAnswerRef({ kind: 'not-a-defect', value: 'the lock is held' }),
  );
});
