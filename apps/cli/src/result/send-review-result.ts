import type { Logger } from '@logtape/logtape';
import type { Finding, ReviewResult } from '@noslop/contract';
import { reviewResultSchema } from '@noslop/contract';
import type { GitHubConnection } from '@noslop/github';
import { createGitHubReporter } from '@noslop/github';
import { readDeferralPolicy } from '../config/read-deferral-policy';
import { verifyReviewResult } from './verify-review-result';

export interface SendDependencies {
  loadConnection: () => Promise<GitHubConnection>;
  logger: Logger;
}

export interface SentReview {
  result: ReviewResult;
  outcome: 'posted' | 'already-posted' | 'replaced';
  unposted: readonly Finding[];
}

export async function sendReviewResult(
  input: unknown,
  deps: SendDependencies,
  shouldVerify: boolean,
): Promise<SentReview> {
  const result = shouldVerify
    ? await verifyBeforeSend(input, deps.loadConnection)
    : reviewResultSchema.parse(input);

  if (result.pullRequest === null) {
    throw new Error(
      'the result reviews no pull request, so it has nowhere to post: review with --pr',
    );
  }

  const connection = await deps.loadConnection();

  if (connection.auth !== 'app') {
    throw new Error(
      'posting needs the App: set NOSLOP_GITHUB_APP_ID, NOSLOP_GITHUB_APP_PRIVATE_KEY and NOSLOP_GITHUB_APP_INSTALLATION_ID',
    );
  }

  const sent: Omit<SentReview, 'result'> = { outcome: 'posted', unposted: [] };

  const reporter = createGitHubReporter({
    loadConnection: deps.loadConnection,
    readDeferralPolicy: (pr) => readDeferralPolicy(deps.loadConnection, pr),
    recordSkippedReview: (skipped) => {
      sent.outcome =
        skipped.unposted.length > 0 && skipped.isReplaced ? 'replaced' : 'already-posted';

      sent.unposted = skipped.unposted;
    },
  });

  await reporter.report(result, { logger: deps.logger, options: {} });

  if (sent.outcome === 'already-posted' && sent.unposted.length > 0) {
    throw new Error(
      `another review of the pull request already posted, so noslop skipped this one and ${sent.unposted.length} of its findings are not on the pull request: review it again with --full and send that result`,
    );
  }

  return { result, ...sent };
}

async function verifyBeforeSend(
  input: unknown,
  loadConnection: () => Promise<GitHubConnection>,
): Promise<ReviewResult> {
  try {
    return await verifyReviewResult(input, loadConnection);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    throw new Error(`noslop posts only a verified result, so it refuses this one: ${reason}`, {
      cause: error,
    });
  }
}
