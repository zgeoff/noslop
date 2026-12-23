import type { Logger } from '@logtape/logtape';
import type {
  CallLens,
  CallRecord,
  Criterion,
  FailedCall,
  FindingLens,
  FixCheck,
  NotReviewedFile,
  ReviewAdapter,
  UnjudgedFix,
} from '@noslop/contract';
import { isAdminOnlyRisk } from '@noslop/contract';
import type { Runner } from '@noslop/runner';
import { buildLimitedRunner } from '@noslop/runner';
import { z } from 'zod';
import type { FixCheckPromptInput, FixEvidence } from './build-fix-check-prompt';
import { buildFixCheckPrompt } from './build-fix-check-prompt';
import { buildReasonCheckPrompt } from './build-reason-check-prompt';
import { checkStaticFix } from './check-static-fix';
import type { FixGroup } from './collect-fix-groups';
import { collectFixGroups } from './collect-fix-groups';
import { findHeadAnchor } from './find-head-anchor';
import type { FixPart } from './format-fix-part';
import { pickFixParts } from './pick-fix-parts';
import { readLaterHunks } from './read-later-hunks';
import { runReasonCall } from './run-reason-call';
import type { StaticRecheck, StaticRecheckOptions } from './run-static-recheck';
import { runStaticRecheck } from './run-static-recheck';
import { toJudgedAnswer } from './to-judged-answer';

export interface AnsweredReason {
  kind: 'not-a-defect' | 'accepted-risk';
  text: string;
}

export interface AnsweredFix {
  id: string;
  title: string;
  lens: FindingLens;
  path: string;

  line: number | null;

  comment: string;

  postedHead: string | null;

  commit: string | null;

  // set for an answer that gives a reason in place of a fix
  reason?: AnsweredReason;

  criterion?: Criterion | null;
}

export interface FixChecksInput {
  runner: Runner;
  repoDir: string;
  head: string;

  mergeBase: string;
  title: string;
  body: string;
  fixes: readonly AnsweredFix[];
  maxFileChars: number;
  maxCallChars: number;
  adapter: ReviewAdapter;
  tempDir: string;
  logger: Logger;

  staticCheck: StaticRecheckOptions;

  vision?: string | null;
}

export interface FixChecksRun {
  checks: FixCheck[];
  records: CallRecord[];
  failedCalls: FailedCall[];

  unjudged: UnjudgedFix[];

  notReviewed: NotReviewedFile[];
}

// a run can judge dozens of answers whose fix commits touch hundreds of files, and a process for each
// read at once runs the host out of processes
const PROCESSES_AT_ONCE = 8;

export async function runFixChecks(options: FixChecksInput): Promise<FixChecksRun> {
  const input = { ...options, runner: buildLimitedRunner(options.runner, PROCESSES_AT_ONCE) };
  const hasStaticFix = input.fixes.some((fix) => isStaticRecheck(fix));

  const recheck = hasStaticFix
    ? await runStaticRecheck({
        ...input.staticCheck,
        runner: input.runner,
        repoDir: input.repoDir,
        mergeBase: input.mergeBase,
        head: input.head,
        title: input.title,
        body: input.body,
      })
    : { findings: [], changeWide: [] };

  const diff = input.fixes.some((fix) => !isStaticRecheck(fix))
    ? await readGitText(input, [
        'diff',
        '--no-color',
        '--no-ext-diff',
        '--no-renames',
        input.mergeBase,
        input.head,
      ])
    : '';

  const fixCommits = await readFixCommits(input);

  const groups = collectFixGroups(input.fixes, {
    minSharedWords: input.staticCheck.config.thresholds.mergeMinSharedWords,
    commitShas: await readCommitShas(input),
    locations: await readFixLocations(input),
  });

  const outcomes = await Promise.all(
    groups.map((group) =>
      runFixCheck(input, {
        ...group,
        diff,
        recheck,
        fixCommit: group.fix.commit === null ? null : (fixCommits.get(group.fix.commit) ?? null),
      }),
    ),
  );

  const tooLarge = new Set(outcomes.flatMap((outcome) => outcome.tooLargePath ?? []));

  return {
    checks: outcomes.flatMap((outcome) => outcome.checks ?? []),
    records: outcomes.flatMap((outcome) => outcome.record ?? []),
    failedCalls: outcomes.flatMap((outcome) => outcome.failedCall ?? []),
    unjudged: outcomes.flatMap((outcome) => outcome.unjudged ?? []),
    notReviewed: [...tooLarge].map((path): NotReviewedFile => ({ path, reason: 'too-large' })),
  };
}

