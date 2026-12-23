import type {
  Disposition,
  Finding,
  PullRequestRef,
  Reporter,
  ReporterContext,
  ReviewResult,
} from '@noslop/contract';
import { runGitHubCheck } from '../check/run-github-check';
import type { FindingPost } from '../comments/build-finding-posts';
import { buildFindingPosts } from '../comments/build-finding-posts';
import { formatCommitComment } from '../comments/format-commit-comment';
import { formatFindingComment } from '../comments/format-finding-comment';
import { formatFixedFindingComment } from '../comments/format-fixed-finding-comment';
import type { FixConfirmation } from '../comments/format-summary-comment';
import { formatSummaryComment } from '../comments/format-summary-comment';
import { formatUnanchoredComment } from '../comments/format-unanchored-comment';
import type { GitHubClient, GitHubConnection } from '../connection/create-github-connection';
import { withWriteRetry } from '../connection/with-write-retry';
import type { ReadDeferralPolicy } from '../dispositions/deferral-policy';
import { readThreadDispositions } from '../dispositions/read-thread-dispositions';
import type { NetChangeKey } from '../markers/net-change-key';
import type { SummaryMarker } from '../markers/summary-marker';
import type { FindingThread, PullRequestState } from '../pull-request/read-pull-request-state';
import { readPullRequestState } from '../pull-request/read-pull-request-state';
import { buildFixConfirmations } from './build-fix-confirmations';
import { collectReported } from './collect-reported';
import type { FindingCommentChange } from './collect-thread-resolutions';
import { findLensHead } from './find-lens-head';
import { isReplacedReview } from './is-replaced-review';
import { planReviewPost } from './plan-review-post';
import { readHasNoOpenFinding } from './read-has-no-open-finding';
import { readSummaryChange } from './read-summary-change';
import type { PacedWrite, SkippedReview, SummaryChange } from './types';
import type { FindingThreadUpdate } from './update-finding-threads';
import { updateFindingThreads } from './update-finding-threads';
import { writeSkipWarning } from './write-skip-warning';

export interface GitHubReporterOptions {
  loadConnection: () => Promise<GitHubConnection>;
  readDeferralPolicy: ReadDeferralPolicy;

  readRecordedFindings?: (pr: PullRequestRef) => Promise<Finding[]>;

  recordCommentURLs?: (pr: PullRequestRef, links: ReadonlyMap<string, string>) => Promise<void>;

  recordDispositions?: (
    pullRequest: PullRequestRef,
    dispositions: readonly Disposition[],
  ) => Promise<void>;

  recordSkippedReview?: (skipped: SkippedReview) => void;
}

export function createGitHubReporter(options: GitHubReporterOptions): Reporter {
  return {
    id: 'github',
    runsLast: true,
    report: async (result, ctx) => {
      const pr = result.pullRequest;

      if (pr === null) {
        throw new Error(
          'the github reporter needs a pull request: run noslop review --pr <number>',
        );
      }

      await withPullRequestLock(`${pr.owner}/${pr.repo}#${pr.number}`, () =>
        runReviewPost(options, pr, result, ctx),
      );
    },
  };
}

const postChains = new Map<string, Promise<void>>();

async function withPullRequestLock(key: string, post: () => Promise<void>): Promise<void> {
  const previous = postChains.get(key) ?? Promise.resolve();
  const current = runAfter(previous, post);
  const tail = waitForEnd(current);

  postChains.set(key, tail);

  try {
    await current;
  } finally {
    if (postChains.get(key) === tail) {
      postChains.delete(key);
    }
  }
}

async function runAfter(previous: Promise<void>, post: () => Promise<void>): Promise<void> {
  await previous;
  await post();
}

async function waitForEnd(post: Promise<void>): Promise<void> {
  await Promise.allSettled([post]);
}

