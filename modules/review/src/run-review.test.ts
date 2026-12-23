import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { getLogger } from '@logtape/logtape';
import { BUILT_IN_DEFAULTS } from '@noslop/config';
import type { ReviewAdapter, SpecialChange } from '@noslop/contract';
import { LENS_IDS } from '@noslop/contract';
import { buildStubAdapter } from '@noslop/contract/test-utils/build-stub-adapter';
import { buildFindingID } from '@noslop/findings';
import { createFixtureRepo } from '@noslop/runner/test-utils/create-fixture-repo';
import { createTestRunner } from '@noslop/runner/test-utils/create-test-runner';
import { createFakeClock } from '@zgeoff/testing/clock';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import type { RunReviewOptions } from './run-review';
import { runReview } from './run-review';
import { buildFakeReviewFiles } from './test-utils/build-fake-review-files';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), `${readRunFolderPrefix('')}noslop-review-`));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const deps = {
    runner: createTestRunner(),
    files: buildFakeReviewFiles(),
    clock: createFakeClock({ startMs: Date.UTC(2026, 0, 2, 3, 4, 5) }),
    logger: getLogger(['test']),
  };

  // Runs the static checks alone, with every lens off.
  const runStaticReview = (
    options: Pick<RunReviewOptions, 'repoDir' | 'base' | 'head' | 'config'> &
      Partial<RunReviewOptions>,
  ) =>
    runReview({
      ...deps,
      repo: 'example/app',
      configHash: 'hash',
      rules: null,
      adapter: buildStubAdapter({}).adapter,
      tempDir: directory,
      cache: null,
      title: 'Change the app',
      body: '',
      linkedIssue: null,
      pullRequest: null,
      isPush: false,
      pastEscapes: [],
      ...options,
      config: {
        ...options.config,
        lenses: Object.fromEntries(LENS_IDS.map((lens) => [lens, { enabled: false }])),
      },
    });

  return { directory, ...deps, runStaticReview };
}

test('it reviews a small change at Light and reports the finding of its one call', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/total.ts': 'export const zero = 0;\n' } },
    {
      message: 'head',
      files: {
        'src/total.ts': [
          'export const zero = 0;',
          '',
          'export function total(items: number[]): number {',
          '  return items.slice(1).reduce((sum, item) => sum + item, 0);',
          '}',
          '',
        ].join('\n'),
      },
    },
  ]);

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [
            {
              title: 'Count the first item in the total',
              body: 'The slice drops the first item, so the total is short by it.',
              anchor: { path: 'src/total.ts', startLine: 4, endLine: 4 },
              secondLocation: null,
              severity: 'P2',
              criterion: 'wrong-behaviour-edge-path',
              rule: null,
              ruleQuote: null,
              verdict: 'CONFIRMED',
              unverifiedFact: null,
              missingChange: false,
              fix: 'Reduce over the whole list.',
            },
          ],
          'naming-shape-and-comments': [],
          tests: [],
        },
      },
    ],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/total',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Add the total',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect([
    run.result.depth,
    run.result.lenses,
    run.result.calls.map((call) => [call.id, call.status, call.attempts]),
    run.result.findings.map((finding) => [finding.title, finding.anchor, finding.writtenByChange]),
    run.result.failedCalls,
  ]).toStrictEqual([
    'light',
    ['correctness', 'naming-shape-and-comments', 'tests'],
    [['light', 'ok', 1]],
    [
      [
        'Count the first item in the total',
        { path: 'src/total.ts', startLine: 4, endLine: 4 },
        true,
      ],
    ],
    [],
  ]);

  expect([run.result.startedAt, run.result.endedAt]).toStrictEqual([
    '2026-01-02T03:04:05.000Z',
    '2026-01-02T03:04:05.000Z',
  ]);
});

test('it merges the findings that the merge pass groups into the one with the higher severity', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/queue.ts': 'export const queue: string[] = [];\n' } },
    {
      message: 'head',
      files: {
        'src/queue.ts': [
          'export const queue: string[] = [];',
          '',
          'export function flush(write: (items: string[]) => void): void {',
          '  queue.length = 0;',
          '  write(queue);',
          '}',
          '',
        ].join('\n'),
      },
    },
  ]);

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [
            {
              title: 'Write the queue before emptying it',
              body: 'The function empties the queue, then writes the empty list.',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 5 },
              secondLocation: null,
              severity: 'P1',
              criterion: 'data-loss',
              rule: null,
              ruleQuote: null,
              verdict: 'CONFIRMED',
              unverifiedFact: null,
              missingChange: false,
              fix: null,
            },
          ],
          'naming-shape-and-comments': [
            {
              title: 'Keep the items flush is meant to write',
              body: 'The write receives the list after it is cleared.',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 4 },
              secondLocation: null,
              severity: 'P2',
              criterion: 'wrong-behaviour-edge-path',
              rule: null,
              ruleQuote: null,
              verdict: 'CONFIRMED',
              unverifiedFact: null,
              missingChange: false,
              fix: null,
            },
          ],
          tests: [],
        },
      },
    ],
    merge: [
      {
        groups: [
          [
            buildFindingID(
              'naming-shape-and-comments',
              'src/queue.ts',
              'wrong-behaviour-edge-path',
              'Keep the items flush is meant to write',
            ),
            buildFindingID(
              'correctness',
              'src/queue.ts',
              'data-loss',
              'Write the queue before emptying it',
            ),
          ],
        ],
      },
    ],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/queue',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: BUILT_IN_DEFAULTS,
    mergeModel: 'small-model',
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Flush the queue',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(run.result.findings.map((finding) => [finding.lens, finding.severity])).toStrictEqual([
    ['correctness', 'P1'],
  ]);

  expect(
    run.result.calls.map((call) => [call.id, call.status, call.model, call.effort]),
  ).toStrictEqual([
    ['light', 'ok', null, 'low'],
    ['merge', 'ok', 'small-model', 'low'],
  ]);
});

test('it runs no merge pass when the config turns it off', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/queue.ts': 'export const queue: string[] = [];\n' } },
    {
      message: 'head',
      files: {
        'src/queue.ts': [
          'export const queue: string[] = [];',
          '',
          'export function flush(write: (items: string[]) => void): void {',
          '  queue.length = 0;',
          '  write(queue);',
          '}',
          '',
        ].join('\n'),
      },
    },
  ]);

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [
            {
              title: 'Write the queue before emptying it',
              body: 'The function empties the queue, then writes the empty list.',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 5 },
              secondLocation: null,
              severity: 'P1',
              criterion: 'data-loss',
              rule: null,
              ruleQuote: null,
              verdict: 'CONFIRMED',
              unverifiedFact: null,
              missingChange: false,
              fix: null,
            },
          ],
          'naming-shape-and-comments': [
            {
              title: 'Keep the items flush is meant to write',
              body: 'The write receives the list after it is cleared.',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 4 },
              secondLocation: null,
              severity: 'P2',
              criterion: 'wrong-behaviour-edge-path',
              rule: null,
              ruleQuote: null,
              verdict: 'CONFIRMED',
              unverifiedFact: null,
              missingChange: false,
              fix: null,
            },
          ],
          tests: [],
        },
      },
    ],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/queue',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: { ...BUILT_IN_DEFAULTS, mergePass: { enabled: false, effort: 'low' } },
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Flush the queue',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(stub.requests.map((request) => request.callID)).toStrictEqual(['light']);
  expect(run.result.findings).toHaveLength(2);
});

