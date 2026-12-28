import { expect, test } from 'bun:test';
import { withWorktreeLock } from './with-worktree-lock';

test('it starts a task on a repo only once the earlier task on that repo has settled', async () => {
  const firstEnd = Promise.withResolvers<null>();
  const events: string[] = [];

  const first = withWorktreeLock('/repos/one', async () => {
    events.push('first started');

    await firstEnd.promise;

    events.push('first ended');
  });

  const second = withWorktreeLock('/repos/one/', () => {
    events.push('second started');

    return Promise.resolve();
  });

  firstEnd.resolve(null);

  await Promise.all([first, second]);

  expect(events).toStrictEqual(['first started', 'first ended', 'second started']);
});

test('it runs tasks on different repos at once', async () => {
  const firstEnd = Promise.withResolvers<null>();
  const events: string[] = [];

  const first = withWorktreeLock('/repos/one', async () => {
    events.push('first started');

    await firstEnd.promise;

    events.push('first ended');
  });

  await withWorktreeLock('/repos/two', () => {
    events.push('second started');

    return Promise.resolve();
  });

  firstEnd.resolve(null);

  await first;

  expect(events).toStrictEqual(['first started', 'second started', 'first ended']);
});

test('it rejects with the error of a task that throws and still runs the next task', async () => {
  const failed = withWorktreeLock('/repos/one', () => Promise.reject(new Error('add failed')));
  const next = withWorktreeLock('/repos/one', () => Promise.resolve('ran'));

  const results = await Promise.allSettled([failed, next]);

  expect(results).toStrictEqual([
    { status: 'rejected', reason: expect.objectContaining({ message: 'add failed' }) },
    { status: 'fulfilled', value: 'ran' },
  ]);
});
