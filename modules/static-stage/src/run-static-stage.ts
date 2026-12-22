import { basename, dirname, join } from 'node:path';
import type { ReviewConfig } from '@noslop/contract';
import type { Runner } from '@noslop/runner';
import type { AnalyzedFile, PackageManifest } from './analyzed-file';
import { buildRiskSignals } from './build-risk-signals';
import { buildChangedLines } from './change/build-changed-lines';
import { pickFileKind } from './change/pick-file-kind';
import { readFilesAtCommit } from './change/read-files-at-commit';
import type { StaticFinding } from './findings/build-static-finding';
import type { ConsumerManifest } from './findings/collect-change-findings';
import { collectChangeFindings } from './findings/collect-change-findings';
import { collectInstructionFindings } from './findings/collect-instruction-findings';
import { collectNamedTestFindings } from './findings/collect-named-test-findings';
import { collectTestFindings } from './findings/collect-test-findings';
import { isGlobMatch } from './is-glob-match';
import { isReleaseChange } from './is-release-change';
import { isWorkflowFile } from './is-workflow-file';
import { parsePackageManifest } from './parse-package-manifest';
import { buildEdgeSlice } from './slices/build-edge-slice';
import { buildFileSlices } from './slices/build-file-slices';
import { buildFunctionSlices } from './slices/build-function-slices';
import { buildReuseSlice } from './slices/build-reuse-slice';
import { buildScriptSlice } from './slices/build-script-slice';
import { loadBaseIndex } from './slices/load-base-index';
import { collectSourceFacts } from './source/collect-source-facts';
import { parseSource } from './source/parse-source';
import type { Change, ChangedFile, IndexCache, RiskSignals, Slices } from './types';

export interface RunStaticStageOptions {
  runner: Runner;
  repoDir: string;
  change: Change;
  config: ReviewConfig;
  title: string;
  body: string;
  linkedIssue: string | null;
  cache: IndexCache | null;
  pastEscapes: readonly string[];
  readConsumerFile?: (repo: string, path: string) => Promise<string | null>;
  author?: string;
}

export interface StaticStageResult {
  slices: Slices;
  findings: StaticFinding[];
  signals: RiskSignals;
  isSync: boolean;
  isRelease: boolean;
  files: AnalyzedFile[];
}

