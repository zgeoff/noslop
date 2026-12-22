import { getLogger } from '@logtape/logtape';
import type { ReviewResult } from '@noslop/contract';
import type { AppOptions } from './context/app-options';
import { createGitHubConnectionLoader } from './context/create-github-connection-loader';
import { sendReviewResult } from './result/send-review-result';

export type { AppOptions } from './context/app-options';

export interface PostOptions extends AppOptions {
  verify?: boolean;
}

export async function sendResult(input: unknown, options: PostOptions): Promise<ReviewResult> {
  const sent = await sendReviewResult(
    input,
    {
      loadConnection: createGitHubConnectionLoader(options.env).load,
      logger: getLogger(['noslop']),
    },
    options.verify ?? true,
  );

  return sent.result;
}
