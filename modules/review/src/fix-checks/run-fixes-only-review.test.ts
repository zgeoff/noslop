import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getLogger } from '@logtape/logtape';
import { BUILT_IN_DEFAULTS } from '@noslop/config';
import { buildStubAdapter } from '@noslop/contract/test-utils/build-stub-adapter';
import { buildFindingID, buildStaticFindingID } from '@noslop/findings';
import { buildCountingRunner } from '@noslop/runner/test-utils/build-counting-runner';
import { createFixtureRepo } from '@noslop/runner/test-utils/create-fixture-repo';
import { createTestRunner } from '@noslop/runner/test-utils/create-test-runner';
import { createFakeClock } from '@zgeoff/testing/clock';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { runFixesOnlyReview } from './run-fixes-only-review';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), `${readRunFolderPrefix('')}noslop-fixes-only-`));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return {
    directory,
    runner: createTestRunner(),
    clock: createFakeClock({ startMs: Date.UTC(2026, 0, 2, 3, 4, 5) }),
    logger: getLogger(['test']),
  };
}

test('it lists the verdict of each fix check and raises no finding', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const separator = "";\n' } },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The separator is a colon now.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 1,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: null,
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: '' },
      fixed: true,
      reason: 'The separator is a colon now.',
    },
  ]);

  expect(result.findings).toStrictEqual([]);
  expect(result.lenses).toStrictEqual([]);
  expect(result.failedCalls).toStrictEqual([]);

  expect([result.startedAt, result.endedAt]).toStrictEqual([
    '2026-01-02T03:04:05.000Z',
    '2026-01-02T03:04:05.000Z',
  ]);
});

test('it confirms the fix of a finding about the body from the edited body, with no new commit', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const zero = 0;\n' } },
    {
      message: 'Split the header line',
      files: { 'src/scan.ts': 'export const zero = 0;\nexport const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The body names the colon now.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    body: 'Splits each header line on a colon.',
    configHash: 'hash',
    fixes: [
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
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: '' },
      fixed: true,
      reason: 'The body names the colon now.',
    },
  ]);

  expect(stub.requests[0]?.prompt).toEndWith(
    "## The pull request's description now\n\nTitle: Scan the header line\n\nSplits each header line on a colon.",
  );
});

test('it keeps a finding about the body not fixed while the body still holds the claim', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const zero = 0;\n' } },
    {
      message: 'Split the header line',
      files: { 'src/scan.ts': 'export const zero = 0;\nexport const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: false, reason: 'The body still names a semicolon.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    body: 'Splits each header line on a semicolon.',
    configHash: 'hash',
    fixes: [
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
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: '' },
      fixed: false,
      reason: 'The body still names a semicolon.',
    },
  ]);

  expect(stub.requests[0]?.prompt).toEndWith(
    "## The pull request's description now\n\nTitle: Scan the header line\n\nSplits each header line on a semicolon.",
  );
});

test("it gives the call the whole numbered file at the head and the pull request's net diff when the finding names no head", async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/scan.ts': 'export const zero = 0;\nexport const separator = "";\n',
        'src/other.ts': 'export const other = 1;\n',
      },
    },
    { message: 'Bump the other value', files: { 'src/other.ts': 'export const other = 2;\n' } },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const zero = 0;\nexport const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The separator is a colon now.' }],
  });

  await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 2,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: null,
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests[0]?.prompt).toInclude(
    '## The whole file `src/scan.ts` at the head, since the finding\'s lines could not be traced there\n\n```text\n1: export const zero = 0;\n2: export const separator = ":";\n```',
  );

  expect(stub.requests[0]?.prompt).toInclude(
    '-export const separator = "";\n+export const separator = ":";',
  );

  expect(stub.requests[0]?.prompt).toInclude('-export const other = 1;\n+export const other = 2;');
});

test('it judges a fixed answer whose commit a rebase left off the branch at the head', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'README.md': '# App\n' } },
    { message: 'Describe the app', files: { 'README.md': '# App, which scans\n' } },
    {
      message: 'Add the scanner',
      files: { 'src/scan.ts': 'export const separator = "";\n' },
      parent: 0,
    },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const separator = ":";\n' },
    },
    {
      message: 'Add the scanner',
      files: { 'src/scan.ts': 'export const separator = "";\n' },
      parent: 1,
    },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The separator is a colon now.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[5] ?? '',
    mergeBase: repo.commits[1] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 1,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: repo.commits[2] ?? '',
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: '' },
      fixed: true,
      reason: 'The separator is a colon now.',
    },
  ]);

  expect(stub.requests[0]?.prompt).toInclude('```text\n1: export const separator = ":";\n```');
  expect(stub.requests[0]?.prompt).toInclude('+export const separator = ":";');
  expect(result.base).toBe(repo.commits[1] ?? '');
});

test('it judges a fixed answer whose commit a squash of the layer below replaced at the head, from the traced lines', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'README.md': '# App\n' } },
    { message: 'Add the scanner', files: { 'src/scan.ts': 'export const separator = "";\n' } },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const separator = ":";\n' },
    },
    {
      message: 'Split each line on the separator',
      files: {
        'src/split.ts':
          'import { separator } from "./scan";\nexport const split = (line: string) => line.split(separator);\n',
      },
    },
    {
      message: 'Add the scanner (#12)',
      files: { 'src/scan.ts': 'export const separator = ":";\n' },
      parent: 0,
    },
    {
      message: 'Split each line on the separator',
      files: {
        'src/split.ts':
          'import { separator } from "./scan";\nexport const split = (line: string) => line.split(separator);\n',
      },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The separator is a colon now.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[5] ?? '',
    mergeBase: repo.commits[4] ?? '',
    title: 'Split the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/split.ts',
        line: 2,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: repo.commits[3] ?? '',
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: '' },
      fixed: true,
      reason: 'The separator is a colon now.',
    },
  ]);

  expect(stub.requests[0]?.prompt).toInclude(
    '## The code at `src/split.ts` at the head, around the finding\'s lines\n\n```text\n1: import { separator } from "./scan";\n2: export const split = (line: string) => line.split(separator);\n```',
  );
});

test('it judges a bare fixed answer, which names no commit, at the head', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const separator = "";\n' } },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: false, reason: 'The separator can still be empty.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 1,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: repo.commits[0] ?? '',
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: '' },
      fixed: false,
      reason: 'The separator can still be empty.',
    },
  ]);

  expect(stub.requests[0]?.prompt).toInclude('```text\n1: export const separator = ":";\n```');
});

test("it traces the finding's line past the lines a later commit adds above it", async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'README.md': '# App\n' } },
    {
      message: 'Add the scanner',
      files: { 'src/scan.ts': 'export const zero = 0;\nexport const separator = "";\n' },
    },
    {
      message: 'Test the separator and add the filler constants',
      files: {
        'src/scan.ts': `${'export const filler = 0;\n'.repeat(30)}export const zero = 0;\nexport const separator = "";\n`,
        'src/scan.test.ts': 'test("it rejects an empty separator", () => {});\n',
      },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: false, reason: 'The separator is still empty.' }],
  });

  await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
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
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests[0]?.prompt).toInclude(
    "## The code at `src/scan.ts` at the head, around the finding's lines\n\n```text\n12: export const filler = 0;",
  );

  expect(stub.requests[0]?.prompt).toInclude('32: export const separator = "";\n```');
});

test('it gives the call the whole file at the head when a later commit rewrote the finding line', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'README.md': '# App\n' } },
    {
      message: 'Add the scanner',
      files: { 'src/scan.ts': 'export const zero = 0;\nexport const separator = "";\n' },
    },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const zero = 0;\nexport const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The separator is a colon now.' }],
  });

  await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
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
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests[0]?.prompt).toInclude(
    '## The whole file `src/scan.ts` at the head, since the finding\'s lines could not be traced there\n\n```text\n1: export const zero = 0;\n2: export const separator = ":";\n```',
  );
});

