import { expect, test } from 'bun:test';
import { createGitHubConnection } from '../connection/create-github-connection';
import { STUB_APP_LOGIN, seedStubApp } from './seed-stub-app';

test('it seeds an App whose key signs in to its installation', async () => {
  const app = seedStubApp();

  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: app.privateKey,
    installationID: 7,
  });

  expect(connection.appLogin).toBe(STUB_APP_LOGIN);
});
