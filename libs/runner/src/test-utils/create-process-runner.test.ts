import { expect, test } from 'bun:test';
import { createTempDir } from '@zgeoff/testing/fs';
import { createProcessRunner } from './create-process-runner';

function setupTest() {
  const directory = createTempDir('process-runner');

  return { directory: directory.path, runner: createProcessRunner() };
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

test('it stops a process that runs past its timeout', async () => {
  const ctx = setupTest();

  const result = await ctx.runner.run(['sleep', '30'], { cwd: ctx.directory, timeoutMs: 100 });

  expect(result.timedOut).toBe(true);
});
