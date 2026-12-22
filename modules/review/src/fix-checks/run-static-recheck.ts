import type { Finding, ReviewConfig } from '@noslop/contract';
import { buildFindings, toRawStaticFinding } from '@noslop/findings';
import type { Runner } from '@noslop/runner';
import type { IndexCache, StaticFinding } from '@noslop/static-stage';
import { readChange, runStaticStage } from '@noslop/static-stage';

export interface StaticRecheckOptions {
  config: ReviewConfig;
  linkedIssue: string | null;
  cache: IndexCache | null;
  author?: string;
  readConsumerFile?: (repo: string, path: string) => Promise<string | null>;
}

export interface StaticRecheckInput extends StaticRecheckOptions {
  runner: Runner;
  repoDir: string;

  mergeBase: string;
  head: string;
  title: string;
  body: string;
}

export interface StaticRecheck {
  findings: Finding[];

  // The findings about the whole change, whose anchor can sit in another file than the posted one's.
  changeWide: Finding[];
}

export async function runStaticRecheck(input: StaticRecheckInput): Promise<StaticRecheck> {
  const change = await readChange({
    runner: input.runner,
    repoDir: input.repoDir,
    base: input.mergeBase,
    head: input.head,
    config: input.config,
  });

  const stage = await runStaticStage({
    runner: input.runner,
    repoDir: input.repoDir,
    change,
    config: input.config,
    title: input.title,
    body: input.body,
    linkedIssue: input.linkedIssue,
    cache: input.cache,
    pastEscapes: [],
    ...(input.author === undefined ? {} : { author: input.author }),
    ...(input.readConsumerFile === undefined ? {} : { readConsumerFile: input.readConsumerFile }),
  });

  const buildStaticFindings = (findings: readonly StaticFinding[]) =>
    buildFindings({
      raw: findings.map((finding) => toRawStaticFinding(finding)),
      files: change.files,
      rules: [],
      riskClasses: stage.signals.riskClasses,
      config: input.config,
    }).findings;

  return {
    findings: buildStaticFindings(stage.findings),
    changeWide: buildStaticFindings(stage.findings.filter((finding) => finding.isChangeWide)),
  };
}
