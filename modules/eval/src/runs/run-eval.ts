import { join, resolve } from 'node:path';
import type { ReviewFiles } from '@noslop/review';
import {
  NO_HOOK_FLAGS,
  readWorktreeLockKey,
  removeAgentConfig,
  withWorktreeLock,
} from '@noslop/review';
import type { Runner } from '@noslop/runner';
import { runConcurrently } from '@noslop/runner';
import { toSettledResult } from '@zgeoff/std';
import type { Case } from '../corpus/case';
import type { CaseReview, CaseReviewer, CaseRun } from '../types';

export interface RunEvalOptions {
  cases: readonly Case[];
  reviewer: CaseReviewer;
  runner: Runner;
  files: Pick<ReviewFiles, 'remove'>;
  workDir: string;

  parallel: number;

  onCase?: (run: CaseRun) => void;
}

export function runEval(options: RunEvalOptions): Promise<CaseRun[]> {
  return runConcurrently(options.cases, options.parallel, async (corpusCase) => {
    const worktree = resolve(join(options.workDir, `${corpusCase.id}-${options.reviewer.id}`));

    const review = await runCaseReview(corpusCase, worktree, options);

    const run = { caseID: corpusCase.id, review };

    options.onCase?.(run);

    return run;
  });
}

async function runCaseReview(
  corpusCase: Case,
  worktree: string,
  options: RunEvalOptions,
): Promise<CaseReview> {
  if (options.reviewer.needsWorktree === false) {
    return settleReview(options.reviewer.reviewCase(corpusCase, corpusCase.repo));
  }

  const lockKey = await readWorktreeLockKey(options.runner, corpusCase.repo);

  const added = await toSettledResult(
    withWorktreeLock(lockKey, () =>
      options.runner.run(
        [
          'git',
          ...NO_HOOK_FLAGS,
          'worktree',
          'add',
          '--detach',
          '--force',
          worktree,
          corpusCase.head,
        ],
        {
          cwd: corpusCase.repo,
        },
      ),
    ),
  );

  if (added.status === 'rejected' || added.value.exitCode !== 0) {
    return buildFailedReview();
  }

  const review = await settleReview(reviewWorktree(corpusCase, worktree, options));

  await withWorktreeLock(lockKey, () =>
    options.runner.run(['git', 'worktree', 'remove', '--force', worktree], {
      cwd: corpusCase.repo,
    }),
  );

  return review;
}

async function settleReview(review: Promise<CaseReview>): Promise<CaseReview> {
  const settled = await toSettledResult(review);

  return settled.status === 'fulfilled' ? settled.value : buildFailedReview();
}

function buildFailedReview(): CaseReview {
  return {
    findings: [],
    failed: true,
    tokens: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 },
    durationMs: 0,
    calls: 0,
    depth: null,
  };
}

async function reviewWorktree(
  corpusCase: Case,
  worktree: string,
  options: RunEvalOptions,
): Promise<CaseReview> {
  await removeAgentConfig({
    runner: options.runner,
    files: options.files,
    worktree,
    paths: options.reviewer.agentConfigPaths ?? [],
  });

  return options.reviewer.reviewCase(corpusCase, worktree);
}
