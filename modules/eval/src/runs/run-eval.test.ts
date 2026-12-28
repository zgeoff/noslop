import { expect, mock, onTestFinished, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Runner } from '@noslop/runner';
import { createFixtureRepo } from '@noslop/runner/test-utils/create-fixture-repo';
import { createTestRunner } from '@noslop/runner/test-utils/create-test-runner';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import type { Case } from '../corpus/case';
import type { CaseReview } from '../types';
import { runEval } from './run-eval';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), `${readRunFolderPrefix('')}noslop-run-eval-`));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return {
    directory,
    workDir: join(directory, 'work'),
    runner: createTestRunner(),
    files: { remove: (path: string) => rm(path, { recursive: true, force: true }) },
  };
}

test('it reviews each case in a detached worktree of its head and removes the worktree', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'a.ts': 'export const a = 1;\n' } },
    { message: 'head', files: { 'a.ts': 'export const a = 2;\n' } },
  ]);

  const corpusCase: Case = {
    id: 'case-1',
    repo: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    title: 'feat: head',
    body: '',
    findings: [],
    escapes: [],
  };

  const review: CaseReview = {
    findings: [],
    failed: false,
    tokens: { input: 10, cachedInput: 50, cacheWrite: 0, output: 2 },
    durationMs: 5,
    calls: 1,
    depth: 'standard',
  };

  const reviewCase = mock(() => Promise.resolve(review));

  const runs = await runEval({
    cases: [corpusCase],
    reviewer: { id: 'stub', reviewCase },
    runner: ctx.runner,
    files: ctx.files,
    workDir: ctx.workDir,
    parallel: 1,
  });

  expect(runs).toStrictEqual([{ caseID: 'case-1', review }]);
  expect(reviewCase).toHaveBeenCalledExactlyOnceWith(corpusCase, join(ctx.workDir, 'case-1-stub'));

  const left = await Bun.file(join(ctx.workDir, 'case-1-stub', '.git')).exists();

  expect(left).toBe(false);
});

test("it removes the reviewer's agent config from the worktree before the review", async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'a.ts': 'export const a = 1;\n' } },
    {
      message: 'head',
      files: { 'a.ts': 'export const a = 2;\n', '.tool/config.toml': 'x = 1\n' },
    },
  ]);

  const seen: string[] = [];

  await runEval({
    cases: [
      {
        id: 'case-1',
        repo: repo.path,
        base: repo.commits[0] ?? '',
        head: repo.commits[1] ?? '',
        title: 'feat: head',
        body: '',
        findings: [],
        escapes: [],
      },
    ],
    reviewer: {
      id: 'stub',
      agentConfigPaths: ['.tool'],
      reviewCase: async (_, worktree) => {
        seen.push(...(await readdir(worktree)));

        return {
          findings: [],
          failed: false,
          tokens: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 },
          durationMs: 1,
          calls: 1,
          depth: 'light',
        };
      },
    },
    runner: ctx.runner,
    files: ctx.files,
    workDir: ctx.workDir,
    parallel: 1,
  });

  expect(seen.toSorted()).toStrictEqual(['.git', 'a.ts']);
});

test('it replays cases at once and keeps their order when a later case ends first', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'a.ts': 'export const a = 1;\n' } },
    { message: 'head', files: { 'a.ts': 'export const a = 2;\n' } },
  ]);

  const review: CaseReview = {
    findings: [],
    failed: false,
    tokens: { input: 10, cachedInput: 50, cacheWrite: 0, output: 2 },
    durationMs: 5,
    calls: 1,
    depth: 'standard',
  };

  const firstEnd = Promise.withResolvers<null>();

  const waits: Record<string, Promise<null>> = {
    'case-1': firstEnd.promise,
    'case-2': Promise.resolve(null),
  };

  const ended: string[] = [];

  const runs = await runEval({
    cases: [
      {
        id: 'case-1',
        repo: repo.path,
        base: repo.commits[0] ?? '',
        head: repo.commits[1] ?? '',
        title: 'feat: head',
        body: '',
        findings: [],
        escapes: [],
      },
      {
        id: 'case-2',
        repo: repo.path,
        base: repo.commits[0] ?? '',
        head: repo.commits[1] ?? '',
        title: 'feat: head',
        body: '',
        findings: [],
        escapes: [],
      },
    ],
    reviewer: {
      id: 'stub',
      reviewCase: async (corpusCase) => {
        await waits[corpusCase.id];

        return review;
      },
    },
    runner: ctx.runner,
    files: ctx.files,
    workDir: ctx.workDir,
    parallel: 2,
    onCase: (run) => {
      ended.push(run.caseID);
      firstEnd.resolve(null);
    },
  });

  expect(ended).toStrictEqual(['case-2', 'case-1']);
  expect(runs.map((run) => run.caseID)).toStrictEqual(['case-1', 'case-2']);
});

