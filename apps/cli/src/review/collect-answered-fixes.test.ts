import { expect, test } from 'bun:test';
import type { FindingThread } from '@noslop/github';
import { buildAnswerRef } from '@noslop/github';
import { collectAnsweredFixes } from './collect-answered-fixes';

function setupTest() {
  const thread: FindingThread = {
    source: 'review',
    commentID: 1,
    body: 'Close the file\n<!-- noslop:finding {} -->',
    marker: {
      id: '1111111111111111',
      title: 'Close the file',
      path: 'src/read.ts',
      lens: 'correctness',
      severity: 'P2',
      riskClass: null,
      writtenByChange: true,
    },
    line: 3,
    startLine: 3,
    replies: [],
    answered: new Set(),
  };

  const answer = {
    findingID: '1111111111111111',
    value: 'the caller closes it',
    author: 'kit',
    authorIsOwner: false,
    source: 'github',
    at: '2026-01-01T00:00:00.000Z',
  };

  const fix = {
    id: '1111111111111111',
    title: 'Close the file',
    lens: 'correctness' as const,
    criterion: null,
    path: 'src/read.ts',
    line: 3,
    comment: 'Close the file',
    postedHead: null,
    commit: null,
  };

  return { thread, answer, fix };
}

test.each(['not-a-defect', 'accepted-risk'] as const)(
  'it gives a %s answer from a non-admin to the re-check with its reason',
  (kind) => {
    const ctx = setupTest();

    expect(
      collectAnsweredFixes({
        threads: [ctx.thread],
        dispositions: [{ ...ctx.answer, kind }],
        confirmed: [],
      }),
    ).toStrictEqual([{ ...ctx.fix, reason: { kind, text: 'the caller closes it' } }]);
  },
);

test.each([
  ['a reason from a repo admin', { kind: 'not-a-defect' as const, authorIsOwner: true }],
  ['a deferral', { kind: 'deferred' as const, authorIsOwner: false }],
])('it gives the re-check nothing for %s', (_name, override) => {
  const ctx = setupTest();

  expect(
    collectAnsweredFixes({
      threads: [ctx.thread],
      dispositions: [{ ...ctx.answer, ...override }],
      confirmed: [],
    }),
  ).toStrictEqual([]);
});

test('it never gives the re-check a reason it already accepted', () => {
  const ctx = setupTest();
  const disposition = { ...ctx.answer, kind: 'not-a-defect' as const };

  expect(
    collectAnsweredFixes({
      threads: [ctx.thread],
      dispositions: [disposition],
      confirmed: [`1111111111111111:${buildAnswerRef(disposition)}`],
    }),
  ).toStrictEqual([]);
});
