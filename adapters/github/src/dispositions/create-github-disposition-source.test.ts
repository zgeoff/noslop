import { expect, test } from 'bun:test';
import { getLogger } from '@logtape/logtape';
import { createGitHubConnection } from '../connection/create-github-connection';
import { github } from '../test-utils/github-network';
import { STUB_APP_LOGIN, seedStubApp } from '../test-utils/seed-stub-app';
import { seedStubPull } from '../test-utils/seed-stub-pull';
import { createGitHubDispositionSource } from './create-github-disposition-source';

function setupTest() {
  const privateKey = seedStubApp().privateKey;

  const source = createGitHubDispositionSource({
    loadConnection: () => createGitHubConnection({ appID: 1, privateKey, installationID: 7 }),
  });

  return { source, logger: getLogger(['test']) };
}

test('it reads the typed replies of each finding thread and whether their author owns the repo', async () => {
  const ctx = setupTest();

  seedStubPull({ number: 5 });

  github.collaborators.seed({ repo: 'example/app', login: 'lead', permission: 'admin' });

  const root = github.reviewComments.seed({
    repo: 'example/app',
    number: 5,
    path: 'src/a.ts',
    author: STUB_APP_LOGIN,
    body: '**P2 · CONFIRMED** Await the write\n<!-- noslop:finding {"id":"1111111111111111","title":"Await the write","path":"src/a.ts","lens":"correctness","severity":"P2","riskClass":null,"writtenByChange":true} -->',
  });

  github.reviewComments.seed({
    repo: 'example/app',
    number: 5,
    author: 'dev',
    inReplyTo: root.id,
    body: 'Looking at it.',
    createdAt: '2026-10-17T10:00:00Z',
  });

  github.reviewComments.seed({
    repo: 'example/app',
    number: 5,
    author: 'lead',
    inReplyTo: root.id,
    body: 'accepted-risk one tenant per deploy',
    createdAt: '2026-10-17T11:00:00Z',
  });

  const dispositions = await ctx.source.readDispositions(
    {
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [],
    },
    { logger: ctx.logger, options: {} },
  );

  expect(dispositions).toStrictEqual([
    {
      findingID: '1111111111111111',
      kind: 'accepted-risk',
      value: 'one tenant per deploy',
      author: 'lead',
      authorIsOwner: true,
      source: 'github',
      at: '2026-10-17T11:00:00Z',
    },
  ]);
});

test('it ignores a marker that a person pasted into their own comment', async () => {
  const ctx = setupTest();

  seedStubPull({ number: 5 });

  const root = github.reviewComments.seed({
    repo: 'example/app',
    number: 5,
    path: 'src/a.ts',
    author: 'dev',
    body: '<!-- noslop:finding {"id":"1111111111111111","title":"Await the write","path":"src/a.ts","lens":"correctness","severity":"P2","riskClass":null,"writtenByChange":true} -->',
  });

  github.reviewComments.seed({
    repo: 'example/app',
    number: 5,
    author: 'dev',
    inReplyTo: root.id,
    body: 'not-a-defect it is fine',
  });

  const dispositions = await ctx.source.readDispositions(
    {
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [],
    },
    { logger: ctx.logger, options: {} },
  );

  expect(dispositions).toStrictEqual([]);
});

