import { join } from 'node:path';
import type { Logger } from '@logtape/logtape';
import type { ReviewConfig } from '@noslop/contract';
import type { Runner } from '@noslop/runner';
import type { ReviewFiles } from '../types';
import { NO_HOOK_FLAGS } from './constants';
import { removeAgentConfig } from './remove-agent-config';
import { removeReviewWorktree } from './remove-review-worktree';
import { withWorktreeLock } from './with-worktree-lock';

export interface ReviewWorktreeOptions {
  runner: Runner;
  files: Pick<ReviewFiles, 'remove'>;
  repoDir: string;
  lockKey: string;

  worktree: string;
  head: string;
  config: ReviewConfig;

  agentConfigPaths: readonly string[];
  logger: Logger;
}

export async function createReviewWorktree(options: ReviewWorktreeOptions): Promise<void> {
  const result = await withWorktreeLock(options.lockKey, () =>
    options.runner.run(
      ['git', ...NO_HOOK_FLAGS, 'worktree', 'add', '--detach', options.worktree, options.head],
      { cwd: options.repoDir },
    ),
  );

  if (result.exitCode !== 0) {
    throw new Error(`git worktree add failed: ${result.stderr.trim()}`);
  }

  try {
    await removeSecretFiles(options);

    await removeAgentConfig({
      runner: options.runner,
      files: options.files,
      worktree: options.worktree,
      paths: options.agentConfigPaths,
    });
  } catch (error) {
    await removeReviewWorktree(options);

    throw error;
  }
}

async function removeSecretFiles(options: ReviewWorktreeOptions): Promise<void> {
  const globs = (options.config.riskClasses['secrets']?.paths ?? []).map(
    (glob) => new Bun.Glob(glob),
  );

  if (globs.length === 0) {
    return;
  }

  const listed = await options.runner.run(['git', 'ls-files', '-z'], { cwd: options.worktree });

  const secrets = listed.stdout
    .split('\0')
    .filter((path) => path !== '' && globs.some((glob) => glob.match(path)));

  // a submodule lists as one path and checks out as a folder, so the removal is recursive
  await Promise.all(secrets.map((path) => options.files.remove(join(options.worktree, path))));
}
