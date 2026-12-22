import { basename } from 'node:path';
import type { DiffLine, Hunk, ReviewConfig } from '@noslop/contract';
import type { AnalyzedFile, PackageManifest } from '../analyzed-file';
import { isGlobMatch } from '../is-glob-match';
import { isInPackage } from '../is-in-package';
import { isWorkflowFile } from '../is-workflow-file';
import type { SourceLocation } from '../types';
import type { StaticFinding } from './build-static-finding';
import { buildStaticFinding } from './build-static-finding';
import { findFirstChange } from './find-first-change';

export interface ConsumerManifest {
  repo: string;
  path: string;
  manifest: PackageManifest;
}

export interface ChangeFindingInputs {
  files: readonly AnalyzedFile[];
  manifests: readonly PackageManifest[];
  baseManifests: ReadonlyMap<string, PackageManifest>;

  baseTexts: ReadonlyMap<string, string>;

  // The version of each package before the pull request, by the manifest's path at the head.
  versionsBefore: ReadonlyMap<string, string | null>;

  // The paths of the pull request that an earlier review read.
  earlierPaths: readonly string[];
  consumerManifests: readonly ConsumerManifest[];
  config: ReviewConfig;
  linkedIssue: string | null;
  isSync: boolean;

  isSyncAuthor: boolean;
}

export function collectChangeFindings(inputs: ChangeFindingInputs): StaticFinding[] {
  return [
    ...collectRefusedBumps(inputs),
    ...collectBoundsOverLimit(inputs),
    ...collectSyncedEdits(inputs),
    ...collectStrayFormatHunks(inputs),
    ...collectMissingBumps(inputs),
  ];
}

function collectRefusedBumps(inputs: ChangeFindingInputs): StaticFinding[] {
  return inputs.manifests.flatMap((manifest) => {
    const before = inputs.baseManifests.get(manifest.path);

    if (
      manifest.name === null ||
      manifest.version === null ||
      before === undefined ||
      before.version === manifest.version
    ) {
      return [];
    }

    const name = manifest.name;
    const version = manifest.version;

    const dependents = [
      ...inputs.manifests
        .filter((other) => other.path !== manifest.path)
        .map((other) => ({ label: other.path, range: other.dependencies[name] })),
      ...inputs.consumerManifests.map((consumer) => ({
        label: `${consumer.repo} ${consumer.path}`,
        range: consumer.manifest.dependencies[name],
      })),
    ];

    return dependents.flatMap((dependent) => {
      const range = dependent.range;

      if (range === undefined || /^(?:workspace|catalog|file|link|git|https?):/u.test(range)) {
        return [];
      }

      if (Bun.semver.satisfies(version, range)) {
        return [];
      }

      return [
        buildStaticFinding({
          title: `Version ${version} of ${name} falls outside a consumer's range`,
          body: `${dependent.label} pins ${name} at ${range}, which ${version} does not satisfy, so that consumer cannot take the release.`,
          anchor: getVersionLocation(manifest),
          criterion: 'outage',
        }),
      ];
    });
  });
}

function getVersionLocation(manifest: PackageManifest): SourceLocation {
  return { path: manifest.path, startLine: manifest.versionLine, endLine: manifest.versionLine };
}

function collectBoundsOverLimit(inputs: ChangeFindingInputs): StaticFinding[] {
  return inputs.files.flatMap((entry) =>
    (entry.analysis?.schemaBounds ?? []).flatMap((bound) => {
      const limit = inputs.config.limits[bound.property];

      if (
        entry.isContext ||
        limit === undefined ||
        bound.max <= limit ||
        !entry.lines.touched.has(bound.line)
      ) {
        return [];
      }

      return [
        buildStaticFinding({
          title: `Schema lets "${bound.property}" reach ${bound.max}, above the limit of ${limit}`,
          body: `The schema accepts a "${bound.property}" up to ${bound.max}, and the downstream limit is ${limit}, so a valid input fails downstream.`,
          anchor: { path: entry.file.path, startLine: bound.line, endLine: bound.line },
          criterion: 'wrong-behaviour-edge-path',
          fix: `Bound "${bound.property}" at ${limit} or less.`,
        }),
      ];
    }),
  );
}

