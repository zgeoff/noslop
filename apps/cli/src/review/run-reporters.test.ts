import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BUILT_IN_DEFAULTS } from '@noslop/config';
import { buildMockFinding } from '@noslop/contract/test-utils/build-mock-finding';
import { buildMockReviewResult } from '@noslop/contract/test-utils/build-mock-review-result';
import { github } from '@noslop/github/test-utils/github-network';
import { seedStubApp } from '@noslop/github/test-utils/seed-stub-app';
import { seedStubPull } from '@noslop/github/test-utils/seed-stub-pull';
import { loadStore, runStoreQuery } from '@noslop/sqlite';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { createCLIContext } from '../context/create-cli-context';
import { runReporters } from './run-reporters';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), `${readRunFolderPrefix('')}noslop-reporters-`));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const context = createCLIContext({
    XDG_DATA_HOME: directory,
    NOSLOP_GITHUB_APP_ID: '1',
    NOSLOP_GITHUB_APP_PRIVATE_KEY: seedStubApp().privateKey,
    NOSLOP_GITHUB_APP_INSTALLATION_ID: '7',
  });

  return { context, storePath: join(context.dataDir, 'store.sqlite') };
}

test('it runs the github reporter after sqlite when the list names github first, so the store keeps each comment link', async () => {
  const ctx = await setupTest();

  seedStubPull({
    number: 5,
    commits: [{ sha: 'b'.repeat(40), files: { 'src/a.ts': 'export const a = 1;\n' } }],
  });

  const failed = await runReporters(
    buildMockReviewResult({
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [buildMockFinding({ id: '1111111111111111' })],
    }),
    { ...BUILT_IN_DEFAULTS, report: ['github', 'sqlite'] },
    ctx.context,
  );

  const store = await loadStore(ctx.storePath);

  onTestFinished(() => store.destroy());

  const rows = await runStoreQuery(store, 'findings-by-pr');

  const [thread] = github.reviewComments.list();

  expect({ failed, links: rows.map((row) => row['commentURL']) }).toStrictEqual({
    failed: [],
    links: [`https://github.com/example/app/pull/5#discussion_r${thread?.id}`],
  });
});
