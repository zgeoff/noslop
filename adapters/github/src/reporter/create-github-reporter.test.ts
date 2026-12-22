import { expect, mock, onTestFinished, test } from 'bun:test';
import { configureSync, getLogger, resetSync } from '@logtape/logtape';
import type { Finding } from '@noslop/contract';
import { buildMockFinding } from '@noslop/contract/test-utils/build-mock-finding';
import { buildMockReviewResult } from '@noslop/contract/test-utils/build-mock-review-result';
import { HttpResponse, http } from 'msw';
import { runGitHubCheck } from '../check/run-github-check';
import { createGitHubConnection } from '../connection/create-github-connection';
import type { DeferralPolicy } from '../dispositions/deferral-policy';
import { buildNetChangeKey } from '../markers/build-net-change-key';
import { readPullRequestState } from '../pull-request/read-pull-request-state';
import { buildStubAppKey } from '../test-utils/build-stub-app-key';
import { buildStubSleep } from '../test-utils/build-stub-sleep';
import { githubCollections } from '../test-utils/github-collections';
import { GITHUB_GRAPHQL_URL } from '../test-utils/github-graphql-handlers';
import { GITHUB_API_URL, STUB_APP_LOGIN } from '../test-utils/github-handlers';
import { githubNetwork } from '../test-utils/github-network';
import { watchGitHubRequests } from '../test-utils/watch-github-requests';
import { createGitHubReporter } from './create-github-reporter';
import { findLensHead } from './find-lens-head';

function setupTest() {
  const warnings: string[] = [];

  configureSync({
    sinks: {
      buffer: (record) => {
        warnings.push(record.message.join(''));
      },
    },
    loggers: [
      { category: ['logtape', 'meta'], lowestLevel: 'error', sinks: [] },
      { category: ['test'], lowestLevel: 'warning', sinks: ['buffer'] },
    ],
  });

  onTestFinished(() => {
    resetSync();
  });

  const privateKey = buildStubAppKey();
  const sleep = mock((delayMs: number) => Promise.resolve(delayMs));
  const recordDispositions = mock(() => Promise.resolve());

  const loadConnection = () =>
    createGitHubConnection({ appID: 1, privateKey, installationID: 7 }, null, sleep);

  const createReporter = (policy: DeferralPolicy) =>
    createGitHubReporter({
      readDeferralPolicy: () => Promise.resolve(policy),
      loadConnection,
      recordDispositions,
    });

  const createRecordedReporter = (recorded: Finding[]) =>
    createGitHubReporter({
      readDeferralPolicy: () => Promise.resolve({ baseRef: 'main', issueKeys: [] }),
      loadConnection,
      readRecordedFindings: () => Promise.resolve(recorded),
    });

  return {
    reporter: createReporter({ baseRef: 'main', issueKeys: [] }),
    createReporter,
    createRecordedReporter,
    sleep,
    recordDispositions,
    logger: getLogger(['test']),
    warnings,
  };
}

test('it posts a review with an inline comment per finding, the summary, and a failing check', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'a'.repeat(40),
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1, 2, 3],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'a'.repeat(40),
      head: 'b'.repeat(40),
      findings: [
        buildMockFinding({
          id: '1111111111111111',
          anchor: { path: 'src/a.ts', startLine: 2, endLine: 3 },
        }),
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const comments = githubCollections.reviewComments.all();
  const checks = githubCollections.checkRuns.all();
  const summaries = githubCollections.issueComments.all();

  expect(githubCollections.reviews.all()).toMatchObject([
    { number: 5, commitID: 'b'.repeat(40), event: 'COMMENT' },
  ]);

  expect(
    comments.map((comment) => [comment.path, comment.startLine, comment.line, comment.authorLogin]),
  ).toStrictEqual([['src/a.ts', 2, 3, STUB_APP_LOGIN]]);

  expect(comments[0]?.body).toInclude('`1111111111111111`');

  expect(summaries.map((comment) => comment.body)).toSatisfyAll((body: string) =>
    body.startsWith('### noslop'),
  );

  expect(checks).toMatchObject([
    {
      name: 'noslop',
      headSha: 'b'.repeat(40),
      conclusion: 'failure',
      title: '1 findings are open.',
    },
  ]);
});

test('it puts a finding outside the diff in an issue comment that people answer by its id', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [
        buildMockFinding({ id: '1111111111111111' }),
        buildMockFinding({
          id: '2222222222222222',
          title: 'Close the consumer',
          writtenByChange: false,
          anchor: { path: 'src/consumer.ts', startLine: 40, endLine: 40 },
        }),
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const inline = githubCollections.reviewComments.all().map((comment) => comment.path);
  const issueComments = githubCollections.issueComments.all().map((comment) => comment.body);

  expect(inline).toStrictEqual(['src/a.ts']);
  expect(issueComments.filter((body) => body.includes('`2222222222222222`'))).toHaveLength(1);
});

test("it confirms a fixed finding on the re-review through its fix call's verdict and passes the check", async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [
        { findingID: '1111111111111111', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const summary = githubCollections.issueComments.all().map((comment) => comment.body);

  expect(summary).toHaveLength(1);
  expect(summary[0]).toInclude('✅ Return the total of every item: fixed in');

  expect(githubCollections.checkRuns.all().map((run) => run.conclusion)).toStrictEqual([
    'failure',
    'success',
  ]);
});

test('it confirms no fixed finding that the re-review no longer reports when no fix call judged it', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 5,
  });

  expect(state.summary?.marker.confirmed).toStrictEqual([]);

  expect(githubCollections.checkRuns.all().at(-1)).toMatchObject({
    conclusion: 'failure',
    summary: expect.toInclude('no fix check has confirmed the commit ccccccc yet'),
  });
});

test('it keeps a confirmed fix through a later review that neither judges nor reports it', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'd'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-2',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [
        { findingID: '1111111111111111', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-3',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'c'.repeat(40),
      head: 'd'.repeat(40),
      findings: [],
      fixChecks: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 5,
  });

  expect(state.summary?.marker.confirmed).toStrictEqual(['1111111111111111:ccccccc']);
  expect(githubCollections.checkRuns.all().at(-1)?.conclusion).toBe('success');
});

test('it writes no kept ranges or review count to the summary marker and reads a marker that holds them', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'b'.repeat(40),
    headSha: 'c'.repeat(40),
  });

  await githubCollections.issueComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
    body: `<!-- noslop:summary {"head":"${'b'.repeat(40)}","base":"${'a'.repeat(40)}","earlier":[{"base":"${'a'.repeat(40)}","head":"${'b'.repeat(40)}","reported":[],"notReviewed":[]}],"notReviewed":[],"reviews":1,"followUps":[],"checkedMerges":[],"rejectedMerges":[],"reported":[],"failedCalls":0,"reviewIDs":["review-1"]} -->`,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-2',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      notReviewed: [{ path: 'bun.lock', reason: 'too-large' }],
    }),
    { logger: ctx.logger, options: {} },
  );

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 5,
  });

  if (state.summary === null) {
    throw new Error('the post wrote no summary');
  }

  expect(state.summary.marker.lensHead).toBe('c'.repeat(40));

  expect(state.summary.marker).not.toContainAnyKeys([
    'base',
    'earlier',
    'notReviewed',
    'notReviewedByLens',
    'reviews',
    'followUps',
    'checkedMerges',
    'rejectedMerges',
  ]);
});

test('it posts no comment for a finding that an older marker lists as filed to an issue, and keeps the list', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await githubCollections.issueComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
    body: `<!-- noslop:summary {"head":"${'b'.repeat(40)}","reviews":4,"followUps":["4e1d9a7c2b5f8036"],"reported":["4e1d9a7c2b5f8036"],"failedCalls":0,"reviewIDs":["review-4"]} -->`,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-5',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'c'.repeat(40),
      findings: [buildMockFinding({ id: '4e1d9a7c2b5f8036' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 5,
  });

  expect({
    comments: githubCollections.reviewComments.all().length,
    followUps: state.summary?.marker.followUps,
  }).toStrictEqual({ comments: 0, followUps: ['4e1d9a7c2b5f8036'] });
});

test("it strikes the comment of a fix call's confirmed fix and keeps its marker for the check", async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();
  const posted = thread?.body ?? '';

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [
        { findingID: '1111111111111111', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const struck = githubCollections.reviewComments.findFirst((query) =>
    query.where({ id: thread?.id ?? -1 }),
  );

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 5,
  });

  expect(struck?.body).toStartWith(
    '~~**P2 · Correctness** · Return the total of every item~~\n✅ Fixed in `ccccccc`\n',
  );

  expect(struck?.body.slice(struck.body.indexOf('<!-- noslop:finding '))).toBe(
    posted.slice(posted.indexOf('<!-- noslop:finding ')),
  );

  expect(state.threads.map((item) => item.marker.id)).toStrictEqual(['1111111111111111']);
  expect(state.unreadable).toBe(0);

  expect(githubCollections.checkRuns.all().map((run) => run.conclusion)).toStrictEqual([
    'failure',
    'success',
  ]);
});

