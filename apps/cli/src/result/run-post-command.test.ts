import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildMockFinding } from '@noslop/contract/test-utils/build-mock-finding';
import { buildMockReviewResult } from '@noslop/contract/test-utils/build-mock-review-result';
import { buildStubAppKey } from '@noslop/github/test-utils/build-stub-app-key';
import { githubCollections } from '@noslop/github/test-utils/github-collections';
import { createCLIContext } from '../context/create-cli-context';
import { runPostCommand } from './run-post-command';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), 'noslop-post-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const stdout: string[] = [];

  const cli = {
    ...createCLIContext({
      NOSLOP_GITHUB_APP_ID: '1',
      NOSLOP_GITHUB_APP_PRIVATE_KEY: buildStubAppKey(),
      NOSLOP_GITHUB_APP_INSTALLATION_ID: '7',
    }),
    writeStdout: (text: string) => {
      stdout.push(text);
    },
  };

  return {
    stdout,
    post: async (result: ReturnType<typeof buildMockReviewResult>) => {
      const file = join(directory, 'result.json');

      await Bun.write(file, JSON.stringify(result));

      return runPostCommand({ file, verify: false }, cli);
    },
  };
}

test('it exits 0 and says it skipped a review whose findings are already on the pull request', async () => {
  const ctx = await setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 9,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 9,
    path: 'src/a.ts',
    lines: [1],
  });

  const lens = buildMockReviewResult({
    reviewID: 'lens-run',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: 'b'.repeat(40),
    startedAt: '2026-10-17T10:00:00.000Z',
    findings: [buildMockFinding({ anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 } })],
  });

  const fixes = buildMockReviewResult({
    reviewID: 'fixes-run',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: 'b'.repeat(40),
    startedAt: '2026-10-17T10:05:00.000Z',
    fixesOnly: true,
    findings: [],
  });

  await ctx.post(lens);
  await ctx.post(fixes);

  const code = await ctx.post(lens);

  expect({ code, stdout: ctx.stdout }).toStrictEqual({
    code: 0,
    stdout: [
      'noslop post: posted the review of bbbbbbbbbbbb to example/app#9\n',
      'noslop post: posted the review of bbbbbbbbbbbb to example/app#9\n',
      'noslop post: skipped the review of bbbbbbbbbbbb, because a later review already posted to example/app#9; no finding is missing\n',
    ],
  });
});

test('it never says it posted a skipped review whose findings are not on the pull request', async () => {
  const ctx = await setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 9,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 9,
    path: 'src/a.ts',
    lines: [1],
  });

  const lens = buildMockReviewResult({
    reviewID: 'lens-run',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: 'b'.repeat(40),
    startedAt: '2026-10-17T10:00:00.000Z',
    findings: [buildMockFinding({ anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 } })],
  });

  const fixes = buildMockReviewResult({
    reviewID: 'fixes-run',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: 'b'.repeat(40),
    startedAt: '2026-10-17T10:05:00.000Z',
    fixesOnly: true,
    findings: [],
  });

  await ctx.post(fixes);

  await expect(ctx.post(lens)).rejects.toThrow();

  expect(ctx.stdout).toStrictEqual([
    'noslop post: posted the review of bbbbbbbbbbbb to example/app#9\n',
  ]);
});

test('it exits 0 and says a newer review replaced one of an older push whose findings are not on the pull request', async () => {
  const ctx = await setupTest();

  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 9,
    baseSha: 'a'.repeat(40),
    headSha: 'c'.repeat(40),
  });

  await ctx.post(
    buildMockReviewResult({
      reviewID: 'newer-push',
      pullRequest: { owner: 'example', repo: 'app', number: 9 },
      head: 'c'.repeat(40),
      startedAt: '2026-10-17T10:05:00.000Z',
      findings: [],
    }),
  );

  const code = await ctx.post(
    buildMockReviewResult({
      reviewID: 'older-push',
      pullRequest: { owner: 'example', repo: 'app', number: 9 },
      head: 'b'.repeat(40),
      startedAt: '2026-10-17T10:00:00.000Z',
      findings: [buildMockFinding()],
    }),
  );

  expect({ code, stdout: ctx.stdout }).toStrictEqual({
    code: 0,
    stdout: [
      'noslop post: posted the review of cccccccccccc to example/app#9\n',
      'noslop post: skipped the review of bbbbbbbbbbbb, because a review of a newer push to example/app#9 replaced it; 1 of its findings were not posted\n',
    ],
  });
});