async function runReviewPost(
  options: GitHubReporterOptions,
  pr: PullRequestRef,
  result: ReviewResult,
  ctx: ReporterContext,
): Promise<void> {
  const connection = await options.loadConnection();

  if (connection.auth !== 'app') {
    throw new Error(
      'the github reporter posts as the App: set NOSLOP_GITHUB_APP_ID, NOSLOP_GITHUB_APP_PRIVATE_KEY and NOSLOP_GITHUB_APP_INSTALLATION_ID',
    );
  }

  const client = connection.client;

  const before = await readPullRequestState(connection, pr);

  const filed = before.summary?.marker.followUps ?? [];

  const posted = new Set([...before.threads.map((thread) => thread.marker.id), ...filed]);

  const readRecorded = options.readRecordedFindings ?? (() => Promise.resolve([]));

  const recorded = await readRecorded(pr);

  const plan = planReviewPost(
    {
      summary: before.summary?.marker ?? null,
      posted,
      recorded,
      unreadable: before.unreadable,
      currentHead: before.headSha,
    },
    result,
  );

  if (!plan.writesSummary) {
    await runCheck(options, connection, { pullRequest: pr, head: result.head }, ctx);

    const unposted = result.findings.filter((finding) => !posted.has(finding.id));

    const isReplaced = isReplacedReview(result.head, {
      summary: before.summary?.marker ?? null,
      currentHead: before.headSha,
    });

    options.recordSkippedReview?.({ unposted, isReplaced });
    writeSkipWarning(ctx.logger, result.head, { unposted, isReplaced });

    return;
  }

  const rewritten = plan.inline.filter((finding) => finding.anchorCommit !== undefined);
  const inline = plan.inline.filter((finding) => finding.anchorCommit === undefined);
  const write = makePacedWrite(connection);

  const unanchored = await createReviewComments(
    connection,
    write,
    { pullRequest: pr, head: result.head },
    buildFindingPosts(inline, result.head),
  );

  for (const post of unanchored) {
    await write(() =>
      withWriteRetry('unanchored finding comment', 'once', connection.sleep, () =>
        createIssueComment(client, pr, formatUnanchoredComment(post, result.head)),
      ),
    );
  }

  for (const finding of rewritten) {
    await write(() =>
      withWriteRetry('rewritten finding comment', 'once', connection.sleep, () =>
        createIssueComment(client, pr, formatCommitComment(finding, result.head, 'rewritten')),
      ),
    );
  }

  for (const finding of plan.carried) {
    await write(() =>
      withWriteRetry('carried finding comment', 'once', connection.sleep, () =>
        createIssueComment(client, pr, formatCommitComment(finding, result.head, 'carried')),
      ),
    );
  }

  const dispositions = await readThreadDispositions(client, pr, before.threads);

  const reported = collectReported(result, dispositions);

  const confirmations = buildFixConfirmations({
    findings: before.threads.map((thread) => thread.marker),
    dispositions,
    confirmed: before.summary?.marker.confirmed ?? [],
    rejected: before.summary?.marker.rejected ?? [],
    reported,
    result,
  });

  for (const item of confirmations) {
    if (item.failure !== undefined) {
      ctx.logger.warn('the {kind} answer to {id} {commit} stays unconfirmed: {failure}', {
        id: item.id,
        kind: item.kind,
        commit: item.commit.slice(0, 12),
        failure: item.failure,
      });
    }
  }

  await updateFixedComments(
    { connection, write, logger: ctx.logger, pr },
    before.threads,
    confirmations,
  );

  const after = await readPullRequestState(connection, pr);

  const links = new Map(
    after.threads.map((thread) => [thread.marker.id, toCommentURL(pr, thread)]),
  );

  const reviewed = await readSummaryChange(client, pr, result, {
    previous: before.summary?.marker ?? null,
    hasNoOpenFinding: await readHasNoOpenFinding(connection, pr, {
      state: before,
      result,
      dispositions,
      readDeferralPolicy: options.readDeferralPolicy,
    }),
  });

  if (reviewed.isBaseMoved) {
    ctx.logger.warn(
      'the base of the pull request changed during the review of {head}, so the next review reads the whole change',
      { head: result.head.slice(0, 12) },
    );
  }

  const unjudged = confirmations.flatMap((item) =>
    item.status === 'unjudged' && item.failure !== undefined
      ? [{ id: item.id, commit: item.ref, reason: item.failure }]
      : [],
  );

  const rejected = confirmations.flatMap((item) =>
    item.status === 'not-fixed' && item.kind !== 'fixed' ? [`${item.id}:${item.ref}`] : [],
  );

  const marker = {
    head: reviewed.head,
    ...buildRunFields(result, before.summary?.marker ?? null, reviewed),
    reviewIDs: plan.reviewIDs,
    reported,
    failedCalls: reviewed.failedCalls,
    confirmed: confirmations
      .filter((item) => item.status === 'fixed')
      .map((item) => `${item.id}:${item.ref}`),
    ...(rejected.length === 0 ? {} : { rejected }),
    ...(unjudged.length === 0 ? {} : { unjudged }),
    ...(filed.length === 0 ? {} : { followUps: filed }),

    // a marker with no start time and an empty checked list is one that no review is older than
    ...(reviewed.isIdle === true ? {} : { startedAt: result.startedAt }),
    ...(reviewed.key === undefined ? {} : { key: reviewed.key }),
  };

  await writeSummaryComment(
    connection,
    pr,
    before,
    formatSummaryComment(result, marker, { confirmations, posted: before.threads.length }, links),
  );

  await options.recordCommentURLs?.(pr, links);

  await runCheck(options, connection, { pullRequest: pr, head: result.head }, ctx);
}

