import { expect, test } from 'bun:test';
import { HttpResponse, http } from 'msw';
import { createGitHubConnection } from '../connection/create-github-connection';
import { buildStubAppKey } from '../test-utils/build-stub-app-key';
import { githubCollections } from '../test-utils/github-collections';
import { GITHUB_API_URL, STUB_APP_LOGIN } from '../test-utils/github-handlers';
import { githubNetwork } from '../test-utils/github-network';
import { runGitHubCheck } from './run-github-check';

async function setupTest() {
  const connection = await createGitHubConnection({
    appID: 1,
    privateKey: buildStubAppKey(),
    installationID: 7,
  });

  return {
    runCheck: () =>
      runGitHubCheck(
        connection,
        { owner: 'example', repo: 'app', number: 5 },
        { policy: { baseRef: 'main', issueKeys: [] } },
      ),
  };
}

test('it keeps an accepted-risk answer from an account that is not a GitHub user open', async () => {
  const ctx = await setupTest();

  await githubCollections.pullRequests.create({ owner: 'example', repo: 'app', number: 5 });

  const root = await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
    body: '<!-- noslop:finding {"id":"1111111111111111","title":"Await the write","path":"src/a.ts","lens":"correctness","severity":"P2","riskClass":null,"writtenByChange":false} -->',
  });

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: 'helper-bot',
    authorType: 'Bot',
    inReplyToID: root.id,
    body: 'accepted-risk one tenant per deploy',
  });

  githubNetwork.use(
    http.get(`${GITHUB_API_URL}/repos/:owner/:repo/collaborators/:login/permission`, () =>
      HttpResponse.json({ message: 'helper-bot is not a user', status: '404' }, { status: 404 }),
    ),
  );

  const outcome = await ctx.runCheck();

  expect(outcome).toStrictEqual({
    conclusion: 'failure',
    title: '1 findings are open.',
    summary: `1 findings are open.\n- \`1111111111111111\` Await the write: only a repo admin gives accepted-risk`,
    open: [
      {
        id: '1111111111111111',
        title: 'Await the write',
        reason: 'only a repo admin gives accepted-risk',
      },
    ],
  });
});

test('it keeps a finding deferred to a deleted issue open', async () => {
  const ctx = await setupTest();

  await githubCollections.pullRequests.create({ owner: 'example', repo: 'app', number: 5 });

  const root = await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
    body: '<!-- noslop:finding {"id":"1111111111111111","title":"Await the write","path":"src/a.ts","lens":"correctness","severity":"P2","riskClass":null,"writtenByChange":false} -->',
  });

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: 'dev',
    inReplyToID: root.id,
    body: 'deferred #12',
  });

  githubNetwork.use(
    http.get(`${GITHUB_API_URL}/repos/:owner/:repo/issues/12`, () =>
      HttpResponse.json({ message: 'This issue was deleted', status: '410' }, { status: 410 }),
    ),
  );

  const outcome = await ctx.runCheck();

  expect(outcome).toStrictEqual({
    conclusion: 'failure',
    title: '1 findings are open.',
    summary: `1 findings are open.\n- \`1111111111111111\` Await the write: the issue #12 does not exist or is this pull request`,
    open: [
      {
        id: '1111111111111111',
        title: 'Await the write',
        reason: 'the issue #12 does not exist or is this pull request',
      },
    ],
  });
});

test.each([
  ['#5'],
  ['example/app#5'],
  ['example/old-app#5'],
  ['https://github.com/example/app/issues/5'],
])(
  'it keeps a finding deferred to its own pull request as %s open, under a former repo name too',
  async (reference) => {
    const ctx = await setupTest();

    await githubCollections.pullRequests.create({ owner: 'example', repo: 'app', number: 5 });

    const root = await githubCollections.reviewComments.create({
      owner: 'example',
      repo: 'app',
      number: 5,
      authorLogin: STUB_APP_LOGIN,
      authorType: 'Bot',
      body: '<!-- noslop:finding {"id":"1111111111111111","title":"Await the write","path":"src/a.ts","lens":"correctness","severity":"P2","riskClass":null,"writtenByChange":false} -->',
    });

    await githubCollections.reviewComments.create({
      owner: 'example',
      repo: 'app',
      number: 5,
      authorLogin: 'dev',
      inReplyToID: root.id,
      body: `deferred ${reference}`,
    });

    githubNetwork.use(
      http.get(`${GITHUB_API_URL}/repos/:owner/:repo/issues/5`, () =>
        HttpResponse.json({ id: 501, number: 5, title: 'feat: add it', pull_request: {} }),
      ),
    );

    const outcome = await ctx.runCheck();

    expect(outcome).toStrictEqual({
      conclusion: 'failure',
      title: '1 findings are open.',
      summary: `1 findings are open.\n- \`1111111111111111\` Await the write: the issue ${reference} does not exist or is this pull request`,
      open: [
        {
          id: '1111111111111111',
          title: 'Await the write',
          reason: `the issue ${reference} does not exist or is this pull request`,
        },
      ],
    });
  },
);

test('it takes a deferral to an issue with the same number in another repo', async () => {
  const ctx = await setupTest();

  await githubCollections.pullRequests.create({ owner: 'example', repo: 'app', number: 5 });
  await githubCollections.issues.create({ owner: 'example', repo: 'docs', number: 5 });

  const root = await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
    body: '<!-- noslop:finding {"id":"1111111111111111","title":"Await the write","path":"src/a.ts","lens":"correctness","severity":"P2","riskClass":null,"writtenByChange":false} -->',
  });

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: 'dev',
    inReplyToID: root.id,
    body: 'deferred example/docs#5',
  });

  const outcome = await ctx.runCheck();

  expect(outcome).toStrictEqual({
    conclusion: 'success',
    title: 'No open finding (1)',
    summary: '',
    open: [],
  });
});

test('it takes a deferral to a pull request with the same number in another repo', async () => {
  const ctx = await setupTest();

  await githubCollections.pullRequests.create({ owner: 'example', repo: 'app', number: 5 });

  const root = await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: STUB_APP_LOGIN,
    authorType: 'Bot',
    body: '<!-- noslop:finding {"id":"1111111111111111","title":"Await the write","path":"src/a.ts","lens":"correctness","severity":"P2","riskClass":null,"writtenByChange":false} -->',
  });

  await githubCollections.reviewComments.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    authorLogin: 'dev',
    inReplyToID: root.id,
    body: 'deferred example/docs#5',
  });

  githubNetwork.use(
    http.get(`${GITHUB_API_URL}/repos/example/app/issues/5`, () =>
      HttpResponse.json({ id: 501, number: 5, title: 'feat: add it', pull_request: {} }),
    ),
    http.get(`${GITHUB_API_URL}/repos/example/docs/issues/5`, () =>
      HttpResponse.json({ id: 502, number: 5, title: 'docs: explain it', pull_request: {} }),
    ),
  );

  const outcome = await ctx.runCheck();

  expect(outcome).toStrictEqual({
    conclusion: 'success',
    title: 'No open finding (1)',
    summary: '',
    open: [],
  });
});
