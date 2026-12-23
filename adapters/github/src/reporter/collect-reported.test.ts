import { expect, test } from 'bun:test';
import { buildMockFinding } from '@noslop/contract/test-utils/build-mock-finding';
import { buildMockReviewResult } from '@noslop/contract/test-utils/build-mock-review-result';
import { collectReported } from './collect-reported';

test('it lists each raised finding and each rejected answer once', () => {
  const result = buildMockReviewResult({
    findings: [buildMockFinding({ id: '1111111111111111' })],
    fixChecks: [
      { findingID: '1111111111111111', fixed: false, reason: 'It still loops.' },
      { findingID: '2222222222222222', fixed: false, reason: 'No evidence.' },
      { findingID: '3333333333333333', fixed: true, reason: 'The lock is held.' },
    ],
  });

  expect(collectReported(result)).toStrictEqual(['1111111111111111', '2222222222222222']);
});