test('it keeps every finding and records the merge call as failed when the merge pass fails', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/queue.ts': 'export const queue: string[] = [];\n' } },
    {
      message: 'head',
      files: {
        'src/queue.ts': [
          'export const queue: string[] = [];',
          '',
          'export function flush(write: (items: string[]) => void): void {',
          '  queue.length = 0;',
          '  write(queue);',
          '}',
          '',
        ].join('\n'),
      },
    },
  ]);

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [
            {
              title: 'Write the queue before emptying it',
              body: 'The function empties the queue, then writes the empty list.',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 5 },
              secondLocation: null,
              severity: 'P1',
              criterion: 'data-loss',
              rule: null,
              ruleQuote: null,
              verdict: 'CONFIRMED',
              unverifiedFact: null,
              missingChange: false,
              fix: null,
            },
          ],
          'naming-shape-and-comments': [
            {
              title: 'Keep the items flush is meant to write',
              body: 'The write receives the list after it is cleared.',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 4 },
              secondLocation: null,
              severity: 'P2',
              criterion: 'wrong-behaviour-edge-path',
              rule: null,
              ruleQuote: null,
              verdict: 'CONFIRMED',
              unverifiedFact: null,
              missingChange: false,
              fix: null,
            },
          ],
          tests: [],
        },
      },
    ],
    merge: [{ error: 'codex exited 1 on call merge' }],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/queue',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Flush the queue',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(run.result.findings).toHaveLength(2);

  expect(run.result.calls.map((call) => [call.id, call.status])).toStrictEqual([
    ['light', 'ok'],
    ['merge', 'failed'],
  ]);

  expect(run.result.failedCalls).toStrictEqual([]);
});

test('it keeps the files of the secrets risk class out of the worktree the calls read', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: { 'src/total.ts': 'export const zero = 0;\n', '.env.local': 'TOKEN=example\n' },
    },
    {
      message: 'head',
      files: { 'src/total.ts': 'export const zero = 0;\nexport const one = 1;\n' },
    },
  ]);

  const stub = buildStubAdapter({
    light: [{ findings: { correctness: [], 'naming-shape-and-comments': [], tests: [] } }],
  });

  const removedAtCall: string[][] = [];

  const adapter: ReviewAdapter = {
    ...stub.adapter,
    runCall: (call, adapterContext) => {
      removedAtCall.push(ctx.files.removed.map((path) => relative(call.cwd, path)));

      return stub.adapter.runCall(call, adapterContext);
    },
  };

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/total',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Add one',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  // The fake file store never deletes, so the test checks that the removal was asked for before
  // each call; the filesystem adapter's own tests show that a removal deletes the file.
  expect(removedAtCall).toStrictEqual([['.env.local'], ['.env.local']]);
});

test("it keeps the adapter's agent config of the head out of the worktree the calls read", async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/total.ts': 'export const zero = 0;\n' } },
    {
      message: 'head',
      files: {
        'src/total.ts': 'export const zero = 0;\nexport const one = 1;\n',
        '.tool/config.toml': 'x = 1\n',
      },
    },
  ]);

  const stub = buildStubAdapter({});

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  await runReview({
    runner: ctx.runner,
    files: { ...ctx.files, remove: (path) => rm(path, { recursive: true, force: true }) },
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/total',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: { ...stub.adapter, agentConfigPaths: ['.tool'] },
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Add one',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(stub.seenFiles).toStrictEqual([['src/total.ts'], ['src/total.ts']]);
});

test('it runs no git hook that the head holds', async () => {
  const ctx = await setupTest();

  const marker = join(ctx.directory, 'hook-ran');
  const hook = `#!/bin/sh\ntouch '${marker}'\n`;

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/total.ts': 'export const zero = 0;\n' } },
    {
      message: 'head',
      files: {
        'src/total.ts': 'export const zero = 0;\nexport const one = 1;\n',
        '.tool/config.toml': 'x = 1\n',
        'hooks/post-checkout': hook,
        'hooks/post-index-change': hook,
      },
    },
  ]);

  await ctx.runner.run(
    [
      'sh',
      '-c',
      'chmod +x hooks/* && git add hooks && git -c user.name=Fixture -c user.email=fixture@example.com commit -qm hooks && git config core.hooksPath hooks',
    ],
    { cwd: repo.path },
  );

  const head = await ctx.runner.run(['git', 'rev-parse', 'HEAD'], { cwd: repo.path });

  const stub = buildStubAdapter({});

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  await rm(marker, { force: true });

  await runReview({
    runner: ctx.runner,
    files: { ...ctx.files, remove: (path) => rm(path, { recursive: true, force: true }) },
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/total',
    base: repo.commits[0] ?? '',
    head: head.stdout.trim(),
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: { ...stub.adapter, agentConfigPaths: ['.tool'] },
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Add one',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  const ran = await Bun.file(marker).exists();

  expect(stub.requests).not.toBeEmpty();
  expect(ran).toBeFalse();
});

test('it removes the worktree when its preparation fails', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/total.ts': 'export const zero = 0;\n' } },
    {
      message: 'head',
      files: { 'src/total.ts': 'export const zero = 0;\nexport const one = 1;\n' },
    },
  ]);

  const stub = buildStubAdapter({});

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  await expect(
    runReview({
      runner: ctx.runner,
      files: { ...ctx.files, remove: () => Promise.reject(new Error('the disk is read-only')) },
      clock: ctx.clock,
      repoDir: repo.path,
      repo: 'example/total',
      base: repo.commits[0] ?? '',
      head: repo.commits[1] ?? '',
      config: BUILT_IN_DEFAULTS,
      configHash: 'hash',
      rules: null,
      adapter: { ...stub.adapter, agentConfigPaths: ['.tool'] },
      logger: ctx.logger,
      tempDir: join(ctx.directory, 'temp'),
      cache: null,
      title: 'Add one',
      body: '',
      linkedIssue: null,
      pullRequest: null,
      isPush: false,
      pastEscapes: [],
    }),
  ).rejects.toThrowWithMessage(Error, 'the disk is read-only');

  const worktrees = await ctx.runner.run(['git', 'worktree', 'list', '--porcelain'], {
    cwd: repo.path,
  });

  expect(worktrees.stdout.match(/^worktree /gmu)).toHaveLength(1);
});

test('it removes a submodule folder that the secrets risk class names and runs the calls', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/total.ts': 'export const zero = 0;\n' } },
    {
      message: 'head',
      files: { 'src/total.ts': 'export const zero = 0;\nexport const one = 1;\n' },
    },
  ]);

  await ctx.runner.run(
    [
      'git',
      'update-index',
      '--add',
      '--cacheinfo',
      `160000,${repo.commits[0] ?? ''},secrets-module`,
    ],
    { cwd: repo.path },
  );

  const commit = await ctx.runner.run(
    [
      'git',
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.com',
      'commit',
      '--quiet',
      '-m',
      'Add the secrets module',
    ],
    { cwd: repo.path },
  );

  expect(commit.exitCode).toBe(0);

  const head = await ctx.runner.run(['git', 'rev-parse', 'HEAD'], { cwd: repo.path });

  const stub = buildStubAdapter({});

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/total',
    base: repo.commits[0] ?? '',
    head: head.stdout.trim(),
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Add one',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(stub.requests).not.toBeEmpty();
  expect(ctx.files.removed).toHaveLength(1);
  expect(ctx.files.removed[0]).toEndWith('secrets-module');
});

test('it retries a failed call once and lists a call that fails twice', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/a.ts': 'export const a = 1;\n' } },
    { message: 'head', files: { 'src/a.ts': 'export const a = 2;\n' } },
  ]);

  const stub = buildStubAdapter({
    light: [{ error: 'codex timed out' }, { error: 'codex timed out' }],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/a',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: '',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect([
    run.result.calls.map((call) => [call.id, call.status, call.attempts]),
    run.result.failedCalls,
  ]).toStrictEqual([
    [['light', 'failed', 2]],
    [{ id: 'light', lenses: ['correctness'], reason: 'codex timed out' }],
  ]);
});

