import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getLogger } from '@logtape/logtape';
import { BUILT_IN_DEFAULTS } from '@noslop/config';
import { buildMockModelFinding } from '@noslop/contract/test-utils/build-mock-model-finding';
import { buildStubAdapter } from '@noslop/contract/test-utils/build-stub-adapter';
import { buildFindingID } from '@noslop/findings';
import { createFixtureRepo } from '@noslop/runner/test-utils/create-fixture-repo';
import { createTestRunner } from '@noslop/runner/test-utils/create-test-runner';
import { createFakeClock } from '@zgeoff/testing/clock';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import type { RunReviewOptions } from '../run-review';
import { runReview } from '../run-review';
import { buildFakeReviewFiles } from '../test-utils/build-fake-review-files';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), `${readRunFolderPrefix('')}noslop-filter-`));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const files = buildFakeReviewFiles();

  const review = (
    options: Pick<RunReviewOptions, 'adapter' | 'repoDir' | 'base' | 'head'> &
      Partial<RunReviewOptions>,
  ) =>
    runReview({
      runner: createTestRunner(),
      files,
      clock: createFakeClock({ startMs: Date.UTC(2026, 0, 2, 3, 4, 5) }),
      logger: getLogger(['test']),
      repo: 'example/queue',
      config: BUILT_IN_DEFAULTS,
      configHash: 'hash',
      rules: null,
      tempDir: directory,
      cache: null,
      title: 'Flush the queue',
      body: '',
      linkedIssue: null,
      pullRequest: null,
      isPush: false,
      pastEscapes: [],
      ...options,
    });

  return { directory, files, review };
}

test('it drops the only finding of a review and records why', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "queue",\n  "version": "1.0.0"\n}\n',
        'src/queue.ts': 'export const queue: string[] = [];\n',
      },
    },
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

  const id = buildFindingID(
    'correctness',
    'src/queue.ts',
    'data-loss',
    'Write the queue before emptying it',
  );

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [
            buildMockModelFinding({
              title: 'Write the queue before emptying it',
              criterion: 'data-loss',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 5 },
            }),
          ],
          'naming-shape-and-comments': [],
          tests: [],
        },
      },
    ],
    filter: [
      {
        verdicts: [{ id, verdict: 'drop', of: null, why: 'The write reads a copy of the queue.' }],
      },
    ],
  });

  const run = await ctx.review({
    adapter: stub.adapter,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
  });

  expect(run.result.findings).toStrictEqual([]);

  expect(run.result.dropped).toStrictEqual([
    {
      lens: 'correctness',
      callID: 'light',
      title: 'Write the queue before emptying it',
      anchor: { path: 'src/queue.ts', startLine: 4, endLine: 5 },
      criterion: 'data-loss',
      reason: 'not-worth-fixing',
      rule: null,
      ruleQuote: null,
      why: 'The write reads a copy of the queue.',
    },
  ]);

  expect(
    run.result.calls.map((call) => [call.id, call.lenses, call.status, call.model, call.effort]),
  ).toStrictEqual([
    ['light', ['correctness', 'naming-shape-and-comments', 'tests'], 'ok', null, 'low'],
    ['filter', ['correctness'], 'ok', null, 'medium'],
  ]);
});

test('it merges a duplicate into the finding with the higher severity', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "queue",\n  "version": "1.0.0"\n}\n',
        'src/queue.ts': 'export const queue: string[] = [];\n',
      },
    },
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

  const lossID = buildFindingID(
    'correctness',
    'src/queue.ts',
    'data-loss',
    'Write the queue before emptying it',
  );

  const repeatID = buildFindingID(
    'naming-shape-and-comments',
    'src/queue.ts',
    'wrong-behaviour-edge-path',
    'Keep the items flush is meant to write',
  );

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [
            buildMockModelFinding({
              title: 'Write the queue before emptying it',
              criterion: 'data-loss',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 5 },
            }),
          ],
          'naming-shape-and-comments': [
            buildMockModelFinding({
              title: 'Keep the items flush is meant to write',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 4 },
            }),
          ],
          tests: [],
        },
      },
    ],
    filter: [
      {
        verdicts: [
          { id: lossID, verdict: 'duplicate', of: repeatID, why: 'Both lose the items.' },
          { id: repeatID, verdict: 'keep', of: null, why: 'The write gets an empty list.' },
        ],
      },
    ],
  });

  const run = await ctx.review({
    adapter: stub.adapter,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
  });

  expect({
    findings: run.result.findings.map((finding) => [finding.id, finding.severity]),
    dropped: run.result.dropped,
  }).toStrictEqual({ findings: [[lossID, 'P1']], dropped: [] });
});

