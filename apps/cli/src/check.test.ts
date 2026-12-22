import { expect, test } from 'bun:test';
import { buildStubAppKey } from '@noslop/github/test-utils/build-stub-app-key';
import { githubCollections } from '@noslop/github/test-utils/github-collections';
import { STUB_APP_LOGIN } from '@noslop/github/test-utils/github-handlers';
import { check } from './check';

test('it sets the check as the App whose keys the environment holds and returns its outcome', async () => {
  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 9,
    headSha: 'b'.repeat(40),
  });

  await githubCollections.issueComments.create({
    owner: 'example',
    repo: 'app',
    number: 9,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
    body: `<!-- noslop:summary {"head":"${'b'.repeat(40)}","reviews":1,"reported":[],"failedCalls":0} -->`,
  });

  const outcome = await check(
    { owner: 'example', repo: 'app', number: 9 },
    {
      env: {
        NOSLOP_GITHUB_APP_ID: '1',
        NOSLOP_GITHUB_APP_PRIVATE_KEY: buildStubAppKey(),
        NOSLOP_GITHUB_APP_INSTALLATION_ID: '7',
      },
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
  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 9,
    baseRef: 'main',
    headSha: 'b'.repeat(40),
  });

  await githubCollections.branches.create({
    owner: 'example',
    repo: 'app',
    name: 'main',
    sha: 'a'.repeat(40),
  });

  await githubCollections.files.create({
    owner: 'example',
    repo: 'app',
    ref: 'a'.repeat(40),
    path: 'review.json',
    content: '{ "github": { "app": "noslop-review" } }\n',
  });

  await githubCollections.issueComments.create({
    owner: 'example',
    repo: 'app',
    number: 9,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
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

  expect(githubCollections.checkRuns.all()).toStrictEqual([]);
});

test('it refuses to check under a token without readOnly', async () => {
  await expect(
    check({ owner: 'example', repo: 'app', number: 9 }, { env: { GITHUB_TOKEN: 'ghp_ci_job' } }),
  ).rejects.toThrowWithMessage(Error, /^checking sets the check run as the App: /u);
});

test('it refuses the keys of an App that github.app does not name, and sets no check run', async () => {
  await githubCollections.pullRequests.create({
    owner: 'example',
    repo: 'app',
    number: 9,
    baseRef: 'main',
    baseSha: 'a'.repeat(40),
    headSha: 'b'.repeat(40),
  });

  await githubCollections.files.create({
    owner: 'example',
    repo: 'app',
    ref: 'a'.repeat(40),
    path: 'review.json',
    content: '{ "github": { "app": "example-reviewer" } }\n',
  });

  const outcome = check(
    { owner: 'example', repo: 'app', number: 9 },
    {
      env: {
        NOSLOP_GITHUB_APP_ID: '1',
        NOSLOP_GITHUB_APP_PRIVATE_KEY: buildStubAppKey(),
        NOSLOP_GITHUB_APP_INSTALLATION_ID: '7',
      },
    },
  );

  await expect(outcome).rejects.toThrowWithMessage(
    Error,
    /^github\.app names the App example-reviewer, but the App's keys belong to /u,
  );

  expect(githubCollections.checkRuns.all()).toStrictEqual([]);
});
