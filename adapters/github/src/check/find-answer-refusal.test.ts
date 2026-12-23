import { expect, test } from 'bun:test';
import { buildAnswerRef } from '../dispositions/build-answer-ref';
import { findAnswerRefusal } from './find-answer-refusal';

function setupTest() {
  const finding = {
    id: '1111111111111111',
    title: 'Reject an empty separator',
    path: 'src/scan.ts',
    lens: 'correctness' as const,
    severity: 'P2' as const,
    riskClass: null,
    writtenByChange: true,
  };

  const answer = {
    findingID: '1111111111111111',
    value: 'the config check refuses an empty separator',
    author: 'kit',
    source: 'github',
    at: '2026-01-01T00:00:00.000Z',
  };

  const evidence = {
    reported: [],
    confirmed: [],
    rejected: [],
    unjudged: [],
    existingIssues: new Set<string>(),
    unread: new Set<string>(),
  };

  return { finding, answer, evidence };
}

test.each(['not-a-defect', 'accepted-risk'] as const)(
  'it keeps a finding open on a %s answer from a non-admin that no re-check accepted',
  (kind) => {
    const ctx = setupTest();

    expect(
      findAnswerRefusal(ctx.finding, { ...ctx.answer, kind, authorIsOwner: false }, ctx.evidence),
    ).toStrictEqual({ reason: 'no re-check has accepted the reason yet', isUnjudged: false });
  },
);

test.each(['not-a-defect', 'accepted-risk'] as const)(
  'it takes a %s answer from a repo admin at once',
  (kind) => {
    const ctx = setupTest();

    expect(
      findAnswerRefusal(ctx.finding, { ...ctx.answer, kind, authorIsOwner: true }, ctx.evidence),
    ).toBeNull();
  },
);

test('it takes a reason a re-check accepted, though a review reports the finding again', () => {
  const ctx = setupTest();
  const disposition = { ...ctx.answer, kind: 'accepted-risk' as const, authorIsOwner: false };
  const confirmed = [`1111111111111111:${buildAnswerRef(disposition)}`];

  expect(
    findAnswerRefusal(ctx.finding, disposition, {
      ...ctx.evidence,
      confirmed,
      reported: ['1111111111111111'],
    }),
  ).toBeNull();
});

test('it needs a new verdict for another reason than the accepted one', () => {
  const ctx = setupTest();
  const disposition = { ...ctx.answer, kind: 'not-a-defect' as const, authorIsOwner: false };
  const confirmed = [`1111111111111111:${buildAnswerRef(disposition)}`];

  expect(
    findAnswerRefusal(
      ctx.finding,
      { ...disposition, value: 'the separator is never empty here' },
      { ...ctx.evidence, confirmed },
    ),
  ).toStrictEqual({ reason: 'no re-check has accepted the reason yet', isUnjudged: false });
});

test('it says a re-check did not accept the reason it refused, and not the reason that replaced it', () => {
  const ctx = setupTest();
  const disposition = { ...ctx.answer, kind: 'not-a-defect' as const, authorIsOwner: false };

  const evidence = {
    ...ctx.evidence,
    rejected: [`1111111111111111:${buildAnswerRef(disposition)}`],
  };

  expect([
    findAnswerRefusal(ctx.finding, disposition, evidence),
    findAnswerRefusal(ctx.finding, { ...disposition, value: 'it is never empty' }, evidence),
  ]).toStrictEqual([
    {
      reason: 'a re-check did not accept the reason: post a new reason, or fix the code',
      isUnjudged: false,
    },
    { reason: 'no re-check has accepted the reason yet', isUnjudged: false },
  ]);
});

test('it says why a re-check could not judge a reason', () => {
  const ctx = setupTest();
  const disposition = { ...ctx.answer, kind: 'not-a-defect' as const, authorIsOwner: false };
  const ref = buildAnswerRef(disposition);

  expect(
    findAnswerRefusal(ctx.finding, disposition, {
      ...ctx.evidence,
      unjudged: [{ id: '1111111111111111', commit: ref, reason: 'its fix call failed' }],
    }),
  ).toStrictEqual({
    reason: 'the re-check could not judge the reason: its fix call failed',
    isUnjudged: true,
  });
});

test('it says only an admin accepts the risk of a data loss', () => {
  const ctx = setupTest();

  expect(
    findAnswerRefusal(
      { ...ctx.finding, criterion: 'data-loss' },
      { ...ctx.answer, kind: 'accepted-risk', authorIsOwner: false },
      ctx.evidence,
    ),
  ).toStrictEqual({
    reason: 'only a repo admin accepts the risk of a security defect or a data loss',
    isUnjudged: false,
  });
});