test('it keeps a duplicate of a dropped finding', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "queue",\n  "version": "1.0.0"\n}\n',
        'src/queue.ts': 'export const queue: string[] = [];\n',
      },
    },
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

  const lossID = buildFindingID(
    'correctness',
    'src/queue.ts',
    'data-loss',
    'Write the queue before emptying it',
  );

  const repeatID = buildFindingID(
    'naming-shape-and-comments',
    'src/queue.ts',
    'wrong-behaviour-edge-path',
    'Keep the items flush is meant to write',
  );

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [
            buildMockModelFinding({
              title: 'Write the queue before emptying it',
              criterion: 'data-loss',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 5 },
            }),
          ],
          'naming-shape-and-comments': [
            buildMockModelFinding({
              title: 'Keep the items flush is meant to write',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 4 },
            }),
          ],
          tests: [],
        },
      },
    ],
    filter: [
      {
        verdicts: [
          { id: lossID, verdict: 'drop', of: null, why: 'The write reads a copy of the queue.' },
          { id: repeatID, verdict: 'duplicate', of: lossID, why: 'Both lose the items.' },
        ],
      },
    ],
  });

  const run = await ctx.review({
    adapter: stub.adapter,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
  });

  expect({
    findings: run.result.findings.map((finding) => finding.id),
    dropped: run.result.dropped.map((item) => item.title),
  }).toStrictEqual({
    findings: [repeatID],
    dropped: ['Write the queue before emptying it'],
  });
});

test('it keeps a finding with no verdict and a finding dropped with an empty reason', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "queue",\n  "version": "1.0.0"\n}\n',
        'src/queue.ts': 'export const queue: string[] = [];\n',
      },
    },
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

  const lossID = buildFindingID(
    'correctness',
    'src/queue.ts',
    'data-loss',
    'Write the queue before emptying it',
  );

  const repeatID = buildFindingID(
    'naming-shape-and-comments',
    'src/queue.ts',
    'wrong-behaviour-edge-path',
    'Keep the items flush is meant to write',
  );

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [
            buildMockModelFinding({
              title: 'Write the queue before emptying it',
              criterion: 'data-loss',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 5 },
            }),
          ],
          'naming-shape-and-comments': [
            buildMockModelFinding({
              title: 'Keep the items flush is meant to write',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 4 },
            }),
          ],
          tests: [],
        },
      },
    ],
    filter: [{ verdicts: [{ id: lossID, verdict: 'drop', of: null, why: '' }] }],
  });

  const run = await ctx.review({
    adapter: stub.adapter,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
  });

  expect({
    findings: run.result.findings.map((finding) => finding.id),
    dropped: run.result.dropped,
  }).toStrictEqual({ findings: [lossID, repeatID], dropped: [] });
});

test('it keeps every finding and records the filter call as failed when the call fails', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "queue",\n  "version": "1.0.0"\n}\n',
        'src/queue.ts': 'export const queue: string[] = [];\n',
      },
    },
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
            buildMockModelFinding({
              title: 'Write the queue before emptying it',
              criterion: 'data-loss',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 5 },
            }),
          ],
          'naming-shape-and-comments': [
            buildMockModelFinding({
              title: 'Keep the items flush is meant to write',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 4 },
            }),
          ],
          tests: [],
        },
      },
    ],
    filter: [{ error: 'codex exited 1 on call filter' }],
  });

  const run = await ctx.review({
    adapter: stub.adapter,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
  });

  expect({
    findings: run.result.findings.map((finding) => finding.title),
    calls: run.result.calls.map((call) => [call.id, call.status, call.attempts]),
    failedCalls: run.result.failedCalls,
  }).toStrictEqual({
    findings: ['Write the queue before emptying it', 'Keep the items flush is meant to write'],
    calls: [
      ['light', 'ok', 1],
      ['filter', 'failed', 1],
    ],
    failedCalls: [],
  });
});

