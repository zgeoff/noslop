import { expect, test } from 'bun:test';
import { findJudgedReason } from './find-judged-reason';

function setupTest() {
  const answer = {
    findingID: '0123456789abcdef',
    value: 'the caller holds the lock',
    author: 'kit',
    source: 'github',
    at: '2026-01-01T00:00:00.000Z',
  };

  return { answer };
}

test.each(['not-a-defect', 'accepted-risk'] as const)(
  'it gives the reason of a %s answer from a non-admin',
  (kind) => {
    const ctx = setupTest();

    expect(findJudgedReason({ ...ctx.answer, kind, authorIsOwner: false })).toStrictEqual({
      kind,
      text: 'the caller holds the lock',
    });
  },
);

test.each([
  ['a reason from a repo admin', 'accepted-risk' as const, true],
  ['a fix', 'fixed' as const, false],
  ['a deferral', 'deferred' as const, false],
])('it gives nothing for %s', (_name, kind, authorIsOwner) => {
  const ctx = setupTest();

  expect(findJudgedReason({ ...ctx.answer, kind, authorIsOwner })).toBeNull();
});
