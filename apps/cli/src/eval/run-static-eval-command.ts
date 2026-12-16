import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Depth } from '@noslop/contract';
import type { Case } from '@noslop/eval';
import { buildStaticScore, getReplayBase, renderStaticReport, runStaticEval } from '@noslop/eval';
import { planReview } from '@noslop/review';
import { loadRepoConfig } from '../config/load-repo-config';
import type { CLIContext } from '../context/cli-context';
import { resolveRepoDir } from '../context/resolve-repo-dir';
import type { EvalValues } from './run-eval-command';

export async function runStaticEvalCommand(
  cases: readonly Case[],
  values: EvalValues,
  depth: Depth | null,
  ctx: CLIContext,
): Promise<number> {
  const repoDir = await resolveRepoDir(ctx);
  const loaded = await loadRepoConfig(ctx, repoDir);

  const runs = await runStaticEval({
    cases,
    parallel: loaded.config.thresholds.parallelCases,
    planner: {
      planCase: async (corpusCase) => {
        const plan = await planReview({
          runner: ctx.runner,
          repoDir: corpusCase.repo,
          base: getReplayBase(corpusCase),
          head: corpusCase.head,
          ...(corpusCase.reviewedHead === undefined ? {} : { mergeBase: corpusCase.base }),
          config: loaded.config,
          cache: { directory: join(ctx.cacheDir, 'index'), files: ctx.files },
          title: corpusCase.title,
          body: corpusCase.body,
          linkedIssue: corpusCase.linkedIssue ?? null,
          isPush: false,
          pastEscapes: [],
          depth,
        });

        return {
          depth: plan.route.depth,
          special: plan.route.special,
          calls: plan.route.calls.map((call) => call.callID),
          maxCalls: plan.maxCalls,
        };
      },
    },
  });

  const score = buildStaticScore(cases, runs);
  const report = renderStaticReport(score);

  const outDir = resolve(
    ctx.cwd,
    values.out ?? join(ctx.cacheDir, 'eval', `static-${ctx.clock.now()}`),
  );

  await mkdir(outDir, { recursive: true });

  await Bun.write(join(outDir, 'static.json'), JSON.stringify({ outDir, runs, score }, null, 2));
  await Bun.write(join(outDir, 'static.md'), report);

  const output = values.json ? `${JSON.stringify({ outDir, score }, null, 2)}\n` : report;

  ctx.writeStdout(output);

  return 0;
}
