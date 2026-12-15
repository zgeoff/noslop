import type { GitHubClient } from '../connection/create-github-connection';

const RESOLVE_MUTATION = `
  mutation ($threadID: ID!) {
    resolveReviewThread(input: { threadId: $threadID }) {
      thread {
        id
      }
    }
  }
`;

const UNRESOLVE_MUTATION = `
  mutation ($threadID: ID!) {
    unresolveReviewThread(input: { threadId: $threadID }) {
      thread {
        id
      }
    }
  }
`;

export async function writeThreadResolution(
  client: GitHubClient,
  threadID: string,
  isResolved: boolean,
): Promise<void> {
  const mutation = isResolved ? RESOLVE_MUTATION : UNRESOLVE_MUTATION;

  await client.graphql(mutation, { threadID });
}