// static checks can tell whether a fix holds, and only a model can read a reason
function isStaticRecheck(fix: AnsweredFix): boolean {
  return fix.lens === 'static' && fix.reason === undefined;
}

async function readGitText(input: FixChecksInput, args: readonly string[]): Promise<string> {
  const result = await input.runner.run(['git', ...args], { cwd: input.repoDir });

  if (result.exitCode !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim()}`);
  }

  return result.stdout.trim();
}

interface FixCommit {
  commit: string;

  commitDiffs: FixPart[];

  headFiles: FixPart[];
}

async function readFixCommits(input: FixChecksInput): Promise<Map<string, FixCommit | null>> {
  const fixCommits = new Map<string, FixCommit | null>();

  for (const fix of input.fixes) {
    if (fix.lens === 'static' || fix.commit === null || fixCommits.has(fix.commit)) {
      continue;
    }

    const fixCommit = await readFixCommit(input, fix.commit);

    fixCommits.set(fix.commit, fixCommit);
  }

  return fixCommits;
}

async function readFixCommit(input: FixChecksInput, commit: string): Promise<FixCommit | null> {
  const sha = await readCommitSha(input, `${commit}^{commit}`);

  const parent = sha === null ? null : await readCommitSha(input, `${sha}^1`);

  if (sha === null || parent === null) {
    return null;
  }

  const isOnBranch = await probeAncestor(input, sha, input.head);
  const isOnBase = await probeAncestor(input, sha, input.mergeBase);

  if (!isOnBranch || isOnBase) {
    return null;
  }

  const numstat = await readGitText(input, [
    'diff',
    '--numstat',
    '-z',
    '--no-renames',
    parent,
    sha,
  ]);

  const files = numstat
    .split('\0')
    .filter((entry) => entry !== '')
    .map((entry) => {
      const [added = '', , ...path] = entry.split('\t');

      return { path: path.join('\t'), isBinary: added === '-' };
    });

  const parts = await Promise.all(
    files.map(async (file) => {
      const diff = await readGitText(input, [
        '--literal-pathspecs',
        'diff',
        '--no-color',
        '--no-ext-diff',
        '--no-renames',
        parent,
        sha,
        '--',
        file.path,
      ]);

      const commitDiff: FixPart = { kind: 'commit-diff', path: file.path, text: diff };

      const headFile = await readHeadFile(input, file);

      return { commitDiff, headFile };
    }),
  );

  return {
    commit,
    commitDiffs: parts.map((part) => part.commitDiff),
    headFiles: parts.flatMap((part) => part.headFile ?? []),
  };
}

async function readCommitSha(input: FixChecksInput, revision: string): Promise<string | null> {
  const result = await input.runner.run(['git', 'rev-parse', '--verify', '--quiet', revision], {
    cwd: input.repoDir,
  });

  return result.exitCode === 0 ? result.stdout.trim() : null;
}

async function probeAncestor(
  input: FixChecksInput,
  commit: string,
  descendant: string,
): Promise<boolean> {
  const result = await input.runner.run(
    ['git', 'merge-base', '--is-ancestor', commit, descendant],
    { cwd: input.repoDir },
  );

  return result.exitCode === 0;
}

interface TouchedFile {
  path: string;
  isBinary: boolean;
}

async function readHeadFile(input: FixChecksInput, file: TouchedFile): Promise<FixPart | null> {
  const argv = file.isBinary
    ? ['git', 'cat-file', '-e', `${input.head}:${file.path}`]
    : ['git', 'show', `${input.head}:${file.path}`];

  const head = await input.runner.run(argv, { cwd: input.repoDir });

  if (head.exitCode !== 0) {
    return { kind: 'absent-file', path: file.path, text: '' };
  }

  if (file.isBinary) {
    return null;
  }

  return { kind: 'head-file', path: file.path, text: head.stdout.replace(/\n$/u, '') };
}

// an author names one commit by a short sha in one reply and the full sha in another
async function readCommitShas(input: FixChecksInput): Promise<Map<string, string>> {
  const names = new Set(
    input.fixes.flatMap((fix) =>
      fix.lens === 'static' || fix.commit === null ? [] : [fix.commit],
    ),
  );

  const shas = await Promise.all(
    [...names].map(async (name) => [name, await readCommitSha(input, `${name}^{commit}`)] as const),
  );

  return new Map(shas.flatMap(([name, sha]) => (sha === null ? [] : [[name, sha] as const])));
}

async function readFixLocations(input: FixChecksInput): Promise<Map<string, string>> {
  const locations = await Promise.all(
    input.fixes
      .filter((fix) => fix.lens !== 'static')
      .map(async (fix) => [fix.id, await readFixLocation(input, fix)] as const),
  );

  return new Map(
    locations.flatMap(([id, location]) => (location === null ? [] : [[id, location] as const])),
  );
}

async function readFixLocation(input: FixChecksInput, fix: AnsweredFix): Promise<string | null> {
  if (fix.line === null) {
    return 'file';
  }

  const line = await readTracedLine(input, fix);

  return line === null ? null : `line ${line}`;
}

async function readTracedLine(input: FixChecksInput, fix: AnsweredFix): Promise<number | null> {
  if (fix.line === null || fix.postedHead === null) {
    return null;
  }

  const hunks =
    fix.postedHead === input.head
      ? []
      : await readLaterHunks({
          runner: input.runner,
          repoDir: input.repoDir,
          from: fix.postedHead,
          to: input.head,
          path: fix.path,
        });

  const traced =
    hunks === null ? null : findHeadAnchor(hunks, { startLine: fix.line, endLine: fix.line });

  return traced?.startLine ?? null;
}

interface FixCheckOutcome {
  checks?: FixCheck[];
  record?: CallRecord;
  failedCall?: FailedCall;
  unjudged?: UnjudgedFix[];
  tooLargePath?: string;
}

const fixCheckOutputSchema = z.strictObject({ fixed: z.boolean(), reason: z.string().min(1) });

interface FixTarget extends FixGroup {
  diff: string;

  recheck: StaticRecheck;

  fixCommit: FixCommit | null;
}

async function runFixCheck(input: FixChecksInput, target: FixTarget): Promise<FixCheckOutcome> {
  const fix = target.fix;

  if (fix.lens === 'static' && fix.reason === undefined) {
    const check = await checkStaticFix({
      runner: input.runner,
      repoDir: input.repoDir,
      head: input.head,
      findingID: fix.id,
      title: fix.title,
      path: fix.path,
      line: fix.line,
      postedHead: fix.postedHead,
      recheck: target.recheck,
    });

    return { checks: [{ ...check, answer: toJudgedAnswer(fix) }] };
  }

  const members = [fix, ...target.repeats];

  if (
    members.some((member) => member.reason?.kind === 'accepted-risk' && isAdminOnlyRisk(member))
  ) {
    const reason = 'only a repo admin accepts the risk of a security defect or a data loss';

    return {
      checks: members.map((member) => ({
        findingID: member.id,
        fixed: false,
        reason,
        answer: toJudgedAnswer(member),
      })),
    };
  }

  const code = await readHeadCode(input, fix);

  const fixCommit = target.fixCommit;

  const promptInput: Omit<FixCheckPromptInput, 'evidence'> = {
    title: fix.title,
    lens: fix.lens,
    comment: fix.comment,
    repeats: target.repeats.map((repeat) => ({ title: repeat.title, comment: repeat.comment })),
    path: fix.path,
    code: code.text,
    isTraced: code.isTraced,
    pullRequestTitle: input.title,
    body: input.body,
    vision: input.vision ?? null,
  };

  const evidence =
    fixCommit === null
      ? await readPullRequestEvidence(input, fix, target.diff)
      : pickFixCommitEvidence(input, { fix, fixCommit, netDiff: target.diff, promptInput });

  const reasonLength = fix.reason?.text.length ?? 0;

  if (Math.max(code.text.length, reasonLength) > input.maxFileChars || evidence === null) {
    input.logger.warn(
      'the fix of {id} passes the file limit, so no call reads it cut and it stays unjudged',
      {
        id: fix.id,
      },
    );

    const subject = fix.reason === undefined ? 'its code or diff' : 'its code, diff or answer';
    const reason = `${subject} passes the file limit, so no call read it whole`;

    return { tooLargePath: fix.path, unjudged: buildUnjudged(members, reason) };
  }

  const lens: CallLens = fix.lens;
  const callID = `fix-${fix.id}`;
  const started = performance.now();

  const record: CallRecord = {
    id: callID,
    lenses: [lens],
    depth: 'light',
    adapter: input.adapter.id,
    model: null,
    effort: 'low',
    status: 'ok',
    attempts: 1,
    tokens: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 },
    durationMs: 0,
  };

  const request = {
    callID,
    lenses: [lens],
    effort: 'low' as const,
    model: null,
    cwd: input.tempDir,
    timeoutMs: null,
  };

  const context = { tempDir: input.tempDir, logger: input.logger };

  try {
    const result =
      fix.reason === undefined
        ? await input.adapter.runCall(
            {
              ...request,
              prompt: buildFixCheckPrompt({ ...promptInput, evidence }),
              outputSchema: fixCheckOutputSchema,
            },
            context,
          )
        : await runReasonCall(input.adapter, context, {
            ...request,
            prompt: buildReasonCheckPrompt({ ...promptInput, evidence, reason: fix.reason }),
          });

    return {
      checks: members.map((member) => ({
        findingID: member.id,
        fixed: result.output.fixed,
        reason: result.output.reason,
        answer: toJudgedAnswer(member),
      })),
      record: {
        ...record,
        model: result.model,
        tokens: result.tokens,
        durationMs: Math.round(performance.now() - started),
      },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    input.logger.warn('the fix check of {id} failed, so its fix stays unconfirmed: {reason}', {
      id: fix.id,
      reason,
    });

    return {
      record: { ...record, status: 'failed', durationMs: Math.round(performance.now() - started) },
      failedCall: { id: callID, lenses: [lens], reason },
      unjudged: buildUnjudged(members, 'its fix call failed'),
    };
  }
}

const CONTEXT_LINES = 20;

interface HeadCode {
  text: string;
  isTraced: boolean;
}

async function readHeadCode(input: FixChecksInput, fix: AnsweredFix): Promise<HeadCode> {
  const result = await input.runner.run(['git', 'show', `${input.head}:${fix.path}`], {
    cwd: input.repoDir,
  });

  if (result.exitCode !== 0) {
    return { text: '', isTraced: false };
  }

  const line = await readTracedLine(input, fix);

  // a text file's last line ends with a newline by convention, which a split would read as one more
  // empty line
  const lines = result.stdout.replace(/\n$/u, '').split('\n');
  const first = line === null ? 1 : Math.max(1, line - CONTEXT_LINES);
  const last = line === null ? lines.length : line + CONTEXT_LINES;

  const text = lines
    .slice(first - 1, last)
    .map((code, index) => `${first + index}: ${code}`)
    .join('\n');

  return { text, isTraced: line !== null };
}

async function readPullRequestEvidence(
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

  return diff.length > input.maxFileChars ? null : { kind: 'pull-request', diff, isWholeDiff };
}

interface FixCommitTarget {
  fix: AnsweredFix;
  fixCommit: FixCommit;
  netDiff: string;
  promptInput: Omit<FixCheckPromptInput, 'evidence'>;
}

function pickFixCommitEvidence(input: FixChecksInput, target: FixCommitTarget): FixEvidence | null {
  const netDiff: FixPart = { kind: 'net-diff', path: null, text: target.netDiff };
  const all = [...target.fixCommit.commitDiffs, ...target.fixCommit.headFiles, netDiff];

  const base = buildFixCheckPrompt({
    ...target.promptInput,
    evidence: { kind: 'fix-commit', commit: target.fixCommit.commit, parts: [], leftOut: all },
  });

  const picked = pickFixParts({
    findingPath: target.fix.path,
    commitDiffs: target.fixCommit.commitDiffs,
    headFiles: target.fixCommit.headFiles,
    netDiff,
    maxFileChars: input.maxFileChars,
    budget: input.maxCallChars - base.length,
  });

  return picked === null
    ? null
    : { kind: 'fix-commit', commit: target.fixCommit.commit, ...picked };
}

function buildUnjudged(members: readonly AnsweredFix[], reason: string): UnjudgedFix[] {
  return members.map((member) => ({
    findingID: member.id,
    reason,
    answer: toJudgedAnswer(member),
  }));
}
