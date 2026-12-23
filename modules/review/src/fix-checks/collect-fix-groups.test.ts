import { expect, test } from 'bun:test';
import { collectFixGroups } from './collect-fix-groups';

function setupTest() {
  const first = {
    id: '1111111111111111',
    title: 'Close the file after reading it',
    lens: 'correctness' as const,
    path: 'src/read.ts',
    line: 3,
    comment: 'The file stays open.',
    postedHead: 'a'.repeat(40),
    commit: null,
    reason: { kind: 'not-a-defect' as const, text: 'the caller closes it' },
  };

  const grouping = {
    minSharedWords: 3,
    commitShas: new Map<string, string>(),
    locations: new Map([
      ['1111111111111111', 'line 3'],
      ['2222222222222222', 'line 3'],
    ]),
  };

  return {
    first,
    later: { ...first, id: '2222222222222222', postedHead: 'b'.repeat(40) },
    grouping,
  };
}

test('it judges a finding and its repeat with one reason together', () => {
  const ctx = setupTest();

  expect(collectFixGroups([ctx.first, ctx.later], ctx.grouping)).toStrictEqual([
    { fix: ctx.first, repeats: [ctx.later] },
  ]);
});

test('it judges apart an accepted risk that only an admin accepts on its repeat', () => {
  const ctx = setupTest();
  const reason = { kind: 'accepted-risk' as const, text: 'restarts are rare' };
  const first = { ...ctx.first, reason };
  const later = { ...ctx.later, reason, criterion: 'data-loss' as const };

  expect(collectFixGroups([first, later], ctx.grouping)).toStrictEqual([
    { fix: first, repeats: [] },
    { fix: later, repeats: [] },
  ]);
});

test('it judges a fix of a finding and its repeat together when only one is a data loss', () => {
  const ctx = setupTest();
  const { reason: _, ...first } = ctx.first;
  const later = { ...first, id: '2222222222222222', postedHead: 'b'.repeat(40) };
  const loss = { ...later, criterion: 'data-loss' as const };

  expect(collectFixGroups([first, loss], ctx.grouping)).toStrictEqual([
    { fix: first, repeats: [loss] },
  ]);
});

test('it judges a finding and its repeat apart when their reasons differ', () => {
  const ctx = setupTest();
  const later = { ...ctx.later, reason: { kind: 'not-a-defect' as const, text: 'it never opens' } };

  expect(collectFixGroups([ctx.first, later], ctx.grouping)).toStrictEqual([
    { fix: ctx.first, repeats: [] },
    { fix: later, repeats: [] },
  ]);
});
