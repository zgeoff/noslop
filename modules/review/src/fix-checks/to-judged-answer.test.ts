import { expect, test } from 'bun:test';
import { toJudgedAnswer } from './to-judged-answer';

function setupTest() {
  return {
    fix: {
      id: '1111111111111111',
      title: 'Keep the jobs',
      lens: 'correctness' as const,
      path: 'src/queue.ts',
      line: 1,
      comment: 'A restart drops the queued jobs.',
      postedHead: null,
      commit: 'abc1234',
    },
  };
}

test('it names a fix by its commit', () => {
  const ctx = setupTest();

  expect(toJudgedAnswer(ctx.fix)).toStrictEqual({ kind: 'fixed', value: 'abc1234' });
});

test('it names a reason answer by its kind and text', () => {
  const ctx = setupTest();
  const reason = { kind: 'accepted-risk' as const, text: 'jobs rerun' };

  expect(toJudgedAnswer({ ...ctx.fix, commit: null, reason })).toStrictEqual({
    kind: 'accepted-risk',
    value: 'jobs rerun',
  });
});
