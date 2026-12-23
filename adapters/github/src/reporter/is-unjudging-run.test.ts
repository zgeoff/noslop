import { expect, test } from 'bun:test';
import { buildMockReviewResult } from '@noslop/contract/test-utils/build-mock-review-result';
import { isUnjudgingRun } from './is-unjudging-run';

test.each([
  ['a fixes-only run with no verdict', { fixesOnly: true as const, fixChecks: [] }, true],
  [
    'a fixes-only run that could not judge a fix',
    {
      fixesOnly: true as const,
      unjudgedFixes: [{ findingID: '1111111111111111', reason: 'its fix call failed' }],
    },
    false,
  ],
  ['a lens review', {}, false],
])('it answers for %s', (_, fields, expected) => {
  expect(isUnjudgingRun(buildMockReviewResult(fields))).toBe(expected);
});
