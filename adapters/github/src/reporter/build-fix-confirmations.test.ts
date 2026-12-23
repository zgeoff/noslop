import { expect, test } from 'bun:test';
import { buildMockReviewResult } from '@noslop/contract/test-utils/build-mock-review-result';
import { buildAnswerRef } from '../dispositions/build-answer-ref';
import { buildFixConfirmations } from './build-fix-confirmations';

function setupTest() {
  const reasonFinding = {
    id: '2222222222222222',
    title: 'Close the file',
    path: 'src/read.ts',
    lens: 'correctness' as const,
    severity: 'P2' as const,
    riskClass: null,
    writtenByChange: true,
  };

  const reason = {
    findingID: '2222222222222222',
    kind: 'not-a-defect' as const,
    value: 'the caller closes the file',
    author: 'kit',
    authorIsOwner: false,
    source: 'github',
    at: '2026-01-01T00:00:00.000Z',
  };

  const reasonItem = {
    id: '2222222222222222',
    title: 'Close the file',
    kind: 'not-a-defect' as const,
    commit: '',
    ref: buildAnswerRef(reason),
  };

  return { reasonFinding, reason, reasonItem };
}

test('it leaves unjudged a fix of a finding the review no longer reports without a fix call verdict', () => {
  expect(
    buildFixConfirmations({
      findings: [
        {
          id: '1111111111111111',
          title: 'Reject an empty separator',
          path: 'src/scan.ts',
          lens: 'correctness',
          severity: 'P2',
          riskClass: null,
          writtenByChange: true,
        },
      ],
      dispositions: [
        {
          findingID: '1111111111111111',
          kind: 'fixed',
          value: 'abc1234',
          author: 'dev',
          authorIsOwner: false,
          source: 'github',
          at: '2026-10-17T10:00:00.000Z',
        },
      ],
      confirmed: [],
      rejected: [],
      reported: [],
      result: buildMockReviewResult({ findings: [] }),
    }),
  ).toStrictEqual([
    {
      id: '1111111111111111',
      title: 'Reject an empty separator',
      kind: 'fixed',
      commit: 'abc1234',
      ref: 'abc1234',
      status: 'unjudged',
    },
  ]);
});

test('it confirms a fix that a fix call judged fixed', () => {
  expect(
    buildFixConfirmations({
      findings: [
        {
          id: '1111111111111111',
          title: 'Reject an empty separator',
          path: 'src/scan.ts',
          lens: 'correctness',
          severity: 'P2',
          riskClass: null,
          writtenByChange: true,
        },
      ],
      dispositions: [
        {
          findingID: '1111111111111111',
          kind: 'fixed',
          value: '',
          author: 'dev',
          authorIsOwner: false,
          source: 'github',
          at: '2026-10-17T10:00:00.000Z',
        },
      ],
      confirmed: [],
      rejected: [],
      reported: [],
      result: buildMockReviewResult({
        fixChecks: [
          { findingID: '1111111111111111', fixed: true, reason: 'The separator is a colon now.' },
        ],
      }),
    }),
  ).toStrictEqual([
    {
      id: '1111111111111111',
      title: 'Reject an empty separator',
      kind: 'fixed',
      commit: '',
      ref: '',
      status: 'fixed',
    },
  ]);
});

test('it keeps a refusal to judge one reason off the reason that replaced it', () => {
  const ctx = setupTest();

  expect(
    buildFixConfirmations({
      findings: [ctx.reasonFinding],
      dispositions: [ctx.reason],
      confirmed: [],
      rejected: [],
      reported: [],
      result: buildMockReviewResult({
        unjudgedFixes: [
          {
            findingID: '2222222222222222',
            reason: 'the answer passes the file limit',
            answer: { kind: 'not-a-defect', value: 'a much longer reason' },
          },
        ],
      }),
    }),
  ).toStrictEqual([{ ...ctx.reasonItem, status: 'unjudged' }]);
});

test('it keeps a reason a re-check refused as refused through a review that judges nothing', () => {
  const ctx = setupTest();

  expect(
    buildFixConfirmations({
      findings: [ctx.reasonFinding],
      dispositions: [ctx.reason],
      confirmed: [],
      rejected: [`2222222222222222:${ctx.reasonItem.ref}`],
      reported: [],
      result: buildMockReviewResult(),
    }),
  ).toStrictEqual([{ ...ctx.reasonItem, status: 'not-fixed' }]);
});

