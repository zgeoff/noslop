import { expect, test } from 'bun:test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import type { Runner } from '@noslop/runner';
import { createFixtureRepo } from '@noslop/runner/test-utils/create-fixture-repo';
import { createTestRunner } from '@noslop/runner/test-utils/create-test-runner';
import { withWorktreeLock } from './with-worktree-lock';

async function setupTest() {
  const repo = await createFixtureRepo([
    { message: 'base', files: { 'a.ts': 'export const a = 1;\n' } },
  ]);

  const otherRepo = await createFixtureRepo([
    { message: 'base', files: { 'a.ts': 'export const a = 1;\n' } },
  ]);

  const lookups = [Promise.withResolvers<null>(), Promise.withResolvers<null>()];
  const inner = createTestRunner();
  const looked = { count: 0 };

  const runner: Runner = {
    run: async (argv, options) => {
      const result = await inner.run(argv, options);

      lookups[looked.count]?.resolve(null);
      looked.count += 1;

      return result;
    },
  };

  return { runner, repo, otherRepo, lookups };
}

test('it starts a task in a folder of a repo only once the earlier task on that repo has settled', async () => {
  const ctx = await setupTest();

  const subfolder = join(ctx.repo.path, 'src');

  await mkdir(subfolder);

  const firstEnd = Promise.withResolvers<null>();
  const events: string[] = [];

  const first = withWorktreeLock({ runner: ctx.runner, repoDir: ctx.repo.path }, async () => {
    events.push('first started');

    await firstEnd.promise;

    events.push('first ended');
  });

  await ctx.lookups[0]?.promise;
  await setImmediate();

  const second = withWorktreeLock({ runner: ctx.runner, repoDir: subfolder }, () => {
    events.push('second started');

    return Promise.resolve();
  });

  await ctx.lookups[1]?.promise;
  await setImmediate();

  firstEnd.resolve(null);

  await Promise.all([first, second]);

  expect(events).toStrictEqual(['first started', 'first ended', 'second started']);
});

test('it runs tasks on different repos at once', async () => {
  const ctx = await setupTest();

  const firstEnd = Promise.withResolvers<null>();
  const events: string[] = [];

  const first = withWorktreeLock({ runner: ctx.runner, repoDir: ctx.repo.path }, async () => {
    events.push('first started');

    await firstEnd.promise;

    events.push('first ended');
  });

  await ctx.lookups[0]?.promise;
  await setImmediate();

  await withWorktreeLock({ runner: ctx.runner, repoDir: ctx.otherRepo.path }, () => {
    events.push('second started');

    return Promise.resolve();
  });

  firstEnd.resolve(null);

  await first;

  expect(events).toStrictEqual(['first started', 'second started', 'first ended']);
});

test('it rejects with the error of a task that throws and still runs the next task', async () => {
  const ctx = await setupTest();

  const lock = { runner: ctx.runner, repoDir: ctx.repo.path };
  const failedEnd = Promise.withResolvers<null>();

  const failed = withWorktreeLock(lock, async () => {
    await failedEnd.promise;

    throw new Error('add failed');
  });

  await ctx.lookups[0]?.promise;
  await setImmediate();

  const next = withWorktreeLock(lock, () => Promise.resolve('ran'));

  failedEnd.resolve(null);

  await expect(failed).rejects.toThrowWithMessage(Error, 'add failed');

  const ran = await next;

  expect(ran).toBe('ran');
});
