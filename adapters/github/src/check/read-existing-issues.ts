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
    const response = await client.request('GET /repos/{owner}/{repo}/issues/{issue_number}', {
      owner: issue.owner,
      repo: issue.repo,
      issue_number: issue.number,
    });

    // the endpoint serves a pull request too, and follows a renamed repo, so the names in the answer
    // can differ from the pull request's own
    return response.data.pull_request === undefined || response.data.number !== pr.number;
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