test('it keeps the planned order of the calls when they end in another order', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/jobs.ts': 'export const jobs: string[] = [];\n' } },
    {
      message: 'head',
      files: {
        'src/jobs.ts': [
          'export const jobs: string[] = [];',
          '',
          ...Array.from({ length: 420 }, (_, index) => `export const job${index} = ${index};`),
          '',
          'export function clearJobs(): void {',
          '  jobs.length = 0;',
          '}',
          '',
        ].join('\n'),
      },
    },
  ]);

  const stub = buildStubAdapter(
    {
      correctness: [
        {
          findings: {
            correctness: [
              {
                title: 'Keep the jobs a caller still reads',
                body: 'The function empties the shared list, so a caller that holds it sees none.',
                anchor: { path: 'src/jobs.ts', startLine: 75, endLine: 75 },
                secondLocation: null,
                severity: 'P2',
                criterion: 'wrong-behaviour-edge-path',
                rule: null,
                ruleQuote: null,
                verdict: 'CONFIRMED',
                unverifiedFact: null,
                missingChange: false,
                fix: null,
              },
            ],
          },
        },
      ],
      architecture: [{ findings: { 'naming-shape-and-comments': [] } }],
      intent: [{ findings: { tests: [] } }],
    },
    { correctness: 60, architecture: 30 },
  );

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/jobs',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Clear the jobs',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(stub.ended).toStrictEqual(['intent', 'architecture', 'correctness']);

  expect(run.result.calls.map((call) => call.id)).toStrictEqual([
    'architecture',
    'correctness',
    'intent',
  ]);

  expect(run.result.findings.map((finding) => [finding.title, finding.callID])).toStrictEqual([
    ['Keep the jobs a caller still reads', 'correctness'],
  ]);
});

test('it keeps a confirmed P1 at Standard and runs no call past the lens calls', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/jobs.ts': 'export const jobs: string[] = [];\n' } },
    {
      message: 'head',
      files: {
        'src/jobs.ts': [
          'export const jobs: string[] = [];',
          '',
          ...Array.from({ length: 420 }, (_, index) => `export const job${index} = ${index};`),
          '',
          'export function clearJobs(): void {',
          '  jobs.length = 0;',
          "  throw new Error('cleared');",
          '}',
          '',
        ].join('\n'),
      },
    },
  ]);

  const p1 = {
    title: 'Keep the jobs until the write succeeds',
    body: 'The function empties the list before it throws, so the jobs are lost.',
    anchor: { path: 'src/jobs.ts', startLine: 75, endLine: 75 },
    secondLocation: null,
    severity: 'P1',
    criterion: 'data-loss',
    rule: null,
    ruleQuote: null,
    verdict: 'CONFIRMED',
    unverifiedFact: null,
    missingChange: false,
    fix: null,
  } as const;

  const stub = buildStubAdapter({
    correctness: [{ findings: { correctness: [p1], 'failure-handling-and-observability': [] } }],
    architecture: [{ findings: { 'naming-shape-and-comments': [] } }],
    intent: [{ findings: { tests: [] } }],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/jobs',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Clear the jobs',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  const left = await readdir(join(ctx.directory, 'temp'));

  const worktrees = await ctx.runner.run(['git', 'worktree', 'list', '--porcelain'], {
    cwd: repo.path,
  });

  expect([
    run.result.depth,
    run.result.calls.map((call) => [call.id, call.depth, call.effort]),
    run.result.findings.map((finding) => [finding.title, finding.severity]),
  ]).toStrictEqual([
    'standard',
    [
      ['architecture', 'standard', 'medium'],
      ['correctness', 'standard', 'medium'],
      ['intent', 'standard', 'medium'],
    ],
    [['Keep the jobs until the write succeeds', 'P1']],
  ]);

  expect(left).toStrictEqual(['.keep']);
  expect(worktrees.stdout.match(/^worktree /gmu)).toHaveLength(1);
});

test('it runs no call on a release bump', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: { 'package.json': '{\n  "name": "a",\n  "version": "1.0.0"\n}\n' },
    },
    {
      message: 'head',
      files: { 'package.json': '{\n  "name": "a",\n  "version": "1.1.0"\n}\n' },
    },
  ]);

  const stub = buildStubAdapter({});

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/a',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Release 1.1.0',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect([run.result.special, run.result.calls, stub.requests]).toStrictEqual(['release', [], []]);
});

test('it runs only the group calls on a risk class change that holds no finding', async () => {
  const ctx = await setupTest();

  const files = Object.fromEntries(
    ['a', 'b', 'c', 'd', 'e'].map((name) => [`src/auth/${name}.ts`, `export const ${name} = 2;\n`]),
  );

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: Object.fromEntries(Object.keys(files).map((path) => [path, 'export const x = 1;\n'])),
    },
    { message: 'head', files },
  ]);

  const stub = buildStubAdapter({
    correctness: [{ findings: { correctness: [] } }],
    security: [{ findings: { security: [] } }],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/auth',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Rename the auth constants',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(run.result.calls.map((call) => [call.id, call.lenses, call.status])).toStrictEqual([
    ['correctness', ['correctness'], 'ok'],
    ['security', ['security'], 'ok'],
  ]);
});

test('it gives the calls only the reference rules whose globs match a changed path', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/total.ts': 'export const zero = 0;\n' } },
    {
      message: 'head',
      files: {
        'src/total.ts': [
          'export const zero = 0;',
          '',
          'export function total(items: number[]): number {',
          '  return items.reduce((sum, item) => sum + item, 0);',
          '}',
          '',
        ].join('\n'),
      },
    },
  ]);

  const stub = buildStubAdapter({
    light: [{ findings: { correctness: [], 'naming-shape-and-comments': [], tests: [] } }],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/total',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: [
      { name: 'SKILL.md: Naming', body: '1. Start with a verb.', paths: null },
      { name: 'references/ts.md: Types', body: '1. Name each type.', paths: ['**/*.ts'] },
      { name: 'references/nix.md: VM tests', body: '1. Boot once.', paths: ['**/*.nix'] },
    ],
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Add one',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  const prompt = stub.requests[0]?.prompt ?? '';

  expect(prompt).toInclude('<rules-file>\nRules file name: SKILL.md: Naming\n');
  expect(prompt).toInclude('<rules-file>\nRules file name: references/ts.md: Types\n');
  expect(prompt).not.toInclude('references/nix.md');
});

test('it keeps a rule finding that quotes a closing tag word for word from the prompt', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/total.ts': 'export const zero = 0;\n' } },
    {
      message: 'head',
      files: {
        'src/total.ts': [
          'export const zero = 0;',
          '',
          'export function total(items: number[]): number {',
          '  return items.reduce((sum, item) => sum + item, 0);',
          '}',
          '',
        ].join('\n'),
      },
    },
  ]);

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [],
          'naming-shape-and-comments': [
            {
              title: 'End the prompt block with its closing tag',
              body: 'The function builds a block and never closes it.',
              anchor: { path: 'src/total.ts', startLine: 3, endLine: 3 },
              secondLocation: null,
              severity: 'P2',
              criterion: 'taste-rule',
              rule: 'RULES.md',
              ruleQuote: 'End each block with </rules-file> on its own line.',
              verdict: 'CONFIRMED',
              unverifiedFact: null,
              missingChange: false,
              fix: null,
            },
          ],
          tests: [],
        },
      },
    ],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/total',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: [
      {
        name: 'RULES.md',
        body: '## Prompts\n\nEnd each block with </rules-file> on its own line.',
        paths: null,
      },
    ],
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Add one',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(stub.requests[0]?.prompt).toInclude('End each block with </rules-file> on its own line.');
  expect(run.result.findings.map((finding) => finding.rule)).toStrictEqual(['RULES.md: Prompts']);
});

test('it keeps a rule finding from a skill file whose frontmatter holds its own name', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/total.ts': 'export const zero = 0;\n' } },
    {
      message: 'head',
      files: {
        'src/total.ts': [
          'export const zero = 0;',
          '',
          'export function total(items: number[]): number {',
          '  return items.reduce((sum, item) => sum + item, 0);',
          '}',
          '',
        ].join('\n'),
      },
    },
  ]);

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [],
          'naming-shape-and-comments': [
            {
              title: 'Start the function name with a verb',
              body: 'The function name total names a value, not an action.',
              anchor: { path: 'src/total.ts', startLine: 3, endLine: 3 },
              secondLocation: null,
              severity: 'P2',
              criterion: 'taste-rule',
              rule: 'skills/naming/SKILL.md',
              ruleQuote: 'Start each function name with a verb.',
              verdict: 'CONFIRMED',
              unverifiedFact: null,
              missingChange: false,
              fix: null,
            },
          ],
          tests: [],
        },
      },
    ],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/total',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: [
      {
        name: 'skills/naming/SKILL.md',
        body: '---\nname: naming\ndescription: Names for functions.\n---\n\n## Functions\n\nStart each function name with a verb.',
        paths: null,
      },
    ],
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Add one',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(stub.requests[0]?.prompt).toInclude(
    '<rules-file>\nRules file name: skills/naming/SKILL.md\n\n```markdown\n---\nname: naming\n',
  );

  expect(run.result.findings.map((finding) => finding.rule)).toStrictEqual([
    'skills/naming/SKILL.md: Functions',
  ]);
});