export async function runStaticStage(options: RunStaticStageOptions): Promise<StaticStageResult> {
  const change = options.change;

  const headPaths = await readTreePaths(options, change.head);

  const known = new Set(headPaths);
  const changedPaths = new Set(change.files.map((file) => file.path));

  const contextPaths = collectContextPaths(change.files, headPaths, options.config).filter(
    (path) => !changedPaths.has(path),
  );

  const manifestPaths = headPaths.filter(
    (path) => basename(path) === 'package.json' && !path.includes('node_modules/'),
  );

  const workflowPaths = headPaths.filter((path) => isWorkflowFile(path));

  const readable = change.files
    .filter((file) => file.status !== 'deleted' && !file.binary)
    .map((file) => file.path);

  const headTexts = await readFilesAtCommit(options.runner, options.repoDir, change.head, [
    ...new Set([...readable, ...contextPaths, ...manifestPaths, ...workflowPaths]),
  ]);

  const changed = change.files.map((file) =>
    buildAnalyzedFile(file, headTexts.get(file.path) ?? null, false, options.config),
  );

  const checkFiles = changed.filter(
    (entry) =>
      entry.file.status !== 'added' &&
      entry.analysis?.security.some((item) => item.part === 'allow-deny-check') === true,
  );

  const basePaths = [
    ...change.files
      .filter(
        (file) =>
          (basename(file.path) === 'package.json' && file.status !== 'added') ||
          (file.status === 'deleted' && file.kind === 'code') ||
          (file.status === 'modified' && isWorkflowFile(file.path)),
      )
      .map((file) => file.oldPath ?? file.path),
    ...checkFiles.map((entry) => entry.file.oldPath ?? entry.file.path),
  ];

  const baseTexts = await readFilesAtCommit(options.runner, options.repoDir, change.base, [
    ...new Set(basePaths),
  ]);

  const baseChecks = collectBaseChecks(checkFiles, baseTexts, options.config);

  const context = contextPaths
    .filter((path) => known.has(path))
    .map((path) =>
      buildAnalyzedFile(
        buildContextFile(path, options.config),
        headTexts.get(path) ?? null,
        true,
        options.config,
      ),
    );

  const manifests = manifestPaths.flatMap((path) => {
    const manifest = parsePackageManifest(path, headTexts.get(path) ?? '');

    return manifest === null ? [] : [manifest];
  });

  const baseManifests = new Map<string, PackageManifest>();

  for (const file of change.files) {
    const basePath = file.oldPath ?? file.path;
    const manifest = parsePackageManifest(basePath, baseTexts.get(basePath) ?? '');

    if (manifest !== null) {
      baseManifests.set(file.path, manifest);
    }
  }

  const versionsBefore = await readVersionsBefore(options, manifests);

  const functionSlices = buildFunctionSlices(changed);
  const fileSlices = buildFileSlices(changed, headPaths, options.config);
  const hasNewFunction = functionSlices.functions.some((entry) => entry.isNew);

  const index = hasNewFunction
    ? await loadBaseIndex({
        runner: options.runner,
        repoDir: options.repoDir,
        base: change.base,
        config: options.config,
        cache: options.cache,
      })
    : [];

  const slices: Slices = {
    functions: functionSlices.functions,
    reuse: buildReuseSlice(functionSlices.functions, changed, index, options.config.thresholds),
    guards: functionSlices.guards,
    throws: functionSlices.throws,
    writes: functionSlices.writes,
    security: fileSlices.security,
    edges: buildEdgeSlice({
      files: changed.map((entry) =>
        entry.file.status === 'deleted'
          ? buildAnalyzedFile(
              entry.file,
              baseTexts.get(entry.file.oldPath ?? entry.file.path) ?? null,
              false,
              options.config,
            )
          : entry,
      ),
      manifests,
      config: options.config,
    }),
    config: fileSlices.config,
    tests: fileSlices.tests,
    instructions: fileSlices.instructions,
    prose: fileSlices.prose,
    comments: fileSlices.comments,
    typeClaims: fileSlices.typeClaims,
    scripts: buildScriptSlice({
      files: changed,
      manifests,
      workflowTexts: workflowPaths.flatMap((path) => headTexts.get(path) ?? []),
      config: options.config,
    }),
    interfaces: fileSlices.interfaces,
    migrations: fileSlices.migrations,
    events: functionSlices.events,
  };

  const earlierPaths = collectEarlierPaths(change, options.config);

  const isSync =
    change.files.length > 0 &&
    [
      ...changedPaths,
      ...change.files
        .map((file) => file.oldPath ?? file.path)
        .filter((path) => !isGlobMatch(path, options.config.generated)),
      ...earlierPaths,
    ].every((path) => isGlobMatch(path, options.config.synced));

  const all = [...changed, ...context];

  const consumerManifests = await readConsumerManifests(options);

  const findings = [
    ...collectTestFindings(all, slices.security, baseChecks),
    ...collectNamedTestFindings(all, {
      body: options.body,
      pullRequestAndMergePaths: [
        ...(change.baseOnly ?? [])
          .filter((file) => file.status !== 'deleted')
          .map((file) => file.path),
        ...(change.pullRequestPaths ?? []),
      ],
      headPaths,
    }),
    ...collectInstructionFindings(all, slices.instructions),
    ...collectChangeFindings({
      files: all,
      manifests,
      baseManifests,
      baseTexts,
      versionsBefore,
      earlierPaths,
      consumerManifests,
      config: options.config,
      linkedIssue: options.linkedIssue,
      isSync,
      isSyncAuthor:
        options.author !== undefined && options.config.syncAuthors.includes(options.author),
    }),
  ];

  return {
    slices,
    findings,
    signals: buildRiskSignals({
      change,
      slices,
      manifests,
      config: options.config,
      title: options.title,
      body: options.body,
      pastEscapes: options.pastEscapes,
    }),
    isSync,
    isRelease: isReleaseChange(change.files, baseTexts, headTexts),
    files: changed,
  };
}

async function readTreePaths(options: RunStaticStageOptions, commit: string): Promise<string[]> {
  const result = await options.runner.run(['git', 'ls-tree', '-r', '--name-only', '-z', commit], {
    cwd: options.repoDir,
  });

  if (result.exitCode !== 0) {
    throw new Error(`git ls-tree failed: ${result.stderr.trim()}`);
  }

  return result.stdout.split('\0').filter((path) => path !== '');
}

