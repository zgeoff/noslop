import type { Finding } from '@noslop/contract';
import { formatFindingLine } from '@noslop/github';
import { match } from 'ts-pattern';
import type { CLIContext } from '../context/cli-context';
import { loadResultFile } from './load-result-file';
import { sendReviewResult } from './send-review-result';

export interface PostValues {
  file: string;

  verify: boolean;
}

export async function runPostCommand(values: PostValues, ctx: CLIContext): Promise<number> {
  const input = await loadResultFile(ctx, values.file);

  const sent = await sendReviewResult(
    input,
    { loadConnection: ctx.loadGitHubConnection, logger: ctx.logger },
    values.verify,
  );

  const result = sent.result;
  const pr = result.pullRequest;
  const target = pr === null ? result.repo : `${pr.owner}/${pr.repo}#${pr.number}`;
  const review = `the review of ${result.head.slice(0, 12)}`;

  const outcome = match(sent.outcome)
    .with('posted', () => `posted ${review} to ${target}`)
    .with(
      'already-posted',
      () =>
        `skipped ${review}, because a later review already posted to ${target}; no finding is missing`,
    )
    .with(
      'replaced',
      () =>
        `skipped ${review}, because a review of a newer push to ${target} replaced it\n${formatUnposted(sent.unposted)}`,
    )
    .exhaustive();

  ctx.writeStdout(`noslop post: ${outcome}\n`);

  return 0;
}

function formatUnposted(findings: readonly Finding[]): string {
  return [
    `${findings.length} of its findings are not on the pull request, and the newer review may not have read their files; run a --full review to check for them:`,
    ...findings.map((finding) => `- ${formatFindingLine(finding)}`),
  ].join('\n');
}
