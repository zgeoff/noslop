import { expect, test } from 'bun:test';
import { buildMockFinding } from '@noslop/contract/test-utils/build-mock-finding';
import { buildMockReviewResult } from '@noslop/contract/test-utils/build-mock-review-result';
import { planReviewPost } from './plan-review-post';

test('it writes the first review of a pull request in full', () => {
  const finding = buildMockFinding({ id: '1111111111111111' });

  const plan = planReviewPost(
    { summary: null, posted: new Set(), recorded: [], unreadable: 0, currentHead: 'b'.repeat(40) },
    buildMockReviewResult({ reviewID: 'review-a', findings: [finding] }),
  );

  expect(plan).toStrictEqual({
    writesSummary: true,
    reviewIDs: ['review-a'],
    inline: [finding],
    carried: [],
  });
});

test('it writes a repost of the latest review without listing it again', () => {
  const plan = planReviewPost(
    {
      summary: {
        head: 'b'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
        reviewIDs: ['review-a', 'review-b'],
        startedAt: '2026-10-17T10:05:00.000Z',
      },
      posted: new Set(),
      recorded: [],
      unreadable: 0,
      currentHead: 'b'.repeat(40),
    },
    buildMockReviewResult({ reviewID: 'review-b', startedAt: '2026-10-17T10:05:00.000Z' }),
  );

  expect(plan).toStrictEqual({
    writesSummary: true,
    reviewIDs: ['review-a', 'review-b'],
    inline: [],
    carried: [],
  });
});

test('it lists a fixes-only run among the reviews it wrote', () => {
  const plan = planReviewPost(
    {
      summary: {
        head: 'b'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
        reviewIDs: ['review-a', 'review-b'],
        startedAt: '2026-10-17T10:05:00.000Z',
      },
      posted: new Set(),
      recorded: [],
      unreadable: 0,
      currentHead: 'b'.repeat(40),
    },
    buildMockReviewResult({
      reviewID: 'review-c',
      startedAt: '2026-10-17T10:10:00.000Z',
      fixesOnly: true,
      fixChecks: [{ findingID: '1111111111111111', fixed: true, reason: 'The guard is in place.' }],
    }),
  );

  expect(plan).toStrictEqual({
    writesSummary: true,
    reviewIDs: ['review-a', 'review-b', 'review-c'],
    inline: [],
    carried: [],
  });
});

