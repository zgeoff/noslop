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

  expect(collectReported(result, [])).toStrictEqual(['1111111111111111', '2222222222222222']);
});

test.each([
  [
    'a rejected reason, which says nothing about the code',
    { kind: 'not-a-defect' as const, value: 'the caller closes it' },
    { kind: 'not-a-defect' as const, value: 'the caller closes it' },
    [],
  ],
  [
    'a rejected reason that a fix replaced',
    { kind: 'not-a-defect' as const, value: 'the caller closes it' },
    { kind: 'fixed' as const, value: 'abc1234' },
    [],
  ],
  [
    'a rejected fix that another fix replaced',
    { kind: 'fixed' as const, value: 'def5678' },
    { kind: 'fixed' as const, value: 'abc1234' },
    [],
  ],
  [
    'a rejected fix that is still the latest answer',
    { kind: 'fixed' as const, value: 'abc1234' },
    { kind: 'fixed' as const, value: 'abc1234' },
    ['2222222222222222'],
  ],
])('it lists, for %s, only what the code still holds', (_, judged, latest, expected) => {
  const result = buildMockReviewResult({
    findings: [],
    fixChecks: [{ findingID: '2222222222222222', fixed: false, reason: 'No.', answer: judged }],
  });

  const disposition = {
    ...latest,
    findingID: '2222222222222222',
    author: 'kit',
    authorIsOwner: false,
    source: 'github',
    at: '2026-01-01T00:00:00.000Z',
  };

  expect(collectReported(result, [disposition])).toStrictEqual(expected);
});