test('it gives the call the whole file at the head when the repo holds no commit of the head that posted the finding', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'README.md': '# App\n' } },
    {
      message: 'Add the scanner',
      files: { 'src/scan.ts': 'export const zero = 0;\nexport const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The separator is a colon now.' }],
  });

  await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 2,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: 'e'.repeat(40),
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests[0]?.prompt).toInclude(
    '## The whole file `src/scan.ts` at the head, since the finding\'s lines could not be traced there\n\n```text\n1: export const zero = 0;\n2: export const separator = ":";\n```',
  );
});

test("it judges a fix whose commit only adds a test in another file from that test's diff", async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const separator = ":";\n' } },
    {
      message: 'Test the separator through the entry point',
      files: { 'src/scan.test.ts': 'test("it splits on a colon", () => {});\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'A test now covers the separator.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Test the separator through the entry point',
        lens: 'tests',
        path: 'src/scan.ts',
        line: 1,
        comment: 'No test covers the separator through the entry point.',
        postedHead: null,
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests[0]?.prompt).toInclude('+test("it splits on a colon", () => {});');

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: '' },
      fixed: true,
      reason: 'A test now covers the separator.',
    },
  ]);
});

test('it gives the call the net diff where a later commit moved the code and the test of the fix to other files', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const separator = "";\n' } },
    {
      message: 'Reject an empty separator',
      files: {
        'src/scan.ts': 'export const separator = ":";\n',
        'src/scan.test.ts': 'test("it splits on a colon", () => {});\n',
      },
    },
    {
      message: 'Give the separator its own module',
      files: {
        'src/scan.ts': "export { separator } from './separator';\n",
        'src/scan.test.ts': null,
        'src/separator.ts': 'export const separator = ":";\n',
        'src/separator.test.ts': 'test("it splits on a colon", () => {});\n',
      },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [
      { fixed: true, reason: 'The separator is a colon, and a test checks it.' },
    ],
  });

  await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 1,
        comment:
          'An empty separator splits the line into single characters, and no test checks it.',
        postedHead: null,
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests[0]?.prompt).toInclude(
    '+++ b/src/separator.test.ts\n@@ -0,0 +1 @@\n+test("it splits on a colon", () => {});',
  );

  expect(stub.requests[0]?.prompt).toInclude(
    '+++ b/src/separator.ts\n@@ -0,0 +1 @@\n+export const separator = ":";',
  );

  expect(stub.requests[0]?.prompt).not.toInclude('src/scan.test.ts');
});

test('it asks nothing about a fix whose file at the head passes the file limit, names the file as too large and rules no verdict', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/scan.ts': `export const separator = "";\n${'export const width = 80; // the width of a line\n'.repeat(12)}`,
      },
    },
    {
      message: 'Reject an empty separator',
      files: {
        'src/scan.ts': `export const separator = ":";\n${'export const width = 80; // the width of a line\n'.repeat(12)}`,
      },
    },
  ]);

  const stub = buildStubAdapter({});

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 1,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: null,
        commit: null,
      },
    ],
    maxFileChars: 400,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests).toStrictEqual([]);
  expect(result.fixChecks).toStrictEqual([]);
  expect(result.notReviewed).toStrictEqual([{ path: 'src/scan.ts', reason: 'too-large' }]);

  expect(result.unjudgedFixes).toStrictEqual([
    {
      findingID: '1111111111111111',
      reason: 'its code or diff passes the file limit, so no call read it whole',
      answer: { kind: 'fixed', value: '' },
    },
  ]);
});

test('it asks nothing about a fix whose diff passes the file limit and names the file as too large', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const separator = "";\n' } },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({});

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 1,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: null,
        commit: null,
      },
    ],
    maxFileChars: 40,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests).toStrictEqual([]);
  expect(result.fixChecks).toStrictEqual([]);
  expect(result.notReviewed).toStrictEqual([{ path: 'src/scan.ts', reason: 'too-large' }]);
});

test("it reads the finding file's diff alone by its literal path, though the path reads as a glob", async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: { 'src/[a].ts': 'export const separator = "";\n', 'src/a.ts': 'alpha\n' },
    },
    {
      message: 'Reject an empty separator',
      files: {
        'src/[a].ts': 'export const separator = ":";\n',
        'src/a.ts': 'word\n'.repeat(400),
      },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The separator is a colon now.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/[a].ts',
        line: 1,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: null,
        commit: null,
      },
    ],
    maxFileChars: 1000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: '' },
      fixed: true,
      reason: 'The separator is a colon now.',
    },
  ]);

  expect(result.notReviewed).toStrictEqual([]);
});

test("it gives the call the finding file's diff alone when the whole diff passes the file limit", async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: { 'src/scan.ts': 'export const separator = "";\n', 'data/words.txt': 'alpha\n' },
    },
    {
      message: 'Reject an empty separator',
      files: {
        'src/scan.ts': 'export const separator = ":";\n',
        'data/words.txt': 'word\n'.repeat(400),
      },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The separator is a colon now.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 1,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: null,
        commit: null,
      },
    ],
    maxFileChars: 1000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  const prompt = stub.requests[0]?.prompt ?? '';

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: '' },
      fixed: true,
      reason: 'The separator is a colon now.',
    },
  ]);

  expect(prompt).toInclude('+export const separator = ":";');
  expect(prompt).not.toInclude('data/words.txt');
});

test('it gives the call the diff of a fix in a file whose name git quotes', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const separator = ":";\n' } },
    {
      message: 'Test the separator in the café locale',
      files: { 'src/café.test.ts': 'test("it splits on a colon", () => {});\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'A test now covers the separator.' }],
  });

  await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Test the separator in the café locale',
        lens: 'tests',
        path: 'src/scan.ts',
        line: 1,
        comment: 'No test covers the separator in the café locale.',
        postedHead: null,
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests[0]?.prompt).toInclude('+test("it splits on a colon", () => {});');
});

test("it traces a finding in a file whose name is a glob through that one file's change", async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'README.md': '# App\n' } },
    {
      message: 'Add the readers',
      files: {
        'src/[a].ts': 'export const separator = "";\n',
        'src/a.ts': 'export const reader = 1;\n',
      },
    },
    {
      message: 'Rewrite the other reader',
      files: { 'src/a.ts': 'export const reader = 2;\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: false, reason: 'The separator is still empty.' }],
  });

  await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Read the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/[a].ts',
        line: 1,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: repo.commits[1] ?? '',
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests[0]?.prompt).toInclude(
    "## The code at `src/[a].ts` at the head, around the finding's lines",
  );
});

test('it lists no verdict and records the failed call when the call fails', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const separator = "";\n' } },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({ 'fix-1111111111111111': [{ error: 'the model timed out' }] });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 1,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: null,
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([]);

  expect(result.failedCalls).toStrictEqual([
    { id: 'fix-1111111111111111', lenses: ['correctness'], reason: 'the model timed out' },
  ]);

  expect(result.unjudgedFixes).toStrictEqual([
    {
      findingID: '1111111111111111',
      reason: 'its fix call failed',
      answer: { kind: 'fixed', value: '' },
    },
  ]);
});

test('it confirms the fix of a static finding that the static stage no longer reports at the head, with no call', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const split = (line: string) => line;\n' } },
    {
      message: 'Test the scanner',
      files: {
        'src/scan.test.ts':
          "import { test } from 'bun:test';\nimport { split } from './scan';\n\ntest('it splits on the separator', () => {\n  split('a:b');\n});\n",
      },
    },
    {
      message: 'Assert the split',
      files: {
        'src/scan.test.ts':
          "import { expect, test } from 'bun:test';\nimport { split } from './scan';\n\ntest('it splits on the separator', () => {\n  expect(split('a:b')).toBe('a:b');\n});\n",
      },
    },
  ]);

  const stub = buildStubAdapter({});

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Test the scanner',
    configHash: 'hash',
    fixes: [
      {
        id: 'f3a135d185244d40',
        title: 'Test "it splits on the separator" asserts nothing',
        lens: 'static',
        path: 'src/scan.test.ts',
        line: 4,
        comment: 'The test body holds no assertion.',
        postedHead: null,
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests).toStrictEqual([]);

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: 'f3a135d185244d40',
      answer: { kind: 'fixed', value: '' },
      fixed: true,
      reason: 'the static check no longer reports it at the head',
    },
  ]);

  expect(result.findings).toStrictEqual([]);
  expect(result.calls).toStrictEqual([]);
});