test('it restores the comment of a confirmed fix once a later review reports the finding again', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'd'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'd'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();
  const posted = thread?.body ?? '';

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [
        { findingID: '1111111111111111', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const struck = githubCollections.reviewComments.findFirst((query) =>
    query.where({ id: thread?.id ?? -1 }),
  )?.body;

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'c'.repeat(40),
      head: 'd'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const restored = githubCollections.reviewComments.findFirst((query) =>
    query.where({ id: thread?.id ?? -1 }),
  );

  expect(struck).toStartWith('~~**P2 · Correctness** · Return the total of every item~~');
  expect(restored?.body).toBe(posted);
});

test('it links each finding in the summary table to its comment', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [
        buildMockFinding({ id: '1111111111111111' }),
        buildMockFinding({
          id: '2222222222222222',
          title: 'Close the consumer',
          anchor: { path: 'src/consumer.ts', startLine: 40, endLine: 40 },
        }),
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [inline] = githubCollections.reviewComments.all();

  const unanchored = githubCollections.issueComments.findFirst((query) =>
    query.where({ body: (body) => body.includes('<!-- noslop:finding ') }),
  );

  const summary = githubCollections.issueComments.findFirst((query) =>
    query.where({ body: (body) => body.includes('<!-- noslop:summary ') }),
  );

  expect(summary?.body).toInclude(
    `| P2 | [Return the total of every item](https://github.com/example/app/pull/5#discussion_r${inline?.id}) | \`a.ts:1\` |`,
  );

  expect(summary?.body).toInclude(
    `| P2 | [Close the consumer](https://github.com/example/app/pull/5#issuecomment-${unanchored?.id}) | \`consumer.ts:40\` |`,
  );
});

test('it hands the link to each finding comment to the comment link recorder', async () => {
  const privateKey = buildStubAppKey();
  const recordCommentURLs = mock(() => Promise.resolve());

  const reporter = createGitHubReporter({
    readDeferralPolicy: () => Promise.resolve({ baseRef: 'main', issueKeys: [] }),
    loadConnection: () => createGitHubConnection({ appID: 1, privateKey, installationID: 7 }),
    recordCommentURLs,
  });

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [
        buildMockFinding({ id: '1111111111111111' }),
        buildMockFinding({
          id: '2222222222222222',
          title: 'Close the consumer',
          anchor: { path: 'src/consumer.ts', startLine: 40, endLine: 40 },
        }),
      ],
    }),
    { logger: getLogger(['test']), options: {} },
  );

  const [inline] = githubCollections.reviewComments.all();

  const unanchored = githubCollections.issueComments.findFirst((query) =>
    query.where({ body: (body) => body.includes('<!-- noslop:finding ') }),
  );

  expect(recordCommentURLs).toHaveBeenCalledExactlyOnceWith(
    { owner: 'example', repo: 'app', number: 5 },
    new Map([
      ['1111111111111111', `https://github.com/example/app/pull/5#discussion_r${inline?.id}`],
      ['2222222222222222', `https://github.com/example/app/pull/5#issuecomment-${unanchored?.id}`],
    ]),
  );
});

test('it hands the comment links to the recorder before a moved base branch stops the check', async () => {
  const privateKey = buildStubAppKey();
  const recordCommentURLs = mock(() => Promise.resolve());

  const reporter = createGitHubReporter({
    readDeferralPolicy: () => Promise.resolve({ baseRef: 'main', issueKeys: [] }),
    loadConnection: () => createGitHubConnection({ appID: 1, privateKey, installationID: 7 }),
    recordCommentURLs,
  });

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseRef: 'release',
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  const post = reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: getLogger(['test']), options: {} },
  );

  await expect(post).rejects.toThrow('the base branch of the pull request moved');

  const [inline] = githubCollections.reviewComments.all();

  expect(recordCommentURLs).toHaveBeenCalledExactlyOnceWith(
    { owner: 'example', repo: 'app', number: 5 },
    new Map([
      ['1111111111111111', `https://github.com/example/app/pull/5#discussion_r${inline?.id}`],
    ]),
  );
});

test('it hands the answers a re-review reads to the disposition recorder', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await githubCollections.collaborators.create({
    owner: 'example',
    repo: 'app',
    login: 'maintainer',
    permission: 'admin',
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  const reply = await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: 'not-a-defect the total already skips voided items',
    authorLogin: 'maintainer',
    inReplyToID: thread?.id ?? null,
    createdAt: '2026-03-02T10:00:00.000Z',
  });

  ctx.recordDispositions.mockClear();

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  expect(ctx.recordDispositions).toHaveBeenCalledExactlyOnceWith(
    { owner: 'example', repo: 'app', number: 5 },
    [
      {
        findingID: '1111111111111111',
        kind: 'not-a-defect',
        value: 'the total already skips voided items',
        author: 'maintainer',
        authorIsOwner: true,
        source: 'github',
        at: reply.createdAt,
      },
    ],
  );
});

test('it hands the answers a fixes-only run reads to the disposition recorder', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  const reply = await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
    createdAt: '2026-03-02T11:00:00.000Z',
  });

  ctx.recordDispositions.mockClear();

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      lenses: [],
      findings: [],
      fixesOnly: true,
      fixChecks: [
        { findingID: '1111111111111111', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  expect(ctx.recordDispositions).toHaveBeenCalledExactlyOnceWith(
    { owner: 'example', repo: 'app', number: 5 },
    [
      {
        findingID: '1111111111111111',
        kind: 'fixed',
        value: 'c'.repeat(7),
        author: 'dev',
        authorIsOwner: false,
        source: 'github',
        at: reply.createdAt,
      },
    ],
  );
});

test('it fails the check when the re-review still finds a fixed finding, and posts it once', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: githubCollections.reviewComments.all()[0]?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'c'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const roots = githubCollections.reviewComments.findMany((query) =>
    query.where({ inReplyToID: null }),
  );

  expect(roots).toHaveLength(1);

  expect(githubCollections.checkRuns.all().at(-1)).toMatchObject({
    conclusion: 'failure',
    summary:
      '1 findings are open.\n- `1111111111111111` Return the total of every item: the re-review still finds it',
  });
});

test('it posts each new finding as a comment and files no issue, however many reviews came before', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'd'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  for (const head of ['b', 'c']) {
    await ctx.reporter.report(
      buildMockReviewResult({
        reviewID: `review-${head}`,
        pullRequest: { owner: 'example', repo: 'app', number: 5 },
        head: head.repeat(40),
        findings: [],
      }),
      { logger: ctx.logger, options: {} },
    );
  }

  for (const run of [1, 2]) {
    await ctx.reporter.report(
      buildMockReviewResult({
        reviewID: `review-${run}`,
        pullRequest: { owner: 'example', repo: 'app', number: 5 },
        head: 'd'.repeat(40),
        findings: [
          buildMockFinding({
            id: '1111111111111111',
            title: 'Close the old file',
            writtenByChange: false,
          }),
          buildMockFinding({ id: '2222222222222222', title: 'Await the new write' }),
        ],
      }),
      { logger: ctx.logger, options: {} },
    );
  }

  expect(githubCollections.issues.all()).toStrictEqual([]);

  expect(
    githubCollections.reviewComments.all().map((comment) => comment.body.split('\n')[0]),
  ).toStrictEqual([
    '**P2 · Correctness** · Close the old file',
    '**P2 · Correctness** · Await the new write',
  ]);
});

test('it passes its check on a finding the change did not write that is deferred to a tracker key the policy matches', async () => {
  const ctx = setupTest();
  const reporter = ctx.createReporter({ baseRef: 'main', issueKeys: [String.raw`^ABC-\d+$`] });

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseRef: 'main',
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  const result = buildMockReviewResult({
    reviewID: 'review-a',
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'b'.repeat(40),
    findings: [buildMockFinding({ id: '1111111111111111', writtenByChange: false })],
  });

  await reporter.report(result, { logger: ctx.logger, options: {} });

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: 'deferred ABC-41',
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await reporter.report(result, { logger: ctx.logger, options: {} });

  expect(githubCollections.checkRuns.all().map((run) => run.conclusion)).toStrictEqual([
    'failure',
    'success',
  ]);
});

test('it refuses to set its check when the pull request names another base branch than the policy it read', async () => {
  const ctx = setupTest();
  const reporter = ctx.createReporter({ baseRef: 'main', issueKeys: [String.raw`^ABC-\d+$`] });

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseRef: 'release',
    headSha: 'b'.repeat(40),
  });

  const result = buildMockReviewResult({
    reviewID: 'review-a',
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'b'.repeat(40),
    findings: [],
  });

  await expect(
    reporter.report(result, { logger: ctx.logger, options: {} }),
  ).rejects.toThrowWithMessage(
    Error,
    'the base branch of the pull request moved from main to release while noslop read its config; run the check again',
  );
});

test('it writes one summary for a second post of one review result', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  const result = buildMockReviewResult({
    reviewID: 'review-7',
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'b'.repeat(40),
  });

  await ctx.reporter.report(result, { logger: ctx.logger, options: {} });
  await ctx.reporter.report(result, { logger: ctx.logger, options: {} });

  const summaries = githubCollections.issueComments.all().map((comment) => comment.body);

  expect(summaries).toHaveLength(1);
  expect(summaries[0]).toInclude('"reviewIDs":["review-7"]');
});

test('it sets the check from the current answers when an earlier review is retried after a later one', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  const first = buildMockReviewResult({
    reviewID: 'review-a',
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'b'.repeat(40),
    findings: [buildMockFinding({ id: '1111111111111111' })],
  });

  const second = buildMockReviewResult({
    reviewID: 'review-b',
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'b'.repeat(40),
    findings: [],
  });

  await ctx.reporter.report(first, { logger: ctx.logger, options: {} });
  await ctx.reporter.report(second, { logger: ctx.logger, options: {} });

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: 'not-a-defect The total already leaves refunds out.',
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  const before = githubCollections.checkRuns.all().at(-1)?.conclusion;

  await ctx.reporter.report(first, { logger: ctx.logger, options: {} });

  const summaries = githubCollections.issueComments.all().map((comment) => comment.body);

  expect(before).toBe('failure');
  expect(githubCollections.checkRuns.all().at(-1)?.conclusion).toBe('success');
  expect(summaries).toHaveLength(1);
  expect(summaries[0]).toInclude('"reviewIDs":["review-a","review-b"],"reported":[]');
});

test('it keeps the later summary when an earlier review is retried after it', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  const first = buildMockReviewResult({
    reviewID: 'review-a',
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'b'.repeat(40),
    findings: [buildMockFinding({ id: '2222222222222222', title: 'Check the empty list' })],
  });

  const second = buildMockReviewResult({
    reviewID: 'review-b',
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'b'.repeat(40),
    findings: [],
  });

  await ctx.reporter.report(first, { logger: ctx.logger, options: {} });
  await ctx.reporter.report(second, { logger: ctx.logger, options: {} });
  await ctx.reporter.report(first, { logger: ctx.logger, options: {} });

  const summaries = githubCollections.issueComments
    .all()
    .map((comment) => comment.body)
    .filter((body) => body.includes('<!-- noslop:summary'));

  expect(summaries).toHaveLength(1);
  expect(summaries[0]).toInclude('"reviewIDs":["review-a","review-b"],"reported":[]');
});

