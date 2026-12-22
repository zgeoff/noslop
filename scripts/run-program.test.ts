import { expect, test } from 'bun:test';
import { runProgram } from './run-program';

test('it reports a program that a signal ended as failed', () => {
  const result = runProgram(['sh', '-c', 'kill -KILL $$'], {
    cwd: import.meta.dir,
    env: { PATH: process.env['PATH'] },
  });

  expect(result).toStrictEqual({ exitCode: 1, stdout: '', stderr: '' });
});
