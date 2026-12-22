import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readdir, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFixtureRepo } from '@noslop/runner/test-utils/create-fixture-repo';
import { createTestRunner } from '@noslop/runner/test-utils/create-test-runner';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { removeAgentConfig } from './remove-agent-config';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), `${readRunFolderPrefix('')}noslop-agent-config-`));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return {
    directory,
    runner: createTestRunner(),
    files: { remove: (path: string) => rm(path, { recursive: true, force: true }) },
  };
}

test('it removes a config folder and shows no deletion in git', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: { 'a.ts': '1\n', '.tool/config.toml': 'x = 1\n', '.tool/rules/a.rules': 'a\n' },
    },
  ]);

  await removeAgentConfig({
    runner: ctx.runner,
    files: ctx.files,
    worktree: repo.path,
    paths: ['.tool', '.other'],
  });

  const left = await readdir(repo.path);
  const status = await ctx.runner.run(['git', 'status', '--porcelain'], { cwd: repo.path });

  expect(left.toSorted()).toStrictEqual(['.git', 'a.ts']);
  expect(status.stdout).toBe('');
});

test('it removes a config path that is a file', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'a.ts': '1\n', '.tool': 'x' } },
  ]);

  await removeAgentConfig({
    runner: ctx.runner,
    files: ctx.files,
    worktree: repo.path,
    paths: ['.tool'],
  });

  const left = await readdir(repo.path);

  expect(left.toSorted()).toStrictEqual(['.git', 'a.ts']);
});

test('it removes a config path that is a symlink and leaves what it points at', async () => {
  const ctx = await setupTest();
  const repo = await createFixtureRepo([{ message: 'base', files: { 'a.ts': '1\n' } }]);

  await Bun.write(join(ctx.directory, 'outside', 'config.toml'), 'x = 1\n');

  await symlink(join(ctx.directory, 'outside'), join(repo.path, '.tool'));

  await removeAgentConfig({
    runner: ctx.runner,
    files: ctx.files,
    worktree: repo.path,
    paths: ['.tool'],
  });

  const left = await readdir(repo.path);
  const outside = await readdir(join(ctx.directory, 'outside'));

  expect(left.toSorted()).toStrictEqual(['.git', 'a.ts']);
  expect(outside).toStrictEqual(['config.toml']);
});

test('it shows no deletion in git for a file name that is not UTF-8', async () => {
  const ctx = await setupTest();
  const repo = await createFixtureRepo([{ message: 'base', files: { 'a.ts': '1\n' } }]);

  await ctx.runner.run(
    ['sh', '-c', String.raw`mkdir .tool && : > "$(printf '.tool/caf\351')" && git add .tool`],
    { cwd: repo.path },
  );

  await ctx.runner.run(
    [
      'git',
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.com',
      'commit',
      '-qm',
      'b',
    ],
    { cwd: repo.path },
  );

  await removeAgentConfig({
    runner: ctx.runner,
    files: ctx.files,
    worktree: repo.path,
    paths: ['.tool'],
  });

  const status = await ctx.runner.run(['git', 'status', '--porcelain'], { cwd: repo.path });
  const listed = await ctx.runner.run(['git', 'ls-files', '-t'], { cwd: repo.path });

  expect({ status: status.stdout, listed: listed.stdout }).toStrictEqual({
    status: '',
    listed: 'S ".tool/caf\\351"\nH a.ts\n',
  });
});

test('it rejects a worktree that git cannot read', async () => {
  const ctx = await setupTest();

  await expect(
    removeAgentConfig({
      runner: ctx.runner,
      files: ctx.files,
      worktree: ctx.directory,
      paths: ['.tool'],
    }),
  ).rejects.toThrowWithMessage(Error, /^git ls-files failed in the review worktree: /u);
});
