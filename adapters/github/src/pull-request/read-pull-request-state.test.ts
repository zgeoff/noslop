import { expect, test } from 'bun:test';
import { createGitHubConnection } from '../connection/create-github-connection';
import { github } from '../test-utils/github-network';
import { STUB_APP_LOGIN, seedStubApp } from '../test-utils/seed-stub-app';
import { seedStubPull } from '../test-utils/seed-stub-pull';
import { readPullRequestState } from './read-pull-request-state';

function setupTest() {
  const privateKey = seedStubApp().privateKey;
  const loadConnection = () => createGitHubConnection({ appID: 1, privateKey, installationID: 7 });

  return { loadConnection };
}

test('it keeps the lines a finding comment was posted on after a push moves the comment', async () => {
  const ctx = setupTest();

  seedStubPull({ number: 5 });

  github.reviewComments.seed({
    repo: 'example/app',
    number: 5,
    path: 'src/a.ts',
    line: 42,
    startLine: 40,
    originalLine: 12,
    originalStartLine: 10,
    author: STUB_APP_LOGIN,
    body: '<!-- noslop:finding {"id":"1111111111111111","title":"Await the write","path":"src/a.ts","lens":"correctness","severity":"P2","riskClass":null,"writtenByChange":true} -->',
  });

  const connection = await ctx.loadConnection();

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 5,
  });

  expect(state.threads).toMatchObject([{ startLine: 10, line: 12 }]);
});

test('it reads the login of the account that opened the pull request', async () => {
  const ctx = setupTest();

  seedStubPull({ number: 6, user: 'mirror-bot[bot]' });

  const connection = await ctx.loadConnection();

  const state = await readPullRequestState(connection, {
    owner: 'example',
    repo: 'app',
    number: 6,
  });

  expect(state.author).toBe('mirror-bot[bot]');
});
