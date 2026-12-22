import { expect, test } from 'bun:test';
import { updateEnv } from '@zgeoff/testing';
import { createTempDir } from '@zgeoff/testing/fs';
import { createTestRunner } from './create-test-runner';

function setupTest() {
  return { directory: createTempDir('test-runner').path, runner: createTestRunner() };
}

test('it returns the exit status and both output streams', async () => {
  const ctx = setupTest();

  const result = await ctx.runner.run(['sh', '-c', 'echo out; echo err >&2; exit 3'], {
    cwd: ctx.directory,
  });

  expect(result).toStrictEqual({
    exitCode: 3,
    stdout: 'out\n',
    stderr: 'err\n',
    timedOut: false,
    durationMs: expect.toBeWithin(0, 10_000),
  });
});

test('it passes stdin and the given environment to the process', async () => {
  const ctx = setupTest();

  const result = await ctx.runner.run(['sh', '-c', 'cat; echo " $NOSLOP_RUNNER_TEST"'], {
    cwd: ctx.directory,
    stdin: 'the prompt',
    env: { NOSLOP_RUNNER_TEST: 'set' },
  });

  expect(result.stdout).toBe('the prompt set\n');
});

test("it leaves out a git hook's repo variables", async () => {
  const ctx = setupTest();

  updateEnv('GIT_DIR', '/elsewhere/.git');

  const result = await ctx.runner.run(['sh', '-c', 'echo "$GIT_DIR"'], {
    cwd: ctx.directory,
  });

  expect(result.stdout).toBe('\n');
});

test('it throws on a process that runs past its timeout', async () => {
  const ctx = setupTest();

  await expect(
    ctx.runner.run(['sleep', '30'], { cwd: ctx.directory, timeoutMs: 100 }),
  ).rejects.toThrow(/did not exit in 100 ms/u);
});