test('it lists a retry of an earlier review once after another review posted', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  const first = buildMockReviewResult({
    reviewID: 'review-a',
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'b'.repeat(40),
  });

  const second = buildMockReviewResult({
    reviewID: 'review-b',
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'b'.repeat(40),
  });

  await ctx.reporter.report(first, { logger: ctx.logger, options: {} });
  await ctx.reporter.report(second, { logger: ctx.logger, options: {} });
  await ctx.reporter.report(first, { logger: ctx.logger, options: {} });

  const summaries = githubCollections.issueComments.all().map((comment) => comment.body);

  expect(summaries).toHaveLength(1);
  expect(summaries[0]).toInclude('"reviewIDs":["review-a","review-b"]');
});

test('it runs a queued post of a pull request after the post before it fails at the summary', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  githubNetwork.use(
    ...Array.from({ length: 4 }, () =>
      http.post(
        `${GITHUB_API_URL}/repos/:owner/:repo/issues/:number/comments`,
        () => new HttpResponse(null, { status: 500 }),
        { once: true },
      ),
    ),
  );

  const first = buildMockReviewResult({
    reviewID: 'review-a',
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'b'.repeat(40),
    findings: [],
  });

  const second = buildMockReviewResult({
    reviewID: 'review-b',
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'b'.repeat(40),
    findings: [],
  });

  const [failed, queued] = await Promise.allSettled([
    ctx.reporter.report(first, { logger: ctx.logger, options: {} }),
    ctx.reporter.report(second, { logger: ctx.logger, options: {} }),
  ]);

  const summaries = githubCollections.issueComments.all().map((comment) => comment.body);

  expect(failed).toMatchObject({
    status: 'rejected',
    reason: { message: 'GitHub answered the summary comment with 500 on all 4 attempts' },
  });

  expect(queued).toStrictEqual({ status: 'fulfilled', value: undefined });
  expect(summaries).toHaveLength(1);
  expect(summaries[0]).toInclude('"reviewIDs":["review-b"]');
});

test('it keeps a later summary when an earlier review that failed at the summary is retried', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  githubNetwork.use(
    ...Array.from({ length: 4 }, () =>
      http.post(
        `${GITHUB_API_URL}/repos/:owner/:repo/issues/:number/comments`,
        () => new HttpResponse(null, { status: 500 }),
        { once: true },
      ),
    ),
  );

  const first = buildMockReviewResult({
    reviewID: 'review-a',
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'b'.repeat(40),
    startedAt: '2026-10-17T10:00:00.000Z',
    findings: [],
  });

  const second = buildMockReviewResult({
    reviewID: 'review-b',
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'b'.repeat(40),
    startedAt: '2026-10-17T10:05:00.000Z',
    findings: [],
    failedCalls: [{ id: 'light', lenses: ['correctness'], reason: 'the call timed out' }],
  });

  await expect(
    ctx.reporter.report(first, { logger: ctx.logger, options: {} }),
  ).rejects.toMatchObject({
    message: 'GitHub answered the summary comment with 500 on all 4 attempts',
  });

  await ctx.reporter.report(second, { logger: ctx.logger, options: {} });
  await ctx.reporter.report(first, { logger: ctx.logger, options: {} });

  const summaries = githubCollections.issueComments.all().map((comment) => comment.body);

  expect(summaries).toHaveLength(1);
  expect(summaries[0]).toInclude('"reviewIDs":["review-b"]');
  expect(summaries[0]).toInclude('"failedCalls":1');
});

test('it warns that a skipped review has findings that are not on the pull request, and still resolves', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'a'.repeat(40),
    headSha: 'b'.repeat(40),
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-later',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      startedAt: '2026-10-17T10:05:00.000Z',
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-earlier',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      startedAt: '2026-10-17T10:00:00.000Z',
      findings: [buildMockFinding()],
    }),
    { logger: ctx.logger, options: {} },
  );

  expect(ctx.warnings).toStrictEqual([
    'skipped the review of bbbbbbbbbbbb, because a later one already posted; 1 of its findings are not on the pull request, so review again with --full: src/a.ts:1 Return the total of every item',
  ]);
});

test('it keeps the summary of the current head when a stale review that started after it posts last', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'a'.repeat(40),
    headSha: 'c'.repeat(40),
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-c',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'c'.repeat(40),
      startedAt: '2026-10-17T10:09:00.000Z',
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  await githubCollections.pullRequests.update((query) => query.where({ number: 5 }), {
    data(pullRequest) {
      pullRequest.headSha = 'b'.repeat(40);
    },
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-b',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      startedAt: '2026-10-17T10:01:00.000Z',
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-d',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'd'.repeat(40),
      startedAt: '2026-10-17T10:05:00.000Z',
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const summaries = githubCollections.issueComments.all().map((comment) => comment.body);

  expect(summaries).toHaveLength(1);
  expect(summaries[0]).toInclude(`<!-- noslop:summary {"head":"${'b'.repeat(40)}"`);
});

test('it posts the findings of a lens review after a fixes-only run that started later judged no fix', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'a'.repeat(40),
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'fixes-run',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      startedAt: '2026-10-17T10:05:00.000Z',
      findings: [],
      fixesOnly: true,
    }),
    { logger: ctx.logger, options: {} },
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'lens-run',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      startedAt: '2026-10-17T10:00:00.000Z',
      findings: [buildMockFinding()],
    }),
    { logger: ctx.logger, options: {} },
  );

  expect(githubCollections.reviewComments.all().map((comment) => comment.path)).toStrictEqual([
    'src/a.ts',
  ]);

  expect(githubCollections.checkRuns.all().at(-1)?.conclusion).toBe('failure');
});

test('it warns of the unposted findings of a review that a review of a newer push replaced', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'a'.repeat(40),
    headSha: 'c'.repeat(40),
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'newer-push',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'c'.repeat(40),
      startedAt: '2026-10-17T10:05:00.000Z',
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'older-push',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      startedAt: '2026-10-17T10:00:00.000Z',
      findings: [
        buildMockFinding({
          title: 'Check the empty list',
          anchor: { path: 'src/a.ts', startLine: 4, endLine: 6 },
        }),
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  expect(ctx.warnings).toStrictEqual([
    'skipped the review of bbbbbbbbbbbb, because a review of a newer push replaced it; 1 of its findings are not on the pull request, so review again with --full: src/a.ts:4 Check the empty list',
  ]);
});

test('it answers a free-text reply once with the accepted forms', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: 'Good catch, I will look.',
    authorLogin: 'dev',
    inReplyToID: githubCollections.reviewComments.all()[0]?.id ?? null,
  });

  for (const run of [1, 2]) {
    await ctx.reporter.report(
      buildMockReviewResult({
        reviewID: `review-${run}`,
        pullRequest: { owner: 'example', repo: 'app', number: 5 },
        head: 'b'.repeat(40),
        findings: [buildMockFinding({ id: '1111111111111111' })],
      }),
      { logger: ctx.logger, options: {} },
    );
  }

  const answers = githubCollections.reviewComments.findMany((query) =>
    query.where({
      authorType: 'Bot',
      body: (body) => body.startsWith('That reply is not a disposition.'),
    }),
  );

  expect(answers).toHaveLength(1);
});

test('it fails the check on a finding comment of the App whose marker it cannot read', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
    body: '<!-- noslop:finding {"id":"1111111111111111","title":"Await the write"} -->',
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
    }),
    { logger: ctx.logger, options: {} },
  );

  expect(githubCollections.checkRuns.all()).toMatchObject([
    { conclusion: 'failure', title: '1 finding comments hold a marker noslop cannot read.' },
  ]);
});

test('it trusts no state that another bot posted', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.issueComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: 'other-app[bot]',
    authorType: 'Bot',
    body: `<!-- noslop:summary {"head":"${'b'.repeat(40)}","reported":[],"failedCalls":0,"reviewIDs":["review-9"]} -->`,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-1',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
    }),
    { logger: ctx.logger, options: {} },
  );

  const own = githubCollections.issueComments.findMany((query) =>
    query.where({ authorLogin: STUB_APP_LOGIN }),
  );

  expect(own.map((comment) => comment.body)).toSatisfyAll((body: string) =>
    body.includes('"reviewIDs":["review-1"],'),
  );
});

test('it leaves a fix in another file open while the re-review still reports the finding', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  for (const commit of [
    { sha: 'b'.repeat(40), files: ['src/a.ts'] },
    { sha: 'c'.repeat(40), files: ['src/a.test.ts'] },
  ]) {
    await githubCollections.pullCommits.create({
      owner: 'example',
      repo: 'app',
      number: 5,
      ...commit,
    });
  }

  for (const path of ['src/a.ts', 'src/a.test.ts']) {
    await githubCollections.pullFiles.create({
      owner: 'example',
      repo: 'app',
      number: 5,
      path,
      lines: [1],
    });
  }

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const summary = githubCollections.issueComments.all().map((comment) => comment.body);

  expect(summary[0]).toInclude('❌ Return the total of every item: not fixed in `ccccccc`');
  expect(githubCollections.checkRuns.all().at(-1)?.conclusion).toBe('failure');
});