test('it records each answer of a reply that answers the findings of a folded comment one line each', async () => {
  const ctx = setupTest();

  seedStubPull({ number: 5 });

  const root = github.reviewComments.seed({
    repo: 'example/app',
    number: 5,
    path: 'src/a.ts',
    author: STUB_APP_LOGIN,
    body: '**P2 · Correctness** · Await the write\n<!-- noslop:finding {"id":"1111111111111111","title":"Await the write","path":"src/a.ts","lens":"correctness","severity":"P2","riskClass":null,"writtenByChange":true,"folded":[{"id":"2222222222222222","title":"Await the write","path":"src/b.ts","startLine":4,"line":4,"riskClass":null,"writtenByChange":true,"body":"The write runs unawaited.","fix":null},{"id":"3333333333333333","title":"Await the write","path":"src/c.ts","startLine":9,"line":9,"riskClass":null,"writtenByChange":true,"body":"The write runs unawaited.","fix":null}]} -->',
  });

  github.reviewComments.seed({
    repo: 'example/app',
    number: 5,
    author: 'dev',
    inReplyTo: root.id,
    body: '1111111111111111 fixed 1a2b3c4\n2222222222222222 not-a-defect the caller awaits it\n3333333333333333 fixed 1a2b3c4\n\nThe caller in src/b.ts awaits the returned promise.',
    createdAt: '2026-10-17T10:00:00Z',
  });

  const dispositions = await ctx.source.readDispositions(
    {
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [],
    },
    { logger: ctx.logger, options: {} },
  );

  expect(dispositions).toStrictEqual([
    {
      findingID: '1111111111111111',
      kind: 'fixed',
      value: '1a2b3c4',
      author: 'dev',
      authorIsOwner: false,
      source: 'github',
      at: '2026-10-17T10:00:00Z',
    },
    {
      findingID: '2222222222222222',
      kind: 'not-a-defect',
      value: 'the caller awaits it',
      author: 'dev',
      authorIsOwner: false,
      source: 'github',
      at: '2026-10-17T10:00:00Z',
    },
    {
      findingID: '3333333333333333',
      kind: 'fixed',
      value: '1a2b3c4',
      author: 'dev',
      authorIsOwner: false,
      source: 'github',
      at: '2026-10-17T10:00:00Z',
    },
  ]);
});

test('it records a one-answer reply to a folded comment on each finding it holds', async () => {
  const ctx = setupTest();

  seedStubPull({ number: 5 });

  const root = github.reviewComments.seed({
    repo: 'example/app',
    number: 5,
    path: 'src/a.ts',
    author: STUB_APP_LOGIN,
    body: '**P2 · Correctness** · Await the write\n<!-- noslop:finding {"id":"1111111111111111","title":"Await the write","path":"src/a.ts","lens":"correctness","severity":"P2","riskClass":null,"writtenByChange":true,"folded":[{"id":"2222222222222222","title":"Await the write","path":"src/b.ts","startLine":4,"line":4,"riskClass":null,"writtenByChange":true,"body":"The write runs unawaited.","fix":null}]} -->',
  });

  github.reviewComments.seed({
    repo: 'example/app',
    number: 5,
    author: 'dev',
    inReplyTo: root.id,
    body: 'fixed 1a2b3c4',
    createdAt: '2026-10-17T10:00:00Z',
  });

  const dispositions = await ctx.source.readDispositions(
    {
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [],
    },
    { logger: ctx.logger, options: {} },
  );

  expect(dispositions).toStrictEqual([
    {
      findingID: '1111111111111111',
      kind: 'fixed',
      value: '1a2b3c4',
      author: 'dev',
      authorIsOwner: false,
      source: 'github',
      at: '2026-10-17T10:00:00Z',
    },
    {
      findingID: '2222222222222222',
      kind: 'fixed',
      value: '1a2b3c4',
      author: 'dev',
      authorIsOwner: false,
      source: 'github',
      at: '2026-10-17T10:00:00Z',
    },
  ]);
});

test('it records each answer of an issue comment that answers the findings of a folded issue comment one line each', async () => {
  const ctx = setupTest();

  seedStubPull({ number: 5 });

  github.issueComments.seed({
    repo: 'example/app',
    number: 5,
    author: STUB_APP_LOGIN,
    body: '**P2 · Correctness** · Await the write\n<!-- noslop:finding {"id":"1111111111111111","title":"Await the write","path":"src/a.ts","lens":"correctness","severity":"P2","riskClass":null,"writtenByChange":true,"folded":[{"id":"2222222222222222","title":"Await the write","path":"src/b.ts","startLine":4,"line":4,"riskClass":null,"writtenByChange":true,"body":"The write runs unawaited.","fix":null}]} -->',
  });

  github.issueComments.seed({
    repo: 'example/app',
    number: 5,
    author: 'dev',
    body: '1111111111111111 fixed 1a2b3c4\n2222222222222222 not-a-defect the caller awaits it',
    createdAt: '2026-10-17T10:00:00Z',
  });

  const dispositions = await ctx.source.readDispositions(
    {
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [],
    },
    { logger: ctx.logger, options: {} },
  );

  expect(dispositions).toStrictEqual([
    {
      findingID: '1111111111111111',
      kind: 'fixed',
      value: '1a2b3c4',
      author: 'dev',
      authorIsOwner: false,
      source: 'github',
      at: '2026-10-17T10:00:00Z',
    },
    {
      findingID: '2222222222222222',
      kind: 'not-a-defect',
      value: 'the caller awaits it',
      author: 'dev',
      authorIsOwner: false,
      source: 'github',
      at: '2026-10-17T10:00:00Z',
    },
  ]);
});