test('it rejects the fix of a static finding that the static stage still reports at the head', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const split = (line: string) => line;\n' } },
    {
      message: 'Test the scanner',
      files: {
        'src/scan.test.ts':
          "import { test } from 'bun:test';\nimport { split } from './scan';\n\ntest('it splits on the separator', () => {\n  split('a:b');\n});\n",
      },
    },
    {
      message: 'Split a longer line',
      files: {
        'src/scan.test.ts':
          "import { test } from 'bun:test';\nimport { split } from './scan';\n\ntest('it splits on the separator', () => {\n  split('a:b:c');\n});\n",
      },
    },
  ]);

  const stub = buildStubAdapter({});

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Test the scanner',
    configHash: 'hash',
    fixes: [
      {
        id: 'f3a135d185244d40',
        title: 'Test "it splits on the separator" asserts nothing',
        lens: 'static',
        path: 'src/scan.test.ts',
        line: 4,
        comment: 'The test body holds no assertion.',
        postedHead: null,
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests).toStrictEqual([]);

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: 'f3a135d185244d40',
      answer: { kind: 'fixed', value: '' },
      fixed: false,
      reason: 'the static check still reports it at the head',
    },
  ]);
});

test.each([
  [
    'keeps open a fix whose replacement lines bring another static finding',
    "test('it keeps the separator', () => {\n  expect(split('a:b')).toBe('a:b');\n});\n",
    false,
    'the lines that replaced the reported code bring a finding of their own: Test "it splits on the separator" asserts nothing',
  ],
  [
    'confirms a fix whose replaced lines already held the other static finding',
    "test('it splits on the separator', async () => {\n  split('a:b');\n});\n",
    true,
    'the static check no longer reports it at the head',
  ],
])('it %s', async (_name, posted, fixed, reason) => {
  const ctx = await setupTest();

  const header = "import { expect, test } from 'bun:test';\nimport { split } from './scan';\n\n";

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const split = (line: string) => line;\n' } },
    { message: 'Test the scanner', files: { 'src/scan.test.ts': `${header}${posted}` } },
    {
      message: 'Rewrite the scanner test',
      files: {
        'src/scan.test.ts': `${header}test('it splits on the separator', () => {\n  split('a:b');\n});\n`,
      },
    },
  ]);

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Test the scanner',
    body: '',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Test name claims a behaviour the body skips',
        lens: 'static',
        path: 'src/scan.test.ts',
        line: 4,
        comment: 'The name claims a split that the body does not check.',
        postedHead: repo.commits[1] ?? '',
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: buildStubAdapter({}).adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    { findingID: '1111111111111111', fixed, reason, answer: { kind: 'fixed', value: '' } },
  ]);
});

test('it keeps open a fix whose replacement lines hold one more static finding of a title they held before', async () => {
  const ctx = await setupTest();

  const header = "import { expect, test } from 'bun:test';\nimport { split } from './scan';\n\n";
  const bare = "test('it splits on the separator', () => {\n  split('a:b');\n});\n";

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const split = (line: string) => line;\n' } },
    { message: 'Test the scanner', files: { 'src/scan.test.ts': `${header}${bare}` } },
    {
      message: 'Rewrite the scanner test',
      files: {
        'src/scan.test.ts': `${header}${bare.replace('a:b', 'c:d')}${bare.replace('a:b', 'e:f')}`,
      },
    },
  ]);

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Test the scanner',
    body: '',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Test name claims a behaviour the body skips',
        lens: 'static',
        path: 'src/scan.test.ts',
        line: 5,
        comment: 'The name claims a split that the body does not check.',
        postedHead: repo.commits[1] ?? '',
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: buildStubAdapter({}).adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      fixed: false,
      reason:
        'the lines that replaced the reported code bring a finding of their own: Test "it splits on the separator" asserts nothing',
      answer: { kind: 'fixed', value: '' },
    },
  ]);
});

test('it judges 2 static findings with one title by their places when a fix removes only the first', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const split = (line: string) => line;\n' } },
    {
      message: 'Test the scanner',
      files: {
        'src/scan.test.ts':
          "import { test } from 'bun:test';\nimport { split } from './scan';\n\ntest('it splits on the separator', () => {\n  split('a:b');\n});\n\ntest('it splits on the separator', () => {\n  split('c:d');\n});\n",
      },
    },
    {
      message: 'Assert the first split',
      files: {
        'src/scan.test.ts':
          "import { expect, test } from 'bun:test';\nimport { split } from './scan';\n\ntest('it splits on the separator', () => {\n  const parts = split('a:b');\n  expect(parts).toBe('a:b');\n});\n\ntest('it splits on the separator', () => {\n  split('c:d');\n});\n",
      },
    },
  ]);

  const stub = buildStubAdapter({});

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Test the scanner',
    configHash: 'hash',
    fixes: [
      {
        id: 'f3a135d185244d40',
        title: 'Test "it splits on the separator" asserts nothing',
        lens: 'static',
        path: 'src/scan.test.ts',
        line: 4,
        comment: 'The test body holds no assertion.',
        postedHead: repo.commits[1] ?? '',
        commit: null,
      },
      {
        id: '280596d54d2e9243',
        title: 'Test "it splits on the separator" asserts nothing',
        lens: 'static',
        path: 'src/scan.test.ts',
        line: 8,
        comment: 'The test body holds no assertion.',
        postedHead: repo.commits[1] ?? '',
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: 'f3a135d185244d40',
      answer: { kind: 'fixed', value: '' },
      fixed: true,
      reason: 'the static check no longer reports it at the head',
    },
    {
      findingID: '280596d54d2e9243',
      answer: { kind: 'fixed', value: '' },
      fixed: false,
      reason: 'the static check still reports it at the head',
    },
  ]);
});

test('it rejects the fix of a static finding whose fix rewrites the anchored line and leaves the test unasserted', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const split = (line: string) => line;\n' } },
    {
      message: 'Test the scanner',
      files: {
        'src/scan.test.ts':
          "import { test } from 'bun:test';\nimport { split } from './scan';\n\ntest('it splits on the separator', () => {\n  split('a:b');\n});\n\ntest('it splits on the separator', async () => {\n  split('c:d');\n});\n",
      },
    },
    {
      message: 'Make the first split test async',
      files: {
        'src/scan.test.ts':
          "import { test } from 'bun:test';\nimport { split } from './scan';\n\ntest('it splits on the separator', async () => {\n  split('a:b');\n});\n\ntest('it splits on the separator', async () => {\n  split('c:d');\n});\n",
      },
    },
  ]);

  const stub = buildStubAdapter({});

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Test the scanner',
    configHash: 'hash',
    fixes: [
      {
        id: 'f3a135d185244d40',
        title: 'Test "it splits on the separator" asserts nothing',
        lens: 'static',
        path: 'src/scan.test.ts',
        line: 4,
        comment: 'The test body holds no assertion.',
        postedHead: repo.commits[1] ?? '',
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: 'f3a135d185244d40',
      answer: { kind: 'fixed', value: '' },
      fixed: false,
      reason: 'the static check still reports it at the head',
    },
  ]);
});

