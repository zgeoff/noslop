import type { PullRequestRef } from '@noslop/contract';
import { z } from 'zod';
import type { GitHubClient } from '../connection/create-github-connection';

export interface ReviewThread {
  id: string;
  isResolved: boolean;

  rootCommentID: string | null;
}

// GitHub serves at most 100 threads a page
const REVIEW_THREADS_QUERY = `
  query ($owner: String!, $repo: String!, $number: Int!, $after: String) {
    repository(owner: $owner, name: $repo) {
      pullRequest(number: $number) {
        reviewThreads(first: 100, after: $after) {
          nodes {
            id
            isResolved
            comments(first: 1) {
              nodes {
                fullDatabaseId
              }
            }
          }
          pageInfo {
            hasNextPage
            endCursor
          }
        }
      }
    }
  }
`;

const rootCommentSchema = z.object({ fullDatabaseId: z.string().nullable() });

const threadNodeSchema = z.object({
  id: z.string(),
  isResolved: z.boolean(),
  comments: z.object({ nodes: z.array(rootCommentSchema) }),
});

const pageInfoSchema = z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() });
const threadsSchema = z.object({ nodes: z.array(threadNodeSchema), pageInfo: pageInfoSchema });

const threadsPageSchema = z.object({
  repository: z.object({ pullRequest: z.object({ reviewThreads: threadsSchema }) }),
});

export async function readReviewThreads(
  client: GitHubClient,
  pr: PullRequestRef,
): Promise<ReviewThread[]> {
  const threads: ReviewThread[] = [];
  let after: string | null = null;

  for (;;) {
    const answer: unknown = await client.graphql(REVIEW_THREADS_QUERY, {
      owner: pr.owner,
      repo: pr.repo,
      number: pr.number,
      after,
    });

    const page = threadsPageSchema.parse(answer).repository.pullRequest.reviewThreads;

    threads.push(...page.nodes.map((node) => toReviewThread(node)));

    if (!page.pageInfo.hasNextPage || page.pageInfo.endCursor === null) {
      return threads;
    }

    after = page.pageInfo.endCursor;
  }
}

function toReviewThread(node: z.infer<typeof threadNodeSchema>): ReviewThread {
  return {
    id: node.id,
    isResolved: node.isResolved,
    rootCommentID: node.comments.nodes[0]?.fullDatabaseId ?? null,
  };
}