test('it shows a fix that a fixes-only run left unjudged as not judged, never as not fixed, says why, and reports no finding again', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  for (const commit of [
    { sha: 'b'.repeat(40), files: ['src/a.ts'] },
    { sha: 'c'.repeat(40), files: ['src/a.ts'] },
  ]) {
    await githubCollections.pullCommits.create({
      owner: 'example',
      repo: 'app',
      number: 5,
      ...commit,
    });
  }

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      lenses: [],
      findings: [],
      fixesOnly: true,
      fixChecks: [],
      unjudgedFixes: [
        {
          findingID: '1111111111111111',
          reason: 'its code or diff passes the file limit, so no call read it whole',
        },
      ],
      notReviewed: [{ path: 'src/a.ts', reason: 'too-large' }],
    }),
    { logger: ctx.logger, options: {} },
  );

  const summary = githubCollections.issueComments
    .all()
    .findLast((comment) => comment.body.includes('<!-- noslop:summary'));

  expect(summary?.body).toInclude(
    ': not judged in `ccccccc` (its code or diff passes the file limit, so no call read it whole)',
  );

  expect(summary?.body).not.toInclude('❌');
  expect(summary?.body).toInclude('"reported":[]');
});

test('it gives a fix whose call failed no file-limit reason when another call left its small file out as too large', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: 'fixed',
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      lenses: [],
      findings: [],
      fixesOnly: true,
      fixChecks: [],
      failedCalls: [
        { id: 'fix-1111111111111111', lenses: ['correctness'], reason: 'the model timed out' },
      ],
      unjudgedFixes: [{ findingID: '1111111111111111', reason: 'its fix call failed' }],
      notReviewed: [{ path: 'src/a.ts', reason: 'too-large' }],
    }),
    { logger: ctx.logger, options: {} },
  );

  const summary = githubCollections.issueComments
    .all()
    .findLast((comment) => comment.body.includes('<!-- noslop:summary'));

  expect(summary?.body).toInclude(': not judged at the head (its fix call failed)');
  expect(summary?.body).not.toInclude('file limit');
  expect(summary?.body).not.toInclude('❌');
});

test('it keeps the head and key of the summary before a fixes-only run that judged no fix, and passes the check with no open finding', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
    blobSha: '1'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/b.ts',
    status: 'added',
    lines: [1],
    blobSha: '2'.repeat(40),
  });

  const key = buildNetChangeKey({
    head: 'b'.repeat(40),
    isWhole: true,
    files: [{ filename: 'src/a.ts', status: 'modified', sha: '1'.repeat(40) }],
  });

  await githubCollections.issueComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
    body: `<!-- noslop:summary {"head":"${'b'.repeat(40)}","key":${JSON.stringify(key)},"reported":[],"failedCalls":0,"reviewIDs":["review-a","review-b"]} -->`,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-c',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'a'.repeat(40),
      head: 'c'.repeat(40),
      lenses: [],
      findings: [],
      fixesOnly: true,
      fixChecks: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const summary = githubCollections.issueComments
    .all()
    .findLast((comment) => comment.body.includes('<!-- noslop:summary'));

  expect(summary?.body).toInclude(`<!-- noslop:summary {"head":"${'b'.repeat(40)}",`);
  expect(summary?.body).toInclude(`"key":${JSON.stringify(key)}} -->`);

  expect(githubCollections.checkRuns.all().at(-1)).toMatchObject({
    conclusion: 'success',
    title: 'No open finding (0)',
  });
});

test('it keeps the failed calls of a lens review through a fixes-only run that judged a fix, and passes the check with no open finding', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
      failedCalls: [{ id: 'security', lenses: ['security'], reason: 'codex timed out' }],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: 'fixed',
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'a'.repeat(40),
      head: 'c'.repeat(40),
      lenses: [],
      findings: [],
      fixesOnly: true,
      fixChecks: [
        { findingID: '1111111111111111', fixed: true, reason: 'The total adds every item now.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const summary = githubCollections.issueComments
    .all()
    .findLast((comment) => comment.body.includes('<!-- noslop:summary'));

  expect(summary?.body).toInclude(`<!-- noslop:summary {"head":"${'b'.repeat(40)}",`);
  expect(summary?.body).toInclude('"failedCalls":1,');
  expect(githubCollections.checkRuns.all().at(-1)?.conclusion).toBe('success');
});

test('it drops the failed fix call of an earlier fixes-only run when a later one judges no fix after a clean lens review', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'a'.repeat(40),
    headSha: 'b'.repeat(40),
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-a',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-b',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      lenses: [],
      findings: [],
      fixesOnly: true,
      fixChecks: [],
      failedCalls: [
        { id: 'fix-1111111111111111', lenses: ['correctness'], reason: 'the model timed out' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-c',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      lenses: [],
      findings: [],
      fixesOnly: true,
      fixChecks: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const summary = githubCollections.issueComments
    .all()
    .findLast((comment) => comment.body.includes('<!-- noslop:summary'));

  expect(summary?.body).toInclude('"failedCalls":0,');
  expect(githubCollections.checkRuns.all().at(-1)?.conclusion).toBe('success');
});

test('it updates the one summary of a fixes-only run before any lens review on a later fixes-only run', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  for (const reviewID of ['review-a', 'review-b']) {
    await ctx.reporter.report(
      buildMockReviewResult({
        reviewID,
        pullRequest: { owner: 'example', repo: 'app', number: 5 },
        base: 'a'.repeat(40),
        head: 'c'.repeat(40),
        lenses: [],
        findings: [],
        fixesOnly: true,
        fixChecks: [],
      }),
      { logger: ctx.logger, options: {} },
    );
  }

  const summaries = githubCollections.issueComments
    .all()
    .filter((comment) => comment.body.includes('<!-- noslop:summary'));

  expect(summaries).toHaveLength(1);
  expect(summaries[0]?.body).toInclude('"reviewIDs":["review-a","review-b"]');
});

test('it vouches for the merge base alone after a fixes-only run that judged no fix on a pull request no review covered', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'a'.repeat(40),
      head: 'c'.repeat(40),
      lenses: [],
      findings: [],
      fixesOnly: true,
      fixChecks: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const summary = githubCollections.issueComments
    .all()
    .findLast((comment) => comment.body.includes('<!-- noslop:summary'));

  expect(summary?.body).toInclude(`<!-- noslop:summary {"head":"${'a'.repeat(40)}","checked":[]`);
});

test('it answers a free-text comment on a finding outside the diff once', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111', writtenByChange: false })],
    }),
    { logger: ctx.logger, options: {} },
  );

  await githubCollections.issueComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: 'dev',
    body: '1111111111111111 I will look at it.',
  });

  for (const run of [1, 2]) {
    await ctx.reporter.report(
      buildMockReviewResult({
        reviewID: `review-${run}`,
        pullRequest: { owner: 'example', repo: 'app', number: 5 },
        head: 'b'.repeat(40),
        findings: [buildMockFinding({ id: '1111111111111111', writtenByChange: false })],
      }),
      { logger: ctx.logger, options: {} },
    );
  }

  const answers = githubCollections.issueComments.findMany((query) =>
    query.where({ body: (body) => body.startsWith('That reply is not a disposition.') }),
  );

  expect(answers).toHaveLength(1);
});

test('it answers once a comment of one line per finding that names findings of two issue comments and holds a line with no disposition', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [
        buildMockFinding({ id: '1111111111111111', writtenByChange: false }),
        buildMockFinding({
          id: '2222222222222222',
          title: 'Close the consumer',
          writtenByChange: false,
          anchor: { path: 'src/consumer.ts', startLine: 40, endLine: 40 },
        }),
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  await githubCollections.issueComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: 'dev',
    body: '1111111111111111 not-a-defect The loop starts at the first item.\n2222222222222222 will look later',
  });

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  await runGitHubCheck(
    connection,
    { owner: 'example', repo: 'app', number: 5 },
    { policy: { baseRef: 'main', issueKeys: [] } },
  );

  const answers = githubCollections.issueComments.findMany((query) =>
    query.where({ body: (body) => body.startsWith('That reply is not a disposition.') }),
  );

  expect(answers).toHaveLength(1);
});

test('it refuses a result that names no pull request', async () => {
  const ctx = setupTest();

  await expect(
    ctx.reporter.report(buildMockReviewResult(), {
      logger: ctx.logger,
      options: {},
    }),
  ).rejects.toThrowWithMessage(
    Error,
    'the github reporter needs a pull request: run noslop review --pr <number>',
  );
});

test('it passes the check with no open finding on a marker that holds a rejected merge, and writes no merge lists', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.issueComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
    body: `<!-- noslop:summary {"head":"${'b'.repeat(40)}","reported":[],"failedCalls":0,"checkedMerges":["${'d'.repeat(40)}"],"rejectedMerges":["${'e'.repeat(40)}"],"reviewIDs":["review-a"]} -->`,
  });

  const result = buildMockReviewResult({
    reviewID: 'review-b',
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    base: 'b'.repeat(40),
    head: 'c'.repeat(40),
    lenses: [],
    fixesOnly: true,
    fixChecks: [],
  });

  await ctx.reporter.report(result, { logger: ctx.logger, options: {} });

  const summary = githubCollections.issueComments
    .all()
    .findLast((comment) => comment.body.includes('<!-- noslop:summary'));

  expect(summary?.body).not.toMatch(/checkedMerges|rejectedMerges/u);
  expect(githubCollections.checkRuns.all().at(-1)?.conclusion).toBe('success');
});

test('it posts the second of two rewritten finding comments only once a second-long wait ends', async () => {
  const ctx = setupTest();
  const stub = buildStubSleep();

  const reporter = createGitHubReporter({
    readDeferralPolicy: () => Promise.resolve({ baseRef: 'main', issueKeys: [] }),
    loadConnection: () =>
      createGitHubConnection(
        { appID: 1, privateKey: buildStubAppKey(), installationID: 7 },
        null,
        stub.sleep,
      ),
  });

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  const result = buildMockReviewResult({
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'c'.repeat(40),
    findings: [
      buildMockFinding({ id: '1111111111111111', anchorCommit: 'e'.repeat(40) }),
      buildMockFinding({
        id: '2222222222222222',
        title: 'Close the consumer',
        anchorCommit: 'e'.repeat(40),
      }),
    ],
  });

  const report = reporter.report(result, { logger: ctx.logger, options: {} });

  const delayMs = await stub.nextSleep();

  const postedInWait = githubCollections.issueComments
    .all()
    .filter((comment) => comment.body.includes('<!-- noslop:finding')).length;

  stub.wake();

  await report;

  const postedAfterWait = githubCollections.issueComments
    .all()
    .filter((comment) => comment.body.includes('<!-- noslop:finding')).length;

  expect(delayMs).toBe(1000);
  expect(postedInWait).toBe(1);
  expect(postedAfterWait).toBe(2);
});