test('it confirms the fix of a static finding whose fix deletes the test while another finding with its title remains', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const split = (line: string) => line;\n' } },
    {
      message: 'Test the scanner',
      files: {
        'src/scan.test.ts':
          "import { test } from 'bun:test';\nimport { split } from './scan';\n\ntest('it splits on the separator', () => {\n  split('a:b');\n});\n\ntest('it splits on the separator', async () => {\n  split('c:d');\n});\n",
      },
    },
    {
      message: 'Drop the first split test',
      files: {
        'src/scan.test.ts':
          "import { test } from 'bun:test';\nimport { split } from './scan';\n\ntest('it splits on the separator', async () => {\n  split('c:d');\n});\n",
      },
    },
  ]);

  const stub = buildStubAdapter({});

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Test the scanner',
    configHash: 'hash',
    fixes: [
      {
        id: 'f3a135d185244d40',
        title: 'Test "it splits on the separator" asserts nothing',
        lens: 'static',
        path: 'src/scan.test.ts',
        line: 4,
        comment: 'The test body holds no assertion.',
        postedHead: repo.commits[1] ?? '',
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: 'f3a135d185244d40',
      answer: { kind: 'fixed', value: '' },
      fixed: true,
      reason: 'the static check no longer reports it at the head',
    },
  ]);
});

test('it runs with no fixed answer to check over a commit that no lens read, and makes no call', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const separator = "";\n' } },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const separator = ":";\n' },
    },
    { message: 'Add a tab', files: { 'src/tab.ts': 'export const tab = "\\t";\n' } },
  ]);

  const stub = buildStubAdapter({});

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests).toStrictEqual([]);

  expect(result).toMatchObject({
    head: repo.commits[2] ?? '',
    fixesOnly: true,
    fixChecks: [],
    failedCalls: [],
  });
});

test('it runs with no fixed answer to check and no commit since the last review', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const separator = "";\n' } },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({});

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests).toStrictEqual([]);
  expect(result.fixChecks).toStrictEqual([]);
});

test('it runs the fix call of a fixed answer over a merge of a branch the base does not hold', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const separator = "";\n' } },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const separator = ":";\n' },
    },
    { message: 'Add a tab', files: { 'src/tab.ts': 'export const tab = "\\t";\n' }, parent: 0 },
    {
      message: 'Merge the tab branch',
      files: { 'src/tab.ts': 'export const tab = "\\t";\n' },
      parent: 1,
      merged: 2,
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The separator is a colon now.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[3] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 1,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: null,
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests.map((request) => request.callID)).toStrictEqual(['fix-1111111111111111']);

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: '' },
      fixed: true,
      reason: 'The separator is a colon now.',
    },
  ]);
});

test('it runs the fix call of a fixed answer when a merge of the base came after the review', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const separator = "";\n' } },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const separator = ":";\n' },
    },
    { message: 'Add a tab', files: { 'src/tab.ts': 'export const tab = "\\t";\n' }, parent: 0 },
    {
      message: 'Merge main',
      files: { 'src/tab.ts': 'export const tab = "\\t";\n' },
      parent: 1,
      merged: 2,
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The separator is a colon now.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[3] ?? '',
    mergeBase: repo.commits[2] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 1,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: null,
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests.map((request) => request.callID)).toStrictEqual(['fix-1111111111111111']);

  expect(result).toMatchObject({
    head: repo.commits[3] ?? '',
    fixChecks: [
      { findingID: '1111111111111111', fixed: true, reason: 'The separator is a colon now.' },
    ],
    failedCalls: [],
  });
});

test('it makes no call and raises no finding over a merge that resolved a conflict, with no fixed answer to check', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: { 'src/options.ts': 'export const options = { retries: 1, timeoutMs: 1000 };\n' },
    },
    {
      message: 'Retry 3 times',
      files: { 'src/options.ts': 'export const options = { retries: 3, timeoutMs: 1000 };\n' },
    },
    {
      message: 'Wait longer',
      files: { 'src/options.ts': 'export const options = { retries: 1, timeoutMs: 5000 };\n' },
      parent: 0,
    },
    {
      message: 'Merge main',
      files: { 'src/options.ts': 'export const options = { retries: 3, timeoutMs: 5000 };\n' },
      parent: 1,
      merged: 2,
    },
  ]);

  const merge = repo.commits[3] ?? '';
  const stub = buildStubAdapter({});

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: merge,
    mergeBase: repo.commits[2] ?? '',
    title: 'Retry a failed request',
    configHash: 'hash',
    fixes: [],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests).toStrictEqual([]);

  expect({
    calls: result.calls,
    findings: result.findings,
    failedCalls: result.failedCalls,
  }).toStrictEqual({ calls: [], findings: [], failedCalls: [] });
});

test('it confirms a fix whose commit changes only a helper, from that helper read whole, though the net diff passes the file limit', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/scan.ts':
          "import { splitHeader } from './split';\nexport const scan = (line: string) => splitHeader(line, '');\n",
        'src/split.ts':
          'export function splitHeader(line: string, separator: string) {\n  return line.split(separator);\n}\n',
      },
    },
    { message: 'Add the header fixtures', files: { 'data/headers.txt': 'x'.repeat(2000) } },
    {
      message: 'Reject an empty separator in the split helper',
      files: {
        'src/split.ts':
          "export function splitHeader(line: string, separator: string) {\n  if (separator === '') {\n    throw new Error('empty separator');\n  }\n  return line.split(separator);\n}\n",
      },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [
      { fixed: true, reason: 'The split helper rejects an empty separator.' },
    ],
  });

  const fixCommit = (repo.commits[2] ?? '').slice(0, 7);

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 2,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: repo.commits[1] ?? '',
        commit: fixCommit,
      },
    ],
    maxFileChars: 1000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: fixCommit },
      fixed: true,
      reason: 'The split helper rejects an empty separator.',
    },
  ]);

  const prompt = stub.requests[0]?.prompt;

  expect(prompt).toInclude(`## The fix commit \`${fixCommit}\``);
  expect(prompt).toInclude("### The fix commit's diff of `src/split.ts`");
  expect(prompt).toInclude("+  if (separator === '') {");

  expect(prompt).toInclude(
    "### The whole file `src/split.ts` at the head\n\n```text\nexport function splitHeader(line: string, separator: string) {\n  if (separator === '') {\n    throw new Error('empty separator');\n  }\n  return line.split(separator);\n}\n```",
  );

  expect(prompt).toInclude("## Left out to fit the call\n\n- The pull request's net diff\n");
});

test("it confirms a fix whose commit removes the finding's file and moves the fixed code to a new file", async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'README.md': '# Header scanner\n' } },
    {
      message: 'Split the header line',
      files: {
        'src/scan.ts': 'export function splitHeader(line: string) {\n  return line.split("");\n}\n',
      },
    },
    {
      message: 'Move the header split to its own module',
      files: {
        'src/scan.ts': null,
        'src/header-split.ts':
          'export function splitHeader(line: string) {\n  return line.split(":");\n}\n',
      },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The moved split uses a colon.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Split the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 2,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: repo.commits[1] ?? '',
        commit: repo.commits[2] ?? '',
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: repo.commits[2] ?? '' },
      fixed: true,
      reason: 'The moved split uses a colon.',
    },
  ]);

  const prompt = stub.requests[0]?.prompt;

  expect(prompt).toInclude('(the file is empty or absent at the head)');
  expect(prompt).toInclude("### The fix commit's diff of `src/scan.ts`");
  expect(prompt).toInclude('deleted file mode 100644');
  expect(prompt).toInclude("### The fix commit's diff of `src/header-split.ts`");

  expect(prompt).toInclude(
    '### The whole file `src/header-split.ts` at the head\n\n```text\nexport function splitHeader(line: string) {\n  return line.split(":");\n}\n```',
  );

  expect(prompt).not.toInclude('### The whole file `src/scan.ts` at the head');
  expect(prompt).toInclude('### The file `src/scan.ts`, which the head does not hold');
});

