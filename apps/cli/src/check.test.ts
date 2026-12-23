import { expect, mock, test } from 'bun:test';
import { github } from '@noslop/github/test-utils/github-network';
import { STUB_APP_LOGIN, seedStubApp } from '@noslop/github/test-utils/seed-stub-app';
import { seedStubPull } from '@noslop/github/test-utils/seed-stub-pull';
import { watchGitHubRequests } from '@noslop/github/test-utils/watch-github-requests';
import { check } from './check';

function setupTest() {
  const requested = mock<(request: string) => void>();

  watchGitHubRequests((request) => {
    requested(`${request.method} ${new URL(request.url).pathname}`);
  });

  return {
    requested,
    env: {
      NOSLOP_GITHUB_APP_ID: '1',
      NOSLOP_GITHUB_APP_PRIVATE_KEY: seedStubApp().privateKey,
      NOSLOP_GITHUB_APP_INSTALLATION_ID: '7',
    },
  };
}

test('it sets the check as the App whose keys the environment holds and returns its outcome', async () => {
  const ctx = setupTest();

  seedStubPull({ number: 9 });

  github.issueComments.seed({
    repo: 'example/app',
    number: 9,
    author: STUB_APP_LOGIN,
    body: `<!-- noslop:summary {"head":"${'b'.repeat(40)}","reviews":1,"reported":[],"failedCalls":0} -->`,
  });

  const outcome = await check(
    { owner: 'example', repo: 'app', number: 9 },
    {
      env: ctx.env,
    },
  );

  expect(outcome).toStrictEqual({
    conclusion: 'success',
    title: 'No open finding (0)',
    summary: '',
    open: [],
  });
});

test('it returns the outcome under a token with readOnly and sets no check run', async () => {
  const ctx = setupTest();

  seedStubPull({
    number: 9,
    baseFiles: { 'review.json': '{ "github": { "app": "noslop-review" } }\n' },
  });

  github.tokens.seed({ token: 'ghp_ci_job', user: 'dev' });

  github.issueComments.seed({
    repo: 'example/app',
    number: 9,
    author: STUB_APP_LOGIN,
    body: `<!-- noslop:summary {"head":"${'b'.repeat(40)}","reviews":1,"reported":[],"failedCalls":1} -->`,
  });

  const outcome = await check(
    { owner: 'example', repo: 'app', number: 9 },
    { env: { GITHUB_TOKEN: 'ghp_ci_job' }, readOnly: true },
  );

  expect(outcome).toStrictEqual({
    conclusion: 'success',
    title: 'No open finding (0)',
    summary: '',
    open: [],
  });

  expect(ctx.requested).toHaveBeenCalledWith('GET /repos/example/app/pulls/9');

  expect(ctx.requested.mock.calls.flat()).toSatisfyAll((request: string) =>
    request.startsWith('GET '),
  );

  expect(github.checkRuns.list()).toStrictEqual([]);
});

test('it refuses to check under a token without readOnly', async () => {
  await expect(
    check({ owner: 'example', repo: 'app', number: 9 }, { env: { GITHUB_TOKEN: 'ghp_ci_job' } }),
  ).rejects.toThrowWithMessage(Error, /^checking sets the check run as the App: /u);
});

test('it refuses the keys of an App that github.app does not name, and sets no check run', async () => {
  const ctx = setupTest();

  seedStubPull({
    number: 9,
    baseFiles: { 'review.json': '{ "github": { "app": "example-reviewer" } }\n' },
  });

  const outcome = check(
    { owner: 'example', repo: 'app', number: 9 },
    {
      env: ctx.env,
    },
  );

  await expect(outcome).rejects.toThrowWithMessage(
    Error,
    /^github\.app names the App example-reviewer, but the App's keys belong to /u,
  );

  expect(github.checkRuns.list()).toStrictEqual([]);
});
