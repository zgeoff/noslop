import type { Runner } from '@noslop/runner';

export interface GitRepo {
  runner: Runner;
  repoDir: string;
}

export async function readGitText(repo: GitRepo, args: readonly string[]): Promise<string> {
  const result = await repo.runner.run(['git', ...args], { cwd: repo.repoDir });

  if (result.exitCode !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim()}`);
  }

  return result.stdout.trim();
}
