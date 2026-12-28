import { resolve } from 'node:path';
import type { Runner } from '@noslop/runner';
import { toSettledResult } from '@zgeoff/std';

// git keeps the worktree entries in the common dir, which every folder and linked worktree of a repo
// shares; git prints it relative to the folder it runs in, because --path-format=absolute needs git
// 2.31
export async function readWorktreeLockKey(runner: Runner, repoDir: string): Promise<string> {
  const looked = await toSettledResult(
    runner.run(['git', 'rev-parse', '--git-common-dir'], { cwd: repoDir }),
  );

  if (looked.status === 'rejected' || looked.value.exitCode !== 0) {
    return resolve(repoDir);
  }

  return resolve(repoDir, looked.value.stdout.trim());
}
