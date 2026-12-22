import type { Disposition, PullRequestRef } from '@noslop/contract';
import type { GitHubClient } from '../connection/create-github-connection';

export async function readExistingIssues(
  client: GitHubClient,
  pr: PullRequestRef,
  dispositions: readonly Disposition[],
  issueKeys: readonly string[],
): Promise<Set<string>> {
  const values = new Set(
    dispositions.filter((item) => item.kind === 'deferred').map((item) => item.value),
  );

  const existing = new Set<string>();

  for (const value of values) {
    const issue = parseIssueRef(value, pr);

    if (issue === null) {
      if (isIssueKey(value, issueKeys)) {
        existing.add(value);
      }

      continue;
    }

    const found = await probeIssue(client, issue, pr);

    if (found) {
      existing.add(value);
    }
  }

  return existing;
}

interface IssueRef {
  owner: string;
  repo: string;
  number: number;
}

function parseIssueRef(value: string, pr: PullRequestRef): IssueRef | null {
  const token = value.split(/\s/u, 1)[0] ?? '';

  const url =
    /^https:\/\/github\.com\/(?<owner>[\w.-]+)\/(?<repo>[\w.-]+)\/issues\/(?<number>\d+)$/u.exec(
      token,
    );

  const short = /^(?:(?<owner>[\w.-]+)\/(?<repo>[\w.-]+))?#(?<number>\d+)$/u.exec(token);
  const groups = url?.groups ?? short?.groups;

  if (groups === undefined) {
    return null;
  }

  return {
    owner: groups['owner'] ?? pr.owner,
    repo: groups['repo'] ?? pr.repo,
    number: Number(groups['number']),
  };
}

function isIssueKey(value: string, issueKeys: readonly string[]): boolean {
  const token = value.split(/\s/u, 1)[0] ?? '';

  return issueKeys.some((pattern) => new RegExp(pattern, 'u').test(token));
}

async function probeIssue(
  client: GitHubClient,
  issue: IssueRef,
  pr: PullRequestRef,
): Promise<boolean> {
  try {
    const route = 'GET /repos/{owner}/{repo}/issues/{issue_number}';

    const answer = await client.request(route, {
      owner: issue.owner,
      repo: issue.repo,
      issue_number: issue.number,
    });

    if (answer.data.pull_request === undefined || answer.data.number !== pr.number) {
      return true;
    }

    // the endpoint follows a renamed repo, so only the id tells whether 2 names give one pull request
    const own = await client.request(route, {
      owner: pr.owner,
      repo: pr.repo,
      issue_number: pr.number,
    });

    return answer.data.id !== own.data.id;
  } catch (error) {
    if (isMissing(error)) {
      return false;
    }

    throw error;
  }
}

// GitHub answers 410 for an issue that was deleted
function isMissing(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    (error.status === 404 || error.status === 410)
  );
}