interface ReviewTarget {
  pullRequest: PullRequestRef;
  head: string;
}

async function runCheck(
  options: GitHubReporterOptions,
  connection: GitHubConnection,
  target: ReviewTarget,
  ctx: ReporterContext,
): Promise<void> {
  const pullRequest = target.pullRequest;

  const policy = await options.readDeferralPolicy(pullRequest);
  const state = await readPullRequestState(connection, pullRequest);
  const dispositions = await readThreadDispositions(connection.client, pullRequest, state.threads);

  await options.recordDispositions?.(pullRequest, dispositions);

  const outcome = await runGitHubCheck(connection, pullRequest, {
    policy,
    state,
    dispositions,
  });

  ctx.logger.info('the noslop check on {head}: {conclusion}', {
    head: target.head.slice(0, 12),
    conclusion: outcome.conclusion,
  });
}

// GitHub asks for a second between the writes that create content, and refuses a burst of them
// with a secondary limit
const WRITE_GAP_MS = 1000;

function makePacedWrite(connection: GitHubConnection): PacedWrite {
  let hasWritten = false;

  return async (send) => {
    if (hasWritten) {
      await connection.sleep(WRITE_GAP_MS);
    }

    hasWritten = true;

    await send();
  };
}

// GitHub refuses the whole review when one comment's line is outside the diff, so on that refusal
// each comment is posted alone.
async function createReviewComments(
  connection: GitHubConnection,
  write: PacedWrite,
  target: ReviewTarget,
  posts: readonly FindingPost[],
): Promise<FindingPost[]> {
  const pr = target.pullRequest;
  const head = target.head;

  if (posts.length === 0) {
    return [];
  }

  try {
    await write(() =>
      withWriteRetry('review', 'once', connection.sleep, () =>
        connection.client.request('POST /repos/{owner}/{repo}/pulls/{pull_number}/reviews', {
          owner: pr.owner,
          repo: pr.repo,
          pull_number: pr.number,
          commit_id: head,
          event: 'COMMENT',
          comments: posts.map((post) => toReviewComment(post, head)),
        }),
      ),
    );

    return [];
  } catch (error) {
    if (!isUnprocessable(error)) {
      throw error;
    }
  }

  const refused: FindingPost[] = [];

  for (const post of posts) {
    try {
      await write(() =>
        withWriteRetry('finding comment', 'once', connection.sleep, () =>
          connection.client.request('POST /repos/{owner}/{repo}/pulls/{pull_number}/comments', {
            owner: pr.owner,
            repo: pr.repo,
            pull_number: pr.number,
            commit_id: head,
            ...toReviewComment(post, head),
          }),
        ),
      );
    } catch (error) {
      if (!isUnprocessable(error)) {
        throw error;
      }

      refused.push(post);
    }
  }

  return refused;
}

function toReviewComment(post: FindingPost, head: string) {
  const anchor = post.lead.anchor;
  const range = anchor.startLine < anchor.endLine;

  return {
    path: anchor.path,
    line: anchor.endLine,
    side: 'RIGHT' as const,
    body: formatFindingComment(post.lead, head, post.folded),
    ...(range ? { start_line: anchor.startLine, start_side: 'RIGHT' as const } : {}),
  };
}

function isUnprocessable(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'status' in error && error.status === 422;
}

async function createIssueComment(
  client: GitHubClient,
  pr: PullRequestRef,
  body: string,
): Promise<void> {
  await client.request('POST /repos/{owner}/{repo}/issues/{issue_number}/comments', {
    owner: pr.owner,
    repo: pr.repo,
    issue_number: pr.number,
    body,
  });
}

