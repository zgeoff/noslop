import type { ReviewWorktreeOptions } from './create-review-worktree';
import { withWorktreeLock } from './with-worktree-lock';

export async function removeReviewWorktree(options: ReviewWorktreeOptions): Promise<void> {
  const result = await withWorktreeLock(options.repoDir, () =>
    options.runner.run(['git', 'worktree', 'remove', '--force', options.worktree], {
      cwd: options.repoDir,
    }),
  );

  if (result.exitCode !== 0) {
    options.logger.warn('git could not remove the worktree {worktree}: {stderr}', {
      worktree: options.worktree,
      stderr: result.stderr.trim(),
    });
  }
}
