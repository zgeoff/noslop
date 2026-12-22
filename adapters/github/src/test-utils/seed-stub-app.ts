import type { AppRecord } from '@zgeoff/testing/github';
import { github } from './github-network';

export const STUB_APP_LOGIN = 'noslop-review[bot]';

// The App whose keys a test signs in with, installed on the repos of example with the permissions
// that the setup guide lists, and Contents write to resolve review threads.
export function seedStubApp(): AppRecord {
  const app = github.apps.seed({ id: 1, slug: 'noslop-review' });

  github.users.seed({ login: STUB_APP_LOGIN, type: 'Bot' });

  github.installations.seed({
    id: 7,
    appID: app.id,
    account: 'example',
    tokens: ['ghs_stand_in'],
    permissions: {
      contents: 'write',
      pull_requests: 'write',
      issues: 'write',
      checks: 'write',
    },
  });

  return app;
}
