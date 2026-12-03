import { expect, mock, test } from 'bun:test';
import type { ProgramResult, RunProgram } from '../run-program.ts';
import { runPublishCLIStep } from './run-publish-cli-step';

function setupTest(publish?: ProgramResult) {
  const tarball = '/work/cli-tarball/noslop-cli-2.0.1.tgz';

  const answers: Readonly<Record<string, ProgramResult>> = {
    [`tar -xOf ${tarball} package/package.json`]: {
      exitCode: 0,
      stdout: JSON.stringify({ name: '@demo/cli', version: '2.0.1' }),
      stderr: '',
    },
    'npm view @demo/cli@2.0.1 version': {
      exitCode: 1,
      stdout: '',
      stderr: 'npm error code E404\n',
    },
    [`npm publish ${tarball} --provenance --access public --ignore-scripts`]: publish ?? {
      exitCode: 0,
      stdout: '',
      stderr: '',
    },
  };

  const runProgram = mock<RunProgram>(
    (argv) =>
      answers[argv.join(' ')] ?? { exitCode: 127, stdout: '', stderr: 'command not found\n' },
  );

  const writeStdout = mock<(text: string) => void>(() => {});
  const writeStderr = mock<(text: string) => void>(() => {});

  return {
    tarball,
    runProgram,
    writeStdout,
    writeStderr,
    run: (argv: readonly string[]) =>
      runPublishCLIStep(argv, {
        env: { PATH: '/usr/bin' },
        runProgram,
        writeStdout,
        writeStderr,
      }),
  };
}

test.each([
  { label: 'no tarball', argv: [] },
  { label: '--help', argv: ['--help'] },
  { label: 'a second tarball', argv: ['/work/a.tgz', '/work/b.tgz'] },
])('it fails with the usage for $label', (row) => {
  const ctx = setupTest();

  expect(ctx.run(row.argv)).toBe(1);

  expect(ctx.writeStderr).toHaveBeenCalledExactlyOnceWith(
    'usage: run-publish-cli-step.ts <tarball>\n',
  );

  expect(ctx.runProgram).not.toHaveBeenCalled();
  expect(ctx.writeStdout).not.toHaveBeenCalled();
});

test('it publishes the tarball and prints what npm printed', () => {
  const ctx = setupTest({ exitCode: 0, stdout: '+ @demo/cli@2.0.1\n', stderr: '' });

  expect(ctx.run([ctx.tarball])).toBe(0);

  expect(ctx.writeStdout).toHaveBeenCalledExactlyOnceWith(
    '+ @demo/cli@2.0.1\npublished @demo/cli@2.0.1\n',
  );
});

test('it fails with the publish error when npm refuses the package', () => {
  const ctx = setupTest({ exitCode: 1, stdout: '', stderr: 'npm error code E403\n' });

  expect(ctx.run([ctx.tarball])).toBe(1);

  expect(ctx.writeStderr).toHaveBeenCalledExactlyOnceWith(
    `publish-cli: npm publish ${ctx.tarball} --provenance --access public --ignore-scripts exited with 1: npm error code E403\n`,
  );
});