function collectSyncedEdits(inputs: ChangeFindingInputs): StaticFinding[] {
  if (inputs.isSync || inputs.isSyncAuthor) {
    return [];
  }

  return inputs.files.flatMap((entry) => {
    const synced = [entry.file.path, entry.file.oldPath ?? entry.file.path].find((path) =>
      isGlobMatch(path, inputs.config.synced),
    );

    if (
      entry.isContext ||
      synced === undefined ||
      isWorkflowPinOnly(entry, inputs.baseTexts.get(entry.file.path) ?? null)
    ) {
      return [];
    }

    return [
      buildStaticFinding({
        title: `Edit to the synced copy ${basename(synced)}`,
        body: `${synced} is a synced copy, so the next sync from its source overwrites this edit.`,
        anchor: findFirstChange(entry),
        criterion: 'intent-mismatch',
        fix: 'Make the change in the source repo, and let the sync bring it here.',
      }),
    ];
  });
}

function isWorkflowPinOnly(entry: AnalyzedFile, baseText: string | null): boolean {
  return (
    entry.file.status === 'modified' &&
    isWorkflowFile(entry.file.path) &&
    baseText !== null &&
    entry.text !== null &&
    hasOnlyCallRefChanges(baseText, entry.text) &&
    hasOnlyCallLineChanges(entry)
  );
}

function hasOnlyCallRefChanges(before: string, after: string): boolean {
  const left = tryParseYAML(before);
  const right = tryParseYAML(after);

  return (
    left.ok &&
    right.ok &&
    Bun.deepEquals(normalizeCallRefs(left.value), normalizeCallRefs(right.value), true)
  );
}

function tryParseYAML(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: Bun.YAML.parse(text) };
  } catch {
    return { ok: false };
  }
}

const WORKFLOW_CALL = /^[^\s@/]+\/[^\s@/]+\/\.github\/workflows\/[^\s@]+\.ya?ml@\S+$/u;

