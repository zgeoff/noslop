import { HttpResponse, http } from 'msw';
import { z } from 'zod';
import { githubCollections } from './github-collections';
import { GITHUB_API_URL } from './github-handlers';

export const GITHUB_GRAPHQL_URL = `${GITHUB_API_URL}/graphql`;
const THREADS_PER_PAGE = 100;

const requestSchema = z.object({
  query: z.string(),
  variables: z.record(z.string(), z.unknown()).default({}),
});

const threadsVariablesSchema = z.object({
  owner: z.string(),
  repo: z.string(),
  number: z.int(),
  after: z.string().nullable().optional(),
});

const threadVariablesSchema = z.object({ threadID: z.string() });

// GitHub answers every GraphQL request at the one URL, so the handler reads the operation from the
// query text.
export const githubGraphQLHandlers = [
  http.post(GITHUB_GRAPHQL_URL, async (info) => {
    const body: unknown = await info.request.json();

    const request = requestSchema.parse(body);

    if (/\bunresolveReviewThread\b/u.test(request.query)) {
      return writeResolveAnswer('unresolveReviewThread', request.variables, false);
    }

    if (/\bresolveReviewThread\b/u.test(request.query)) {
      return writeResolveAnswer('resolveReviewThread', request.variables, true);
    }

    if (/\breviewThreads\b/u.test(request.query)) {
      return buildThreadsAnswer(request.variables);
    }

    return buildGraphQLError('UNPROCESSABLE', 'the stand-in answers no such query');
  }),
];

function buildThreadsAnswer(variables: Record<string, unknown>) {
  const params = threadsVariablesSchema.parse(variables);

  const threads = githubCollections.reviewThreads.findMany((query) =>
    query.where({ owner: params.owner, repo: params.repo, number: params.number }),
  );

  const start = params.after === undefined || params.after === null ? 0 : Number(params.after);
  const end = start + THREADS_PER_PAGE;

  return HttpResponse.json({
    data: {
      repository: {
        pullRequest: {
          reviewThreads: {
            nodes: threads.slice(start, end).map((thread) => ({
              id: thread.id,
              isResolved: thread.isResolved,
              comments: { nodes: [{ fullDatabaseId: `${thread.rootCommentID}` }] },
            })),
            pageInfo: { hasNextPage: end < threads.length, endCursor: `${end}` },
          },
        },
      },
    },
  });
}

async function writeResolveAnswer(
  mutation: string,
  variables: Record<string, unknown>,
  isResolved: boolean,
) {
  const params = threadVariablesSchema.parse(variables);
  const refusal = githubCollections.graphQLRefusals.findFirst((query) => query.where({ mutation }));

  if (refusal !== undefined) {
    return buildGraphQLError(refusal.type, refusal.message);
  }

  const thread = await githubCollections.reviewThreads.update(
    (query) => query.where({ id: params.threadID }),
    {
      data(record) {
        record.isResolved = isResolved;
      },
    },
  );

  if (thread === undefined) {
    return buildGraphQLError(
      'NOT_FOUND',
      `Could not resolve to a node with the global id of '${params.threadID}'`,
    );
  }

  return HttpResponse.json({
    data: { [mutation]: { thread: { id: thread.id, isResolved: thread.isResolved } } },
  });
}

// GitHub answers a refused GraphQL request with HTTP 200 and the reason in `errors`
function buildGraphQLError(type: string, message: string) {
  return HttpResponse.json({ data: null, errors: [{ type, message }] });
}
