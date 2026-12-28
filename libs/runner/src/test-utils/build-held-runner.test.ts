import { expect, test } from 'bun:test';
import type { RunResult } from '../types';
import { buildHeldRunner } from './build-held-runner';
import { createTestRunner } from './create-test-runner';

test('it runs a held run only after release, and other runs at once', async () => {
  const held = buildHeldRunner(createTestRunner(), (argv) => argv[1] === 'held');
  const events: string[] = [];

  const recordHeld = async (): Promise<RunResult> => {
    const result = await held.runner.run(['echo', 'held'], { cwd: '/' });

    events.push(result.stdout.trim());

    return result;
  };

  const heldRun = recordHeld();

  const passed = await held.runner.run(['echo', 'passed'], { cwd: '/' });

  events.push(passed.stdout.trim());
  held.release();

  await heldRun;

  expect(events).toStrictEqual(['passed', 'held']);
});
