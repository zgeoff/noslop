import type { Finding, FixCheck } from '@noslop/contract';
import { collectTitleBasedIDs } from '@noslop/findings';
import type { Runner } from '@noslop/runner';
import type { StaticRecheck } from './run-static-recheck';

export interface StaticFixCheckInput {
  runner: Runner;
  repoDir: string;
  head: string;

  findingID: string;
  title: string;
  path: string;
  line: number | null;
  postedHead: string | null;

  recheck: StaticRecheck;

  readPostedRecheck: (postedHead: string) => Promise<StaticRecheck>;
}

export async function checkStaticFix(input: StaticFixCheckInput): Promise<FixCheck> {
  const isReported = await probeReported(input);

  if (isReported) {
    return {
      findingID: input.findingID,
      fixed: false,
      reason: 'the static check still reports it at the head',
    };
  }

  const added = await readAddedFinding(input);

  return {
    findingID: input.findingID,
    fixed: added === null,
    reason:
      added === null
        ? 'the static check no longer reports it at the head'
        : `the lines that replaced the reported code bring a finding of their own: ${added.title}`,
  };
}

async function probeReported(input: StaticFixCheckInput): Promise<boolean> {
  if (input.recheck.findings.some((finding) => finding.id === input.findingID)) {
    return true;
  }

  // these findings share a title and get one path, so those of one criterion have the same IDs
  const isTitleBased = (findings: readonly Finding[]): boolean =>
    new Map(findings.map((finding) => [finding.rule ?? finding.criterion, finding]))
      .values()
      .some((finding) =>
        collectTitleBasedIDs({
          ...finding,
          anchor: { ...finding.anchor, path: input.path },
        }).has(input.findingID),
      );

  const changeWide = input.recheck.changeWide.filter((finding) => finding.title === input.title);

  if (changeWide.length > 0) {
    return isTitleBased(changeWide);
  }

  const same = input.recheck.findings.filter(
    (finding) => finding.anchor.path === input.path && finding.title === input.title,
  );

  if (same.length === 0) {
    return false;
  }

  if (input.line === null || input.postedHead === null) {
    return isTitleBased(same);
  }

  // an edit beside the reported code can change the ID while the report stays, so the place decides
  const isAtPlace = await probeReportedAtPlace(input, input.postedHead, input.line, same);

  return isAtPlace;
}

async function probeReportedAtPlace(
  input: StaticFixCheckInput,
  postedHead: string,
  line: number,
  same: readonly Finding[],
): Promise<boolean> {
  const diff = await readPathDiff(input, postedHead);

  if (diff === null) {
    return true;
  }

  const lines = findHeadLines(diff, line);

  return lines !== null && same.some((finding) => isOnLines(finding, lines));
}

async function readPathDiff(
  input: StaticFixCheckInput,
  postedHead: string,
): Promise<string | null> {
  const result = await input.runner.run(
    [
      'git',
      '--literal-pathspecs',
      'diff',
      '--no-ext-diff',
      '--no-renames',
      '--unified=0',
      postedHead,
      input.head,
      '--',
      input.path,
    ],
    { cwd: input.repoDir },
  );

  return result.exitCode === 0 ? result.stdout : null;
}

const HUNK_HEADER =
  /^@@ -(?<oldStart>\d+)(?:,(?<oldCount>\d+))? \+(?<newStart>\d+)(?:,(?<newCount>\d+))? @@/gmu;

interface Lines {
  start: number;
  end: number;
}

function findHeadLines(diff: string, line: number): Lines | null {
  let offset = 0;

  for (const match of diff.matchAll(HUNK_HEADER)) {
    const oldStart = Number(match.groups?.['oldStart']);
    const oldCount = Number(match.groups?.['oldCount'] ?? 1);
    const newStart = Number(match.groups?.['newStart']);
    const newCount = Number(match.groups?.['newCount'] ?? 1);

    if (oldCount > 0 && oldStart <= line && line < oldStart + oldCount) {
      return newCount === 0 ? null : { start: newStart, end: newStart + newCount - 1 };
    }

    // a hunk that only adds lines adds them after its old start
    const oldEnd = oldCount === 0 ? oldStart : oldStart + oldCount - 1;

    if (oldEnd >= line) {
      break;
    }

    offset += newCount - oldCount;
  }

  return { start: line + offset, end: line + offset };
}

function isOnLines(finding: Finding, lines: Lines): boolean {
  return finding.anchor.startLine <= lines.end && lines.start <= finding.anchor.endLine;
}

// a finding on the lines that replaced the reported code, which the replaced lines did not hold
async function readAddedFinding(input: StaticFixCheckInput): Promise<Finding | null> {
  if (input.line === null || input.postedHead === null) {
    return null;
  }

  const diff = await readPathDiff(input, input.postedHead);

  const replaced = diff === null ? null : findReplacedLines(diff, input.line);

  if (replaced === null) {
    return null;
  }

  const onPath = input.recheck.findings.filter((finding) => finding.anchor.path === input.path);
  const candidates = onPath.filter((finding) => isOnLines(finding, replaced.head));

  if (candidates.length === 0) {
    return null;
  }

  const posted = await input.readPostedRecheck(input.postedHead);

  const held = posted.findings.filter(
    (finding) => finding.anchor.path === input.path && isOnLines(finding, replaced.posted),
  );

  // two defects can share a title, so one more of a title counts as added
  return (
    candidates.find(
      (finding) => countTitle(candidates, finding.title) > countTitle(held, finding.title),
    ) ?? null
  );
}

// the lines of the hunk that rewrote the line, at the posted head and at this one
function findReplacedLines(diff: string, line: number): { posted: Lines; head: Lines } | null {
  for (const match of diff.matchAll(HUNK_HEADER)) {
    const oldStart = Number(match.groups?.['oldStart']);
    const oldCount = Number(match.groups?.['oldCount'] ?? 1);
    const newStart = Number(match.groups?.['newStart']);
    const newCount = Number(match.groups?.['newCount'] ?? 1);

    if (oldStart <= line && line < oldStart + oldCount && newCount > 0) {
      return {
        posted: { start: oldStart, end: oldStart + oldCount - 1 },
        head: { start: newStart, end: newStart + newCount - 1 },
      };
    }
  }

  return null;
}

function countTitle(findings: readonly Finding[], title: string): number {
  return findings.filter((finding) => finding.title === title).length;
}
