import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Logger } from '@logtape/logtape';
import type {
  CallRecord,
  Change,
  Depth,
  DismissedFinding,
  Finding,
  LensID,
  NotReviewedFile,
  PullRequestRef,
  ReviewAdapter,
  ReviewConfig,
  ReviewResult,
  Rule,
} from '@noslop/contract';
import { REVIEW_OUTPUT_VERSION } from '@noslop/contract';
import type { AssembledFindings, RawFinding } from '@noslop/findings';
import { buildFindings, toRawStaticFinding } from '@noslop/findings';
import { renderHunks } from '@noslop/lenses';
import type { PlannedCall, Route } from '@noslop/routing';
import type { Runner } from '@noslop/runner';
import type { IndexCache, StaticStageResult } from '@noslop/static-stage';
import type { Clock } from '@zgeoff/std';
import { buildDroppedFindings } from './build-dropped-findings';
import { planReview } from './calls/plan-review';
import type { CallBatch } from './calls/run-planned-calls';
import { runPlannedCalls } from './calls/run-planned-calls';
import type { FilterPass } from './filter/run-filter-pass';
import { runFilterPass } from './filter/run-filter-pass';
import type { AnsweredFix, FixChecksRun } from './fix-checks/run-fix-checks';
import { runFixChecks } from './fix-checks/run-fix-checks';
import { readDismissedFindings } from './read-dismissed-findings';
import type { DesignPass } from './run-design-pass';
import { runDesignPass } from './run-design-pass';
import type { ReviewFiles } from './types';
import { createReviewWorktree } from './worktree/create-review-worktree';
import { readWorktreeLockKey } from './worktree/read-worktree-lock-key';
import { removeReviewWorktree } from './worktree/remove-review-worktree';

export interface FixCallOptions {
  answers: readonly AnsweredFix[];
  pullRequestBase: string;
}

export interface RunReviewOptions {
  runner: Runner;
  repoDir: string;
  repo: string;
  base: string;
  head: string;
  config: ReviewConfig;
  configHash: string;
  rules: readonly Rule[] | null;
  adapter: ReviewAdapter;
  logger: Logger;

  tempDir: string;
  cache: IndexCache | null;
  files: ReviewFiles;
  title: string;
  body: string;
  linkedIssue: string | null;
  pullRequest: PullRequestRef | null;

  isIncremental?: boolean;

  mergeBase?: string;
  paths?: readonly string[];
  isPush: boolean;
  pastEscapes: readonly string[];
  readConsumerFile?: (repo: string, path: string) => Promise<string | null>;
  author?: string;
  clock: Clock;

  depth?: Depth | null;

  isFirstPullRequestReview?: boolean;

  dismissedFindings?: readonly DismissedFinding[];

  fixes?: FixCallOptions;

  // the repo's vision section, which every call reads as context
  vision?: string | null;
}

export interface ReviewRun {
  result: ReviewResult;
}

interface PassContext {
  options: RunReviewOptions;
  change: Change;
  stage: StaticStageResult;
  route: Route;
  worktree: string;
  staticRaw: RawFinding[];

  rules: readonly Rule[] | null;
}