test('it leaves the summary to a later review when a listed earlier review is retried', () => {
  const plan = planReviewPost(
    {
      summary: {
        head: 'b'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
        reviewIDs: ['review-a', 'review-b'],
      },
      posted: new Set(),
      recorded: [],
      unreadable: 0,
      currentHead: 'b'.repeat(40),
    },
    buildMockReviewResult({
      reviewID: 'review-a',
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
  );

  expect(plan).toStrictEqual({
    writesSummary: false,
    reviewIDs: ['review-a', 'review-b'],
    inline: [],
    carried: [],
  });
});

test('it leaves the summary to a later review when an unlisted review that started before it is retried', () => {
  const plan = planReviewPost(
    {
      summary: {
        head: 'b'.repeat(40),
        reported: [],
        failedCalls: 1,
        confirmed: [],
        reviewIDs: ['review-b'],
        startedAt: '2026-10-17T10:05:00.000Z',
      },
      posted: new Set(),
      recorded: [],
      unreadable: 0,
      currentHead: 'b'.repeat(40),
    },
    buildMockReviewResult({
      reviewID: 'review-a',
      startedAt: '2026-10-17T10:00:00.000Z',
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
  );

  expect(plan).toStrictEqual({
    writesSummary: false,
    reviewIDs: ['review-b'],
    inline: [],
    carried: [],
  });
});

test.each([
  ['the same start time', '2026-10-17T10:05:00.000Z'],
  ['a later start time', '2026-10-17T10:10:00.000Z'],
])('it writes an unlisted review with %s as the summary shows', (_label, startedAt) => {
  const plan = planReviewPost(
    {
      summary: {
        head: 'b'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
        reviewIDs: ['review-a'],
        startedAt: '2026-10-17T10:05:00.000Z',
      },
      posted: new Set(),
      recorded: [],
      unreadable: 0,
      currentHead: 'b'.repeat(40),
    },
    buildMockReviewResult({ reviewID: 'review-b', startedAt }),
  );

  expect(plan).toStrictEqual({
    writesSummary: true,
    reviewIDs: ['review-a', 'review-b'],
    inline: [],
    carried: [],
  });
});

test('it writes an unlisted review in full when the summary marker holds no start time', () => {
  const plan = planReviewPost(
    {
      summary: {
        head: 'b'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
        reviewIDs: ['review-b'],
      },
      posted: new Set(),
      recorded: [],
      unreadable: 0,
      currentHead: 'b'.repeat(40),
    },
    buildMockReviewResult({ reviewID: 'review-a', startedAt: '2026-10-17T09:00:00.000Z' }),
  );

  expect(plan).toStrictEqual({
    writesSummary: true,
    reviewIDs: ['review-b', 'review-a'],
    inline: [],
    carried: [],
  });
});

test('it posts no finding that a comment already carries', () => {
  const fresh = buildMockFinding({ id: '3333333333333333' });

  const plan = planReviewPost(
    {
      summary: null,
      posted: new Set(['1111111111111111', '2222222222222222']),
      recorded: [],
      unreadable: 0,
      currentHead: 'b'.repeat(40),
    },
    buildMockReviewResult({
      reviewID: 'review-a',
      findings: [
        buildMockFinding({ id: '1111111111111111' }),
        buildMockFinding({ id: '2222222222222222' }),
        fresh,
      ],
    }),
  );

  expect(plan.inline).toStrictEqual([fresh]);
});

test('it posts each new finding on the pull request however many reviews came before', () => {
  const unwritten = buildMockFinding({ id: '1111111111111111', writtenByChange: false });
  const written = buildMockFinding({ id: '2222222222222222', writtenByChange: true });

  const plan = planReviewPost(
    {
      summary: {
        head: 'b'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
        reviewIDs: ['review-a', 'review-b', 'review-c'],
      },
      posted: new Set(),
      recorded: [],
      unreadable: 0,
      currentHead: 'b'.repeat(40),
    },
    buildMockReviewResult({ reviewID: 'review-d', findings: [unwritten, written] }),
  );

  expect(plan.inline).toStrictEqual([unwritten, written]);
});

test('it carries each recorded finding that no comment or finding of the review holds', () => {
  const unposted = buildMockFinding({ id: '3333333333333333', anchorCommit: 'a'.repeat(40) });

  const plan = planReviewPost(
    {
      summary: null,
      posted: new Set(['1111111111111111']),
      recorded: [
        buildMockFinding({ id: '1111111111111111', anchorCommit: 'a'.repeat(40) }),
        buildMockFinding({ id: '2222222222222222', anchorCommit: 'a'.repeat(40) }),
        unposted,
      ],
      unreadable: 0,
      currentHead: 'b'.repeat(40),
    },
    buildMockReviewResult({
      reviewID: 'review-b',
      findings: [buildMockFinding({ id: '2222222222222222' })],
    }),
  );

  expect(plan.carried).toStrictEqual([unposted]);
});

test('it carries no recorded finding onto the pull request when a finding comment holds a marker noslop cannot read', () => {
  const plan = planReviewPost(
    {
      summary: null,
      posted: new Set(),
      recorded: [buildMockFinding({ id: '1111111111111111', anchorCommit: 'a'.repeat(40) })],
      unreadable: 1,
      currentHead: 'b'.repeat(40),
    },
    buildMockReviewResult({ reviewID: 'review-b', findings: [] }),
  );

  expect(plan.carried).toStrictEqual([]);
});

test('it writes an unlisted review that started before the summary when only it read the current head', () => {
  const finding = buildMockFinding({ id: '1111111111111111' });

  const plan = planReviewPost(
    {
      summary: {
        head: 'c'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
        reviewIDs: ['review-b'],
        startedAt: '2026-10-17T10:05:00.000Z',
      },
      posted: new Set(),
      recorded: [],
      unreadable: 0,
      currentHead: 'b'.repeat(40),
    },
    buildMockReviewResult({
      reviewID: 'review-a',
      head: 'b'.repeat(40),
      startedAt: '2026-10-17T10:00:00.000Z',
      findings: [finding],
    }),
  );

  expect(plan).toStrictEqual({
    writesSummary: true,
    reviewIDs: ['review-b', 'review-a'],
    inline: [finding],
    carried: [],
  });
});

test('it leaves the summary of the current head to it when a review of another head started later', () => {
  const plan = planReviewPost(
    {
      summary: {
        head: 'b'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
        reviewIDs: ['review-b'],
        startedAt: '2026-10-17T10:00:00.000Z',
      },
      posted: new Set(),
      recorded: [],
      unreadable: 0,
      currentHead: 'b'.repeat(40),
    },
    buildMockReviewResult({
      reviewID: 'review-d',
      head: 'd'.repeat(40),
      startedAt: '2026-10-17T10:05:00.000Z',
    }),
  );

  expect(plan).toStrictEqual({
    writesSummary: false,
    reviewIDs: ['review-b'],
    inline: [],
    carried: [],
  });
});

test('it leaves a run that found nothing to judge on the current head over a stale one', () => {
  const plan = planReviewPost(
    {
      summary: {
        head: 'c'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
        checked: [],
        reviewIDs: ['idle-run'],
      },
      posted: new Set(),
      recorded: [],
      unreadable: 0,
      currentHead: 'c'.repeat(40),
    },
    buildMockReviewResult({
      reviewID: 'stale-idle-run',
      head: 'b'.repeat(40),
      lenses: [],
      findings: [],
      fixesOnly: true,
      fixChecks: [],
    }),
  );

  expect(plan).toStrictEqual({
    writesSummary: false,
    reviewIDs: ['idle-run'],
    inline: [],
    carried: [],
  });
});

test('it writes a review of an older head over a run that found nothing to judge', () => {
  const plan = planReviewPost(
    {
      summary: {
        head: 'c'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
        checked: [],
        reviewIDs: ['idle-run'],
      },
      posted: new Set(),
      recorded: [],
      unreadable: 0,
      currentHead: 'c'.repeat(40),
    },
    buildMockReviewResult({ reviewID: 'lens-run', head: 'b'.repeat(40) }),
  );

  expect(plan).toStrictEqual({
    writesSummary: true,
    reviewIDs: ['idle-run', 'lens-run'],
    inline: [],
    carried: [],
  });
});
