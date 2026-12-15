import { expect, test } from 'bun:test';
import { githubCollections } from './github-collections';
import { GITHUB_GRAPHQL_URL } from './github-graphql-handlers';
import { GITHUB_API_URL } from './github-handlers';

test('it starts a review thread at each comment of a posted review', async () => {
  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1, 2],
  });

  await fetch(`${GITHUB_API_URL}/repos/example/app/pulls/5/reviews`, {
    method: 'POST',
    body: JSON.stringify({
      commit_id: 'b'.repeat(40),
      event: 'COMMENT',
      comments: [1, 2].map((line) => ({ path: 'src/a.ts', line, body: `line ${line}` })),
    }),
  });

  const response = await fetch(GITHUB_GRAPHQL_URL, {
    method: 'POST',
    body: JSON.stringify({
      query: 'query { repository { pullRequest { reviewThreads { nodes { id } } } } }',
      variables: { owner: 'example', repo: 'app', number: 5 },
    }),
  });

  const answer: unknown = await response.json();

  const ids = githubCollections.reviewComments.all().map((comment) => comment.id);

  expect(answer).toStrictEqual({
    data: {
      repository: {
        pullRequest: {
          reviewThreads: {
            nodes: ids.map((id) => ({
              id: expect.stringMatching(/^PRRT_/u),
              isResolved: false,
              comments: { nodes: [{ fullDatabaseId: `${id}` }] },
            })),
            pageInfo: { hasNextPage: false, endCursor: '100' },
          },
        },
      },
    },
  });
});

test('it starts a review thread at a review comment posted alone', async () => {
  await githubCollections.pullFiles.create({
    owner: 'example',
    repo: 'app',
    number: 5,
    path: 'src/a.ts',
    lines: [1],
  });

  await fetch(`${GITHUB_API_URL}/repos/example/app/pulls/5/comments`, {
    method: 'POST',
    body: JSON.stringify({ commit_id: 'b'.repeat(40), path: 'src/a.ts', line: 1, body: 'x' }),
  });

  const threads = githubCollections.reviewThreads.all().map((thread) => ({
    number: thread.number,
    rootCommentID: thread.rootCommentID,
    isResolved: thread.isResolved,
  }));

  expect(threads).toStrictEqual([
    {
      number: 5,
      rootCommentID: githubCollections.reviewComments.all()[0]?.id ?? -1,
      isResolved: false,
    },
  ]);
});

test('it serves the review threads of a pull request in pages of 100 from the cursor', async () => {
  for (let id = 1; id <= 101; id += 1) {
    await githubCollections.reviewThreads.create({ number: 5, rootCommentID: id });
  }

  const response = await fetch(GITHUB_GRAPHQL_URL, {
    method: 'POST',
    body: JSON.stringify({
      query: 'query { repository { pullRequest { reviewThreads { nodes { id } } } } }',
      variables: { owner: 'example', repo: 'app', number: 5, after: '100' },
    }),
  });

  const answer: unknown = await response.json();

  expect(answer).toMatchObject({
    data: {
      repository: {
        pullRequest: {
          reviewThreads: {
            nodes: [{ comments: { nodes: [{ fullDatabaseId: '101' }] } }],
            pageInfo: { hasNextPage: false },
          },
        },
      },
    },
  });
});

test.each([
  { mutation: 'resolveReviewThread', from: false, to: true },
  { mutation: 'unresolveReviewThread', from: true, to: false },
])('it sets a thread resolved to $to on $mutation', async (row) => {
  const thread = await githubCollections.reviewThreads.create({
    number: 5,
    rootCommentID: 1,
    isResolved: row.from,
  });

  const response = await fetch(GITHUB_GRAPHQL_URL, {
    method: 'POST',
    body: JSON.stringify({
      query: `mutation ($threadID: ID!) { ${row.mutation}(input: { threadId: $threadID }) { thread { id } } }`,
      variables: { threadID: thread.id },
    }),
  });

  const answer: unknown = await response.json();

  expect(answer).toStrictEqual({
    data: { [row.mutation]: { thread: { id: thread.id, isResolved: row.to } } },
  });

  expect(githubCollections.reviewThreads.all()[0]?.isResolved).toBe(row.to);
});

test('it answers a mutation on an unknown thread with a NOT_FOUND error and HTTP 200', async () => {
  const response = await fetch(GITHUB_GRAPHQL_URL, {
    method: 'POST',
    body: JSON.stringify({
      query:
        'mutation ($threadID: ID!) { resolveReviewThread(input: { threadId: $threadID }) { thread { id } } }',
      variables: { threadID: 'PRRT_missing' },
    }),
  });

  const answer: unknown = await response.json();

  expect({ status: response.status, answer }).toMatchObject({
    status: 200,
    answer: { data: null, errors: [{ type: 'NOT_FOUND' }] },
  });
});

test('it refuses a mutation that a test lists as refused with HTTP 200 and the error, and leaves the thread as it is', async () => {
  const thread = await githubCollections.reviewThreads.create({ number: 5, rootCommentID: 1 });

  await githubCollections.graphQLRefusals.create({
    mutation: 'resolveReviewThread',
    type: 'FORBIDDEN',
    message: 'Resource not accessible by integration',
  });

  const response = await fetch(GITHUB_GRAPHQL_URL, {
    method: 'POST',
    body: JSON.stringify({
      query:
        'mutation ($threadID: ID!) { resolveReviewThread(input: { threadId: $threadID }) { thread { id } } }',
      variables: { threadID: thread.id },
    }),
  });

  const answer: unknown = await response.json();

  expect({ status: response.status, answer }).toStrictEqual({
    status: 200,
    answer: {
      data: null,
      errors: [{ type: 'FORBIDDEN', message: 'Resource not accessible by integration' }],
    },
  });

  expect(githubCollections.reviewThreads.all()[0]?.isResolved).toBeFalse();
});