test('it runs no call and records no lens as run when the file limit leaves out every file', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'README.txt': 'tables\n' } },
    {
      message: 'head',
      files: {
        'README.txt': 'tables\n',
        'src/table.ts': `export const table = '${'t'.repeat(300_000)}';\n`,
      },
    },
  ]);

  const stub = buildStubAdapter({});

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/tables',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Add the table',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(stub.requests).toStrictEqual([]);
  expect(run.result.calls).toStrictEqual([]);
  expect(run.result.lenses).toStrictEqual([]);
  expect(run.result.notReviewed).toStrictEqual([{ path: 'src/table.ts', reason: 'too-large' }]);
});

test('it records no lens as run when every file overflows a call alone', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/zero.ts': 'export const zero = 0;\n' } },
    {
      message: 'head',
      files: {
        'src/zero.ts': 'export const zero = 0;\n',
        'src/a.ts': `export const a = '${'a'.repeat(400_000)}';\n`,
        'src/b.ts': `export const b = '${'b'.repeat(400_000)}';\n`,
      },
    },
  ]);

  const stub = buildStubAdapter({});

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/tables',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: {
      ...BUILT_IN_DEFAULTS,
      thresholds: { ...BUILT_IN_DEFAULTS.thresholds, maxCallChars: 300_000, maxFileChars: 500_000 },
    },
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Add the tables',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(run.result.calls).toStrictEqual([]);
  expect(run.result.lenses).toStrictEqual([]);

  expect(run.result.notReviewed).toStrictEqual([
    { path: 'src/a.ts', reason: 'too-large' },
    { path: 'src/b.ts', reason: 'too-large' },
  ]);
});

test('it lists a file over the file limit as too large in the review result', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/zero.ts': 'export const zero = 0;\n' } },
    {
      message: 'head',
      files: {
        'src/zero.ts': 'export const zero = 0;\n',
        'src/a.ts': 'export const a = 1;\n',
        'src/big.ts': `export const big = '${'g'.repeat(5000)}';\n`,
      },
    },
  ]);

  const stub = buildStubAdapter({ light: [{ findings: { correctness: [] } }] });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/tables',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: {
      ...BUILT_IN_DEFAULTS,
      mergePass: { enabled: false, effort: 'low' },
      thresholds: { ...BUILT_IN_DEFAULTS.thresholds, maxFileChars: 2000 },
    },
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Add the tables',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(run.result.calls.map((call) => [call.id, call.status])).toStrictEqual([['light', 'ok']]);

  expect(stub.requests.map((request) => request.prompt)).toStrictEqual([
    expect.toInclude('- `src/big.ts`: too large for one call'),
  ]);

  expect(stub.requests[0]?.prompt).not.toInclude('g'.repeat(1000));
  expect(run.result.notReviewed).toStrictEqual([{ path: 'src/big.ts', reason: 'too-large' }]);
});

test('it lists a file under each lens whose call its function slice pushes over the file limit while the intent call reads it', async () => {
  const ctx = await setupTest();

  const name = `parse${'x'.repeat(1500)}`;

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/zero.ts': 'export const zero = 0;\n' } },
    {
      message: 'head',
      files: {
        'src/zero.ts': 'export const zero = 0;\n',
        'src/parse.ts': `export function ${name}(text: string): number {\n  return text.length;\n}\n`,
      },
    },
  ]);

  const stub = buildStubAdapter({
    correctness: [{ findings: { correctness: [] } }],
    architecture: [{ findings: { 'naming-shape-and-comments': [] } }],
    intent: [{ findings: { intent: [], tests: [] } }],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/parser',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: {
      ...BUILT_IN_DEFAULTS,
      mergePass: { enabled: false, effort: 'low' },
      thresholds: { ...BUILT_IN_DEFAULTS.thresholds, maxFileChars: 2500 },
    },
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Add the parser',
    body: '',
    linkedIssue: 'Count the characters of a text.',
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
    depth: 'standard',
  });

  expect(stub.requests.map((request) => request.callID)).toStrictEqual(['intent']);
  expect(run.result.notReviewed).toStrictEqual([]);

  expect(run.result.notReviewedByLens).toStrictEqual([
    { path: 'src/parse.ts', lenses: ['correctness', 'naming-shape-and-comments'] },
  ]);
});