function normalizeCallRefs(document: unknown): unknown {
  if (!isRecord(document) || !isRecord(document['jobs'])) {
    return document;
  }

  const jobs = Object.fromEntries(
    Object.entries(document['jobs']).map(([id, job]) => {
      const uses = isRecord(job) ? job['uses'] : undefined;

      return typeof uses === 'string' && isRecord(job) && WORKFLOW_CALL.test(uses)
        ? [id, { ...job, uses: uses.slice(0, uses.indexOf('@')) }]
        : [id, job];
    }),
  );

  return { ...document, jobs };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// a YAML parse drops comments and layout, so each changed line must also be a `uses:` line whose
// text outside the ref stays the same
function hasOnlyCallLineChanges(entry: AnalyzedFile): boolean {
  return (
    entry.file.hunks.length > 0 &&
    entry.file.hunks.every((hunk) => {
      const deleted = hunk.lines.filter((line) => line.kind === 'deleted');
      const added = hunk.lines.filter((line) => line.kind === 'added');

      return (
        deleted.length === added.length &&
        deleted.every((line, index) => {
          const before = findWorkflowCall(line.text);
          const after = findWorkflowCall(added[index]?.text ?? '');

          return before !== null && before === after;
        })
      );
    })
  );
}

function findWorkflowCall(text: string): string | null {
  // a quoted call ends at its closing quote, and YAML starts a comment only at a # after whitespace,
  // so a # inside the quotes or inside a bare ref belongs to the ref
  const match =
    /^(?<head>\s*(?:-\s+)?uses:\s*)(?:"(?<double>[^\s"'@/]+\/[^\s"'@/]+\/\.github\/workflows\/[^\s"'@]+\.ya?ml)@[^"]+"|'(?<single>[^\s"'@/]+\/[^\s"'@/]+\/\.github\/workflows\/[^\s"'@]+\.ya?ml)@[^']+'|(?<bare>[^\s"'@/]+\/[^\s"'@/]+\/\.github\/workflows\/[^\s"'@]+\.ya?ml)@[^\s"']+)(?<tail>(?:\s+#.*)?\s*)$/u.exec(
      text,
    );

  if (match?.groups === undefined) {
    return null;
  }

  const head = match.groups['head'] ?? '';
  const path = match.groups['double'] ?? match.groups['single'] ?? match.groups['bare'];
  const quote = text.charAt(head.length).replace(/[^"']/u, '');

  return `${head}${quote}${path}@${quote}${match.groups['tail'] ?? ''}`;
}

// an issue that asks for a reformat rarely names each file the formatter rewrites
const REFORMAT_SCOPE = /\bre-?format|\bformat(?:ting|ter|-only)\b/iu;

function collectStrayFormatHunks(inputs: ChangeFindingInputs): StaticFinding[] {
  const issue = inputs.linkedIssue;

  if (issue === null || REFORMAT_SCOPE.test(issue)) {
    return [];
  }

  return inputs.files.flatMap((entry) => {
    const path = entry.file.path;

    if (entry.isContext || issue.includes(path) || issue.includes(basename(path))) {
      return [];
    }

    return entry.file.hunks.flatMap((hunk) => {
      const added = hunk.lines.filter((line) => line.kind === 'added');
      const first = added[0]?.newLine;
      const last = added.at(-1)?.newLine;

      if (
        !isFormatOnlyHunk(hunk) ||
        first === undefined ||
        first === null ||
        last === undefined ||
        last === null
      ) {
        return [];
      }

      return [
        buildStaticFinding({
          title: `Format-only edit to ${basename(path)}, outside the linked issue`,
          body: 'The hunk changes only whitespace and line breaks, in a file the linked issue does not name, so it widens the change past its intent.',
          anchor: {
            path,
            startLine: first,
            endLine: Math.min(last, first + 9),
          },
          criterion: 'intent-mismatch',
          fix: 'Drop the hunk, or move it to its own change.',
        }),
      ];
    });
  });
}

function isFormatOnlyHunk(hunk: Hunk): boolean {
  return (
    hunk.lines.some((line) => line.kind === 'deleted') &&
    hunk.lines.some((line) => line.kind === 'added') &&
    collectChangeRuns(hunk.lines).every(
      (run) => normalizeSpace(run.deleted.join('')) === normalizeSpace(run.added.join('')),
    )
  );
}

interface ChangeRun {
  deleted: string[];
  added: string[];
}

function collectChangeRuns(lines: readonly DiffLine[]): ChangeRun[] {
  const runs: ChangeRun[] = [];
  let current: ChangeRun | null = null;

  for (const line of lines) {
    if (line.kind === 'context') {
      current = null;
      continue;
    }

    if (current === null) {
      current = { deleted: [], added: [] };

      runs.push(current);
    }

    current[line.kind].push(line.text);
  }

  return runs;
}

// whitespace inside a string literal is part of its value, so a change there is never format-only
function normalizeSpace(text: string): string {
  return text.replaceAll(
    /(?<quoted>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\s+/gu,
    '$<quoted>',
  );
}

function collectMissingBumps(inputs: ChangeFindingInputs): StaticFinding[] {
  const needing = new Map<string, { manifest: PackageManifest; entry: AnalyzedFile }>();

  for (const entry of inputs.files) {
    const owner = entry.isContext ? null : findReleasedPackage(entry.file.path, inputs);

    if (owner !== null && !needing.has(owner.path)) {
      needing.set(owner.path, { manifest: owner, entry });
    }
  }

  // the review of an earlier push that needed the same bump already reported it
  const reported = new Set(
    inputs.earlierPaths.map((path) => findReleasedPackage(path, inputs)?.path),
  );

  return [...needing.values()].flatMap((need) => {
    const manifest = need.manifest;

    if (
      reported.has(manifest.path) ||
      inputs.versionsBefore.get(manifest.path) !== manifest.version
    ) {
      return [];
    }

    return [
      buildStaticFinding({
        title: `${manifest.name ?? manifest.path} changes with no version bump`,
        body: `The change edits files that the release rules tie to a version bump, and ${manifest.path} keeps version ${manifest.version ?? 'unset'}.`,
        anchor: findFirstChange(need.entry),
        criterion: 'wrong-behaviour-edge-path',
        missingChange: true,
        isChangeWide: true,
        fix: `Bump the version in ${manifest.path}.`,
      }),
    ];
  });
}

function findReleasedPackage(path: string, inputs: ChangeFindingInputs): PackageManifest | null {
  if (!isGlobMatch(path, inputs.config.versionBump)) {
    return null;
  }

  const [owner] = inputs.manifests
    .filter((manifest) => isInPackage(manifest, path))
    .toSorted((left, right) => right.directory.length - left.directory.length);

  return owner === undefined || owner.isPrivate ? null : owner;
}
