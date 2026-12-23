import type {
  ChangedFile,
  DropReason,
  Finding,
  FindingLens,
  ModelFinding,
  ReviewConfig,
  Rule,
  Thresholds,
} from '@noslop/contract';
import {
  CRITERION_SEVERITY,
  TITLE_MAX_LENGTH,
  findingSchema,
  secondLocationSchema,
} from '@noslop/contract';
import type { ChangedLines } from '@noslop/static-stage';
import { buildChangedLines, isGlobMatch } from '@noslop/static-stage';
import { findRuleCitation } from './find-rule-citation';
import { buildFindingID } from './ids/build-finding-id';
import { buildPlacedID } from './ids/build-placed-id';
import { buildStaticFindingID } from './ids/build-static-finding-id';
import { isSameTitle } from './is-same-title';

export interface RawFinding {
  lens: FindingLens;
  callID: string | null;
  finding: ModelFinding;

  // What a static finding reports on, in place of the title and the path in its ID.
  identity?: string;
}

export interface AssembleInput {
  raw: readonly RawFinding[];
  files: readonly ChangedFile[];
  rules: readonly Pick<Rule, 'name' | 'body'>[];
  riskClasses: readonly string[];
  config: ReviewConfig;
}

export interface AssembledFindings {
  findings: Finding[];
  dropped: { raw: RawFinding; reason: DropReason }[];

  // the words of the rule each finding quotes, by the ID of the finding
  ruleQuotes: ReadonlyMap<string, string>;

  // each finding that static analysis reports, also when a model finding of the same defect took its
  // place
  staticIDs: ReadonlySet<string>;
}

export function buildFindings(input: AssembleInput): AssembledFindings {
  const files = new Map(
    input.files.map((file) => [file.path, { file, lines: buildChangedLines(file) }]),
  );

  const dropped: AssembledFindings['dropped'] = [];
  const kept: Finding[] = [];

  const quotes = new Map<Finding, string>();

  for (const raw of input.raw) {
    const result = buildFinding(raw, files, input);

    if (typeof result === 'string') {
      dropped.push({ raw, reason: result });
    } else {
      kept.push(result);

      if (result.rule !== undefined && raw.finding.ruleQuote !== null) {
        quotes.set(result, raw.finding.ruleQuote);
      }
    }
  }

  const distinct = collectDistinctFindings(kept);
  const merged = mergeDuplicates(distinct, input.config.thresholds);
  const findings = buildUniqueIDs(merged.map((item) => item.finding));

  const ruleQuotes = new Map(
    findings.flatMap((finding, index) => {
      const source = merged[index];
      const quote = source === undefined ? undefined : quotes.get(source.finding);

      return quote === undefined ? [] : [[finding.id, quote] as const];
    }),
  );

  const staticIDs = new Set(
    findings.filter((_, index) => merged[index]?.isStatic === true).map((finding) => finding.id),
  );

  return { findings, dropped, ruleQuotes, staticIDs };
}

interface HeadFile {
  file: ChangedFile;
  lines: ChangedLines;
}

function buildFinding(
  raw: RawFinding,
  files: ReadonlyMap<string, HeadFile>,
  input: AssembleInput,
): Finding | DropReason {
  const model = raw.finding;
  const anchor = model.anchor;
  const headFile = files.get(anchor.path);

  if (headFile === undefined || !isInHunks(headFile.file, anchor.startLine, anchor.endLine)) {
    return 'anchor-outside-diff';
  }

  const touched = isOnChangedLine(headFile, anchor.startLine, anchor.endLine, true);
  const location = secondLocationSchema.safeParse(model.secondLocation);
  const secondLocation = location.success ? location.data : undefined;

  if (!touched && secondLocation === undefined && !model.missingChange) {
    return 'outside-diff-without-location';
  }

  const citesRule = model.criterion === 'taste-rule' || model.ruleQuote !== null;
  const cited = citesRule ? findRuleCitation(input.rules, model.rule, model.ruleQuote) : model.rule;

  if (citesRule && cited === null) {
    return 'unknown-rule';
  }

  if (model.verdict === 'PLAUSIBLE' && (model.unverifiedFact ?? '').trim() === '') {
    return 'plausible-without-fact';
  }

  const title =
    model.title.length > TITLE_MAX_LENGTH
      ? `${model.title.slice(0, TITLE_MAX_LENGTH - 3).trimEnd()}...`
      : model.title;

  const riskClass = input.riskClasses.find((name) =>
    isGlobMatch(anchor.path, input.config.riskClasses[name]?.paths ?? []),
  );

  const parsed = findingSchema.safeParse({
    id:
      raw.identity === undefined
        ? buildFindingID(raw.lens, anchor.path, cited ?? model.criterion, title)
        : buildStaticFindingID(raw.identity),
    lens: raw.lens,
    callID: raw.callID,
    title,
    body: model.body,
    anchor,
    ...(secondLocation === undefined ? {} : { secondLocation }),
    severity: CRITERION_SEVERITY[model.criterion],
    criterion: model.criterion,
    ...(citesRule && cited !== null ? { rule: cited } : {}),
    verdict: model.verdict,
    ...(model.verdict === 'PLAUSIBLE' && model.unverifiedFact !== null
      ? { unverifiedFact: model.unverifiedFact }
      : {}),
    writtenByChange:
      !isGlobMatch(anchor.path, input.config.synced) &&
      isOnChangedLine(headFile, anchor.startLine, anchor.endLine, false),
    ...(riskClass === undefined ? {} : { riskClass }),
    ...(model.fix === null || model.fix === '' ? {} : { fix: model.fix }),
  });

  return parsed.success ? parsed.data : 'invalid';
}

