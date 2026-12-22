import { expect, test } from 'bun:test';
import { isReplacedReview } from './is-replaced-review';

test.each([
  ['a clean lens review of a newer push', { lensHead: 'c'.repeat(40) }, 'c'],
  [
    'a clean lens review of a newer push that is no longer the head',
    { lensHead: 'c'.repeat(40) },
    'd',
  ],
  [
    'a fixes-only run after a lens review of the current head',
    { lensHead: 'c'.repeat(40), checked: [] },
    'c',
  ],
])('it counts a review of an older push as replaced by %s', (_, fields, currentHead) => {
  const isReplaced = isReplacedReview('b'.repeat(40), {
    summary: { head: 'c'.repeat(40), reported: [], failedCalls: 0, confirmed: [], ...fields },
    currentHead: currentHead.repeat(40),
  });

  expect(isReplaced).toBeTrue();
});

test.each([
  ['a lens review of the same push', { lensHead: 'b'.repeat(40) }],
  ['a fixes-only run that ran no lens on the newer push', { checked: [] }],
  [
    'a fixes-only run that keeps the lens head of an older push',
    { lensHead: 'a'.repeat(40), checked: [] },
  ],
  ['a lens review with a failed call', { failedCalls: 1 }],
])('it counts no review as replaced by %s', (_, fields) => {
  const isReplaced = isReplacedReview('b'.repeat(40), {
    summary: { head: 'c'.repeat(40), reported: [], failedCalls: 0, confirmed: [], ...fields },
    currentHead: 'c'.repeat(40),
  });

  expect(isReplaced).toBeFalse();
});

test('it never counts a review of the current head as replaced', () => {
  const isReplaced = isReplacedReview('b'.repeat(40), {
    summary: {
      head: 'c'.repeat(40),
      lensHead: 'c'.repeat(40),
      reported: [],
      failedCalls: 0,
      confirmed: [],
    },
    currentHead: 'b'.repeat(40),
  });

  expect(isReplaced).toBeFalse();
});