test('it records no answer from a reply to a folded comment whose last line holds an id with no disposition', async () => {
  const ctx = setupTest();

  seedStubPull({ number: 5 });

  const root = github.reviewComments.seed({
    repo: 'example/app',
    number: 5,
    path: 'src/a.ts',
    author: STUB_APP_LOGIN,
    body: '**P2 · Correctness** · Await the write\n<!-- noslop:finding {"id":"1111111111111111","title":"Await the write","path":"src/a.ts","lens":"correctness","severity":"P2","riskClass":null,"writtenByChange":true,"folded":[{"id":"2222222222222222","title":"Await the write","path":"src/b.ts","startLine":4,"line":4,"riskClass":null,"writtenByChange":true,"body":"The write runs unawaited.","fix":null}]} -->',
  });

  github.reviewComments.seed({
    repo: 'example/app',
    number: 5,
    author: 'dev',
    inReplyTo: root.id,
    body: '1111111111111111 not-a-defect the caller awaits it\n2222222222222222',
    createdAt: '2026-10-17T10:00:00Z',
  });

  const dispositions = await ctx.source.readDispositions(
    {
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [],
    },
    { logger: ctx.logger, options: {} },
  );

  expect(dispositions).toStrictEqual([]);
});

test('it records no answer from an issue comment on a folded issue comment whose last line holds an id with no disposition', async () => {
  const ctx = setupTest();

  seedStubPull({ number: 5 });

  github.issueComments.seed({
    repo: 'example/app',
    number: 5,
    author: STUB_APP_LOGIN,
    body: '**P2 · Correctness** · Await the write\n<!-- noslop:finding {"id":"1111111111111111","title":"Await the write","path":"src/a.ts","lens":"correctness","severity":"P2","riskClass":null,"writtenByChange":true,"folded":[{"id":"2222222222222222","title":"Await the write","path":"src/b.ts","startLine":4,"line":4,"riskClass":null,"writtenByChange":true,"body":"The write runs unawaited.","fix":null}]} -->',
  });

  github.issueComments.seed({
    repo: 'example/app',
    number: 5,
    author: 'dev',
    body: '1111111111111111 not-a-defect the caller awaits it\n2222222222222222',
    createdAt: '2026-10-17T10:00:00Z',
  });

  const dispositions = await ctx.source.readDispositions(
    {
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [],
    },
    { logger: ctx.logger, options: {} },
  );

  expect(dispositions).toStrictEqual([]);
});

test('it records an issue comment that names one id on each finding of the folded issue comment that holds it', async () => {
  const ctx = setupTest();

  seedStubPull({ number: 5 });

  github.issueComments.seed({
    repo: 'example/app',
    number: 5,
    author: STUB_APP_LOGIN,
    body: '**P2 · Correctness** · Await the write\n<!-- noslop:finding {"id":"1111111111111111","title":"Await the write","path":"src/a.ts","lens":"correctness","severity":"P2","riskClass":null,"writtenByChange":true,"folded":[{"id":"2222222222222222","title":"Await the write","path":"src/b.ts","startLine":4,"line":4,"riskClass":null,"writtenByChange":true,"body":"The write runs unawaited.","fix":null}]} -->',
  });

  github.issueComments.seed({
    repo: 'example/app',
    number: 5,
    author: 'dev',
    body: '2222222222222222 not-a-defect the caller awaits it',
    createdAt: '2026-10-17T10:00:00Z',
  });

  const dispositions = await ctx.source.readDispositions(
    {
      pullRequest: { owner: 'example', repo: 'app', number: 5 },
      head: 'b'.repeat(40),
      findings: [],
    },
    { logger: ctx.logger, options: {} },
  );

  expect(dispositions).toStrictEqual([
    {
      findingID: '1111111111111111',
      kind: 'not-a-defect',
      value: 'the caller awaits it',
      author: 'dev',
      authorIsOwner: false,
      source: 'github',
      at: '2026-10-17T10:00:00Z',
    },
    {
      findingID: '2222222222222222',
      kind: 'not-a-defect',
      value: 'the caller awaits it',
      author: 'dev',
      authorIsOwner: false,
      source: 'github',
      at: '2026-10-17T10:00:00Z',
    },
  ]);
});