test('it keeps a fix not fixed when its commit changes no code the defect runs through', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'README.md': '# Header scanner\n' } },
    {
      message: 'Split the header line',
      files: {
        'src/scan.ts': 'export function splitHeader(line: string) {\n  return line.split("");\n}\n',
      },
    },
    {
      message: 'Describe the scanner',
      files: { 'README.md': '# Header scanner\n\nSplits lines.\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: false, reason: 'The commit changes only the readme.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Split the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 2,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: repo.commits[1] ?? '',
        commit: repo.commits[2] ?? '',
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: repo.commits[2] ?? '' },
      fixed: false,
      reason: 'The commit changes only the readme.',
    },
  ]);

  const prompt = stub.requests[0]?.prompt;

  expect(prompt).toInclude('2:   return line.split("");');
  expect(prompt).toInclude("### The fix commit's diff of `README.md`");
  expect(prompt).not.toInclude("### The fix commit's diff of `src/scan.ts`");
});

test('it keeps the call within the call limit for a large fix commit and names the parts it leaves out', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/scan.ts':
          "import { splitHeader } from './split';\nexport const scan = (line: string) => splitHeader(line, '');\n",
        'src/split.ts':
          'export function splitHeader(line: string, separator: string) {\n  return line.split(separator);\n}\n',
      },
    },
    {
      message: 'Reject an empty separator and record the header fixtures',
      files: {
        'src/split.ts':
          "export function splitHeader(line: string, separator: string) {\n  if (separator === '') {\n    throw new Error('empty separator');\n  }\n  return line.split(separator);\n}\n",
        'data/headers.txt': 'name: value\n'.repeat(250),
      },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [
      { fixed: true, reason: 'The split helper rejects an empty separator.' },
    ],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 2,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: repo.commits[0] ?? '',
        commit: repo.commits[1] ?? '',
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 9000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: repo.commits[1] ?? '' },
      fixed: true,
      reason: 'The split helper rejects an empty separator.',
    },
  ]);

  const prompt = stub.requests[0]?.prompt ?? '';

  expect(prompt.length).toBeLessThanOrEqual(9000);
  expect(prompt).toInclude("### The fix commit's diff of `src/split.ts`");
  expect(prompt).toInclude('### The whole file `src/split.ts` at the head');
  expect(prompt).toInclude("### The fix commit's diff of `data/headers.txt`");

  expect(prompt).toInclude(
    "## Left out to fit the call\n\n- The whole file `data/headers.txt` at the head\n- The pull request's net diff\n",
  );
});

test("it reads the pull request's net diff when the answer names a commit the base already holds", async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'README.md': '# Header scanner\n' } },
    {
      message: 'Scan the header line on the base',
      files: { 'src/scan.ts': 'export const separator = "";\n' },
    },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The separator is a colon now.' }],
  });

  await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[1] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 1,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: repo.commits[2] ?? '',
        commit: repo.commits[1] ?? '',
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  const prompt = stub.requests[0]?.prompt;

  expect(prompt).toInclude("## The pull request's diff\n");
  expect(prompt).not.toInclude('## The fix commit');
});

test("it reads the pull request's net diff when the answer names a commit the repo lacks", async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const separator = "";\n' } },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The separator is a colon now.' }],
  });

  await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 1,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: repo.commits[1] ?? '',
        commit: 'f'.repeat(40),
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  const prompt = stub.requests[0]?.prompt;

  expect(prompt).toInclude("## The pull request's diff\n");
  expect(prompt).not.toInclude('## The fix commit');
});

test("it asks nothing about a fix whose commit's diff of the finding's file passes the file limit", async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const separator = "";\n' } },
    {
      message: 'Reject an empty separator and list the known headers',
      files: {
        'src/scan.ts': `export const separator = ":";\nexport const headers = ${JSON.stringify('name,'.repeat(200))};\n`,
      },
    },
  ]);

  const stub = buildStubAdapter({});

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 1,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: repo.commits[1] ?? '',
        commit: repo.commits[1] ?? '',
      },
    ],
    maxFileChars: 1100,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests).toStrictEqual([]);
  expect(result.notReviewed).toStrictEqual([{ path: 'src/scan.ts', reason: 'too-large' }]);
});

test('it judges a fix whose commit touches 300 files within the call limit', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/scan.ts':
          "import { splitHeader } from './split';\nexport const scan = (line: string) => splitHeader(line, '');\n",
        'src/split.ts':
          'export function splitHeader(line: string, separator: string) {\n  return line.split(separator);\n}\n',
      },
    },
    {
      message: 'Reject an empty separator and record a fixture per header',
      files: {
        'src/split.ts':
          "export function splitHeader(line: string, separator: string) {\n  if (separator === '') {\n    throw new Error('empty separator');\n  }\n  return line.split(separator);\n}\n",
        ...Object.fromEntries(
          Array.from({ length: 300 }, (_, index) => [
            `data/header-${String(index).padStart(3, '0')}.txt`,
            'name: value\n'.repeat(20),
          ]),
        ),
      },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [
      { fixed: true, reason: 'The split helper rejects an empty separator.' },
    ],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 2,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: repo.commits[0] ?? '',
        commit: repo.commits[1] ?? '',
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 60_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: repo.commits[1] ?? '' },
      fixed: true,
      reason: 'The split helper rejects an empty separator.',
    },
  ]);

  const prompt = stub.requests[0]?.prompt ?? '';

  expect(prompt.length).toBeLessThanOrEqual(60_000);
  expect(prompt).toInclude("### The fix commit's diff of `src/split.ts`");
  expect(prompt).toInclude("- The fix commit's diff of `data/header-299.txt`");
  expect(prompt).toInclude("- The pull request's net diff");
});

test('it gives the call the helper as the head holds it when a later commit undoes the fix', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/scan.ts':
          "import { splitHeader } from './split';\nexport const scan = (line: string) => splitHeader(line, '');\n",
        'src/split.ts':
          'export function splitHeader(line: string, separator: string) {\n  return line.split(separator);\n}\n',
      },
    },
    {
      message: 'Reject an empty separator in the split helper',
      files: {
        'src/split.ts':
          "export function splitHeader(line: string, separator: string) {\n  if (separator === '') {\n    throw new Error('empty separator');\n  }\n  return line.split(separator);\n}\n",
      },
    },
    {
      message: 'Drop the separator guard to split faster',
      files: {
        'src/split.ts':
          'export function splitHeader(line: string, separator: string) {\n  return line.split(separator);\n}\n',
      },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: false, reason: 'A later commit removed the guard.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 2,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: repo.commits[0] ?? '',
        commit: repo.commits[1] ?? '',
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: repo.commits[1] ?? '' },
      fixed: false,
      reason: 'A later commit removed the guard.',
    },
  ]);

  const prompt = stub.requests[0]?.prompt;

  expect(prompt).toInclude("+  if (separator === '') {");

  expect(prompt).toInclude(
    '### The whole file `src/split.ts` at the head\n\n```text\nexport function splitHeader(line: string, separator: string) {\n  return line.split(separator);\n}\n```',
  );
});

test('it names a file the fix commit added and a later commit removed as absent at the head', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/scan.ts':
          "export function splitHeader(line: string, separator: string) {\n  if (separator === '') {\n    throw new Error('empty separator');\n  }\n  return line.split(separator);\n}\n",
      },
    },
    {
      message: 'Test that an empty separator throws',
      files: {
        'src/scan.test.ts':
          "test('it rejects an empty separator', () => {\n  expect(() => splitHeader('a:b', '')).toThrow();\n});\n",
      },
    },
    { message: 'Drop the slow tests', files: { 'src/scan.test.ts': null } },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: false, reason: 'A later commit removed the test.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Test the empty separator',
        lens: 'tests',
        path: 'src/scan.ts',
        line: 2,
        comment: 'No test covers the empty separator that `splitHeader` rejects.',
        postedHead: repo.commits[0] ?? '',
        commit: repo.commits[1] ?? '',
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: repo.commits[1] ?? '' },
      fixed: false,
      reason: 'A later commit removed the test.',
    },
  ]);

  const prompt = stub.requests[0]?.prompt;

  expect(prompt).toInclude("+test('it rejects an empty separator', () => {");

  expect(prompt).toInclude(
    '### The file `src/scan.test.ts`, which the head does not hold\n\nA commit removed this file, so the head holds none of its code.',
  );
});