test("it leaves a fix open with the fix call's reason when the call judged it not fixed", () => {
  expect(
    buildFixConfirmations({
      findings: [
        {
          id: '1111111111111111',
          title: 'Reject an empty separator',
          path: 'src/scan.ts',
          lens: 'correctness',
          severity: 'P2',
          riskClass: null,
          writtenByChange: true,
        },
      ],
      dispositions: [
        {
          findingID: '1111111111111111',
          kind: 'fixed',
          value: 'abc1234',
          author: 'dev',
          authorIsOwner: false,
          source: 'github',
          at: '2026-10-17T10:00:00.000Z',
        },
      ],
      confirmed: ['1111111111111111:abc1234'],
      rejected: [],
      reported: ['1111111111111111'],
      result: buildMockReviewResult({
        fixChecks: [
          { findingID: '1111111111111111', fixed: false, reason: 'The separator is still empty.' },
        ],
      }),
    }),
  ).toStrictEqual([
    {
      id: '1111111111111111',
      title: 'Reject an empty separator',
      kind: 'fixed',
      commit: 'abc1234',
      ref: 'abc1234',
      status: 'not-fixed',
      failure: 'The separator is still empty.',
    },
  ]);
});

test('it revokes a confirmed fix whose finding the review reports again', () => {
  expect(
    buildFixConfirmations({
      findings: [
        {
          id: '1111111111111111',
          title: 'Reject an empty separator',
          path: 'src/scan.ts',
          lens: 'correctness',
          severity: 'P2',
          riskClass: null,
          writtenByChange: true,
        },
      ],
      dispositions: [
        {
          findingID: '1111111111111111',
          kind: 'fixed',
          value: 'abc1234',
          author: 'dev',
          authorIsOwner: false,
          source: 'github',
          at: '2026-10-17T10:00:00.000Z',
        },
      ],
      confirmed: ['1111111111111111:abc1234'],
      rejected: [],
      reported: ['1111111111111111'],
      result: buildMockReviewResult(),
    }),
  ).toStrictEqual([
    {
      id: '1111111111111111',
      title: 'Reject an empty separator',
      kind: 'fixed',
      commit: 'abc1234',
      ref: 'abc1234',
      status: 'not-fixed',
    },
  ]);
});

test('it keeps a fix an earlier fix call confirmed when the review neither judges nor reports it', () => {
  expect(
    buildFixConfirmations({
      findings: [
        {
          id: '1111111111111111',
          title: 'Reject an empty separator',
          path: 'src/scan.ts',
          lens: 'correctness',
          severity: 'P2',
          riskClass: null,
          writtenByChange: true,
        },
      ],
      dispositions: [
        {
          findingID: '1111111111111111',
          kind: 'fixed',
          value: 'abc1234',
          author: 'dev',
          authorIsOwner: false,
          source: 'github',
          at: '2026-10-17T10:00:00.000Z',
        },
      ],
      confirmed: ['1111111111111111:abc1234'],
      rejected: [],
      reported: [],
      result: buildMockReviewResult(),
    }),
  ).toStrictEqual([
    {
      id: '1111111111111111',
      title: 'Reject an empty separator',
      kind: 'fixed',
      commit: 'abc1234',
      ref: 'abc1234',
      status: 'fixed',
    },
  ]);
});

test('it leaves unjudged a fix whose answer names another sha than the confirmed one', () => {
  expect(
    buildFixConfirmations({
      findings: [
        {
          id: '1111111111111111',
          title: 'Reject an empty separator',
          path: 'src/scan.ts',
          lens: 'correctness',
          severity: 'P2',
          riskClass: null,
          writtenByChange: true,
        },
      ],
      dispositions: [
        {
          findingID: '1111111111111111',
          kind: 'fixed',
          value: 'def5678',
          author: 'dev',
          authorIsOwner: false,
          source: 'github',
          at: '2026-10-17T10:00:00.000Z',
        },
      ],
      confirmed: ['1111111111111111:abc1234'],
      rejected: [],
      reported: [],
      result: buildMockReviewResult(),
    }),
  ).toStrictEqual([
    {
      id: '1111111111111111',
      title: 'Reject an empty separator',
      kind: 'fixed',
      commit: 'def5678',
      ref: 'def5678',
      status: 'unjudged',
    },
  ]);
});

test('it says why no fix call judged a fix the run lists as unjudged', () => {
  expect(
    buildFixConfirmations({
      findings: [
        {
          id: '1111111111111111',
          title: 'Reject an empty separator',
          path: 'src/scan.ts',
          lens: 'correctness',
          severity: 'P2',
          riskClass: null,
          writtenByChange: true,
        },
      ],
      dispositions: [
        {
          findingID: '1111111111111111',
          kind: 'fixed',
          value: 'abc1234',
          author: 'dev',
          authorIsOwner: false,
          source: 'github',
          at: '2026-10-17T10:00:00.000Z',
        },
      ],
      confirmed: [],
      rejected: [],
      reported: [],
      result: buildMockReviewResult({
        fixChecks: [],
        unjudgedFixes: [
          {
            findingID: '1111111111111111',
            reason: 'its code or diff passes the file limit, so no call read it whole',
          },
        ],
        notReviewed: [{ path: 'src/scan.ts', reason: 'too-large' }],
      }),
    }),
  ).toStrictEqual([
    {
      id: '1111111111111111',
      title: 'Reject an empty separator',
      kind: 'fixed',
      commit: 'abc1234',
      ref: 'abc1234',
      status: 'unjudged',
      failure: 'its code or diff passes the file limit, so no call read it whole',
    },
  ]);
});

