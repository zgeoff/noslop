import { expect, test } from 'bun:test';
import { withWorktreeLock } from './with-worktree-lock';

test('it starts a task on a key only once the earlier task on that key has settled', async () => {
  const firstEnd = Promise.withResolvers<null>();
  const events: string[] = [];

  const first = withWorktreeLock('/repos/one/.git', async () => {
    events.push('first started');

    await firstEnd.promise;

    events.push('first ended');
  });

  const second = withWorktreeLock('/repos/one/.git', () => {
    events.push('second started');

    return Promise.resolve();
  });

  firstEnd.resolve(null);

  await Promise.all([first, second]);

  expect(events).toStrictEqual(['first started', 'first ended', 'second started']);
});

test('it runs tasks on different keys at once', async () => {
  const firstEnd = Promise.withResolvers<null>();
  const events: string[] = [];

  const first = withWorktreeLock('/repos/one/.git', async () => {
    events.push('first started');

    await firstEnd.promise;

    events.push('first ended');
  });

  await withWorktreeLock('/repos/two/.git', () => {
    events.push('second started');

    return Promise.resolve();
  });

  firstEnd.resolve(null);

  await first;

  expect(events).toStrictEqual(['first started', 'second started', 'first ended']);
});

test('it rejects with the error of a task that throws and still runs the next task', async () => {
  const failed = withWorktreeLock('/repos/one/.git', () => Promise.reject(new Error('add failed')));
  const next = withWorktreeLock('/repos/one/.git', () => Promise.resolve('ran'));

  await expect(failed).rejects.toThrowWithMessage(Error, 'add failed');

  const ran = await next;

  expect(ran).toBe('ran');
});