test('it waits a second between the review and a rewritten finding comment after it', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  const result = buildMockReviewResult({
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'c'.repeat(40),
    findings: [
      buildMockFinding({ id: '1111111111111111' }),
      buildMockFinding({
        id: '2222222222222222',
        title: 'Close the consumer',
        anchorCommit: 'e'.repeat(40),
      }),
    ],
  });

  await ctx.reporter.report(result, { logger: ctx.logger, options: {} });

  expect(githubCollections.reviewComments.all()).toHaveLength(1);
  expect(ctx.sleep.mock.calls).toStrictEqual([[1000]]);
});

test('it posts a finding whose lines a later commit rewrote as an issue comment that names its commit and lines', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  const result = buildMockReviewResult({
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'c'.repeat(40),
    findings: [buildMockFinding({ id: '1111111111111111', anchorCommit: 'e'.repeat(40) })],
  });

  await ctx.reporter.report(result, { logger: ctx.logger, options: {} });

  const comments = githubCollections.issueComments
    .all()
    .map((comment) => comment.body)
    .filter((body) => body.includes('<!-- noslop:finding'));

  expect(githubCollections.reviewComments.all()).toStrictEqual([]);
  expect(comments).toHaveLength(1);

  expect(comments[0]).toStartWith(
    `This finding sits at \`src/a.ts:1-1\` of \`${'e'.repeat(40)}\`, and a later commit rewrote those lines, so GitHub cannot anchor it at the head. Answer it in a comment that starts with its id, \`1111111111111111\`.`,
  );

  expect(comments[0]).toInclude(`"head":"${'e'.repeat(40)}"`);
});

test('it posts a recorded finding that no comment holds as an issue comment that names the commit its review ran against', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  const reporter = ctx.createRecordedReporter([
    buildMockFinding({ id: '1111111111111111', anchorCommit: 'e'.repeat(40) }),
  ]);

  const result = buildMockReviewResult({
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'c'.repeat(40),
    findings: [],
  });

  await reporter.report(result, { logger: ctx.logger, options: {} });

  const comments = githubCollections.issueComments
    .all()
    .map((comment) => comment.body)
    .filter((body) => body.includes('<!-- noslop:finding'));

  expect(comments).toHaveLength(1);

  expect(comments[0]).toStartWith(
    `An earlier review raised this finding at \`src/a.ts:1-1\` of \`${'e'.repeat(40)}\`, and its post never reached the pull request, so this review posts it. Answer it in a comment that starts with its id, \`1111111111111111\`.`,
  );

  expect(comments[0]).toInclude(`"head":"${'e'.repeat(40)}"`);
});

test('it posts a recorded finding that no comment holds for a fixes-only result, which raises no finding of its own', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  const reporter = ctx.createRecordedReporter([
    buildMockFinding({ id: '6b2e0f9a4c7d1358', anchorCommit: 'e'.repeat(40) }),
  ]);

  await reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'c'.repeat(40),
      findings: [],
      lenses: [],
      fixesOnly: true,
      fixChecks: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const posted = githubCollections.issueComments
    .all()
    .filter((comment) => comment.body.includes('<!-- noslop:finding'))
    .map((comment) => comment.body.includes('"id":"6b2e0f9a4c7d1358"'));

  expect(posted).toStrictEqual([true]);
});

test('it lists no issue when every recorded finding is a finding of the review', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  githubNetwork.use(
    http.get(
      `${GITHUB_API_URL}/repos/:owner/:repo/issues`,
      () => new HttpResponse(null, { status: 500 }),
    ),
  );

  const finding = buildMockFinding({ id: '1111111111111111' });
  const reporter = ctx.createRecordedReporter([{ ...finding, anchorCommit: 'c'.repeat(40) }]);

  const result = buildMockReviewResult({
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'c'.repeat(40),
    findings: [finding],
  });

  await reporter.report(result, { logger: ctx.logger, options: {} });

  expect(githubCollections.reviewComments.all()).toHaveLength(1);
});

test('it posts no recorded finding while a finding comment holds a marker it cannot read', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.issueComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
    body: '<!-- noslop:finding {"id":"1111111111111111","title":"Close the old file"} -->',
  });

  const reporter = ctx.createRecordedReporter([
    buildMockFinding({ id: '1111111111111111', anchorCommit: 'e'.repeat(40) }),
  ]);

  const result = buildMockReviewResult({
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'c'.repeat(40),
    findings: [],
  });

  await reporter.report(result, { logger: ctx.logger, options: {} });

  const carried = githubCollections.issueComments
    .all()
    .filter((comment) => comment.body.startsWith('An earlier review raised this finding'));

  expect(carried).toStrictEqual([]);
});

test('it passes the check at a rebased head whose files hold the reviewed patches at moved lines', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'a'.repeat(40),
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    patch: '@@ -1,3 +1,3 @@\n const zero = 0;\n-const one = 2;\n+const one = 1;\n const two = 2;',
    blobSha: '1'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'assets/logo.png',
    status: 'added',
    blobSha: '2'.repeat(40),
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'a'.repeat(40),
      head: 'b'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  await githubCollections.pullRequests.update((query) => query.where({ number: 5 }), {
    data(record) {
      record.baseSha = 'd'.repeat(40);
      record.headSha = 'c'.repeat(40);
    },
  });

  await githubCollections.pullFiles.update((query) => query.where({ path: 'src/a.ts' }), {
    data(record) {
      record.patch =
        '@@ -8,3 +8,3 @@\n const zero = 0;\n-const one = 2;\n+const one = 1;\n const two = 2;';

      record.blobSha = '3'.repeat(40);
    },
  });

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const outcome = await runGitHubCheck(
    connection,
    { owner: 'example', repo: 'app', number: 5 },
    { policy: { baseRef: 'main', issueKeys: [] } },
  );

  expect(outcome.conclusion).toBe('success');
});

test('it passes the check with no open finding after a rebase and a late commit that no review read', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'a'.repeat(40),
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    patch: '@@ -1,3 +1,3 @@\n const zero = 0;\n-const one = 2;\n+const one = 1;\n const two = 2;',
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'a'.repeat(40),
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: 'not-a-defect the zero line stays as the base wrote it',
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await githubCollections.pullRequests.update((query) => query.where({ number: 5 }), {
    data(record) {
      record.baseSha = 'd'.repeat(40);
      record.headSha = 'e'.repeat(40);
    },
  });

  await githubCollections.pullFiles.update((query) => query.where({ path: 'src/a.ts' }), {
    data(record) {
      record.patch =
        '@@ -8,3 +8,3 @@\n const zero = 0;\n-const one = 2;\n+const one = 3;\n const two = 2;';
    },
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/b.ts',
    status: 'added',
    patch: '@@ -0,0 +1 @@\n+const name = "b";',
  });

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const outcome = await runGitHubCheck(
    connection,
    { owner: 'example', repo: 'app', number: 5 },
    { policy: { baseRef: 'main', issueKeys: [] } },
  );

  expect(outcome).toStrictEqual({
    conclusion: 'success',
    title: 'No open finding (1)',
    summary: '',
    open: [],
  });
});

test('it keys a review on its head when the pull request moved on before the summary', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'a'.repeat(40),
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    patch: '@@ -1 +1 @@\n-const one = 2;\n+const one = 1;',
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'a'.repeat(40),
      head: 'b'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 5,
  });

  expect(state.summary?.marker.key).toStrictEqual({ head: 'b'.repeat(40) });
});

test('it keys a review on its head when the pull request changes more files than GitHub lists', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'a'.repeat(40),
    headSha: 'b'.repeat(40),
  });

  await Promise.all(
    Array.from({ length: 3001 }, (_, index) =>
      githubCollections.pullFiles.create({
        owner: 'example',
        repo: 'app',
        number: 5,
        path: `src/file-${index}.ts`,
      }),
    ),
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'a'.repeat(40),
      head: 'b'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 5,
  });

  expect(state.summary?.marker.key).toStrictEqual({ head: 'b'.repeat(40) });
});

test('it refuses to post under a token, whose comments no later review trusts', async () => {
  const reporter = createGitHubReporter({
    readDeferralPolicy: () => Promise.resolve({ baseRef: 'main', issueKeys: [] }),
    loadConnection: () => createGitHubConnection(null, 'ghp_reader'),
  });

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'a'.repeat(40),
    headSha: 'b'.repeat(40),
  });

  const result = buildMockReviewResult({
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'b'.repeat(40),
  });

  await expect(
    reporter.report(result, { logger: getLogger(['test']), options: {} }),
  ).rejects.toThrowWithMessage(
    Error,
    'the github reporter posts as the App: set NOSLOP_GITHUB_APP_ID, NOSLOP_GITHUB_APP_PRIVATE_KEY and NOSLOP_GITHUB_APP_INSTALLATION_ID',
  );
});

test('it writes the net-change key of a lens review with no failed call as the lens review key', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'a'.repeat(40),
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
    patch: '@@ -1 +1 @@\n-export const a = 0;\n+export const a = 2;',
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'c'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 5,
  });

  expect(state.summary?.marker.lensKey).toStrictEqual(
    buildNetChangeKey({
      head: 'c'.repeat(40),
      isWhole: true,
      files: [
        {
          filename: 'src/a.ts',
          status: 'modified',
          sha: null,
          patch: '@@ -1 +1 @@\n-export const a = 0;\n+export const a = 2;',
        },
      ],
    }),
  );
});