test('it gives a fix no file-limit reason when only another call left its file out as too large', () => {
  expect(
    buildFixConfirmations({
      findings: [
        {
          id: '1111111111111111',
          title: 'Reject an empty separator',
          path: 'src/scan.ts',
          lens: 'correctness',
          severity: 'P2',
          riskClass: null,
          writtenByChange: true,
        },
      ],
      dispositions: [
        {
          findingID: '1111111111111111',
          kind: 'fixed',
          value: 'abc1234',
          author: 'dev',
          authorIsOwner: false,
          source: 'github',
          at: '2026-10-17T10:00:00.000Z',
        },
      ],
      confirmed: [],
      rejected: [],
      reported: [],
      result: buildMockReviewResult({
        fixChecks: [],
        notReviewed: [{ path: 'src/scan.ts', reason: 'too-large' }],
      }),
    }),
  ).toStrictEqual([
    {
      id: '1111111111111111',
      title: 'Reject an empty separator',
      kind: 'fixed',
      commit: 'abc1234',
      ref: 'abc1234',
      status: 'unjudged',
    },
  ]);
});

test('it lists no finding whose latest answer counts with no re-check', () => {
  expect(
    buildFixConfirmations({
      findings: [
        {
          id: '1111111111111111',
          title: 'Reject an empty separator',
          path: 'src/scan.ts',
          lens: 'correctness',
          severity: 'P2',
          riskClass: null,
          writtenByChange: true,
        },
      ],
      dispositions: [
        {
          findingID: '1111111111111111',
          kind: 'fixed',
          value: 'abc1234',
          author: 'dev',
          authorIsOwner: false,
          source: 'github',
          at: '2026-10-17T10:00:00.000Z',
        },
        {
          findingID: '1111111111111111',
          kind: 'not-a-defect',
          value: 'The separator comes from a checked config.',
          author: 'dev',
          authorIsOwner: true,
          source: 'github',
          at: '2026-10-17T10:05:00.000Z',
        },
      ],
      confirmed: ['1111111111111111:abc1234'],
      rejected: [],
      reported: [],
      result: buildMockReviewResult(),
    }),
  ).toStrictEqual([]);
});

test.each([
  ['accepts a reason its re-check accepted', true, { status: 'fixed' }],
  [
    'leaves open a reason its re-check rejected',
    false,
    { status: 'not-fixed', failure: 'No caller closes it.' },
  ],
] as const)('it %s', (_name, fixed, expected) => {
  const ctx = setupTest();

  expect(
    buildFixConfirmations({
      findings: [ctx.reasonFinding],
      dispositions: [ctx.reason],
      confirmed: [],
      rejected: [],
      reported: [],
      result: buildMockReviewResult({
        fixChecks: [
          {
            findingID: '2222222222222222',
            fixed,
            reason: 'No caller closes it.',
            answer: { kind: 'not-a-defect', value: 'the caller closes the file' },
          },
        ],
      }),
    }),
  ).toStrictEqual([{ ...ctx.reasonItem, ...expected }]);
});

test('it keeps an accepted reason through a later review that reports the finding again', () => {
  const ctx = setupTest();

  expect(
    buildFixConfirmations({
      findings: [ctx.reasonFinding],
      dispositions: [ctx.reason],
      confirmed: [`2222222222222222:${ctx.reasonItem.ref}`],
      rejected: [],
      reported: ['2222222222222222'],
      result: buildMockReviewResult(),
    }),
  ).toStrictEqual([{ ...ctx.reasonItem, status: 'fixed' }]);
});

test('it never confirms a reason from a verdict on the reason it replaced', () => {
  const ctx = setupTest();

  expect(
    buildFixConfirmations({
      findings: [ctx.reasonFinding],
      dispositions: [ctx.reason],
      confirmed: [],
      rejected: [],
      reported: [],
      result: buildMockReviewResult({
        fixChecks: [
          {
            findingID: '2222222222222222',
            fixed: true,
            reason: 'The caller does close it.',
            answer: { kind: 'not-a-defect', value: 'the file is never opened' },
          },
        ],
      }),
    }),
  ).toStrictEqual([{ ...ctx.reasonItem, status: 'unjudged' }]);
});