test('it runs at most 8 git processes at once across answers that name large fix commits and answers that name none', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const separator = "";\n' } },
    ...['alpha', 'beta', 'gamma'].map((name) => ({
      message: `Record the ${name} header fixtures`,
      files: Object.fromEntries(
        Array.from({ length: 10 }, (_, index) => [
          `data/${name}-${index}.txt`,
          `${name}: ${index}\n`,
        ]),
      ),
    })),
  ]);

  const ids = Array.from({ length: 15 }, (_, index) => index.toString(16).padStart(16, 'a'));

  const stub = buildStubAdapter(
    Object.fromEntries(
      ids.map((id) => [`fix-${id}`, [{ fixed: false, reason: 'The separator is still empty.' }]]),
    ),
  );

  const counting = buildCountingRunner(ctx.runner);

  const result = await runFixesOnlyReview({
    runner: counting.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[3] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    configHash: 'hash',
    fixes: ids.map((id, index) => ({
      id,
      title: 'Reject an empty separator',
      lens: 'correctness',
      path: `src/scan-${index}.ts`,
      line: 1,
      comment: 'An empty separator splits the line into single characters.',
      postedHead: repo.commits[0] ?? '',
      commit: index < 3 ? (repo.commits[index + 1] ?? '') : null,
    })),
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toHaveLength(15);
  expect(counting.readPeak()).toBeLessThanOrEqual(8);
});

test('it judges the answers to a finding and its later repeat in one call, and gives both its verdict', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/checkout.ts':
          'export const checkout = () => {\n  throw new Error("empty cart");\n};\n',
      },
    },
    { message: 'Add a readme', files: { 'README.md': '# Shop\n' } },
    {
      message: 'Return the empty-cart refusal as a result',
      files: { 'src/checkout.ts': 'export const checkout = () => ({ kind: "refused" });\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The checkout returns the refusal.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Refuse an empty cart',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Return the empty-cart refusal as a result',
        lens: 'failure-handling-and-observability',
        path: 'src/checkout.ts',
        line: null,
        comment: 'The checkout throws for an empty cart, which callers can plan for.',
        postedHead: repo.commits[0] ?? '',
        commit: repo.commits[2] ?? '',
      },
      {
        id: '2222222222222222',
        title: 'Return empty-cart refusals as a result',
        lens: 'failure-handling-and-observability',
        path: 'src/checkout.ts',
        line: null,
        comment: 'An empty cart reaches this throw through normal input.',
        postedHead: repo.commits[1] ?? '',
        commit: repo.commits[2] ?? '',
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: repo.commits[2] ?? '' },
      fixed: true,
      reason: 'The checkout returns the refusal.',
    },
    {
      findingID: '2222222222222222',
      answer: { kind: 'fixed', value: repo.commits[2] ?? '' },
      fixed: true,
      reason: 'The checkout returns the refusal.',
    },
  ]);

  expect(stub.requests.map((request) => request.callID)).toStrictEqual(['fix-1111111111111111']);
});

test('it judges the answers to a finding and its repeat in one call when one names the fix by a short sha', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/checkout.ts':
          'export const checkout = () => {\n  throw new Error("empty cart");\n};\n',
      },
    },
    { message: 'Add a readme', files: { 'README.md': '# Shop\n' } },
    {
      message: 'Return the empty-cart refusal as a result',
      files: { 'src/checkout.ts': 'export const checkout = () => ({ kind: "refused" });\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The checkout returns the refusal.' }],
  });

  await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Refuse an empty cart',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Return the empty-cart refusal as a result',
        lens: 'failure-handling-and-observability',
        path: 'src/checkout.ts',
        line: null,
        comment: 'The checkout throws for an empty cart, which callers can plan for.',
        postedHead: repo.commits[0] ?? '',
        commit: (repo.commits[2] ?? '').slice(0, 7),
      },
      {
        id: '2222222222222222',
        title: 'Return empty-cart refusals as a result',
        lens: 'failure-handling-and-observability',
        path: 'src/checkout.ts',
        line: null,
        comment: 'An empty cart reaches this throw through normal input.',
        postedHead: repo.commits[1] ?? '',
        commit: repo.commits[2] ?? '',
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests.map((request) => request.callID)).toStrictEqual(['fix-1111111111111111']);
});

test('it judges a line finding and its repeat in one call when both lines trace to one line at the head', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/checkout.ts':
          'export const checkout = (cart) => {\n  if (cart.length === 0) throw new Error("empty cart");\n  return cart;\n};\n',
      },
    },
    {
      message: 'Name the module',
      files: {
        'src/checkout.ts':
          '// checkout\n\nexport const checkout = (cart) => {\n  if (cart.length === 0) throw new Error("empty cart");\n  return cart;\n};\n',
      },
    },
    { message: 'Add the refusal type', files: { 'src/refusal.ts': 'export type Refusal = 1;\n' } },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: false, reason: 'The checkout still throws.' }],
  });

  await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Refuse an empty cart',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Return the empty-cart refusal as a result',
        lens: 'failure-handling-and-observability',
        path: 'src/checkout.ts',
        line: 2,
        comment: 'The checkout throws for an empty cart, which callers can plan for.',
        postedHead: repo.commits[0] ?? '',
        commit: repo.commits[2] ?? '',
      },
      {
        id: '2222222222222222',
        title: 'Return empty-cart refusals as a result',
        lens: 'failure-handling-and-observability',
        path: 'src/checkout.ts',
        line: 4,
        comment: 'An empty cart reaches this throw through normal input.',
        postedHead: repo.commits[1] ?? '',
        commit: repo.commits[2] ?? '',
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests.map((request) => request.callID)).toStrictEqual(['fix-1111111111111111']);
});

test('it judges 2 findings with one title at 2 places in one file in calls of their own', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/checkout.ts':
          'export const checkout = () => {\n  throw new Error("empty cart");\n};\nexport const refund = () => {\n  throw new Error("empty cart");\n};\n',
      },
    },
    { message: 'Add a readme', files: { 'README.md': '# Shop\n' } },
    {
      message: 'Return the empty-cart refusal of checkout as a result',
      files: {
        'src/checkout.ts':
          'export const checkout = () => ({ kind: "refused" });\nexport const refund = () => {\n  throw new Error("empty cart");\n};\n',
      },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The checkout returns the refusal.' }],
    'fix-2222222222222222': [{ fixed: false, reason: 'The refund still throws.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Refuse an empty cart',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Return the empty-cart refusal as a result',
        lens: 'failure-handling-and-observability',
        path: 'src/checkout.ts',
        line: 2,
        comment: 'The checkout throws for an empty cart, which callers can plan for.',
        postedHead: repo.commits[0] ?? '',
        commit: repo.commits[2] ?? '',
      },
      {
        id: '2222222222222222',
        title: 'Return empty-cart refusals as a result',
        lens: 'failure-handling-and-observability',
        path: 'src/checkout.ts',
        line: 5,
        comment: 'The refund throws for an empty cart, which callers can plan for.',
        postedHead: repo.commits[1] ?? '',
        commit: repo.commits[2] ?? '',
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toIncludeSameMembers([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: repo.commits[2] ?? '' },
      fixed: true,
      reason: 'The checkout returns the refusal.',
    },
    {
      findingID: '2222222222222222',
      answer: { kind: 'fixed', value: repo.commits[2] ?? '' },
      fixed: false,
      reason: 'The refund still throws.',
    },
  ]);
});

