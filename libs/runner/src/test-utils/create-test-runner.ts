import { run } from '@zgeoff/testing/process';
import { buildChildEnv } from '../build-child-env';
import type { RunOptions, RunResult, Runner } from '../types';

// A runner for the tests of a package that may not import the process adapter. A run past its
// timeout throws, where the adapter's runner returns it as timed out.
export function createTestRunner(): Runner {
  return { run: runTestProcess };
}

async function runTestProcess(argv: readonly string[], options: RunOptions): Promise<RunResult> {
  const startedAt = performance.now();

  const result = await run(argv, {
    cwd: options.cwd,
    env: { ...readDroppedEnv(), ...options.env },
    ...(options.stdin === undefined ? {} : { input: options.stdin }),
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
  });

  return { ...result, timedOut: false, durationMs: Math.round(performance.now() - startedAt) };
}

// The kit's run adds to the test process's environment, and an undefined value drops a variable.
function readDroppedEnv(): Record<string, undefined> {
  const kept = buildChildEnv(process.env);

  return Object.fromEntries(
    Object.keys(process.env)
      .filter((name) => !(name in kept))
      .map((name) => [name, undefined]),
  );
}
