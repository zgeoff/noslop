import { expect, test } from 'bun:test';
import { isAdminOnlyRisk } from './is-admin-only-risk';

function setupTest() {
  return {
    fix: {
      id: '1111111111111111',
      title: 'Keep the jobs',
      lens: 'correctness' as const,
      criterion: 'outage' as const,
      path: 'src/queue.ts',
      line: 1,
      comment: 'A restart drops the queued jobs.',
      postedHead: null,
      commit: null,
      reason: { kind: 'accepted-risk' as const, text: 'restarts are rare' },
    },
  };
}

test.each([
  ['a finding of the security lens', { lens: 'security' as const }],
  ['a security defect', { criterion: 'security-defect' as const }],
  ['a data loss', { criterion: 'data-loss' as const }],
])('it keeps the risk of %s to a repo admin', (_name, override) => {
  const ctx = setupTest();

  expect(isAdminOnlyRisk({ ...ctx.fix, ...override })).toBeTrue();
});

test('it leaves any other accepted risk to the re-check', () => {
  const ctx = setupTest();

  expect(isAdminOnlyRisk(ctx.fix)).toBeFalse();
});

test('it leaves a not-a-defect answer on a data loss to the re-check', () => {
  const ctx = setupTest();

  expect(
    isAdminOnlyRisk({
      ...ctx.fix,
      criterion: 'data-loss',
      reason: { kind: 'not-a-defect', text: 'the rows are copied first' },
    }),
  ).toBeFalse();
});