test('it judges the answers to 2 findings of one review in calls of their own', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/checkout.ts':
          'export const checkout = () => {\n  throw new Error("empty cart");\n};\n',
      },
    },
    {
      message: 'Return the empty-cart refusal as a result',
      files: { 'src/checkout.ts': 'export const checkout = () => ({ kind: "refused" });\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The checkout returns the refusal.' }],
    'fix-2222222222222222': [{ fixed: true, reason: 'The checkout returns the refusal.' }],
  });

  await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Refuse an empty cart',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Return the empty-cart refusal as a result',
        lens: 'failure-handling-and-observability',
        path: 'src/checkout.ts',
        line: null,
        comment: 'The checkout throws for an empty cart, which callers can plan for.',
        postedHead: repo.commits[0] ?? '',
        commit: repo.commits[1] ?? '',
      },
      {
        id: '2222222222222222',
        title: 'Return empty-cart refusals as a result',
        lens: 'failure-handling-and-observability',
        path: 'src/checkout.ts',
        line: null,
        comment: 'An empty cart reaches this throw through normal input.',
        postedHead: repo.commits[0] ?? '',
        commit: repo.commits[1] ?? '',
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests.map((request) => request.callID).toSorted()).toStrictEqual([
    'fix-1111111111111111',
    'fix-2222222222222222',
  ]);
});

test('it judges a later finding in a call of its own when it repeats an older finding but not the repeat its own review posted', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/cart.ts':
          'export const addItem = () => {\n  throw new Error("bad item");\n};\nexport const refund = () => {\n  throw new Error("bad refund");\n};\n',
      },
    },
    { message: 'Add a readme', files: { 'README.md': '# Shop\n' } },
    {
      message: 'Return the item refusal as a result',
      files: {
        'src/cart.ts':
          'export const addItem = () => ({ kind: "refused" });\nexport const refund = () => {\n  throw new Error("bad refund");\n};\n',
      },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The cart returns the refusal.' }],
    'fix-3333333333333333': [{ fixed: false, reason: 'The refund still throws.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Refuse bad cart input',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject invalid cart refund input',
        lens: 'failure-handling-and-observability',
        path: 'src/cart.ts',
        line: null,
        comment: 'The cart throws on bad input, which callers can plan for.',
        postedHead: repo.commits[0] ?? '',
        commit: repo.commits[2] ?? '',
      },
      {
        id: '2222222222222222',
        title: 'Reject invalid cart input',
        lens: 'failure-handling-and-observability',
        path: 'src/cart.ts',
        line: null,
        comment: 'Adding a bad item throws.',
        postedHead: repo.commits[1] ?? '',
        commit: repo.commits[2] ?? '',
      },
      {
        id: '3333333333333333',
        title: 'Reject invalid refund input',
        lens: 'failure-handling-and-observability',
        path: 'src/cart.ts',
        line: null,
        comment: 'A bad refund throws.',
        postedHead: repo.commits[1] ?? '',
        commit: repo.commits[2] ?? '',
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toIncludeSameMembers([
    {
      findingID: '1111111111111111',
      answer: { kind: 'fixed', value: repo.commits[2] ?? '' },
      fixed: true,
      reason: 'The cart returns the refusal.',
    },
    {
      findingID: '2222222222222222',
      answer: { kind: 'fixed', value: repo.commits[2] ?? '' },
      fixed: true,
      reason: 'The cart returns the refusal.',
    },
    {
      findingID: '3333333333333333',
      answer: { kind: 'fixed', value: repo.commits[2] ?? '' },
      fixed: false,
      reason: 'The refund still throws.',
    },
  ]);
});

test('it judges the answers to 2 different findings in one file in calls of their own', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'src/order.ts':
          '// reads the order\nexport const parseOrder = () => 1;\n// writes the order\nexport const formatOrder = () => 2;\n',
      },
    },
    { message: 'Add a readme', files: { 'README.md': '# Orders\n' } },
    {
      message: 'Delete 2 comments',
      files: {
        'src/order.ts': 'export const parseOrder = () => 1;\nexport const formatOrder = () => 2;\n',
      },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The comment is gone.' }],
    'fix-2222222222222222': [{ fixed: true, reason: 'The comment is gone.' }],
  });

  await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Read and write an order',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Delete the comment above parseOrder',
        lens: 'naming-shape-and-comments',
        path: 'src/order.ts',
        line: null,
        comment: 'The comment repeats the name.',
        postedHead: repo.commits[0] ?? '',
        commit: repo.commits[2] ?? '',
      },
      {
        id: '2222222222222222',
        title: 'Delete the comment above formatOrder',
        lens: 'naming-shape-and-comments',
        path: 'src/order.ts',
        line: null,
        comment: 'The comment repeats the name.',
        postedHead: repo.commits[1] ?? '',
        commit: repo.commits[2] ?? '',
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests.map((request) => request.callID).toSorted()).toStrictEqual([
    'fix-1111111111111111',
    'fix-2222222222222222',
  ]);
});

test.each([
  [
    'the title and the file',
    buildFindingID(
      'static',
      'src/b.ts',
      'wrong-behaviour-edge-path',
      'kit changes with no version bump',
    ),
    'kit changes with no version bump',
  ],
  [
    'the package, under its earlier name',
    buildStaticFindingID('\nmissing-bump\npackage.json'),
    'old-kit changes with no version bump',
  ],
])('it rejects the fix of a missing version bump whose ID holds %s', async (_, id, title) => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: {
        'package.json': '{\n  "name": "kit",\n  "version": "1.0.0"\n}\n',
        'src/b.ts': 'export const b = 1;\n',
      },
    },
    { message: 'Raise b', files: { 'src/b.ts': 'export const b = 2;\n' } },
    { message: 'Add a', files: { 'src/a.ts': 'export const a = 1;\n' } },
  ]);

  const stub = buildStubAdapter({});

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/kit',
    pullRequest: { owner: 'example', repo: 'kit', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Raise b',
    configHash: 'hash',
    fixes: [
      {
        id,
        title,
        lens: 'static',
        path: 'src/b.ts',
        line: 1,
        comment: 'package.json keeps version 1.0.0.',
        postedHead: repo.commits[1] ?? '',
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: {
      config: { ...BUILT_IN_DEFAULTS, versionBump: ['src/**'] },
      linkedIssue: null,
      cache: null,
    },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: id,
      answer: { kind: 'fixed', value: '' },
      fixed: false,
      reason: 'the static check still reports it at the head',
    },
  ]);
});

test('it confirms the fix of a missing named test while another test with the same short title is missing', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/zero.ts': 'export const zero = 0;\n' } },
    { message: 'Raise it', files: { 'src/zero.ts': 'export const zero = 1;\n' } },
    {
      message: 'Add the first test',
      files: { 'src/a-folder-with-a-long-name/one-value.test.ts': 'export {};\n' },
    },
  ]);

  const stub = buildStubAdapter({});

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Raise it',
    configHash: 'hash',
    fixes: [
      {
        id: buildStaticFindingID('\nnamed-test\nsrc/a-folder-with-a-long-name/one-value.test.ts'),
        title:
          'The pull request names src/a-folder-with-a-long-name/one-val..., which the change does not add',
        lens: 'static',
        path: 'src/zero.ts',
        line: 1,
        comment: 'The change does not add the test.',
        postedHead: repo.commits[1] ?? '',
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: 'Adds src/a-folder-with-a-long-name/one-value.test.ts and src/a-folder-with-a-long-name/one-value-more.test.ts.',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks?.map((check) => check.fixed)).toStrictEqual([true]);
});