test('it keeps a static finding and never sends it to the filter call', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "queue",\n  "version": "1.0.0"\n}\n',
        'src/queue.ts': 'export const queue: string[] = [];\n',
      },
    },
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

  const id = buildFindingID(
    'correctness',
    'src/queue.ts',
    'data-loss',
    'Write the queue before emptying it',
  );

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [
            buildMockModelFinding({
              title: 'Write the queue before emptying it',
              criterion: 'data-loss',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 5 },
            }),
          ],
          'naming-shape-and-comments': [],
          tests: [],
        },
      },
    ],
    filter: [
      {
        verdicts: [{ id, verdict: 'drop', of: null, why: 'The write reads a copy of the queue.' }],
      },
    ],
  });

  const run = await ctx.review({
    adapter: stub.adapter,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: { ...BUILT_IN_DEFAULTS, versionBump: ['src/**'] },
  });

  expect(run.result.findings.map((finding) => [finding.lens, finding.title])).toStrictEqual([
    ['static', 'queue changes with no version bump'],
  ]);

  expect(stub.requests[1]?.prompt).toInclude('"title": "Write the queue before emptying it"');
  expect(stub.requests[1]?.prompt).not.toInclude('queue changes with no version bump');
});

test('it keeps a model finding that took the place of a static one and never sends it to the filter call', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "queue",\n  "version": "1.0.0"\n}\n',
        'src/queue.ts': 'export const queue: string[] = [];\n',
      },
    },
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

  const id = buildFindingID(
    'correctness',
    'src/queue.ts',
    'data-loss',
    'queue changes with no version bump',
  );

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [
            buildMockModelFinding({
              title: 'queue changes with no version bump',
              criterion: 'data-loss',
              anchor: { path: 'src/queue.ts', startLine: 1, endLine: 5 },
            }),
          ],
          'naming-shape-and-comments': [],
          tests: [],
        },
      },
    ],
    filter: [
      {
        verdicts: [{ id, verdict: 'drop', of: null, why: 'The write reads a copy of the queue.' }],
      },
    ],
  });

  const run = await ctx.review({
    adapter: stub.adapter,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: { ...BUILT_IN_DEFAULTS, versionBump: ['src/**'] },
  });

  expect(
    run.result.findings.map((finding) => [finding.lens, finding.severity, finding.title]),
  ).toStrictEqual([['correctness', 'P1', 'queue changes with no version bump']]);

  expect(run.result.dropped).toStrictEqual([]);
  expect(run.result.calls.map((call) => call.id)).toStrictEqual(['light']);
});

test('it makes no filter call when the config turns the pass off', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "queue",\n  "version": "1.0.0"\n}\n',
        'src/queue.ts': 'export const queue: string[] = [];\n',
      },
    },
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
            buildMockModelFinding({
              title: 'Write the queue before emptying it',
              criterion: 'data-loss',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 5 },
            }),
          ],
          'naming-shape-and-comments': [
            buildMockModelFinding({
              title: 'Keep the items flush is meant to write',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 4 },
            }),
          ],
          tests: [],
        },
      },
    ],
  });

  const run = await ctx.review({
    adapter: stub.adapter,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: { ...BUILT_IN_DEFAULTS, filterPass: { enabled: false, effort: 'medium' } },
  });

  expect(stub.requests.map((request) => request.callID)).toStrictEqual(['light']);
  expect(run.result.findings).toHaveLength(2);
});

test('it makes no filter call when no lens reports a finding', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "queue",\n  "version": "1.0.0"\n}\n',
        'src/queue.ts': 'export const queue: string[] = [];\n',
      },
    },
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
    light: [{ findings: { correctness: [], 'naming-shape-and-comments': [], tests: [] } }],
  });

  await ctx.review({
    adapter: stub.adapter,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
  });

  expect(stub.requests.map((request) => request.callID)).toStrictEqual(['light']);
});

