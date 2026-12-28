import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { getLogger } from '@logtape/logtape';
import { BUILT_IN_DEFAULTS } from '@noslop/config';
import { buildCountingRunner } from '@noslop/runner/test-utils/build-counting-runner';
import { buildHeldRunner } from '@noslop/runner/test-utils/build-held-runner';
import { createFixtureRepo } from '@noslop/runner/test-utils/create-fixture-repo';
import { createTestRunner } from '@noslop/runner/test-utils/create-test-runner';
import { createTempDir } from '@zgeoff/testing/fs';
import { buildFakeReviewFiles } from '../test-utils/build-fake-review-files';
import { createReviewWorktree } from './create-review-worktree';
import { readWorktreeLockKey } from './read-worktree-lock-key';
import { removeReviewWorktree } from './remove-review-worktree';

function setupTest() {
  return { runner: createTestRunner(), logger: getLogger(['test']) };
}

test('it removes two worktrees of one repo one at a time when both removals start at once', async () => {
  const ctx = setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'a.ts': 'export const a = 1;\n' } },
  ]);

  const parent = createTempDir('worktrees').path;
  const worktrees = [join(parent, 'first'), join(parent, 'second')];

  await ctx.runner.run(['git', 'worktree', 'add', '--detach', worktrees[0] ?? ''], {
    cwd: repo.path,
  });

  await ctx.runner.run(['git', 'worktree', 'add', '--detach', worktrees[1] ?? ''], {
    cwd: repo.path,
  });

  const lockKey = await readWorktreeLockKey(ctx.runner, repo.path);

  const held = buildHeldRunner(ctx.runner, (argv) => argv.includes('worktree'));
  const removals = buildCountingRunner(held.runner, (argv) => argv.includes('worktree'));

  const removed = Promise.all(
    worktrees.map((worktree) =>
      removeReviewWorktree({
        runner: removals.runner,
        files: buildFakeReviewFiles(),
        repoDir: repo.path,
        lockKey,
        worktree,
        head: repo.commits[0] ?? '',
        config: BUILT_IN_DEFAULTS,
        agentConfigPaths: [],
        logger: ctx.logger,
      }),
    ),
  );

  await setImmediate();

  held.release();

  await removed;

  const listed = await ctx.runner.run(['git', 'worktree', 'list', '--porcelain'], {
    cwd: repo.path,
  });

  expect({
    peak: removals.readPeak(),
    worktrees: listed.stdout.match(/^worktree /gmu)?.length,
  }).toStrictEqual({ peak: 1, worktrees: 1 });
});

test('it removes the worktree of one review only while no other review of the repo adds one', async () => {
  const ctx = setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'a.ts': 'export const a = 1;\n' } },
  ]);

  const parent = createTempDir('worktrees').path;
  const finished = join(parent, 'finished');
  const starting = join(parent, 'starting');

  await ctx.runner.run(['git', 'worktree', 'add', '--detach', finished], { cwd: repo.path });

  const lockKey = await readWorktreeLockKey(ctx.runner, repo.path);

  const held = buildHeldRunner(ctx.runner, (argv) => argv.includes('worktree'));
  const worktreeCommands = buildCountingRunner(held.runner, (argv) => argv.includes('worktree'));

  const buildOptions = (worktree: string) => ({
    runner: worktreeCommands.runner,
    files: buildFakeReviewFiles(),
    repoDir: repo.path,
    lockKey,
    worktree,
    head: repo.commits[0] ?? '',
    config: BUILT_IN_DEFAULTS,
    agentConfigPaths: [],
    logger: ctx.logger,
  });

  const both = Promise.all([
    removeReviewWorktree(buildOptions(finished)),
    createReviewWorktree(buildOptions(starting)),
  ]);

  await setImmediate();

  held.release();

  await both;

  const listed = await ctx.runner.run(['git', 'worktree', 'list', '--porcelain'], {
    cwd: repo.path,
  });

  expect({
    peak: worktreeCommands.readPeak(),
    worktrees: listed.stdout
      .split('\n')
      .filter((line) => line.startsWith('worktree '))
      .map((line) => line.slice('worktree '.length)),
  }).toStrictEqual({ peak: 1, worktrees: [repo.path, starting] });
});
