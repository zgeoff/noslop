import { expect, mock, test } from 'bun:test';
import type { ProgramResult, RunProgram } from '../run-program.ts';
import { runCLIPublish } from './run-cli-publish';

interface TestOptions {
  readonly tarball?: string;
  readonly manifest?: ProgramResult;
  readonly npmView?: ProgramResult;
  readonly publish?: ProgramResult;
}

function setupTest(options: Readonly<TestOptions> = {}) {
  const tarball = options.tarball ?? '/work/cli-tarball/noslop-cli-2.0.1.tgz';

  const answers: Readonly<Record<string, ProgramResult>> = {
    [`tar -xOf ${tarball} package/package.json`]: options.manifest ?? {
      exitCode: 0,
      stdout: JSON.stringify({ name: '@demo/cli', version: '2.0.1' }),
      stderr: '',
    },
    'npm view @demo/cli@2.0.1 version': options.npmView ?? {
      exitCode: 1,
      stdout: '',
      stderr: 'npm error code E404\n',
    },
    [`npm publish ${tarball} --provenance --access public --ignore-scripts`]: options.publish ?? {
      exitCode: 0,
      stdout: '+ @demo/cli@2.0.1\n',
      stderr: '',
    },
  };

  const runProgram = mock<RunProgram>(
    (argv) =>
      answers[argv.join(' ')] ?? { exitCode: 127, stdout: '', stderr: 'command not found\n' },
  );

  return {
    tarball,
    runProgram,
    publish: () => runCLIPublish({ tarball, env: { PATH: '/usr/bin' }, runProgram }),
  };
}

test('it publishes the tarball of a version npm lacks, with provenance and no scripts', () => {
  const ctx = setupTest();

  expect(ctx.publish()).toStrictEqual({
    published: true,
    spec: '@demo/cli@2.0.1',
    log: '+ @demo/cli@2.0.1\n',
  });

  const programOptions = { cwd: '/work/cli-tarball', env: { PATH: '/usr/bin' } };

  expect(ctx.runProgram.mock.calls).toStrictEqual([
    [['tar', '-xOf', ctx.tarball, 'package/package.json'], programOptions],
    [['npm', 'view', '@demo/cli@2.0.1', 'version'], programOptions],
    [
      ['npm', 'publish', ctx.tarball, '--provenance', '--access', 'public', '--ignore-scripts'],
      programOptions,
    ],
  ]);
});

test('it runs no bun program, so nothing packs or installs while it holds the token', () => {
  const ctx = setupTest();

  ctx.publish();

  expect(ctx.runProgram.mock.calls.map(([argv]) => argv[0])).not.toContain('bun');
});

test('it resolves a relative tarball path before it reads or publishes it', () => {
  const ctx = setupTest();

  expect(() =>
    runCLIPublish({
      tarball: 'dist/cli-tarball/noslop-cli-2.0.1.tgz',
      env: { PATH: '/usr/bin' },
      runProgram: ctx.runProgram,
    }),
  ).toThrow(/^tar -xOf \/.*\/dist\/cli-tarball\/noslop-cli-2\.0\.1\.tgz package\/package\.json/u);
});

test('it skips a version npm holds already', () => {
  const ctx = setupTest({ npmView: { exitCode: 0, stdout: '2.0.1\n', stderr: '' } });

  expect(ctx.publish()).toStrictEqual({ published: false, spec: '@demo/cli@2.0.1', log: '' });
  expect(ctx.runProgram).toHaveBeenCalledTimes(2);
});

test('it fails with npm stderr when the publish fails', () => {
  const ctx = setupTest({ publish: { exitCode: 1, stdout: '', stderr: 'npm error code E403\n' } });

  expect(() => ctx.publish()).toThrowWithMessage(
    Error,
    /npm publish .* exited with 1: npm error code E403/u,
  );
});

test('it fails when the tarball holds no readable manifest', () => {
  const ctx = setupTest({
    manifest: { exitCode: 2, stdout: '', stderr: 'tar: not found in archive\n' },
  });

  expect(() => ctx.publish()).toThrowWithMessage(
    Error,
    /tar -xOf .* exited with 2: tar: not found in archive/u,
  );
});

test('it refuses a package manifest without a version', () => {
  const ctx = setupTest({
    manifest: { exitCode: 0, stdout: JSON.stringify({ name: '@demo/cli' }), stderr: '' },
  });

  expect(() => ctx.publish()).toThrowWithMessage(Error, /holds no name and version/u);
});