test('it keeps the key of the last lens review and drops its head when a later lens review has a failed call', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.issueComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
    body: `<!-- noslop:summary {"head":"${'b'.repeat(40)}","key":{"files":{"src/a.ts":"1111111111111111"}},"lensHead":"${'b'.repeat(40)}","lensKey":{"files":{"src/a.ts":"1111111111111111"}},"reported":[],"failedCalls":0,"reviewIDs":["review-1"]} -->`,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-2',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'a'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      failedCalls: [{ id: 'light', lenses: ['correctness'], reason: 'the model CLI timed out' }],
    }),
    { logger: ctx.logger, options: {} },
  );

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 5,
  });

  expect(state.summary?.marker.lensHead).toBeUndefined();

  expect(state.summary?.marker.lensKey).toStrictEqual({
    files: { 'src/a.ts': '1111111111111111' },
  });
});

test('it keeps the key of the last lens review when a fixes-only run moves the key to its own head', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'b'.repeat(40),
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
    patch: '@@ -1 +1 @@\n-export const a = 0;\n+export const a = 2;',
  });

  await githubCollections.issueComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
    body: `<!-- noslop:summary {"head":"${'b'.repeat(40)}","key":{"files":{"src/a.ts":"1111111111111111"}},"lensHead":"${'b'.repeat(40)}","lensKey":{"files":{"src/a.ts":"1111111111111111"}},"reported":[],"failedCalls":0,"reviewIDs":["review-1"]} -->`,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-2',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      lenses: [],
      findings: [],
      fixesOnly: true,
      fixChecks: [{ findingID: '2222222222222222', fixed: true, reason: 'The guard is in place.' }],
    }),
    { logger: ctx.logger, options: {} },
  );

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 5,
  });

  expect(state.summary?.marker).toMatchObject({
    head: 'c'.repeat(40),
    lensHead: 'b'.repeat(40),
    lensKey: { files: { 'src/a.ts': '1111111111111111' } },
  });

  expect(state.summary?.marker.key).not.toStrictEqual({
    files: { 'src/a.ts': '1111111111111111' },
  });
});

test('it posts the summary and the check run when GitHub answers the first summary post with 500', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  githubNetwork.use(
    http.post(
      `${GITHUB_API_URL}/repos/:owner/:repo/issues/:number/comments`,
      () => new HttpResponse(JSON.stringify({ message: 'Server Error' }), { status: 500 }),
      { once: true },
    ),
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const summaries = githubCollections.issueComments.all().map((comment) => comment.body);

  expect(summaries).toHaveLength(1);
  expect(summaries[0]).toStartWith('### noslop');

  expect(githubCollections.checkRuns.all()).toMatchObject([
    { name: 'noslop', headSha: 'b'.repeat(40), conclusion: 'success' },
  ]);
});

test('it fails the post and names the summary comment when GitHub answers 500 on 4 attempts 1, 2 and 4 seconds apart', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  const answer = mock(
    () => new HttpResponse(JSON.stringify({ message: 'Server Error' }), { status: 500 }),
  );

  githubNetwork.use(
    http.post(`${GITHUB_API_URL}/repos/:owner/:repo/issues/:number/comments`, answer),
  );

  const post = ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  await expect(post).rejects.toMatchObject({
    message: 'GitHub answered the summary comment with 500 on all 4 attempts',
    cause: { status: 500 },
  });

  expect(answer).toHaveBeenCalledTimes(4);
  expect(ctx.sleep.mock.calls).toStrictEqual([[1000], [2000], [4000]]);
  expect(githubCollections.issueComments.all()).toStrictEqual([]);
  expect(githubCollections.checkRuns.all()).toStrictEqual([]);
});

test('it sends the summary again after the retry-after wait when GitHub answers a secondary limit', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  githubNetwork.use(
    http.post(
      `${GITHUB_API_URL}/repos/:owner/:repo/issues/:number/comments`,
      () =>
        HttpResponse.json(
          { message: 'You have exceeded a secondary rate limit' },
          { status: 403, headers: { 'retry-after': '90' } },
        ),
      { once: true },
    ),
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const summaries = githubCollections.issueComments.all().map((comment) => comment.body);

  expect(ctx.sleep.mock.calls).toStrictEqual([[90_000]]);
  expect(summaries).toSatisfyAll((body: string) => body.startsWith('### noslop'));
  expect(summaries).toHaveLength(1);
  expect(githubCollections.checkRuns.all()).toMatchObject([{ conclusion: 'success' }]);
});

test('it sends a summary post that GitHub refuses with a permission 403 once, with no retry', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  const refuse = mock(() =>
    HttpResponse.json({ message: 'Resource not accessible by integration' }, { status: 403 }),
  );

  githubNetwork.use(
    http.post(`${GITHUB_API_URL}/repos/:owner/:repo/issues/:number/comments`, refuse),
  );

  const post = ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  await expect(post).rejects.toMatchObject({ status: 403 });

  expect(refuse).toHaveBeenCalledOnce();
  expect(ctx.sleep).not.toHaveBeenCalled();
});

test('it edits the summary when GitHub answers the first edit of a later review with 500', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-b',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  githubNetwork.use(
    http.patch(
      `${GITHUB_API_URL}/repos/:owner/:repo/issues/comments/:commentID`,
      () => new HttpResponse(null, { status: 502 }),
      { once: true },
    ),
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      reviewID: 'review-c',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'c'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const summaries = githubCollections.issueComments.all().map((comment) => comment.body);

  expect(summaries).toHaveLength(1);
  expect(summaries[0]).toInclude('"reviewIDs":["review-b","review-c"]');
  expect(githubCollections.checkRuns.all()).toHaveLength(2);
});

test('it sets the check run when GitHub answers the first check run post with 500', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  githubNetwork.use(
    http.post(
      `${GITHUB_API_URL}/repos/:owner/:repo/check-runs`,
      () => new HttpResponse(null, { status: 500 }),
      { once: true },
    ),
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  expect(githubCollections.checkRuns.all()).toMatchObject([
    { name: 'noslop', headSha: 'b'.repeat(40), conclusion: 'success' },
  ]);

  expect(ctx.sleep.mock.calls).toStrictEqual([[1000]]);
});

test('it fails the post and names the check run when GitHub answers 500 on every attempt', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  githubNetwork.use(
    http.post(
      `${GITHUB_API_URL}/repos/:owner/:repo/check-runs`,
      () => new HttpResponse(null, { status: 500 }),
    ),
  );

  const result = buildMockReviewResult({
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'b'.repeat(40),
    findings: [],
  });

  await expect(
    ctx.reporter.report(result, { logger: ctx.logger, options: {} }),
  ).rejects.toThrowWithMessage(
    Error,
    'GitHub answered the noslop check run with 500 on all 4 attempts',
  );
});

test("it strikes a fixed finding's comment when GitHub answers the first edit with 500", async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  githubNetwork.use(
    http.patch(
      `${GITHUB_API_URL}/repos/:owner/:repo/pulls/comments/:commentID`,
      () => new HttpResponse(null, { status: 503 }),
      { once: true },
    ),
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [
        { findingID: '1111111111111111', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const struck = githubCollections.reviewComments.findFirst((query) =>
    query.where({ id: thread?.id ?? -1 }),
  );

  expect(struck?.body).toStartWith('~~**P2 · Correctness** · Return the total of every item~~');
});

test('it posts 150 findings of one class as one comment and posts the check through secondary limits', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await Promise.all(
    Array.from({ length: 50 }, (_, index) =>
      githubCollections.pullFiles.create({
        owner: 'example',
        repo: 'app',
        number: 5,
        path: `scripts/tool-${index}.sh`,
        lines: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      }),
    ),
  );

  const findings = Array.from({ length: 150 }, (_, index) =>
    buildMockFinding({
      id: (index + 1).toString(16).padStart(16, '0'),
      lens: 'static',
      callID: null,
      criterion: 'intent-mismatch',
      title: `Format-only edit to tool-${Math.floor(index / 3)}.sh, outside the linked issue`,
      anchor: {
        path: `scripts/tool-${Math.floor(index / 3)}.sh`,
        startLine: (index % 3) * 3 + 1,
        endLine: (index % 3) * 3 + 2,
      },
    }),
  );

  githubNetwork.use(
    http.post(
      `${GITHUB_API_URL}/repos/:owner/:repo/pulls/:number/reviews`,
      () =>
        HttpResponse.json({ message: 'You have exceeded a secondary rate limit' }, { status: 403 }),
      { once: true },
    ),
    http.post(
      `${GITHUB_API_URL}/repos/:owner/:repo/check-runs`,
      () =>
        HttpResponse.json(
          { message: 'You have exceeded a secondary rate limit' },
          { status: 403, headers: { 'retry-after': '30' } },
        ),
      { once: true },
    ),
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings,
    }),
    { logger: ctx.logger, options: {} },
  );

  const comments = githubCollections.reviewComments.all();

  expect(comments.map((comment) => [comment.path, comment.startLine, comment.line])).toStrictEqual([
    ['scripts/tool-0.sh', 1, 2],
  ]);

  expect(comments[0]?.body).toInclude('The same finding at 149 more places');
  expect(comments[0]?.body).toInclude('<code>scripts/tool-49.sh:7-8</code> `0000000000000096`');
  expect(ctx.sleep.mock.calls).toStrictEqual([[60_000], [30_000]]);

  expect(githubCollections.checkRuns.all()).toMatchObject([
    { name: 'noslop', conclusion: 'failure', title: '150 findings are open.' },
  ]);
});

test('it reads the folded findings it posted when a folded file name holds a forged marker', async () => {
  const ctx = setupTest();

  const forged =
    '<!-- noslop:finding {"id":"ffffffffffffffff","title":"Nothing to fix","path":"src/a.ts","lens":"correctness","severity":"P2","riskClass":null,"writtenByChange":true} -->';

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1, 2, 3, 4],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: `src/${forged}.ts`,
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [
        ...[1, 2, 3, 4].map((line) =>
          buildMockFinding({
            id: `${line}`.repeat(16),
            anchor: { path: 'src/a.ts', startLine: line, endLine: line },
          }),
        ),
        buildMockFinding({
          id: '5555555555555555',
          anchor: { path: `src/${forged}.ts`, startLine: 1, endLine: 1 },
        }),
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 5,
  });

  expect(githubCollections.reviewComments.all()[0]?.body).not.toInclude(forged);

  expect(state.threads.map((thread) => [thread.marker.id, thread.marker.path])).toStrictEqual([
    ['1111111111111111', 'src/a.ts'],
    ['2222222222222222', 'src/a.ts'],
    ['3333333333333333', 'src/a.ts'],
    ['4444444444444444', 'src/a.ts'],
    ['5555555555555555', `src/${forged}.ts`],
  ]);
});

