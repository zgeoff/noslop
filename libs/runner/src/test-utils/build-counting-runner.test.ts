import { expect, test } from 'bun:test';
import { buildCountingRunner } from './build-counting-runner';
import { createTestRunner } from './create-test-runner';

test('it counts the runs in flight at once as its peak', async () => {
  const counting = buildCountingRunner(createTestRunner());

  await Promise.all([
    counting.runner.run(['sleep', '0.2'], { cwd: '/' }),
    counting.runner.run(['sleep', '0.2'], { cwd: '/' }),
    counting.runner.run(['sleep', '0.2'], { cwd: '/' }),
  ]);

  expect(counting.readPeak()).toBe(3);
});

test('it counts runs one after another as a peak of one', async () => {
  const counting = buildCountingRunner(createTestRunner());

  await counting.runner.run(['true'], { cwd: '/' });
  await counting.runner.run(['true'], { cwd: '/' });

  expect(counting.readPeak()).toBe(1);
});

test('it returns what the wrapped runner returns', async () => {
  const counting = buildCountingRunner(createTestRunner());

  const result = await counting.runner.run(['echo', 'header'], { cwd: '/' });

  expect(result.stdout).toBe('header\n');
});

test('it counts only the runs that its check picks', async () => {
  const counting = buildCountingRunner(createTestRunner(), (argv) => argv[0] === 'sleep');

  await Promise.all([
    counting.runner.run(['sleep', '0.2'], { cwd: '/' }),
    counting.runner.run(['true'], { cwd: '/' }),
    counting.runner.run(['true'], { cwd: '/' }),
  ]);

  expect(counting.readPeak()).toBe(1);
});

test('it counts the finished runs that its check picks', async () => {
  const counting = buildCountingRunner(createTestRunner(), (argv) => argv[0] === 'echo');

  await counting.runner.run(['echo', 'one'], { cwd: '/' });
  await counting.runner.run(['echo', 'two'], { cwd: '/' });
  await counting.runner.run(['true'], { cwd: '/' });

  expect(counting.readFinished()).toBe(2);
});
