import { expect, test } from 'bun:test';
import { createGitHubConnection } from '../connection/create-github-connection';
import { writeThreadResolution } from '../pull-request/write-thread-resolution';
import { createStubReopenRefusal } from './create-stub-reopen-refusal';
import { github, githubNetwork } from './github-network';
import { seedStubApp } from './seed-stub-app';
import { seedStubPull } from './seed-stub-pull';

function setupTest() {
  const privateKey = seedStubApp().privateKey;

  return {
    loadConnection: () => createGitHubConnection({ appID: 1, privateKey, installationID: 7 }),
  };
}

test('it refuses each reopen of a thread and lets a resolve through', async () => {
  const ctx = setupTest();

  seedStubPull({
    number: 5,
    commits: [{ sha: 'b'.repeat(40), files: { 'src/a.ts': 'export const a = 1;\n' } }],
  });

  const comment = github.reviewComments.seed({ repo: 'example/app', number: 5, path: 'src/a.ts' });
  const [thread] = github.reviewThreads.list({ rootCommentID: comment.id });
  const threadID = thread?.id ?? '';

  githubNetwork.use(createStubReopenRefusal({ type: 'FORBIDDEN', message: 'Not accessible' }));

  const connection = await ctx.loadConnection();

  await writeThreadResolution(connection.client, threadID, true);

  await expect(writeThreadResolution(connection.client, threadID, false)).rejects.toThrow(
    'Not accessible',
  );

  await expect(writeThreadResolution(connection.client, threadID, false)).rejects.toThrow(
    'Not accessible',
  );

  expect(github.reviewThreads.read(threadID)?.isResolved).toBeTrue();
});

test('it lets the second reopen through when it refuses once', async () => {
  const ctx = setupTest();

  seedStubPull({
    number: 5,
    commits: [{ sha: 'b'.repeat(40), files: { 'src/a.ts': 'export const a = 1;\n' } }],
  });

  const comment = github.reviewComments.seed({ repo: 'example/app', number: 5, path: 'src/a.ts' });
  const [thread] = github.reviewThreads.list({ rootCommentID: comment.id });
  const threadID = thread?.id ?? '';

  github.reviewThreads.update(threadID, { isResolved: true });

  githubNetwork.use(
    createStubReopenRefusal({ type: 'INTERNAL', message: 'Something went wrong', once: true }),
  );

  const connection = await ctx.loadConnection();

  await expect(writeThreadResolution(connection.client, threadID, false)).rejects.toThrow(
    'Something went wrong',
  );

  await writeThreadResolution(connection.client, threadID, false);

  expect(github.reviewThreads.read(threadID)?.isResolved).toBeFalse();
});