async function updateFixedComments(
  update: FindingThreadUpdate,
  threads: readonly FindingThread[],
  confirmations: readonly FixConfirmation[],
): Promise<void> {
  const connection = update.connection;
  const pr = update.pr;
  const changes = collectFindingCommentEdits(threads, confirmations);

  // a reopen goes before its restore and a resolve after its strike, so a write that fails leaves
  // the comment in the state that makes the next review try the thread again
  const held = await updateFindingThreads(
    update,
    collectThreadChanges(changes, (change) => change.isRestored),
  );

  for (const change of changes) {
    const thread = change.thread;

    if (change.body === thread.body || (thread.source === 'review' && held.has(thread.commentID))) {
      continue;
    }

    const params = {
      owner: pr.owner,
      repo: pr.repo,
      comment_id: thread.commentID,
      body: change.body,
    };

    await withWriteRetry('edit of a finding comment', 'repeatable', connection.sleep, () =>
      thread.source === 'review'
        ? connection.client.request(
            'PATCH /repos/{owner}/{repo}/pulls/comments/{comment_id}',
            params,
          )
        : connection.client.request(
            'PATCH /repos/{owner}/{repo}/issues/comments/{comment_id}',
            params,
          ),
    );
  }

  await updateFindingThreads(
    update,
    collectThreadChanges(changes, (change) => change.isFixed),
  );
}

interface FindingCommentEdit {
  thread: FindingThread;
  body: string;
  isFixed: boolean;
  isRestored: boolean;
}

function collectFindingCommentEdits(
  threads: readonly FindingThread[],
  confirmations: readonly FixConfirmation[],
): FindingCommentEdit[] {
  // an accepted reason closes its finding with no strike, since no code changed
  const findFix = (thread: FindingThread) =>
    confirmations.find(
      (item) => item.id === thread.marker.id && item.kind === 'fixed' && item.status === 'fixed',
    );

  return threads.flatMap((thread) => {
    const shared = threads.filter(
      (other) => other.source === thread.source && other.commentID === thread.commentID,
    );

    if (shared[0] !== thread) {
      return [];
    }

    const isFixed = shared.every((other) => findFix(other) !== undefined);
    const commit = isFixed ? (findFix(thread)?.commit ?? null) : null;
    const body = formatFixedFindingComment(thread.body, thread.marker, commit);

    return [{ thread, body, isFixed, isRestored: !isFixed && body !== thread.body }];
  });
}

function collectThreadChanges(
  changes: readonly FindingCommentEdit[],
  isWanted: (change: FindingCommentEdit) => boolean,
): FindingCommentChange[] {
  return changes.flatMap((change) =>
    change.thread.source === 'review' && isWanted(change)
      ? [
          {
            commentID: change.thread.commentID,
            findingID: change.thread.marker.id,
            isFixed: change.isFixed,
            isRestored: change.isRestored,
          },
        ]
      : [],
  );
}

function toCommentURL(pr: PullRequestRef, thread: FindingThread): string {
  const anchor =
    thread.source === 'review'
      ? `discussion_r${thread.commentID}`
      : `issuecomment-${thread.commentID}`;

  return `https://github.com/${pr.owner}/${pr.repo}/pull/${pr.number}#${anchor}`;
}

interface RunFields {
  checked?: string[];
  lensHead?: string;
  lensKey?: NetChangeKey;
}

function buildRunFields(
  result: ReviewResult,
  previous: SummaryMarker | null,
  reviewed: SummaryChange,
): RunFields {
  const lensHead = findLensHead(previous);

  const lensKey =
    previous?.lensKey ??
    (lensHead !== null && lensHead === previous?.head ? previous.key : undefined);

  const carried = lensKey === undefined ? {} : { lensKey };

  if (result.fixesOnly !== true) {
    if (result.failedCalls.length > 0) {
      return carried;
    }

    // a marker with neither a lens head nor a checked list reads as a lens review of its own head
    return reviewed.key === undefined
      ? { checked: [], ...carried }
      : { lensHead: result.head, lensKey: reviewed.key };
  }

  const fixed = (result.fixChecks ?? []).filter((check) => check.fixed);

  return {
    checked: fixed.map((check) => check.findingID),
    ...(lensHead === null || reviewed.isBaseMoved ? {} : { lensHead }),
    ...carried,
  };
}

// a summary that GitHub kept before it answered 500 leaves a second one on a retry, and a later read
// takes the latest summary
async function writeSummaryComment(
  connection: GitHubConnection,
  pr: PullRequestRef,
  before: PullRequestState,
  body: string,
): Promise<void> {
  const summary = before.summary;

  await withWriteRetry('summary comment', 'repeatable', connection.sleep, () =>
    summary === null
      ? createIssueComment(connection.client, pr, body)
      : connection.client.request('PATCH /repos/{owner}/{repo}/issues/comments/{comment_id}', {
          owner: pr.owner,
          repo: pr.repo,
          comment_id: summary.commentID,
          body,
        }),
  );
}