export async function runReview(options: RunReviewOptions): Promise<ReviewRun> {
  const startedAt = new Date(options.clock.now()).toISOString();

  const plan = await planReview(options);

  const change = plan.change;
  const stage = plan.stage;

  const ctx: PassContext = {
    options,
    change,
    stage,
    route: plan.route,
    worktree: join(options.tempDir, 'head'),
    staticRaw: stage.findings.map((finding) => toRawStaticFinding(finding)),
    rules: collectChangeRules(options.rules, change),
  };

  const passes = await runPasses(ctx);

  const batches = passes.batches;
  const assembled = passes.assembled;
  const filtered = passes.filtered;
  const design = passes.design;
  const records = batches.flatMap((batch) => batch.records);
  const passRecords = [filtered.record, design?.record ?? null].filter((record) => record !== null);

  const answered = await readDismissedFindings({
    runner: options.runner,
    repoDir: options.repoDir,
    head: change.head,
    findings: [...filtered.kept, ...(design?.findings ?? [])],
    dismissed: options.dismissedFindings ?? [],
    maxLines: options.config.thresholds.dismissedMaxLines,
  });

  const fixChecks = await runDroppedFixChecks(options, answered.kept);

  return {
    result: {
      version: REVIEW_OUTPUT_VERSION,
      reviewID: randomUUID(),
      repo: options.repo,
      pullRequest: options.pullRequest,
      base: change.base,
      head: change.head,
      title: options.title === '' ? null : options.title,
      depth: ctx.route.depth,
      special: ctx.route.special,
      riskClasses: stage.signals.riskClasses,
      lenses: collectRunLenses(ctx.route.lenses, records),
      calls: [...records, ...passRecords, ...(fixChecks?.records ?? [])],
      findings: answered.kept,

      dropped: buildDroppedFindings({
        assembled: [...assembled.dropped, ...(design?.dropped ?? [])],
        filtered: filtered.dropped,
        ruleQuotes: assembled.ruleQuotes,
        dismissed: answered.dismissed,
      }),
      failedCalls: [
        ...batches.flatMap((batch) => batch.failed),
        ...(design === null || design.failed === null ? [] : [design.failed]),
        ...(fixChecks?.failedCalls ?? []),
      ],
      notReviewed: [...collectNotReviewed(ctx, batches), ...(fixChecks?.notReviewed ?? [])],
      notReviewedByLens: batches.flatMap((batch) => batch.notReviewedByLens),
      configHash: options.configHash,
      ...(fixChecks === null ? {} : { fixChecks: fixChecks.checks }),
      ...(fixChecks === null || fixChecks.unjudged.length === 0
        ? {}
        : { unjudgedFixes: fixChecks.unjudged }),
      startedAt,
      endedAt: new Date(options.clock.now()).toISOString(),
    },
  };
}

function collectChangeRules(rules: readonly Rule[] | null, change: Change): Rule[] | null {
  if (rules === null) {
    return null;
  }

  return rules.filter(
    (rule) =>
      rule.paths === null ||
      rule.paths.some((glob) => {
        const matcher = new Bun.Glob(glob);

        return change.files.some((file) => matcher.match(file.path));
      }),
  );
}

interface Passes {
  batches: CallBatch[];
  assembled: AssembledFindings;
  filtered: FilterPass;
  design: DesignPass | null;
}

async function runPasses(ctx: PassContext): Promise<Passes> {
  const isDesignDue =
    ctx.options.config.designPass.enabled && ctx.options.isFirstPullRequestReview === true;

  if (ctx.route.calls.length === 0 && !isDesignDue) {
    return runFindingPasses(ctx, [], false);
  }

  const lockKey = await readWorktreeLockKey(ctx.options.runner, ctx.options.repoDir);

  const worktree = {
    runner: ctx.options.runner,
    files: ctx.options.files,
    repoDir: ctx.options.repoDir,
    lockKey,
    worktree: ctx.worktree,
    head: ctx.change.head,
    config: ctx.options.config,
    agentConfigPaths: ctx.options.adapter.agentConfigPaths,
    logger: ctx.options.logger,
  };

  await createReviewWorktree(worktree);

  try {
    const batches = ctx.route.calls.length === 0 ? [] : [await runBatch(ctx, ctx.route.calls)];

    return await runFindingPasses(ctx, batches, isDesignDue);
  } finally {
    await removeReviewWorktree(worktree);
  }
}

const FILTER_CALL = 'filter';
const DESIGN_CALL = 'design';

async function runFindingPasses(
  ctx: PassContext,
  batches: CallBatch[],
  isDesignDue: boolean,
): Promise<Passes> {
  const options = ctx.options;
  const assembled = buildAssembled(ctx, batches);

  const filtered = await runFilterPass({
    findings: assembled.findings,
    ruleQuotes: assembled.ruleQuotes,
    staticIDs: assembled.staticIDs,
    title: options.title,
    body: options.body,
    files: ctx.change.files,
    base: ctx.change.base,
    head: ctx.change.head,
    rules: ctx.rules,
    vision: options.vision ?? null,
    config: options.config,
    adapter: options.adapter,
    disk: options.files,
    callID: pickPassID(ctx, FILTER_CALL),
    depth: ctx.route.depth,
    lenses: ctx.route.lenses,
    worktree: ctx.worktree,
    tempDir: options.tempDir,
    logger: options.logger,
  });

  if (!isDesignDue) {
    return { batches, assembled, filtered, design: null };
  }

  const design = await runDesignPass({
    title: options.title,
    body: options.body,
    vision: options.vision ?? null,
    findings: filtered.kept,
    files: ctx.change.files,
    base: ctx.change.base,
    head: ctx.change.head,
    riskClasses: ctx.stage.signals.riskClasses,
    config: options.config,
    adapter: options.adapter,
    disk: options.files,
    callID: pickPassID(ctx, DESIGN_CALL),
    depth: ctx.route.depth,
    worktree: ctx.worktree,
    tempDir: options.tempDir,
    logger: options.logger,
  });

  return { batches, assembled, filtered, design };
}