function collectContextPaths(
  files: readonly ChangedFile[],
  headPaths: readonly string[],
  config: ReviewConfig,
): string[] {
  const paths = new Set<string>();

  const instructions = headPaths.filter((path) => isGlobMatch(path, config.instructions));

  for (const file of files) {
    if (file.kind === 'code') {
      const stem = basename(file.path).replace(/\.(?:[cm]?[jt]sx?|vue|svelte)$/u, '.');
      const directory = dirname(file.path);

      const testDirs = new Set([directory, join(directory, '__tests__')]);

      for (const path of headPaths) {
        if (
          testDirs.has(dirname(path)) &&
          basename(path).startsWith(stem) &&
          pickFileKind(path, config) === 'test'
        ) {
          paths.add(path);
        }
      }
    }

    if (file.kind === 'instructions') {
      for (const path of instructions) {
        paths.add(path);
      }
    }
  }

  return [...paths];
}

function buildAnalyzedFile(
  file: ChangedFile,
  text: string | null,
  isContext: boolean,
  config: ReviewConfig,
): AnalyzedFile {
  const parsed = text === null ? null : parseSource(file.path, text);

  return {
    file,
    isContext,
    text,
    parsed,
    analysis: parsed === null ? null : collectSourceFacts(parsed, config.stack),
    lines: buildChangedLines(file),
  };
}

function collectBaseChecks(
  files: readonly AnalyzedFile[],
  baseTexts: ReadonlyMap<string, string>,
  config: ReviewConfig,
): Map<string, string[]> {
  const checks = new Map<string, string[]>();

  for (const entry of files) {
    const basePath = entry.file.oldPath ?? entry.file.path;
    const baseText = baseTexts.get(basePath);
    const parsed = baseText === undefined ? null : parseSource(basePath, baseText);

    if (parsed === null) {
      continue;
    }

    const security = collectSourceFacts(parsed, config.stack).security;

    checks.set(
      entry.file.path,
      security.flatMap((item) =>
        item.part === 'allow-deny-check' && item.body !== undefined ? [item.body] : [],
      ),
    );
  }

  return checks;
}

function buildContextFile(path: string, config: ReviewConfig): ChangedFile {
  return {
    path,
    oldPath: path,
    status: 'modified',
    binary: false,
    kind: pickFileKind(path, config),
    hunks: [],
    addedLines: 0,
    deletedLines: 0,
  };
}

// The version each changed package had where the pull request starts. A run can read only the files of
// the latest push, so the manifest is read there even when this run's files leave it out.
async function readVersionsBefore(
  options: RunStaticStageOptions,
  manifests: readonly PackageManifest[],
): Promise<Map<string, string | null>> {
  const change = options.change;

  if (!change.files.some((file) => isGlobMatch(file.path, options.config.versionBump))) {
    return new Map();
  }

  const paths = [
    ...manifests.map((manifest) => manifest.path),
    ...change.files.map((file) => file.oldPath ?? file.path),
    ...(change.pullRequestPaths ?? []),
  ].filter((path) => basename(path) === 'package.json');

  const texts = await readFilesAtCommit(
    options.runner,
    options.repoDir,
    change.mergeBase ?? change.base,
    [...new Set(paths)],
  );

  const oldPaths = new Map(change.files.map((file) => [file.path, file.oldPath]));

  const before = [...texts].flatMap(([path, text]) => parsePackageManifest(path, text) ?? []);

  return new Map(
    manifests.flatMap((manifest) => {
      // a package that the pull request moves keeps its name
      const pathBefore = oldPaths.get(manifest.path) ?? manifest.path;

      const earlier =
        before.find((item) => item.path === pathBefore) ??
        before.find((item) => item.name !== null && item.name === manifest.name);

      return earlier === undefined ? [] : [[manifest.path, earlier.version]];
    }),
  );
}

function collectEarlierPaths(change: Change, config: ReviewConfig): string[] {
  const read = new Set(change.files.flatMap((file) => [file.path, file.oldPath ?? file.path]));

  return (change.pullRequestPaths ?? []).filter(
    (path) => !read.has(path) && !isGlobMatch(path, config.generated),
  );
}

async function readConsumerManifests(options: RunStaticStageOptions): Promise<ConsumerManifest[]> {
  const reader = options.readConsumerFile;

  if (reader === undefined) {
    return [];
  }

  const manifests: ConsumerManifest[] = [];

  for (const consumer of options.config.consumers) {
    const text = await reader(consumer.repo, consumer.path);

    const manifest = text === null ? null : parsePackageManifest(consumer.path, text);

    if (manifest !== null) {
      manifests.push({ repo: consumer.repo, path: consumer.path, manifest });
    }
  }

  return manifests;
}
