import { expect, test } from 'bun:test';
import { createGitHubConnection } from '../connection/create-github-connection';
import { github } from './github-network';
import { STUB_APP_LOGIN, seedStubApp } from './seed-stub-app';

function setupTest() {
  return {
    loadConnection: (privateKey: string) =>
      createGitHubConnection({ appID: 1, privateKey, installationID: 7 }),
  };
}

test('it seeds an App whose key signs in to its installation', async () => {
  const ctx = setupTest();

  github.repos.seed({ fullName: 'example/app', private: true });

  const app = seedStubApp();

  const connection = await ctx.loadConnection(app.privateKey);

  const repo = await connection.client.request('GET /repos/{owner}/{repo}', {
    owner: 'example',
    repo: 'app',
  });

  expect([connection.appLogin, repo.data.full_name]).toStrictEqual([STUB_APP_LOGIN, 'example/app']);
});
