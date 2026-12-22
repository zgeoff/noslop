import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert';
import { mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { getLogger } from '@logtape/logtape';
import { buildMockFinding } from '@noslop/contract/test-utils/build-mock-finding';
import { buildMockReviewResult } from '@noslop/contract/test-utils/build-mock-review-result';
import { github } from '@noslop/github/test-utils/github-network';
import { seedStubApp } from '@noslop/github/test-utils/seed-stub-app';
import { seedStubPull } from '@noslop/github/test-utils/seed-stub-pull';
import { loadStore, runStoreQuery } from '@noslop/sqlite';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { createCLIContext } from './create-cli-context';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), `${readRunFolderPrefix('')}noslop-context-`));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const context = createCLIContext({
    XDG_DATA_HOME: directory,
    NOSLOP_GITHUB_APP_ID: '1',
    NOSLOP_GITHUB_APP_PRIVATE_KEY: seedStubApp().privateKey,
    NOSLOP_GITHUB_APP_INSTALLATION_ID: '7',
  });

  const storePath = join(context.dataDir, 'store.sqlite');
  const sqlite = context.createReporter('sqlite', storePath);
  const reporter = context.createReporter('github', storePath);

  assert.ok(sqlite, 'the CLI context builds a sqlite reporter');
  assert.ok(reporter, 'the CLI context builds a github reporter');

  return { storePath, sqlite, github: reporter, logger: getLogger(['test']) };
}

test('it keeps the store under the home folder when XDG_DATA_HOME is empty', () => {
  const ctx = createCLIContext({ XDG_DATA_HOME: '', XDG_CACHE_HOME: 'relative/cache' });

  expect([ctx.dataDir, ctx.cacheDir]).toStrictEqual([
    join(homedir(), '.local', 'share', 'noslop'),
    join(homedir(), '.cache', 'noslop'),
  ]);
});

test('it puts the store and the cache under the XDG folders the environment sets', () => {
  const ctx = createCLIContext({ XDG_DATA_HOME: '/srv/data', XDG_CACHE_HOME: '/srv/cache' });

  expect([ctx.dataDir, ctx.cacheDir]).toStrictEqual(['/srv/data/noslop', '/srv/cache/noslop']);
});

test('it writes the answers a github review reads to the store of a run that lists sqlite', async () => {
  const ctx = await setupTest();

  seedStubPull({
    number: 5,
    commits: [
      { sha: 'b'.repeat(40), files: { 'src/a.ts': 'export const a = 1;\n' } },
      { sha: 'c'.repeat(40) },
    ],
  });

  const first = buildMockReviewResult({
    reviewID: 'review-1',
    pullRequest: { owner: 'example', repo: 'app', number: 5 },
    head: 'b'.repeat(40),
    findings: [
      buildMockFinding({
        id: '1111111111111111',
        lens: 'correctness',
        title: 'Return the total of every item',
        severity: 'P2',
        anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
      }),
    ],
  });

  await ctx.sqlite.report(first, { logger: ctx.logger, options: {} });
  await ctx.github.report(first, { logger: ctx.logger, options: {} });

  const [thread] = github.reviewComments.list();

  github.reviewComments.seed({
    repo: 'example/app',
    number: 5,
    author: 'dev',
    inReplyTo: thread?.id ?? null,
    body: 'not-a-defect the loop already stops at the end',
    createdAt: '2026-03-02T10:00:00Z',
  });

  await ctx.github.report(
    buildMockReviewResult({
      reviewID: 'review-2',
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      base: 'b'.repeat(40),
      head: 'c'.repeat(40),
      findings: [],
    }),
    { logger: ctx.logger, options: {} },
  );

  const store = await loadStore(ctx.storePath);

  onTestFinished(() => store.destroy());

  const rows = await runStoreQuery(store, 'findings-by-pr');

  expect(rows).toStrictEqual([
    {
      repo: 'example/app',
      pullRequest: 5,
      head: 'b'.repeat(40),
      id: '1111111111111111',
      path: 'src/a.ts',
      startLine: 1,
      severity: 'P2',
      lens: 'correctness',
      rule: null,
      title: 'Return the total of every item',
      dispositionKind: 'not-a-defect',
      dispositionValue: 'the loop already stops at the end',
      outcome: 'not-a-defect',
      commentURL: `https://github.com/example/app/pull/5#discussion_r${thread?.id}`,
    },
  ]);
});