test('it adds and removes the worktrees of cases on one repo one at a time', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'a.ts': 'export const a = 1;\n' } },
    { message: 'head', files: { 'a.ts': 'export const a = 2;\n' } },
  ]);

  const worktreeCommands = { running: 0, most: 0 };

  const runner: Runner = {
    run: async (argv, runOptions) => {
      const isWorktreeCommand = argv.includes('worktree');

      if (isWorktreeCommand) {
        worktreeCommands.running += 1;
        worktreeCommands.most = Math.max(worktreeCommands.most, worktreeCommands.running);
      }

      try {
        return await ctx.runner.run(argv, runOptions);
      } finally {
        if (isWorktreeCommand) {
          worktreeCommands.running -= 1;
        }
      }
    },
  };

  const review: CaseReview = {
    findings: [],
    failed: false,
    tokens: { input: 10, cachedInput: 50, cacheWrite: 0, output: 2 },
    durationMs: 5,
    calls: 1,
    depth: 'standard',
  };

  const runs = await runEval({
    cases: ['case-1', 'case-2', 'case-3', 'case-4'].map((id) => ({
      id,
      repo: repo.path,
      base: repo.commits[0] ?? '',
      head: repo.commits[1] ?? '',
      title: 'feat: head',
      body: '',
      findings: [],
      escapes: [],
    })),
    reviewer: { id: 'stub', reviewCase: () => Promise.resolve(review) },
    runner,
    files: ctx.files,
    workDir: ctx.workDir,
    parallel: 4,
  });

  expect({ most: worktreeCommands.most, runs }).toStrictEqual({
    most: 1,
    runs: [
      { caseID: 'case-1', review },
      { caseID: 'case-2', review },
      { caseID: 'case-3', review },
      { caseID: 'case-4', review },
    ],
  });
});

test('it hands a reviewer that checks out the head itself the repo and adds no worktree', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'a.ts': 'export const a = 1;\n' } },
    { message: 'head', files: { 'a.ts': 'export const a = 2;\n' } },
  ]);

  const corpusCase: Case = {
    id: 'case-1',
    repo: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    title: 'feat: head',
    body: '',
    findings: [],
    escapes: [],
  };

  const reviewCase = mock(() =>
    Promise.resolve({
      findings: [],
      failed: false,
      tokens: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 },
      durationMs: 1,
      calls: 1,
      depth: 'light' as const,
    }),
  );

  await runEval({
    cases: [corpusCase],
    reviewer: { id: 'self', needsWorktree: false, reviewCase },
    runner: ctx.runner,
    files: ctx.files,
    workDir: ctx.workDir,
    parallel: 1,
  });

  const made = await Bun.file(join(ctx.workDir, 'case-1-self', '.git')).exists();

  expect(reviewCase).toHaveBeenCalledExactlyOnceWith(corpusCase, repo.path);
  expect(made).toBe(false);
});

test('it records a failed review and reports it when the repo does not exist', async () => {
  const ctx = await setupTest();

  const onCase = mock(() => {});

  const runs = await runEval({
    cases: [
      {
        id: 'case-1',
        repo: join(ctx.directory, 'missing'),
        base: 'a'.repeat(40),
        head: 'b'.repeat(40),
        title: 'feat: gone',
        body: '',
        findings: [],
        escapes: [],
      },
    ],
    reviewer: { id: 'stub', reviewCase: mock() },
    runner: ctx.runner,
    files: ctx.files,
    workDir: ctx.workDir,
    parallel: 1,
    onCase,
  });

  expect(runs.map((run) => run.review.failed)).toStrictEqual([true]);
  expect(onCase).toHaveBeenCalledExactlyOnceWith(runs[0]);
});

test('it records a failed review when the head is not in the repo', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'a.ts': 'export const a = 1;\n' } },
  ]);

  const runs = await runEval({
    cases: [
      {
        id: 'case-1',
        repo: repo.path,
        base: repo.commits[0] ?? '',
        head: 'f'.repeat(40),
        title: 'feat: gone',
        body: '',
        findings: [],
        escapes: [],
      },
    ],
    reviewer: { id: 'stub', reviewCase: mock() },
    runner: ctx.runner,
    files: ctx.files,
    workDir: ctx.workDir,
    parallel: 1,
  });

  expect(runs).toStrictEqual([
    {
      caseID: 'case-1',
      review: {
        findings: [],
        failed: true,
        tokens: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 },
        durationMs: 0,
        calls: 0,
        depth: null,
      },
    },
  ]);
});

test('it records a failed review and removes the worktree when the reviewer throws', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'a.ts': 'export const a = 1;\n' } },
    { message: 'head', files: { 'a.ts': 'export const a = 2;\n' } },
  ]);

  const runs = await runEval({
    cases: [
      {
        id: 'case-1',
        repo: repo.path,
        base: repo.commits[0] ?? '',
        head: repo.commits[1] ?? '',
        title: 'feat: head',
        body: '',
        findings: [],
        escapes: [],
      },
    ],
    reviewer: { id: 'stub', reviewCase: () => Promise.reject(new Error('the model call failed')) },
    runner: ctx.runner,
    files: ctx.files,
    workDir: ctx.workDir,
    parallel: 1,
  });

  const left = await Bun.file(join(ctx.workDir, 'case-1-stub', '.git')).exists();

  expect(runs).toStrictEqual([
    {
      caseID: 'case-1',
      review: {
        findings: [],
        failed: true,
        tokens: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 },
        durationMs: 0,
        calls: 0,
        depth: null,
      },
    },
  ]);

  expect(left).toBe(false);
});

test('it records a failed review when a reviewer that checks out the head itself throws', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'a.ts': 'export const a = 1;\n' } },
    { message: 'head', files: { 'a.ts': 'export const a = 2;\n' } },
  ]);

  const runs = await runEval({
    cases: [
      {
        id: 'case-1',
        repo: repo.path,
        base: repo.commits[0] ?? '',
        head: repo.commits[1] ?? '',
        title: 'feat: head',
        body: '',
        findings: [],
        escapes: [],
      },
    ],
    reviewer: {
      id: 'self',
      needsWorktree: false,
      reviewCase: () => Promise.reject(new Error('the model call failed')),
    },
    runner: ctx.runner,
    files: ctx.files,
    workDir: ctx.workDir,
    parallel: 1,
  });

  expect(runs).toStrictEqual([
    {
      caseID: 'case-1',
      review: {
        findings: [],
        failed: true,
        tokens: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 },
        durationMs: 0,
        calls: 0,
        depth: null,
      },
    },
  ]);
});
