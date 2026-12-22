import { join } from 'node:path';
import type { Runner } from '@noslop/runner';
import type { ReviewFiles } from '../types';
import { NO_HOOK_FLAGS } from './constants';

export interface AgentConfigOptions {
  runner: Runner;
  files: Pick<ReviewFiles, 'remove'>;

  worktree: string;

  paths: readonly string[];
}

export async function removeAgentConfig(options: AgentConfigOptions): Promise<void> {
  if (options.paths.length === 0) {
    return;
  }

  // the removal goes by path, so it also covers a name that git spells another way on a disk that
  // ignores case
  await Promise.all(
    options.paths.map((path) => options.files.remove(join(options.worktree, path))),
  );

  // git quotes a name that is not plain ASCII, so its bytes survive the trip through a string
  const listed = await runGit(options, [
    'ls-files',
    '--',
    ...options.paths.map((path) => `:(top,icase,literal)${path}`),
  ]);

  if (listed === '') {
    return;
  }

  // git would otherwise show each removed file as deleted by the change under review
  await runGit(options, ['update-index', '--skip-worktree', '--stdin'], listed);
}

async function runGit(
  options: AgentConfigOptions,
  args: readonly string[],
  stdin?: string,
): Promise<string> {
  const result = await options.runner.run(
    ['git', ...NO_HOOK_FLAGS, '-c', 'core.quotePath=true', ...args],
    {
      cwd: options.worktree,
      ...(stdin === undefined ? {} : { stdin }),
    },
  );

  if (result.exitCode !== 0) {
    throw new Error(`git ${args[0]} failed in the review worktree: ${result.stderr.trim()}`);
  }

  return result.stdout;
}
