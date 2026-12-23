import type { FixEvidence } from './build-fix-check-prompt';
import { readGitText } from './read-git-text';
import type { AnsweredFix, FixChecksInput } from './run-fix-checks';

export async function readPullRequestEvidence(
  input: FixChecksInput,
  fix: AnsweredFix,
  netDiff: string,
): Promise<FixEvidence | null> {
  const isWholeDiff = netDiff.length <= input.maxFileChars;

  const diff = isWholeDiff
    ? netDiff
    : await readGitText(input, [
        '--literal-pathspecs',
        'diff',
        '--no-color',
        '--no-ext-diff',
        '--no-renames',
        input.mergeBase,
        input.head,
        '--',
        fix.path,
      ]);

  if (diff.length > input.maxFileChars) {
    return null;
  }

  const evidence = { kind: 'pull-request' as const, diff, isWholeDiff };

  if (fix.reason !== undefined) {
    return evidence;
  }

  const sinceDiff = await readSinceDiff(input, fix);

  return { ...evidence, sinceDiff };
}

// a fix that names no commit shows what it added only against the head that posted the finding
async function readSinceDiff(input: FixChecksInput, fix: AnsweredFix): Promise<string | null> {
  if (fix.postedHead === null) {
    return null;
  }

  // a base branch merged since that head would show its lines as added, so the pull request's own
  // files bound the diff
  const names = await readGitText(input, [
    'diff',
    '--name-only',
    '-z',
    '--no-renames',
    input.mergeBase,
    input.head,
  ]);

  const changed = names.split('\0').filter((name) => name !== '');

  for (const paths of [[...new Set([...changed, fix.path])], [fix.path]]) {
    const result = await input.runner.run(
      [
        'git',
        '--literal-pathspecs',
        'diff',
        '--no-color',
        '--no-ext-diff',
        '--no-renames',
        fix.postedHead,
        input.head,
        '--',
        ...paths,
      ],
      { cwd: input.repoDir },
    );

    // the repo can lack the head that posted the finding
    if (result.exitCode !== 0) {
      return null;
    }

    const diff = result.stdout.trim();

    if (diff.length <= input.maxFileChars) {
      return diff;
    }
  }

  return null;
}
