import { expect, test } from 'bun:test';
import { buildMockFinding } from '@noslop/contract/test-utils/build-mock-finding';
import { buildMockReviewResult } from '@noslop/contract/test-utils/build-mock-review-result';
import { github } from '@noslop/github/test-utils/github-network';
import { STUB_APP_LOGIN, seedStubApp } from '@noslop/github/test-utils/seed-stub-app';
import { seedStubPull } from '@noslop/github/test-utils/seed-stub-pull';
import { sendResult } from './send-result';

function setupTest() {
  return {
    env: {
      NOSLOP_GITHUB_APP_ID: '1',
      NOSLOP_GITHUB_APP_PRIVATE_KEY: seedStubApp().privateKey,
      NOSLOP_GITHUB_APP_INSTALLATION_ID: '7',
    },
  };
}

test('it posts a review result as the App whose keys the environment holds', async () => {
  const ctx = setupTest();

  seedStubPull({ number: 9 });

  const result = buildMockReviewResult({
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: 'b'.repeat(40),
  });

  await sendResult(result, {
    env: ctx.env,
    verify: false,
  });

  expect(github.issueComments.list()).toMatchObject([{ author: STUB_APP_LOGIN }]);
});

test('it refuses to post when the environment holds no App keys', async () => {
  const result = buildMockReviewResult({
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
  });

  await expect(sendResult(result, { env: {}, verify: false })).rejects.toThrowWithMessage(
    Error,
    'posting needs the App: set NOSLOP_GITHUB_APP_ID, NOSLOP_GITHUB_APP_PRIVATE_KEY and NOSLOP_GITHUB_APP_INSTALLATION_ID',
  );
});

test('it refuses to post a result that reviews no pull request', async () => {
  await expect(
    sendResult(buildMockReviewResult({ pullRequest: null }), { env: {}, verify: false }),
  ).rejects.toThrowWithMessage(
    Error,
    'the result reviews no pull request, so it has nowhere to post: review with --pr',
  );
});

test('it verifies a result by default and posts nothing when it does not verify', async () => {
  const ctx = setupTest();

  seedStubPull({
    number: 9,
    baseFiles: { 'review.json': '{}\n' },
    commits: [
      { sha: 'b'.repeat(40), files: { 'src/a.ts': 'export const a = 1;\n' } },
      { sha: 'c'.repeat(40) },
    ],
  });

  const result = buildMockReviewResult({
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: 'b'.repeat(40),
    findings: [buildMockFinding({ anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 } })],
  });

  await expect(sendResult(result, { env: ctx.env })).rejects.toThrowWithMessage(
    Error,
    /^noslop posts only a verified result, so it refuses this one: the result does not verify: /u,
  );

  expect(
    github.requests.filter(
      (request) => request.path.startsWith('/repos/') && request.method !== 'GET',
    ),
  ).toStrictEqual([]);

  expect(github.reviewComments.list()).toStrictEqual([]);
  expect(github.issueComments.list()).toStrictEqual([]);
  expect(github.checkRuns.list()).toStrictEqual([]);
});

test('it rejects a result it skips for a later review while its findings are not on the pull request', async () => {
  const ctx = setupTest();

  seedStubPull({
    number: 9,
    commits: [{ sha: 'b'.repeat(40), files: { 'src/a.ts': 'export const a = 1;\n' } }],
  });

  const earlier = buildMockReviewResult({
    reviewID: 'earlier-run',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: 'b'.repeat(40),
    startedAt: '2026-10-17T10:00:00.000Z',
    findings: [buildMockFinding({ anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 } })],
  });

  const later = buildMockReviewResult({
    reviewID: 'later-run',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: 'b'.repeat(40),
    startedAt: '2026-10-17T10:05:00.000Z',
    findings: [],
  });

  await sendResult(later, { env: ctx.env, verify: false });

  await expect(sendResult(earlier, { env: ctx.env, verify: false })).rejects.toThrowWithMessage(
    Error,
    'another review of the pull request already posted, so noslop skipped this one and 1 of its findings are not on the pull request: review it again with --full and send that result',
  );
});

test('it returns a result of an older push that a review of a newer push replaced', async () => {
  const ctx = setupTest();

  seedStubPull({ number: 9, commits: [{ sha: 'b'.repeat(40) }, { sha: 'c'.repeat(40) }] });

  const newer = buildMockReviewResult({
    reviewID: 'newer-push',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: 'c'.repeat(40),
    startedAt: '2026-10-17T10:05:00.000Z',
    findings: [],
  });

  const older = buildMockReviewResult({
    reviewID: 'older-push',
    pullRequest: { owner: 'example', repo: 'app', number: 9 },
    head: 'b'.repeat(40),
    startedAt: '2026-10-17T10:00:00.000Z',
    findings: [buildMockFinding()],
  });

  await sendResult(newer, { env: ctx.env, verify: false });

  const sent = await sendResult(older, { env: ctx.env, verify: false });

  expect(sent).toStrictEqual(older);
});

test('it returns a result it skips for a later review when its findings are already on the pull request', async () => {
  const ctx = setupTest();

  seedStubPull({
    number: 9,
    commits: [{ sha: 'b'.repeat(40), files: { 'src/a.ts': 'export const a = 1;\n' } }],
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

  await sendResult(lens, { env: ctx.env, verify: false });
  await sendResult(fixes, { env: ctx.env, verify: false });

  const sent = await sendResult(lens, { env: ctx.env, verify: false });

  expect(sent).toStrictEqual(lens);
});
