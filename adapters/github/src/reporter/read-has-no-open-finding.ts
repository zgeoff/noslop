import type { Disposition, PullRequestRef, ReviewResult } from '@noslop/contract';
import { readGitHubCheck } from '../check/read-github-check';
import type { GitHubConnection } from '../connection/create-github-connection';
import type { ReadDeferralPolicy } from '../dispositions/deferral-policy';
import type { PullRequestState } from '../pull-request/read-pull-request-state';

export interface OpenFindingsRun {
  state: PullRequestState;
  result: ReviewResult;
  dispositions: readonly Disposition[];
  readDeferralPolicy: ReadDeferralPolicy;
}

// read only for a `--fixes-only` run that judged nothing, the one run whose summary it decides
export async function readHasNoOpenFinding(
  connection: GitHubConnection,
  pr: PullRequestRef,
  run: OpenFindingsRun,
): Promise<boolean> {
  const judged = (run.result.fixChecks ?? []).length + (run.result.unjudgedFixes ?? []).length;

  if (run.result.fixesOnly !== true || judged > 0) {
    return false;
  }

  const policy = await run.readDeferralPolicy(pr);

  // the check that follows the post refuses a moved base, after the comments are recorded
  if (policy.baseRef !== run.state.baseRef) {
    return false;
  }

  const outcome = await readGitHubCheck(connection, pr, {
    policy,
    state: run.state,
    dispositions: run.dispositions,
  });

  return outcome.conclusion === 'success';
}