test('it gives the filter call the finding with its rule quote, the change, the rules and the vision, in the head worktree', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "queue",\n  "version": "1.0.0"\n}\n',
        'src/queue.ts': 'export const queue: string[] = [];\n',
      },
    },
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
          correctness: [],
          'naming-shape-and-comments': [
            buildMockModelFinding({
              title: 'Name what flush writes',
              body: 'The name says nothing of the queue.',
              criterion: 'taste-rule',
              anchor: { path: 'src/queue.ts', startLine: 3, endLine: 3 },
              rule: 'RULES.md',
              ruleQuote: 'Name a function for what it acts on.',
              fix: 'Call it flushQueue.',
            }),
          ],
          tests: [],
        },
      },
    ],
    filter: [{ verdicts: [] }],
  });

  await ctx.review({
    adapter: stub.adapter,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    title: 'Flush the queue',
    body: 'Writes the queue once.',
    vision: 'A queue that never loses an item.',
    rules: [
      { name: 'RULES.md', body: '1. Name a function for what it acts on.', paths: null },
      { name: 'SQL.md', body: '1. Name each table.', paths: ['**/*.sql'] },
    ],
  });

  const prompt = stub.requests[1]?.prompt ?? '';

  expect(prompt).toInclude('"title": "Name what flush writes"');
  expect(prompt).toInclude('"fix": "Call it flushQueue."');
  expect(prompt).toInclude('"rule": "RULES.md"');
  expect(prompt).toInclude('"ruleQuote": "Name a function for what it acts on."');
  expect(prompt).toInclude('Title: Flush the queue\n\nWrites the queue once.');
  expect(prompt).toInclude('### src/queue.ts (modified)');
  expect(prompt).toInclude('<rules-file>\nRules file name: RULES.md\n');
  expect(prompt).not.toInclude('SQL.md');
  expect(prompt).toInclude('A queue that never loses an item.');
  expect(stub.requests[1]?.cwd).toBe(join(ctx.directory, 'head'));
  expect(stub.seenFiles[1]).toStrictEqual(['package.json', 'src/queue.ts']);
});

test('it records the rule and the quote of a dropped finding that cites a rule', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "queue",\n  "version": "1.0.0"\n}\n',
        'src/queue.ts': 'export const queue: string[] = [];\n',
      },
    },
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
          correctness: [],
          'naming-shape-and-comments': [
            buildMockModelFinding({
              title: 'Name what flush writes',
              criterion: 'taste-rule',
              anchor: { path: 'src/queue.ts', startLine: 3, endLine: 3 },
              rule: 'RULES.md',
              ruleQuote: 'Name a function for what it acts on.',
            }),
          ],
          tests: [],
        },
      },
    ],
    filter: [
      {
        verdicts: [
          {
            id: buildFindingID(
              'naming-shape-and-comments',
              'src/queue.ts',
              'RULES.md',
              'Name what flush writes',
            ),
            verdict: 'drop',
            of: null,
            why: 'The file holds one queue, so the name is clear.',
          },
        ],
      },
    ],
  });

  const run = await ctx.review({
    adapter: stub.adapter,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    rules: [{ name: 'RULES.md', body: '1. Name a function for what it acts on.', paths: null }],
  });

  expect(run.result.dropped.map((item) => [item.reason, item.rule, item.ruleQuote])).toStrictEqual([
    ['not-worth-fixing', 'RULES.md', 'Name a function for what it acts on.'],
  ]);
});