function buildAssembled(ctx: PassContext, batches: readonly CallBatch[]): AssembledFindings {
  return buildFindings({
    raw: [...ctx.staticRaw, ...batches.flatMap((batch) => batch.raw)],
    files: ctx.change.files,
    rules: ctx.rules ?? [],
    riskClasses: ctx.stage.signals.riskClasses,
    config: ctx.options.config,
  });
}

function pickPassID(ctx: PassContext, name: string): string {
  const taken = new Set(ctx.route.calls.map((call) => call.callID));

  return (
    [name, ...Array.from({ length: taken.size }, (_, index) => `${name}-${index + 2}`)].find(
      (id) => !taken.has(id),
    ) ?? name
  );
}

function runBatch(ctx: PassContext, calls: readonly PlannedCall[]): Promise<CallBatch> {
  return runPlannedCalls({
    calls,
    depth: ctx.route.depth,
    adapter: ctx.options.adapter,
    worktree: ctx.worktree,
    tempDir: ctx.options.tempDir,
    logger: ctx.options.logger,
    slices: ctx.stage.slices,
    rules: ctx.rules,
    title: ctx.options.title,
    body: ctx.options.body,
    vision: ctx.options.vision ?? null,
    linkedIssue: ctx.options.linkedIssue,
    base: ctx.change.base,
    head: ctx.change.head,
    isIncremental: ctx.options.isIncremental ?? false,
    parallel: ctx.options.config.thresholds.parallelCalls,
    data: ctx.options.config.data,
    maxCallChars: ctx.options.config.thresholds.maxCallChars,
    maxFileChars: ctx.options.config.thresholds.maxFileChars,
  });
}

function runDroppedFixChecks(
  options: RunReviewOptions,
  findings: readonly Finding[],
): Promise<FixChecksRun | null> {
  if (options.fixes === undefined) {
    return Promise.resolve(null);
  }

  const reported = new Set(findings.map((finding) => finding.id));

  return runFixChecks({
    runner: options.runner,
    repoDir: options.repoDir,
    head: options.head,
    mergeBase: options.fixes.pullRequestBase,
    title: options.title,
    body: options.body,

    // a report of the same ID shows that a fix failed, and says nothing about a reason, which no
    // lens reads
    fixes: options.fixes.answers.filter((fix) => fix.reason !== undefined || !reported.has(fix.id)),
    vision: options.vision ?? null,
    maxFileChars: options.config.thresholds.maxFileChars,
    maxCallChars: options.config.thresholds.maxCallChars,
    adapter: options.adapter,
    tempDir: options.tempDir,
    logger: options.logger,
    staticCheck: {
      config: options.config,
      linkedIssue: options.linkedIssue,
      cache: options.cache,
      ...(options.author === undefined ? {} : { author: options.author }),
      ...(options.readConsumerFile === undefined
        ? {}
        : { readConsumerFile: options.readConsumerFile }),
    },
  });
}

function collectRunLenses(lenses: readonly LensID[], records: readonly CallRecord[]): LensID[] {
  const ran = new Set(records.flatMap((record) => record.lenses));

  return lenses.filter((lens) => ran.has(lens));
}

function collectNotReviewed(ctx: PassContext, batches: readonly CallBatch[]): NotReviewedFile[] {
  const listed = batches.flatMap((batch) => batch.notReviewed);

  const paths = new Set(listed.map((file) => file.path));

  const globs = ctx.options.config.data.map((glob) => new Bun.Glob(glob));

  const data = ctx.change.files
    .filter((file) => !paths.has(file.path) && globs.some((glob) => glob.match(file.path)))
    .map((file): NotReviewedFile => ({ path: file.path, reason: 'data' }));

  const maxFileChars = ctx.options.config.thresholds.maxFileChars;

  const baseOnly = (ctx.change.baseOnly ?? []).flatMap((file): NotReviewedFile[] => {
    if (globs.some((glob) => glob.match(file.path))) {
      return [{ path: file.path, reason: 'data' }];
    }

    return renderHunks([file]).length > maxFileChars
      ? [{ path: file.path, reason: 'too-large' }]
      : [];
  });

  return [...listed, ...data, ...baseOnly];
}