test('it lists the data file of a change that runs no call', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'samples/corpus.jsonl': '{"text":"one"}\n' } },
    {
      message: 'head',
      files: { 'samples/corpus.jsonl': '{"text":"one"}\n{"text":"two"}\n' },
    },
  ]);

  const stub = buildStubAdapter({});

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/corpus',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: { ...BUILT_IN_DEFAULTS, data: ['samples/**'] },
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Refresh the corpus',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(run.result.calls).toStrictEqual([]);
  expect(run.result.notReviewed).toStrictEqual([{ path: 'samples/corpus.jsonl', reason: 'data' }]);
});

test('it lists a data file that only a merge from the base branch changes as not reviewed', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: { 'samples/corpus.jsonl': '{"text":"one"}\n', 'docs/guide.md': '# Guide\n' },
    },
    { message: 'Name the guide', files: { 'docs/guide.md': '# The guide\n' } },
    {
      message: 'Refresh the corpus',
      files: { 'samples/corpus.jsonl': '{"text":"one"}\n{"text":"two"}\n' },
      parent: 0,
    },
    {
      message: 'Merge main and retitle the guide',
      files: {
        'docs/guide.md': '# A guide\n',
        'samples/corpus.jsonl': '{"text":"one"}\n{"text":"two"}\n',
      },
      parent: 1,
      merged: 2,
    },
  ]);

  const stub = buildStubAdapter({});

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/corpus',
    base: repo.commits[1] ?? '',
    head: repo.commits[3] ?? '',
    mergeBase: repo.commits[2] ?? '',
    isIncremental: true,
    config: { ...BUILT_IN_DEFAULTS, data: ['samples/**'] },
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Retitle the guide',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(run.result.notReviewed).toStrictEqual([{ path: 'samples/corpus.jsonl', reason: 'data' }]);
});

test('it lists a source file over the file limit that only a merge from the base branch changes as too large', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/table.ts': 'export const table = [];\n',
        'src/notes.ts': 'export const notes = [];\n',
        'docs/guide.md': '# Guide\n',
      },
    },
    { message: 'Name the guide', files: { 'docs/guide.md': '# The guide\n' } },
    {
      message: 'Fill the table and add a note',
      files: {
        'src/table.ts': `export const table = ['${'x'.repeat(300_000)}'];\n`,
        'src/notes.ts': "export const notes = ['one'];\n",
      },
      parent: 0,
    },
    {
      message: 'Merge main and retitle the guide',
      files: {
        'docs/guide.md': '# A guide\n',
        'src/table.ts': `export const table = ['${'x'.repeat(300_000)}'];\n`,
        'src/notes.ts': "export const notes = ['one'];\n",
      },
      parent: 1,
      merged: 2,
    },
  ]);

  const stub = buildStubAdapter({});

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/table',
    base: repo.commits[1] ?? '',
    head: repo.commits[3] ?? '',
    mergeBase: repo.commits[2] ?? '',
    isIncremental: true,
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Retitle the guide',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(run.result.notReviewed).toStrictEqual([{ path: 'src/table.ts', reason: 'too-large' }]);
});

test('it splits a change over the prompt limit into calls that each fit and lists the data file it leaves out', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/zero.ts': 'export const zero = 0;\n' } },
    {
      message: 'head',
      files: {
        'src/zero.ts': 'export const zero = 0;\n',
        'src/a.ts': `export const a = '${'a'.repeat(400_000)}';\n`,
        'src/b.ts': `export const b = '${'b'.repeat(400_000)}';\n`,
        'src/c.ts': `export const c = '${'c'.repeat(400_000)}';\n`,
        'samples/corpus.jsonl': '{"text":"one"}\n{"text":"two"}\n',
      },
    },
  ]);

  const stub = buildStubAdapter({
    light: [{ findings: { correctness: [] } }],
    'light-part-2': [
      {
        findings: {
          correctness: [
            {
              title: 'Load the table from a file',
              body: 'The table sits inline in the module, so every import parses it.',
              anchor: { path: 'src/c.ts', startLine: 1, endLine: 1 },
              secondLocation: null,
              severity: 'P2',
              criterion: 'wrong-behaviour-edge-path',
              rule: null,
              ruleQuote: null,
              verdict: 'CONFIRMED',
              unverifiedFact: null,
              missingChange: false,
              fix: null,
            },
          ],
        },
      },
    ],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/tables',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: {
      ...BUILT_IN_DEFAULTS,
      mergePass: { enabled: false, effort: 'low' },
      data: ['samples/**'],
      thresholds: {
        ...BUILT_IN_DEFAULTS.thresholds,
        maxCallChars: 1_000_000,
        maxFileChars: 500_000,
      },
    },
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Add the tables',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(run.result.failedCalls).toStrictEqual([]);

  expect(run.result.calls.map((call) => [call.id, call.status])).toStrictEqual([
    ['light', 'ok'],
    ['light-part-2', 'ok'],
  ]);

  expect(stub.requests.map((request) => request.prompt.length)).toSatisfyAll(
    (length: number) => length <= 1_000_000,
  );

  const prompts = new Map(stub.requests.map((request) => [request.callID, request.prompt]));

  expect(prompts.get('light')).toInclude(`export const a = '${'a'.repeat(400_000)}';`);
  expect(prompts.get('light')).not.toInclude(`'${'c'.repeat(1000)}`);
  expect(prompts.get('light-part-2')).toInclude(`export const c = '${'c'.repeat(400_000)}';`);
  expect(prompts.get('light-part-2')).not.toInclude(`'${'a'.repeat(1000)}`);

  expect(stub.requests.map((request) => request.prompt)).toSatisfyAll(
    (prompt: string) =>
      !prompt.includes('{"text":"two"}') &&
      prompt.includes('- `samples/corpus.jsonl`: a data file the config names'),
  );

  expect(
    run.result.findings.map((finding) => [finding.callID, finding.title, finding.anchor.path]),
  ).toStrictEqual([['light-part-2', 'Load the table from a file', 'src/c.ts']]);

  expect(run.result.notReviewed).toStrictEqual([{ path: 'samples/corpus.jsonl', reason: 'data' }]);
});

test('it reports the finding of the design pass on the first review of a pull request', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/parse.ts': 'export const parse = 0;\n' } },
    {
      message: 'Add the scanner',
      files: {
        'src/parse.ts': 'export const parse = 0;\n',
        'src/scan.ts': 'export const separator = ":";\n',
      },
    },
    {
      message: 'Fix the parser',
      files: {
        'src/parse.ts': 'export const parse = 1;\n',
        'src/scan.ts': 'export const separator = ":";\n',
      },
    },
  ]);

  const stub = buildStubAdapter({
    light: [{ findings: { correctness: [] } }],
    design: [
      {
        findings: {
          design: [
            {
              title: 'Split the header line with the library parser',
              body: 'Each review patched the hand-written scanner for another separator case.',
              anchor: { path: 'src/scan.ts', startLine: 1, endLine: 1 },
              secondLocation: null,
              severity: 'P2',
              criterion: 'design-defect',
              rule: null,
              ruleQuote: null,
              verdict: 'CONFIRMED',
              unverifiedFact: null,
              missingChange: false,
              fix: 'Replace the scanner with the parser the library exports.',
            },
          ],
        },
      },
    ],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/parse',
    base: repo.commits[0] ?? '',
    head: repo.commits[2] ?? '',
    isFirstPullRequestReview: true,
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Parse the header line',
    body: 'Parses the header line.',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(
    run.result.calls.map((call) => [call.id, call.lenses, call.status, call.effort]),
  ).toStrictEqual([
    ['light', ['correctness'], 'ok', 'low'],
    ['design', ['design'], 'ok', 'medium'],
  ]);

  expect(
    run.result.findings.map((finding) => [
      finding.lens,
      finding.callID,
      finding.title,
      finding.anchor.path,
      finding.severity,
      finding.writtenByChange,
    ]),
  ).toStrictEqual([
    [
      'design',
      'design',
      'Split the header line with the library parser',
      'src/scan.ts',
      'P2',
      true,
    ],
  ]);
});

test('it keeps the lens findings and lists the design call as failed when it fails twice', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/parse.ts': 'export const parse = 0;\n' } },
    { message: 'Fix the parser', files: { 'src/parse.ts': 'export const parse = 1;\n' } },
  ]);

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [
            {
              title: 'Start the parse at 0',
              body: 'The parser starts at 1, so it skips the first header.',
              anchor: { path: 'src/parse.ts', startLine: 1, endLine: 1 },
              secondLocation: null,
              severity: 'P2',
              criterion: 'wrong-behaviour-edge-path',
              rule: null,
              ruleQuote: null,
              verdict: 'CONFIRMED',
              unverifiedFact: null,
              missingChange: false,
              fix: null,
            },
          ],
        },
      },
    ],
    design: [{ error: 'the model CLI timed out' }, { error: 'the model CLI timed out' }],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/parse',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    isFirstPullRequestReview: true,
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Fix the parser',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(run.result.findings.map((finding) => finding.title)).toStrictEqual([
    'Start the parse at 0',
  ]);

  expect(run.result.calls.map((call) => [call.id, call.status, call.attempts])).toStrictEqual([
    ['light', 'ok', 1],
    ['design', 'failed', 2],
  ]);

  expect(run.result.failedCalls).toStrictEqual([
    { id: 'design', lenses: ['design'], reason: 'the model CLI timed out' },
  ]);
});

test('it runs no design pass on a first review when the config turns it off', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/parse.ts': 'export const parse = 0;\n' } },
    { message: 'Fix the parser', files: { 'src/parse.ts': 'export const parse = 1;\n' } },
  ]);

  const stub = buildStubAdapter({ light: [{ findings: { correctness: [] } }] });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/parse',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    isFirstPullRequestReview: true,
    config: { ...BUILT_IN_DEFAULTS, designPass: { enabled: false, effort: 'medium' } },
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Fix the parser',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(stub.requests.map((request) => request.callID)).toStrictEqual(['light']);
});

test('it runs no design pass on a later review of a pull request', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/parse.ts': 'export const parse = 0;\n' } },
    { message: 'Fix the parser', files: { 'src/parse.ts': 'export const parse = 1;\n' } },
  ]);

  const stub = buildStubAdapter({ light: [{ findings: { correctness: [] } }] });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/parse',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    isFirstPullRequestReview: false,
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Fix the parser',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(stub.requests.map((request) => request.callID)).toStrictEqual(['light']);
});

test('it gives the design pass the findings the merge pass keeps', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/queue.ts': 'export const queue: string[] = [];\n' } },
    {
      message: 'head',
      files: {
        'src/queue.ts': [
          'export const queue: string[] = [];',
          '',
          'export function flush(write: (items: string[]) => void): void {',
          '  queue.length = 0;',
          '  write(queue);',
          '}',
          '',
        ].join('\n'),
      },
    },
  ]);

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [
            {
              title: 'Write the queue before emptying it',
              body: 'The function empties the queue, then writes the empty list.',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 5 },
              secondLocation: null,
              severity: 'P1',
              criterion: 'data-loss',
              rule: null,
              ruleQuote: null,
              verdict: 'CONFIRMED',
              unverifiedFact: null,
              missingChange: false,
              fix: null,
            },
          ],
          'naming-shape-and-comments': [
            {
              title: 'Keep the items flush is meant to write',
              body: 'The write receives the list after it is cleared.',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 4 },
              secondLocation: null,
              severity: 'P2',
              criterion: 'wrong-behaviour-edge-path',
              rule: null,
              ruleQuote: null,
              verdict: 'CONFIRMED',
              unverifiedFact: null,
              missingChange: false,
              fix: null,
            },
          ],
          tests: [],
        },
      },
    ],
    merge: [
      {
        groups: [
          [
            buildFindingID(
              'naming-shape-and-comments',
              'src/queue.ts',
              'wrong-behaviour-edge-path',
              'Keep the items flush is meant to write',
            ),
            buildFindingID(
              'correctness',
              'src/queue.ts',
              'data-loss',
              'Write the queue before emptying it',
            ),
          ],
        ],
      },
    ],
    design: [{ findings: { design: [] } }],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/queue',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    isFirstPullRequestReview: true,
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Flush the queue',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  const design = stub.requests.find((request) => request.callID === 'design');

  if (design === undefined) {
    throw new Error('the review made no design call');
  }

  expect(stub.requests.map((request) => request.callID)).toStrictEqual([
    'light',
    'merge',
    'design',
  ]);

  expect(design.prompt).toInclude('"title": "Write the queue before emptying it"');
  expect(design.prompt).not.toInclude('Keep the items flush is meant to write');
});

test('it gives the design call every file of a pull request whose hunks pass the call limit, in a file it reads', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/parse.ts': 'export const parse = 0;\n' } },
    {
      message: 'Add the tables',
      files: {
        'src/parse.ts': 'export const parse = 0;\n',
        'src/c.ts': `export const c = '${'c'.repeat(34_000)}';\n`,
        'src/e.ts': `export const e = '${'e'.repeat(34_000)}';\n`,
      },
    },
    {
      message: 'Fix the parser',
      files: {
        'src/parse.ts': 'export const parse = 1;\n',
        'src/c.ts': `export const c = '${'c'.repeat(34_000)}';\n`,
        'src/e.ts': `export const e = '${'e'.repeat(34_000)}';\n`,
      },
    },
  ]);

  const stub = buildStubAdapter({
    light: [{ findings: { correctness: [] } }],
    design: [{ findings: { design: [] } }],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/parse',
    base: repo.commits[0] ?? '',
    head: repo.commits[2] ?? '',
    isFirstPullRequestReview: true,
    config: {
      ...BUILT_IN_DEFAULTS,
      thresholds: { ...BUILT_IN_DEFAULTS.thresholds, maxCallChars: 40_000, maxFileChars: 35_000 },
    },
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Parse the header line',
    body: 'Parses the header line.',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  const design = stub.requests.find((request) => request.callID === 'design');

  if (design === undefined) {
    throw new Error('the review made no design call');
  }

  const hunksFile = /the file `(?<path>[^`]+)` in your working directory/u.exec(design.prompt)
    ?.groups?.['path'];

  if (hunksFile === undefined) {
    throw new Error('the prompt names no hunks file');
  }

  expect(stub.requests.map((request) => request.callID)).toStrictEqual(['light', 'design']);
  expect([...ctx.files.texts.keys()]).toHaveLength(1);
  expect([...ctx.files.texts.keys()][0]).toEndWith(hunksFile);
  expect(design.prompt).toInclude(['- `src/c.ts`', '- `src/e.ts`', '- `src/parse.ts`'].join('\n'));
  expect(design.prompt).not.toInclude(`'${'c'.repeat(1000)}`);
  expect(design.prompt.length).toBeLessThanOrEqual(40_000);

  expect(run.result.notReviewed).toStrictEqual([
    { path: 'src/c.ts', reason: 'too-large' },
    { path: 'src/e.ts', reason: 'too-large' },
  ]);
});

test('it runs the design pass in the head worktree on a first review that routes no lens call', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: { 'package.json': '{\n  "name": "a",\n  "version": "1.0.0"\n}\n' },
    },
    {
      message: 'head',
      files: { 'package.json': '{\n  "name": "a",\n  "version": "1.1.0"\n}\n' },
    },
  ]);

  const stub = buildStubAdapter({ design: [{ findings: { design: [] } }] });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/a',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    isFirstPullRequestReview: true,
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Release 1.1.0',
    body: '',
    linkedIssue: null,
    pullRequest: null,
    isPush: false,
    pastEscapes: [],
  });

  expect(run.result.special).toBe('release');
  expect(stub.requests.map((request) => request.callID)).toStrictEqual(['design']);
  expect(stub.seenFiles).toStrictEqual([['package.json']]);
});

test('it judges a fixed answer whose finding the review no longer reports with a fix call', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const zero = 0;\n' } },
    {
      message: 'Add the separator',
      files: { 'src/scan.ts': 'export const zero = 0;\nexport const separator = "";\n' },
    },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const zero = 0;\nexport const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({
    light: [{ findings: { correctness: [] } }],
    'fix-1111111111111111': [{ fixed: true, reason: 'The separator is a colon now.' }],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/scan',
    base: repo.commits[1] ?? '',
    head: repo.commits[2] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Scan the header line',
    body: '',
    linkedIssue: null,
    pullRequest: { owner: 'example', repo: 'scan', number: 4 },
    isIncremental: true,
    mergeBase: repo.commits[0] ?? '',
    isPush: false,
    pastEscapes: [],
    fixes: {
      answers: [
        {
          id: '1111111111111111',
          title: 'Reject an empty separator',
          lens: 'correctness',
          path: 'src/scan.ts',
          line: 2,
          comment: 'An empty separator splits the line into single characters.',
          postedHead: repo.commits[1] ?? '',
          commit: null,
        },
      ],
      pullRequestBase: repo.commits[0] ?? '',
    },
  });

  expect(run.result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: '' },
      fixed: true,
      reason: 'The separator is a colon now.',
    },
  ]);

  expect(run.result.calls.map((call) => call.id)).toStrictEqual(['light', 'fix-1111111111111111']);
});

test("it gives the fix call the pull request's title and body as they stand now", async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const zero = 0;\n' } },
    {
      message: 'Add the separator',
      files: { 'src/scan.ts': 'export const zero = 0;\nexport const separator = "";\n' },
    },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const zero = 0;\nexport const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({
    light: [{ findings: { correctness: [] } }],
    'fix-1111111111111111': [{ fixed: true, reason: 'The body names the colon now.' }],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/scan',
    base: repo.commits[1] ?? '',
    head: repo.commits[2] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Scan the header line',
    body: 'Splits each header line on a colon.',
    linkedIssue: null,
    pullRequest: { owner: 'example', repo: 'scan', number: 4 },
    isIncremental: true,
    mergeBase: repo.commits[0] ?? '',
    isPush: false,
    pastEscapes: [],
    fixes: {
      answers: [
        {
          id: '1111111111111111',
          title: 'Correct the separator the body names',
          lens: 'intent',
          path: 'src/scan.ts',
          line: 2,
          comment: 'The body says the scanner splits on a semicolon, but it splits on a colon.',
          postedHead: repo.commits[1] ?? '',
          commit: null,
        },
      ],
      pullRequestBase: repo.commits[0] ?? '',
    },
  });

  expect(stub.requests.map((request) => request.callID)).toStrictEqual([
    'light',
    'fix-1111111111111111',
  ]);

  expect(stub.requests[1]?.prompt).toEndWith(
    "## The pull request's description now\n\nTitle: Scan the header line\n\nSplits each header line on a colon.",
  );
});

test('it makes no fix call for a fixed answer whose finding the review reports again', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/total.ts': 'export const zero = 0;\n' } },
    {
      message: 'Add the total',
      files: {
        'src/total.ts': [
          'export const zero = 0;',
          '',
          'export function total(items: number[]): number {',
          '  return items.slice(1).reduce((sum, item) => sum + item, 0);',
          '}',
          '',
        ].join('\n'),
      },
    },
    {
      message: 'Name the total',
      files: {
        'src/total.ts': [
          'export const zero = 0;',
          '',
          'export function total(items: number[]): number {',
          '  return items.slice(1).reduce((sum, value) => sum + value, 0);',
          '}',
          '',
        ].join('\n'),
      },
    },
  ]);

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [
            {
              title: 'Count the first item in the total',
              body: 'The slice drops the first item, so the total is short by it.',
              anchor: { path: 'src/total.ts', startLine: 4, endLine: 4 },
              secondLocation: null,
              severity: 'P2',
              criterion: 'wrong-behaviour-edge-path',
              rule: null,
              ruleQuote: null,
              verdict: 'CONFIRMED',
              unverifiedFact: null,
              missingChange: false,
              fix: 'Reduce over the whole list.',
            },
          ],
          'naming-shape-and-comments': [],
          tests: [],
        },
      },
    ],
  });

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const findingID = buildFindingID(
    'correctness',
    'src/total.ts',
    'wrong-behaviour-edge-path',
    'Count the first item in the total',
  );

  const run = await runReview({
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/total',
    base: repo.commits[1] ?? '',
    head: repo.commits[2] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    adapter: stub.adapter,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Add the total',
    body: '',
    linkedIssue: null,
    pullRequest: { owner: 'example', repo: 'total', number: 4 },
    isIncremental: true,
    mergeBase: repo.commits[0] ?? '',
    isPush: false,
    pastEscapes: [],
    fixes: {
      answers: [
        {
          id: findingID,
          title: 'Count the first item in the total',
          lens: 'correctness',
          path: 'src/total.ts',
          line: 4,
          comment: 'The slice drops the first item, so the total is short by it.',
          postedHead: repo.commits[1] ?? '',
          commit: null,
        },
      ],
      pullRequestBase: repo.commits[0] ?? '',
    },
  });

  expect(run.result.findings.map((finding) => finding.id)).toStrictEqual([findingID]);
  expect(stub.requests.map((request) => request.callID)).toStrictEqual(['light']);
  expect(run.result.fixChecks).toStrictEqual([]);
});

test('it posts a missing version bump on the changed line that needs it', async () => {
  const ctx = await setupTest();

  const lines = Array.from({ length: 30 }, (_, index) => `export const n${index} = ${index};`);

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "kit",\n  "version": "1.0.0"\n}\n',
        'src/numbers.ts': `${lines.join('\n')}\n`,
      },
    },
    {
      message: 'head',
      files: { 'src/numbers.ts': `${lines.with(19, 'export const n19 = 119;').join('\n')}\n` },
    },
  ]);

  const run = await ctx.runStaticReview({
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: { ...BUILT_IN_DEFAULTS, versionBump: ['src/**'] },
  });

  expect([
    run.result.findings.map((finding) => [finding.title, finding.anchor]),
    run.result.dropped,
  ]).toStrictEqual([
    [['kit changes with no version bump', { path: 'src/numbers.ts', startLine: 20, endLine: 20 }]],
    [],
  ]);
});

test('it reports no missing version bump on a later push when an earlier push bumped the version', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "kit",\n  "version": "1.0.0"\n}\n',
        'src/a.ts': 'export const a = 1;\n',
      },
    },
    {
      message: 'Bump the version',
      files: { 'package.json': '{\n  "name": "kit",\n  "version": "1.1.0"\n}\n' },
    },
    { message: 'Raise a', files: { 'src/a.ts': 'export const a = 2;\n' } },
  ]);

  const run = await ctx.runStaticReview({
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    paths: ['src/a.ts'],
    isIncremental: true,
    config: { ...BUILT_IN_DEFAULTS, versionBump: ['src/**'] },
  });

  expect(run.result.findings).toStrictEqual([]);
});

test('it gives a missing version bump one ID when a later push edits another file that needs it', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "kit",\n  "version": "1.0.0"\n}\n',
        'src/a.ts': 'export const a = 1;\n',
        'src/b.ts': 'export const b = 1;\n',
      },
    },
    { message: 'Raise a', files: { 'src/a.ts': 'export const a = 2;\n' } },
    { message: 'Raise b', files: { 'src/b.ts': 'export const b = 2;\n' } },
  ]);

  const options = {
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    config: { ...BUILT_IN_DEFAULTS, versionBump: ['src/**'] },
  };

  const first = await ctx.runStaticReview({ ...options, head: repo.commits[1] ?? '' });

  const second = await ctx.runStaticReview({
    ...options,
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    paths: ['src/b.ts'],
    isIncremental: true,
  });

  expect(second.result.findings.map((finding) => finding.anchor.path)).toStrictEqual(['src/b.ts']);

  expect(second.result.findings.map((finding) => finding.id)).toStrictEqual(
    first.result.findings.map((finding) => finding.id),
  );
});

test('it posts a missing test that the body claims when the first change sits below line 1', async () => {
  const ctx = await setupTest();

  const lines = Array.from({ length: 30 }, (_, index) => `export const n${index} = ${index};`);

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/numbers.ts': `${lines.join('\n')}\n` } },
    {
      message: 'head',
      files: { 'src/numbers.ts': `${lines.with(19, 'export const n19 = 119;').join('\n')}\n` },
    },
  ]);

  const run = await ctx.runStaticReview({
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    body: 'Adds src/numbers.test.ts for the new value.',
    config: BUILT_IN_DEFAULTS,
  });

  expect(run.result.findings.map((finding) => [finding.title, finding.anchor])).toStrictEqual([
    [
      'The pull request names src/numbers.test.ts, which the change does not add',
      { path: 'src/numbers.ts', startLine: 20, endLine: 20 },
    ],
  ]);
});

test.each<[string, Record<string, string | null>, string]>([
  ['deletes', { 'vendor/shared.ts': null }, 'vendor/shared.ts'],
  [
    'renames',
    { 'vendor/shared.ts': null, 'vendor/moved.ts': 'export const shared = 1;\n' },
    'vendor/moved.ts',
  ],
  [
    'moves out',
    { 'vendor/shared.ts': null, 'src/shared.ts': 'export const shared = 1;\n' },
    'src/shared.ts',
  ],
])('it posts the edit of a pull request that %s a synced copy', async (_, files, path) => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/a.ts': 'export const a = 1;\n',
        'vendor/shared.ts': 'export const shared = 1;\n',
      },
    },
    { message: 'head', files: { 'src/a.ts': 'export const a = 2;\n', ...files } },
  ]);

  const run = await ctx.runStaticReview({
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: { ...BUILT_IN_DEFAULTS, synced: ['vendor/**'] },
  });

  expect(run.result.findings.map((finding) => [finding.criterion, finding.anchor])).toStrictEqual([
    ['intent-mismatch', { path, startLine: 1, endLine: 1 }],
  ]);
});

test.each<[string, SpecialChange | null, string[]]>([
  ['src/a.ts', null, ['Edit to the synced copy shared.ts']],
  ['vendor/other.ts', 'sync', []],
  ['dist/a.ts', 'sync', []],
])(
  'it reviews a push that edits only a synced copy by the whole pull request, which also changes %s',
  async (path, special, titles) => {
    const ctx = await setupTest();

    const repo = await createFixtureRepo([
      { message: 'base', files: { 'vendor/shared.ts': 'export const shared = 1;\n' } },
      { message: 'Add a file', files: { [path]: 'export const a = 1;\n' } },
      { message: 'Edit the copy', files: { 'vendor/shared.ts': 'export const shared = 2;\n' } },
    ]);

    const run = await ctx.runStaticReview({
      repoDir: repo.path,
      base: repo.commits[0] ?? '',
      head: repo.commits[2] ?? '',
      mergeBase: repo.commits[0] ?? '',
      paths: ['vendor/shared.ts'],
      isIncremental: true,
      config: { ...BUILT_IN_DEFAULTS, synced: ['vendor/**'], generated: ['dist/**'] },
    });

    expect([run.result.special, run.result.findings.map((finding) => finding.title)]).toStrictEqual(
      [special, titles],
    );
  },
);

test('it reviews the lone move of a file into the synced folder as an edit to a synced copy', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/shared.ts': 'export const shared = 1;\n' } },
    {
      message: 'head',
      files: { 'src/shared.ts': null, 'vendor/shared.ts': 'export const shared = 1;\n' },
    },
  ]);

  const run = await ctx.runStaticReview({
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: { ...BUILT_IN_DEFAULTS, synced: ['vendor/**'] },
  });

  expect([run.result.special, run.result.findings.map((finding) => finding.title)]).toStrictEqual([
    null,
    ['Edit to the synced copy shared.ts'],
  ]);
});

test('it reports a missing version bump on a push after the one that moved the package', async () => {
  const ctx = await setupTest();

  const manifest = '{\n  "name": "kit",\n  "version": "1.0.0"\n}\n';

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: { 'old/package.json': manifest, 'kit/src/a.ts': 'export const a = 1;\n' },
    },
    { message: 'Move', files: { 'old/package.json': null, 'kit/package.json': manifest } },
    { message: 'Raise a', files: { 'kit/src/a.ts': 'export const a = 2;\n' } },
  ]);

  const run = await ctx.runStaticReview({
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    paths: ['kit/src/a.ts'],
    isIncremental: true,
    config: { ...BUILT_IN_DEFAULTS, versionBump: ['kit/src/**'] },
  });

  expect(run.result.findings.map((finding) => finding.title)).toStrictEqual([
    'kit changes with no version bump',
  ]);
});

test('it treats the lone move of a generated file into the synced folder as a sync', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'dist/shared.ts': 'export const shared = 1;\n' } },
    {
      message: 'head',
      files: { 'dist/shared.ts': null, 'vendor/shared.ts': 'export const shared = 1;\n' },
    },
  ]);

  const run = await ctx.runStaticReview({
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: { ...BUILT_IN_DEFAULTS, synced: ['vendor/**'], generated: ['dist/**'] },
  });

  expect(run.result.special).toBe('sync');
});

test('it reports a missing version bump on a push that moves and renames the package', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'old/package.json':
          '{\n  "name": "kit",\n  "version": "1.0.0",\n  "description": "Shared parts",\n  "license": "MIT"\n}\n',
        'kit/src/a.ts': 'export const a = 1;\n',
      },
    },
    {
      message: 'head',
      files: {
        'old/package.json': null,
        'kit/package.json':
          '{\n  "name": "parts",\n  "version": "1.0.0",\n  "description": "Shared parts",\n  "license": "MIT"\n}\n',
        'kit/src/a.ts': 'export const a = 2;\n',
      },
    },
  ]);

  const run = await ctx.runStaticReview({
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: { ...BUILT_IN_DEFAULTS, versionBump: ['kit/src/**'] },
  });

  expect(run.result.findings.map((finding) => finding.title)).toStrictEqual([
    'parts changes with no version bump',
  ]);
});

test('it keeps a new access check above one whose finding the author dismissed', async () => {
  const ctx = await setupTest();

  const filler = Array.from({ length: 12 }, (_, index) => `export const n${index} = ${index};`);

  const readNote =
    'export function readNote(user: string) {\n  if (user === "") {\n    throw new Error("forbidden");\n  }\n}\n';

  const wipeNotes = readNote.replace('readNote', 'wipeNotes');

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/zero.ts': 'export const zero = 0;\n' } },
    { message: 'Read', files: { 'src/notes.ts': `${filler.join('\n')}\n${readNote}` } },
    {
      message: 'Wipe',
      files: { 'src/notes.ts': `${wipeNotes}${filler.join('\n')}\n${readNote}` },
    },
  ]);

  const options = { repoDir: repo.path, base: repo.commits[0] ?? '', config: BUILT_IN_DEFAULTS };

  const first = await ctx.runStaticReview({ ...options, head: repo.commits[1] ?? '' });

  const second = await ctx.runStaticReview({
    ...options,
    head: repo.commits[2] ?? '',
    dismissedFindings: first.result.findings.map((finding) => ({
      id: finding.id,
      path: finding.anchor.path,
      criterion: finding.criterion,
      rule: null,
      head: repo.commits[1] ?? '',
      startLine: finding.anchor.startLine,
      endLine: finding.anchor.endLine,
    })),
  });

  expect([
    second.result.findings.map((finding) => finding.anchor.startLine),
    second.result.dropped.map((item) => [item.anchor.startLine, item.reason]),
  ]).toStrictEqual([[2], [[19, 'answered-not-a-defect']]]);
});

test('it gives a missing named test one ID when a later push changes another file', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/zero.ts': 'export const zero = 0;\n' } },
    { message: 'Add b', files: { 'src/b.ts': 'export const b = 1;\n' } },
    { message: 'Add a', files: { 'src/a.ts': 'export const a = 1;\n' } },
  ]);

  const options = {
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    body: 'Adds src/value.test.ts.',
    config: BUILT_IN_DEFAULTS,
  };

  const first = await ctx.runStaticReview({ ...options, head: repo.commits[1] ?? '' });
  const second = await ctx.runStaticReview({ ...options, head: repo.commits[2] ?? '' });

  expect(second.result.findings.map((finding) => finding.id)).toStrictEqual(
    first.result.findings.map((finding) => finding.id),
  );
});

test('it posts each of 2 missing named tests', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/zero.ts': 'export const zero = 0;\n' } },
    { message: 'head', files: { 'src/a.ts': 'export const a = 1;\n' } },
  ]);

  const run = await ctx.runStaticReview({
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    body: 'Adds src/value-1.test.ts and src/value-2.test.ts.',
    config: BUILT_IN_DEFAULTS,
  });

  expect(run.result.findings.map((finding) => finding.title)).toIncludeSameMembers([
    'The pull request names src/value-1.test.ts, which the change does not add',
    'The pull request names src/value-2.test.ts, which the change does not add',
  ]);
});

test('it judges a reason in a review that reports the finding again', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const zero = 0;\n' } },
    {
      message: 'Add the separator',
      files: { 'src/scan.ts': 'export const zero = 0;\nexport const separator = "";\n' },
    },
  ]);

  const report = {
    findings: {
      correctness: [
        {
          title: 'Reject an empty separator',
          body: 'An empty separator splits the line into single characters.',
          anchor: { path: 'src/scan.ts', startLine: 2, endLine: 2 },
          secondLocation: null,
          severity: 'P2' as const,
          criterion: 'wrong-behaviour-edge-path' as const,
          verdict: 'CONFIRMED' as const,
          unverifiedFact: null,
          fix: null,
          rule: null,
          ruleQuote: null,
          missingChange: false,
        },
      ],
    },
  };

  await Bun.write(join(ctx.directory, 'temp', '.keep'), '');

  const options = {
    runner: ctx.runner,
    files: ctx.files,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/scan',
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: BUILT_IN_DEFAULTS,
    configHash: 'hash',
    rules: null,
    logger: ctx.logger,
    tempDir: join(ctx.directory, 'temp'),
    cache: null,
    title: 'Scan the header line',
    body: '',
    linkedIssue: null,
    pullRequest: { owner: 'example', repo: 'scan', number: 4 },
    isPush: false,
    pastEscapes: [],
  };

  const first = await runReview({
    ...options,
    adapter: buildStubAdapter({ light: [report] }).adapter,
  });

  const id = first.result.findings[0]?.id ?? '';

  const stub = buildStubAdapter({
    light: [report],
    [`fix-${id}`]: [{ holds: true, reason: 'The separator is set by a checked config.' }],
  });

  const run = await runReview({
    ...options,
    adapter: stub.adapter,
    fixes: {
      answers: [
        {
          id,
          title: 'Reject an empty separator',
          lens: 'correctness',
          path: 'src/scan.ts',
          line: 2,
          comment: 'An empty separator splits the line into single characters.',
          postedHead: repo.commits[1] ?? '',
          commit: null,
          reason: { kind: 'not-a-defect', text: 'the config check refuses an empty one' },
        },
      ],
      pullRequestBase: repo.commits[0] ?? '',
    },
  });

  expect(run.result.fixChecks?.map((check) => check.findingID)).toStrictEqual([id]);
});