test('it gives the design pass only the findings the filter pass keeps', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "queue",\n  "version": "1.0.0"\n}\n',
        'src/queue.ts': 'export const queue: string[] = [];\n',
      },
    },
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

  const lossID = buildFindingID(
    'correctness',
    'src/queue.ts',
    'data-loss',
    'Write the queue before emptying it',
  );

  const repeatID = buildFindingID(
    'naming-shape-and-comments',
    'src/queue.ts',
    'wrong-behaviour-edge-path',
    'Keep the items flush is meant to write',
  );

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [
            buildMockModelFinding({
              title: 'Write the queue before emptying it',
              criterion: 'data-loss',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 5 },
            }),
          ],
          'naming-shape-and-comments': [
            buildMockModelFinding({
              title: 'Keep the items flush is meant to write',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 4 },
            }),
          ],
          tests: [],
        },
      },
    ],
    filter: [
      {
        verdicts: [
          { id: lossID, verdict: 'keep', of: null, why: 'The write gets an empty list.' },
          { id: repeatID, verdict: 'drop', of: null, why: 'The caller sees the empty write.' },
        ],
      },
    ],
    design: [{ findings: { design: [] } }],
  });

  await ctx.review({
    adapter: stub.adapter,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    isFirstPullRequestReview: true,
  });

  expect(stub.requests.map((request) => request.callID)).toStrictEqual([
    'light',
    'filter',
    'design',
  ]);

  expect(stub.requests[2]?.prompt).toInclude('"title": "Write the queue before emptying it"');
  expect(stub.requests[2]?.prompt).not.toInclude('Keep the items flush is meant to write');
});

test('it moves the hunks to a file in the worktree when the filter prompt passes the call limit', async () => {
  const ctx = await setupTest();

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [
            buildMockModelFinding({
              title: 'Shorten the banner',
              body: 'b'.repeat(30_000),
              anchor: { path: 'src/banner.ts', startLine: 1, endLine: 1 },
            }),
          ],
        },
      },
    ],
    filter: [{ verdicts: [] }],
  });

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/zero.ts': 'export const zero = 0;\n' } },
    {
      message: 'head',
      files: {
        'src/zero.ts': 'export const zero = 0;\n',
        'src/banner.ts': `export const banner = '${'x'.repeat(15_000)}';\n`,
      },
    },
  ]);

  await ctx.review({
    adapter: stub.adapter,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: {
      ...BUILT_IN_DEFAULTS,
      thresholds: { ...BUILT_IN_DEFAULTS.thresholds, maxCallChars: 40_000 },
    },
  });

  const prompt = stub.requests[1]?.prompt ?? '';
  const [[path, text] = ['', '']] = ctx.files.texts;

  expect(path).toStartWith(join(ctx.directory, 'head', '.noslop-filter-'));
  expect(text).toInclude('### src/banner.ts (added)');
  expect(prompt).toInclude(`\`${path.slice(join(ctx.directory, 'head').length + 1)}\``);
  expect(prompt).toInclude('- `src/banner.ts`');
  expect(prompt).not.toInclude('x'.repeat(1000));
});

test('it judges a fixed answer whose finding a lens reports again and the filter pass drops', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "queue",\n  "version": "1.0.0"\n}\n',
        'src/queue.ts': 'export const queue: string[] = [];\n',
      },
    },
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

  const id = buildFindingID(
    'correctness',
    'src/queue.ts',
    'data-loss',
    'Write the queue before emptying it',
  );

  const stub = buildStubAdapter({
    light: [
      {
        findings: {
          correctness: [
            buildMockModelFinding({
              title: 'Write the queue before emptying it',
              criterion: 'data-loss',
              anchor: { path: 'src/queue.ts', startLine: 4, endLine: 5 },
            }),
          ],
          'naming-shape-and-comments': [],
          tests: [],
        },
      },
    ],
    filter: [
      {
        verdicts: [{ id, verdict: 'drop', of: null, why: 'The write reads a copy of the queue.' }],
      },
    ],
    [`fix-${id}`]: [{ fixed: true, reason: 'The write reads a copy now.' }],
  });

  const run = await ctx.review({
    adapter: stub.adapter,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    fixes: {
      answers: [
        {
          id,
          title: 'Write the queue before emptying it',
          lens: 'correctness',
          path: 'src/queue.ts',
          line: 4,
          comment: 'The function empties the queue, then writes the empty list.',
          postedHead: repo.commits[1] ?? '',
          commit: null,
        },
      ],
      pullRequestBase: repo.commits[0] ?? '',
    },
  });

  expect(run.result.fixChecks).toStrictEqual([
    {
      findingID: id,
      answer: { kind: 'fixed', value: '' },
      fixed: true,
      reason: 'The write reads a copy now.',
    },
  ]);
});