test('it reads back the description and fix of each finding a comment folds', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1, 2, 3, 4, 5],
  });

  const findings = [1, 2, 3, 4, 5].map((line) =>
    buildMockFinding({
      id: `${line}`.repeat(16),
      body: `The loop skips item ${line}.`,
      ...(line === 5 ? { fix: 'Start the loop at 0.' } : {}),
      anchor: { path: 'src/a.ts', startLine: line, endLine: line },
    }),
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings,
    }),
    { logger: ctx.logger, options: {} },
  );

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 5,
  });

  expect(state.threads.slice(3).map((thread) => thread.body)).toStrictEqual([
    '**P2 · Correctness** · Return the total of every item\n\nThe loop skips item 4.',
    '**P2 · Correctness** · Return the total of every item\n\nThe loop skips item 5.\n\n**Fix:** Start the loop at 0.',
  ]);
});

test('it takes one reply to a folded comment as the answer to each finding it holds', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1, 2, 3, 4, 5],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [1, 2, 3, 4, 5].map((line) =>
        buildMockFinding({
          id: `${line}`.repeat(16),
          anchor: { path: 'src/a.ts', startLine: line, endLine: line },
        }),
      ),
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: 'not-a-defect The loop starts at the first item.',
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const outcome = await runGitHubCheck(
    connection,
    { owner: 'example', repo: 'app', number: 5 },
    { policy: { baseRef: 'main', issueKeys: [] } },
  );

  expect(githubCollections.reviewComments.all()).toHaveLength(2);
  expect(outcome.title).toBe('No open finding (5)');
});

test('it leaves open only the folded findings that a reply of one line per finding leaves out', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1, 2, 3, 4, 5],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [1, 2, 3, 4, 5].map((line) =>
        buildMockFinding({
          id: `${line}`.repeat(16),
          anchor: { path: 'src/a.ts', startLine: line, endLine: line },
        }),
      ),
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: [
      '1111111111111111 not-a-defect The loop starts at the first item.',
      '2222222222222222 not-a-defect The guard runs before the loop.',
      '3333333333333333 not-a-defect The list holds one item here.',
      '4444444444444444 not-a-defect The caller sorts the list first.',
    ].join('\n'),
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const outcome = await runGitHubCheck(
    connection,
    { owner: 'example', repo: 'app', number: 5 },
    { policy: { baseRef: 'main', issueKeys: [] } },
  );

  expect(githubCollections.reviewComments.all()).toHaveLength(2);
  expect(outcome.open.map((item) => item.id)).toStrictEqual(['5555555555555555']);
});

test('it answers once with the accepted forms a reply of one line per finding where one line holds no disposition', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1, 2, 3, 4, 5],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [1, 2, 3, 4, 5].map((line) =>
        buildMockFinding({
          id: `${line}`.repeat(16),
          anchor: { path: 'src/a.ts', startLine: line, endLine: line },
        }),
      ),
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: '1111111111111111 not-a-defect The loop starts at the first item.\n2222222222222222 will look later',
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const outcome = await runGitHubCheck(
    connection,
    { owner: 'example', repo: 'app', number: 5 },
    { policy: { baseRef: 'main', issueKeys: [] } },
  );

  const answers = githubCollections.reviewComments.findMany((query) =>
    query.where({ body: (body) => body.startsWith('That reply is not a disposition.') }),
  );

  expect(answers).toHaveLength(1);
  expect(outcome.open).toHaveLength(5);
});

test('it leaves a folded comment unstruck while the fix of one finding it holds is unconfirmed', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1, 2, 3, 4, 5],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [1, 2, 3, 4, 5].map((line) =>
        buildMockFinding({
          id: `${line}`.repeat(16),
          anchor: { path: 'src/a.ts', startLine: line, endLine: line },
        }),
      ),
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [1, 2, 3, 4].map((line) => ({
        findingID: `${line}`.repeat(16),
        fixed: true,
        reason: 'The total counts every item.',
      })),
    }),
    { logger: ctx.logger, options: {} },
  );

  const partly = githubCollections.reviewComments.findFirst((query) =>
    query.where({ id: thread?.id ?? -1 }),
  );

  expect(partly?.body).toStartWith('**P2 · Correctness** · Return the total of every item');
});

test('it strikes a folded comment once the fix of each finding it holds is confirmed', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1, 2, 3, 4, 5],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [1, 2, 3, 4, 5].map((line) =>
        buildMockFinding({
          id: `${line}`.repeat(16),
          anchor: { path: 'src/a.ts', startLine: line, endLine: line },
        }),
      ),
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [1, 2, 3, 4, 5].map((line) => ({
        findingID: `${line}`.repeat(16),
        fixed: true,
        reason: 'The total counts every item.',
      })),
    }),
    { logger: ctx.logger, options: {} },
  );

  const struck = githubCollections.reviewComments.findFirst((query) =>
    query.where({ id: thread?.id ?? -1 }),
  );

  expect(struck?.body).toStartWith('~~**P2 · Correctness** · Return the total of every item~~');
});

test('it resolves the review thread of a finding whose fix it confirms', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [
        { findingID: '1111111111111111', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const reviewThread = githubCollections.reviewThreads.findFirst((query) =>
    query.where({ rootCommentID: thread?.id ?? -1 }),
  );

  expect(reviewThread?.isResolved).toBeTrue();
});

test('it leaves the review thread open when GitHub refuses the edit that strikes its comment through', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  githubNetwork.use(
    http.patch(
      `${GITHUB_API_URL}/repos/:owner/:repo/pulls/comments/:commentID`,
      () => new HttpResponse(null, { status: 422 }),
      { once: true },
    ),
  );

  const result = buildMockReviewResult({
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    base: 'b'.repeat(40),
    head: 'c'.repeat(40),
    findings: [],
    fixChecks: [
      { findingID: '1111111111111111', fixed: true, reason: 'The total counts every item.' },
    ],
  });

  const report = ctx.reporter.report(result, { logger: ctx.logger, options: {} });

  const settled = await Promise.allSettled([report]);

  expect(settled).toStrictEqual([{ status: 'rejected', reason: expect.any(Error) }]);

  const reviewThread = githubCollections.reviewThreads.findFirst((query) =>
    query.where({ rootCommentID: thread?.id ?? -1 }),
  );

  expect(reviewThread?.isResolved).toBeFalse();
});

test('it leaves open the review thread of a finding answered fixed whose fix the fix call rejects', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [
        { findingID: '1111111111111111', fixed: false, reason: 'The total still skips an item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const reviewThread = githubCollections.reviewThreads.findFirst((query) =>
    query.where({ rootCommentID: thread?.id ?? -1 }),
  );

  expect(reviewThread?.isResolved).toBeFalse();
});

test('it resolves the review thread of a folded comment only once the fix of each finding it holds is confirmed', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'd'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'd'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1, 2, 3, 4, 5],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [1, 2, 3, 4, 5].map((line) =>
        buildMockFinding({
          id: `${line}`.repeat(16),
          anchor: { path: 'src/a.ts', startLine: line, endLine: line },
        }),
      ),
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [1, 2, 3, 4].map((line) => ({
        findingID: `${line}`.repeat(16),
        fixed: true,
        reason: 'The total counts every item.',
      })),
    }),
    { logger: ctx.logger, options: {} },
  );

  const partly = githubCollections.reviewThreads.findFirst((query) =>
    query.where({ rootCommentID: thread?.id ?? -1 }),
  )?.isResolved;

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'c'.repeat(40),
      head: 'd'.repeat(40),
      findings: [],
      fixChecks: [
        { findingID: '5555555555555555', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const fully = githubCollections.reviewThreads.findFirst((query) =>
    query.where({ rootCommentID: thread?.id ?? -1 }),
  )?.isResolved;

  expect({ partly, fully }).toStrictEqual({ partly: false, fully: true });
});

test('it leaves open a thread that a person started with a pasted finding marker when it confirms that fix', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  const pasted = await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `Same here.\n\n${thread?.body ?? ''}`,
    authorLogin: 'dev',
  });

  await githubCollections.reviewThreads.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    rootCommentID: pasted.id,
  });

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [
        { findingID: '1111111111111111', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const personThread = githubCollections.reviewThreads.findFirst((query) =>
    query.where({ rootCommentID: pasted.id }),
  );

  expect(personThread?.isResolved).toBeFalse();
});