// a deleted file and a patch with no text, such as a rename, have no line at the head, so line 1
// stands for the file
function isInHunks(file: ChangedFile, startLine: number, endLine: number): boolean {
  if (file.hunks.length === 0) {
    return startLine === 1 && endLine === 1;
  }

  return file.hunks.some((hunk) => {
    const newStart = Math.max(hunk.newStart, 1);

    return startLine <= newStart + Math.max(hunk.newLines, 1) - 1 && endLine >= newStart;
  });
}

function isOnChangedLine(
  headFile: HeadFile,
  startLine: number,
  endLine: number,
  withDeletions: boolean,
): boolean {
  if (headFile.file.hunks.length === 0) {
    return withDeletions;
  }

  const changed = withDeletions ? headFile.lines.touched : headFile.lines.added;

  for (let line = startLine; line <= endLine; line += 1) {
    if (changed.has(line)) {
      return true;
    }
  }

  return false;
}

// one line can hold the same failing check twice, and the author needs one report of it
function collectDistinctFindings(findings: readonly Finding[]): Finding[] {
  const seen = new Set<string>();

  return findings.filter((finding) => {
    if (finding.lens !== 'static') {
      return true;
    }

    const key = JSON.stringify([finding.id, finding.title, finding.body, finding.anchor]);
    const isNew = !seen.has(key);

    seen.add(key);

    return isNew;
  });
}

const SEVERITY_RANK = { P1: 0, P2: 1, P3: 2 } as const;

interface MergedFinding {
  finding: Finding;
  isStatic: boolean;
}

function mergeDuplicates(findings: readonly Finding[], thresholds: Thresholds): MergedFinding[] {
  const merged: MergedFinding[] = [];

  for (const finding of findings) {
    const index = merged.findIndex((other) => isSameDefect(other.finding, finding, thresholds));
    const other = merged[index];
    const isStatic = finding.lens === 'static';

    if (other === undefined) {
      merged.push({ finding, isStatic });
    } else {
      const isWorse = SEVERITY_RANK[finding.severity] < SEVERITY_RANK[other.finding.severity];

      merged[index] = {
        finding: isWorse ? finding : other.finding,
        isStatic: other.isStatic || isStatic,
      };
    }
  }

  return merged.toSorted(
    (left, right) =>
      SEVERITY_RANK[left.finding.severity] - SEVERITY_RANK[right.finding.severity] ||
      left.finding.anchor.path.localeCompare(right.finding.anchor.path) ||
      left.finding.anchor.startLine - right.finding.anchor.startLine,
  );
}

function isSameDefect(left: Finding, right: Finding, thresholds: Thresholds): boolean {
  const overlaps =
    left.anchor.path === right.anchor.path &&
    left.anchor.startLine <= right.anchor.endLine &&
    right.anchor.startLine <= left.anchor.endLine;

  // each static check reports a place once, so 2 of them with one title are 2 defects
  if (left.lens === 'static' && right.lens === 'static') {
    return false;
  }

  if (!overlaps || (left.lens === 'tests') !== (right.lens === 'tests')) {
    return false;
  }

  return isSameTitle(left.title, right.title, thresholds.mergeMinSharedWords);
}

function buildUniqueIDs(findings: readonly Finding[]): Finding[] {
  const seen = new Map<string, number>();

  return findings.map((finding) => {
    const place = (seen.get(finding.id) ?? 0) + 1;

    seen.set(finding.id, place);

    return { ...finding, id: buildPlacedID(finding.id, place) };
  });
}