test('it rejects the fix of a format-only edit when a later push reformats the next line too', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/a.ts': 'const a=1;\nconst b=2;\n' } },
    { message: 'Reformat a', files: { 'src/a.ts': 'const a = 1;\nconst b=2;\n' } },
    { message: 'Reformat b', files: { 'src/a.ts': 'const a = 1;\nconst b = 2;\n' } },
  ]);

  const stub = buildStubAdapter({});

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Reformat',
    configHash: 'hash',
    fixes: [
      {
        id: buildStaticFindingID('src/a.ts\nformat-only\nconst a = 1;'),
        title: 'Format-only edit to a.ts, outside the linked issue',
        lens: 'static',
        path: 'src/a.ts',
        line: 1,
        comment: 'The hunk changes only whitespace.',
        postedHead: repo.commits[1] ?? '',
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    body: '',
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: 'Add the notes page.', cache: null },
  });

  expect(result.fixChecks?.map((check) => check.fixed)).toStrictEqual([false]);
});

test('it gives the call of a fix that names no commit the lines changed since the head that posted the finding', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const zero = 0;\n' } },
    {
      message: 'Scan the header line',
      files: { 'src/scan.ts': 'export const zero = 0;\nexport const separator = "";\n' },
    },
    {
      message: 'Reject an empty separator',
      files: { 'src/scan.ts': 'export const zero = 0;\nexport const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The separator is a colon now.' }],
  });

  await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    body: '',
    configHash: 'hash',
    fixes: [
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
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests[0]?.prompt).toInclude(
    '-export const separator = "";\n+export const separator = ":";\n```\n\n## The pull request\'s description now',
  );
});

test('it says it cannot show what changed since a finding was posted when that diff passes the file limit', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const zero = 0;\n' } },
    {
      message: 'Scan the header line',
      files: { 'src/scan.ts': 'export const zero = 0;\nexport const separator = "";\n' },
    },
    {
      message: 'Reject an empty separator',
      files: {
        'src/scan.ts': 'export const zero = 0;\nexport const separator = ":";\n',
        'src/table.ts': `export const row = '${'a'.repeat(900)}';\n`,
      },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'The separator is a colon now.' }],
  });

  await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[2] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    body: '',
    configHash: 'hash',
    fixes: [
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
    maxFileChars: 800,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests[0]?.prompt).toInclude('noslop cannot show it');
});

test('it judges a reason from a non-admin in a call that shows the reason and keeps its verdict', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const zero = 0;\n' } },
    {
      message: 'Split the header line',
      files: { 'src/scan.ts': 'export const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ holds: true, reason: 'The separator is a constant colon.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    body: '',
    configHash: 'hash',
    vision: 'Keep the scanner small.',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 1,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: null,
        commit: null,
        reason: { kind: 'not-a-defect', text: 'the separator is a constant' },
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests[0]?.prompt).toIncludeMultiple([
    'the author, who is not a repo admin, answered that it is not a defect',
    'the separator is a constant',
    'Keep the scanner small.',
  ]);

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      fixed: true,
      reason: 'The separator is a constant colon.',
      answer: { kind: 'not-a-defect', value: 'the separator is a constant' },
    },
  ]);
});

test('it leaves a reason unjudged, with no call, when its prompt passes the call limit', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const zero = 0;\n' } },
    {
      message: 'Split the header line',
      files: { 'src/scan.ts': 'export const separator = ":";\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ holds: true, reason: 'The separator is a constant colon.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    body: '',
    configHash: 'hash',
    vision: 'Keep the scanner small.',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 1,
        comment: 'An empty separator splits the line into single characters.',
        postedHead: null,
        commit: null,
        reason: { kind: 'not-a-defect', text: 'the separator is a constant' },
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 500,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests).toStrictEqual([]);

  expect(result.unjudgedFixes).toStrictEqual([
    {
      findingID: '1111111111111111',
      reason: 'its reason check passes the call limit',
      answer: { kind: 'not-a-defect', value: 'the separator is a constant' },
    },
  ]);
});

test.each([
  ['a finding of the security lens', 'security' as const, 'security-defect' as const],
  ['a finding of a data loss', 'correctness' as const, 'data-loss' as const],
])(
  'it rejects a non-admin who accepts the risk of %s, with no call',
  async (_name, lens, criterion) => {
    const ctx = await setupTest();

    const repo = await createFixtureRepo([
      { message: 'base', files: { 'src/scan.ts': 'export const zero = 0;\n' } },
    ]);

    const stub = buildStubAdapter({});

    const result = await runFixesOnlyReview({
      runner: ctx.runner,
      clock: ctx.clock,
      repoDir: repo.path,
      repo: 'example/app',
      pullRequest: { owner: 'example', repo: 'app', number: 9 },
      head: repo.commits[0] ?? '',
      mergeBase: repo.commits[0] ?? '',
      title: 'Scan the header line',
      body: '',
      configHash: 'hash',
      fixes: [
        {
          id: '1111111111111111',
          title: 'Keep the jobs',
          lens,
          criterion,
          path: 'src/scan.ts',
          line: 1,
          comment: 'A restart drops the queued jobs.',
          postedHead: null,
          commit: null,
          reason: { kind: 'accepted-risk', text: 'restarts are rare' },
        },
      ],
      maxFileChars: 10_000,
      maxCallChars: 1_000_000,
      adapter: stub.adapter,
      tempDir: ctx.directory,
      logger: ctx.logger,
      staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
    });

    expect({ requests: stub.requests, checks: result.fixChecks }).toStrictEqual({
      requests: [],
      checks: [
        {
          findingID: '1111111111111111',
          fixed: false,
          reason: 'only a repo admin accepts the risk of a security defect or a data loss',
          answer: { kind: 'accepted-risk', value: 'restarts are rare' },
        },
      ],
    });
  },
);

test('it asks a model about a reason against a static finding', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/scan.ts': 'export const zero = 0;\n' } },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ holds: false, reason: 'The reason names no evidence.' }],
  });

  const result = await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[0] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    body: '',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Name the test for its case',
        lens: 'static',
        path: 'src/scan.ts',
        line: 1,
        comment: 'The test name says nothing about its case.',
        postedHead: null,
        commit: null,
        reason: { kind: 'not-a-defect', text: 'the name is fine' },
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(result.fixChecks).toStrictEqual([
    {
      findingID: '1111111111111111',
      fixed: false,
      reason: 'The reason names no evidence.',
      answer: { kind: 'not-a-defect', value: 'the name is fine' },
    },
  ]);
});

test('it shows the fix call another change than the one the finding asks for, and that such a change counts', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: { 'src/scan.ts': 'export const split = (line, s) => line.split(s);\n' },
    },
    {
      message: 'Fall back to a colon',
      files: { 'src/scan.ts': 'export const split = (line, s) => line.split(s || ":");\n' },
    },
  ]);

  const stub = buildStubAdapter({
    'fix-1111111111111111': [{ fixed: true, reason: 'An empty separator is now a colon.' }],
  });

  await runFixesOnlyReview({
    runner: ctx.runner,
    clock: ctx.clock,
    repoDir: repo.path,
    repo: 'example/app',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: repo.commits[1] ?? '',
    mergeBase: repo.commits[0] ?? '',
    title: 'Scan the header line',
    body: '',
    configHash: 'hash',
    fixes: [
      {
        id: '1111111111111111',
        title: 'Reject an empty separator',
        lens: 'correctness',
        path: 'src/scan.ts',
        line: 1,
        comment: 'An empty separator splits the line into characters.\n\n**Fix:** Throw on it.',
        postedHead: null,
        commit: null,
      },
    ],
    maxFileChars: 10_000,
    maxCallChars: 1_000_000,
    adapter: stub.adapter,
    tempDir: ctx.directory,
    logger: ctx.logger,
    staticCheck: { config: BUILT_IN_DEFAULTS, linkedIssue: null, cache: null },
  });

  expect(stub.requests[0]?.prompt).toIncludeMultiple([
    '**Fix:** Throw on it.',
    'line.split(s || ":")',
    'another change that closes the stated defect counts as fixed',
  ]);
});