test('it resolves the open thread of a comment that an earlier review already struck through', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'd'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'd'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [
        { findingID: '1111111111111111', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  await githubCollections.reviewThreads.update(
    (query) => query.where({ rootCommentID: thread?.id ?? -1 }),
    {
      data(record) {
        record.isResolved = false;
      },
    },
  );

  const struck = githubCollections.reviewComments.findFirst((query) =>
    query.where({ id: thread?.id ?? -1 }),
  )?.body;

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'c'.repeat(40),
      head: 'd'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const comment = githubCollections.reviewComments.findFirst((query) =>
    query.where({ id: thread?.id ?? -1 }),
  );

  const reviewThread = githubCollections.reviewThreads.findFirst((query) =>
    query.where({ rootCommentID: thread?.id ?? -1 }),
  );

  expect(comment?.body).toBe(struck ?? '');
  expect(reviewThread?.isResolved).toBeTrue();
});

test('it reopens the resolved thread of a comment it restores once a later review reports the finding again', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'd'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'd'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [
        { findingID: '1111111111111111', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const resolved = githubCollections.reviewThreads.findFirst((query) =>
    query.where({ rootCommentID: thread?.id ?? -1 }),
  )?.isResolved;

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'c'.repeat(40),
      head: 'd'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const reopened = githubCollections.reviewThreads.findFirst((query) =>
    query.where({ rootCommentID: thread?.id ?? -1 }),
  )?.isResolved;

  expect({ resolved, reopened }).toStrictEqual({ resolved: true, reopened: false });
});

test('it warns that the thread stays open and names the Contents write permission when GitHub refuses the resolve, and still posts the summary and the check', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await githubCollections.graphQLRefusals.create({
    mutation: 'resolveReviewThread',
    type: 'FORBIDDEN',
    message: 'Resource not accessible by integration',
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [
        { findingID: '1111111111111111', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const reviewThread = githubCollections.reviewThreads.findFirst((query) =>
    query.where({ rootCommentID: thread?.id ?? -1 }),
  );

  const summaries = githubCollections.issueComments
    .all()
    .filter((comment) => comment.body.includes('<!-- noslop:summary '));

  expect(ctx.warnings).toContainEqual(
    expect.stringMatching(
      /^the review thread of 1111111111111111 stays open: .*Contents write permission/u,
    ),
  );

  expect(reviewThread?.isResolved).toBeFalse();
  expect(summaries).toBeArrayOfSize(1);

  expect(githubCollections.checkRuns.all().map((run) => run.conclusion)).toStrictEqual([
    'failure',
    'success',
  ]);
});

test('it warns and still posts the summary and the check when GitHub fails the read of the review threads', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  githubNetwork.use(
    http.post(GITHUB_GRAPHQL_URL, () =>
      HttpResponse.json({ message: 'Server Error' }, { status: 502 }),
    ),
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [
        { findingID: '1111111111111111', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  expect(ctx.warnings).toContainEqual(
    expect.stringMatching(/^could not read the review threads, so each stays as it is: /u),
  );

  expect(githubCollections.checkRuns.all().map((run) => run.conclusion)).toStrictEqual([
    'failure',
    'success',
  ]);
});

test('it reopens the thread of a restored comment on the next review when GitHub fails the reopen', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'e'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'd'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'e'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [
        { findingID: '1111111111111111', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  await githubCollections.graphQLRefusals.create({
    mutation: 'unresolveReviewThread',
    type: 'INTERNAL',
    message: 'Something went wrong while executing your query.',
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'c'.repeat(40),
      head: 'd'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  githubCollections.graphQLRefusals.clear();

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'd'.repeat(40),
      head: 'e'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const reviewThread = githubCollections.reviewThreads.findFirst((query) =>
    query.where({ rootCommentID: thread?.id ?? -1 }),
  );

  expect(reviewThread?.isResolved).toBeFalse();

  expect(githubCollections.checkRuns.all().map((run) => run.conclusion)).toStrictEqual([
    'failure',
    'success',
    'failure',
    'failure',
  ]);
});

test('it reopens the thread of a restored comment on the next review when GitHub fails the read of the threads', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'e'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'd'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'e'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [thread] = githubCollections.reviewComments.all();

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: thread?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixChecks: [
        { findingID: '1111111111111111', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  let isDown = true;

  githubNetwork.use(
    http.post(GITHUB_GRAPHQL_URL, () =>
      isDown ? HttpResponse.json({ message: 'Server Error' }, { status: 502 }) : undefined,
    ),
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'c'.repeat(40),
      head: 'd'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  isDown = false;

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'd'.repeat(40),
      head: 'e'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  const reviewThread = githubCollections.reviewThreads.findFirst((query) =>
    query.where({ rootCommentID: thread?.id ?? -1 }),
  );

  expect(reviewThread?.isResolved).toBeFalse();
});

test('it still resolves the thread of a confirmed fix after GitHub refuses to reopen another thread', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'd'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'c'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'd'.repeat(40),
    files: ['src/b.ts'],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/b.ts',
    lines: [1],
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [
        buildMockFinding({
          id: '1111111111111111',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
        }),
        buildMockFinding({
          id: '2222222222222222',
          anchor: { path: 'src/b.ts', startLine: 1, endLine: 1 },
        }),
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const [first, second] = githubCollections.reviewComments.all();
  const posted = first?.body;

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'c'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: first?.id ?? null,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [
        buildMockFinding({
          id: '2222222222222222',
          anchor: { path: 'src/b.ts', startLine: 1, endLine: 1 },
        }),
      ],
      fixChecks: [
        { findingID: '1111111111111111', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    body: `fixed ${'d'.repeat(7)}`,
    authorLogin: 'dev',
    inReplyToID: second?.id ?? null,
  });

  await githubCollections.graphQLRefusals.create({
    mutation: 'unresolveReviewThread',
    type: 'FORBIDDEN',
    message: 'Resource not accessible by integration',
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'c'.repeat(40),
      head: 'd'.repeat(40),
      findings: [
        buildMockFinding({
          id: '1111111111111111',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
        }),
      ],
      fixChecks: [
        { findingID: '2222222222222222', fixed: true, reason: 'The total counts every item.' },
      ],
    }),
    { logger: ctx.logger, options: {} },
  );

  const threads = githubCollections.reviewThreads
    .all()
    .map((thread) => ({ rootCommentID: thread.rootCommentID, isResolved: thread.isResolved }));

  expect(threads).toStrictEqual([
    { rootCommentID: first?.id ?? -1, isResolved: true },
    { rootCommentID: second?.id ?? -1, isResolved: true },
  ]);

  expect(
    githubCollections.reviewComments.findFirst((query) => query.where({ id: first?.id ?? -1 }))
      ?.body,
  ).toBe(posted);
});

test('it reads no review thread for a review that confirms no fix', async () => {
  const ctx = setupTest();
  const urls: string[] = [];

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullCommits.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    sha: 'b'.repeat(40),
    files: ['src/a.ts'],
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  watchGitHubRequests((request) => {
    urls.push(request.url);
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { logger: ctx.logger, options: {} },
  );

  expect(urls).not.toContain(GITHUB_GRAPHQL_URL);
});

test('it records no lens review, and warns, when the base branch changed between the review and the post', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'a'.repeat(40),
    headSha: 'c'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/parent-layer.ts',
    patch: '@@ -0,0 +1 @@\n+export const parent = 1;',
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 5,
  });

  const marker = state.summary?.marker;

  expect(marker).toStrictEqual({
    head: 'c'.repeat(40),
    checked: [],
    reviewIDs: ['review-1'],
    reported: [],
    failedCalls: 0,
    confirmed: [],
    startedAt: '2026-10-17T10:00:00.000Z',
  });

  expect(findLensHead(marker ?? null)).toBeNull();

  expect(ctx.warnings).toStrictEqual([
    'the base of the pull request changed during the review of cccccccccccc, so the next review reads the whole change',
  ]);
});

test('it keeps the key of the last lens review and drops its head when the base branch changed during a later one', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'a'.repeat(40),
    headSha: 'c'.repeat(40),
  });

  await githubCollections.issueComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
    body: `<!-- noslop:summary {"head":"${'d'.repeat(40)}","reported":[],"failedCalls":0,"lensHead":"${'d'.repeat(40)}","lensKey":{"files":{"src/a.ts":"1111111111111111"}},"reviewIDs":["review-0"]} -->`,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 5,
  });

  const marker = state.summary?.marker ?? null;

  expect(marker).toStrictEqual({
    head: 'c'.repeat(40),
    checked: [],
    lensKey: { files: { 'src/a.ts': '1111111111111111' } },
    reviewIDs: ['review-0', 'review-1'],
    reported: [],
    failedCalls: 0,
    confirmed: [],
    startedAt: '2026-10-17T10:00:00.000Z',
  });

  expect(findLensHead(marker)).toBeNull();
});

test('it keeps the key of the last lens review and drops its head when the base branch changed during a fixes-only run', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    baseSha: 'a'.repeat(40),
    headSha: 'c'.repeat(40),
  });

  await githubCollections.issueComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
    body: `<!-- noslop:summary {"head":"${'c'.repeat(40)}","reported":[],"failedCalls":0,"lensHead":"${'c'.repeat(40)}","lensKey":{"head":"${'c'.repeat(40)}"},"reviewIDs":["review-0"]} -->`,
  });

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
      fixesOnly: true,
      fixChecks: [{ findingID: '2222222222222222', fixed: true, reason: 'the write is awaited' }],
    }),
    { logger: ctx.logger, options: {} },
  );

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 5,
  });

  const marker = state.summary?.marker ?? null;

  expect(marker).toStrictEqual({
    head: 'c'.repeat(40),
    checked: ['2222222222222222'],
    lensKey: { head: 'c'.repeat(40) },
    reviewIDs: ['review-0', 'review-1'],
    reported: [],
    failedCalls: 0,
    confirmed: [],
    startedAt: '2026-10-17T10:00:00.000Z',
  });

  expect(findLensHead(marker)).toBeNull();
});

test('it posts the summary and the check beside an answer from an account that is not a GitHub user', async () => {
  const ctx = setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    headSha: 'b'.repeat(40),
  });

  const root = await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
    body: 'Await the write\n<!-- noslop:finding {"id":"1111111111111111","title":"Await the write","path":"src/a.ts","lens":"correctness","severity":"P2","riskClass":null,"writtenByChange":true} -->',
  });

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: 'helper-bot',
    authorType: 'Bot',
    inReplyToID: root.id,
    body: 'not-a-defect the caller awaits it',
  });

  githubNetwork.use(
    http.get(`${GITHUB_API_URL}/repos/:owner/:repo/collaborators/:login/permission`, () =>
      HttpResponse.json({ message: 'helper-bot is not a user', status: '404' }, { status: 404 }),
    ),
  );

  await ctx.reporter.report(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  expect(githubCollections.issueComments.all()).toHaveLength(1);
  expect(githubCollections.checkRuns.all()).toMatchObject([{ conclusion: 'success' }]);
});
