import { basename } from 'node:path';
import type {
  DispositionKind,
  DroppedFinding,
  Finding,
  NotReviewedFile,
  ReviewResult,
  Severity,
} from '@noslop/contract';
import { formatPathCode } from '@noslop/contract';
import { match } from 'ts-pattern';
import { formatMarker } from '../markers/format-marker';
import type { SummaryMarker } from '../markers/summary-marker';
import { formatInertText } from './format-inert-text';

export interface FixConfirmation {
  id: string;
  title: string;
  kind: DispositionKind;

  // the sha a `fixed` answer names, and empty for any other answer
  commit: string;

  // names the answer in the summary marker
  ref: string;

  status: 'fixed' | 'not-fixed' | 'unjudged';

  failure?: string;
}

export interface FixStatus {
  confirmations: readonly FixConfirmation[];
  posted: number;
}

export function formatSummaryComment(
  result: ReviewResult,
  marker: SummaryMarker,
  fixes: FixStatus,
  links: ReadonlyMap<string, string>,
): string {
  const confirmations = fixes.confirmations;
  const lines = [`### noslop: ${formatHeadline(result.findings, fixes)}`];

  if (result.findings.length > 0) {
    lines.push('', `**Risk: ${pickRisk(result.findings)}.**`);
  }

  if (result.failedCalls.length > 0) {
    const count = result.failedCalls.length;

    lines.push(
      '',
      `⚠️ ${count} lens ${count === 1 ? 'call' : 'calls'} failed, so this review is partial.`,
    );
  }

  if (result.notReviewed.length > 0) {
    lines.push('', formatNotReviewed(result.notReviewed));
  }

  if (confirmations.length > 0) {
    lines.push('');

    for (const item of confirmations) {
      const place = item.commit === '' ? 'at the head' : `in \`${item.commit.slice(0, 7)}\``;
      const reason = item.failure === undefined ? '' : ` (${item.failure})`;
      const answer = `\`${item.kind}\``;

      const line =
        item.kind === 'fixed'
          ? match(item.status)
              .with('fixed', () => `✅ ${item.title}: fixed ${place}`)
              .with('not-fixed', () => `❌ ${item.title}: not fixed ${place}${reason}`)
              .with('unjudged', () => `❔ ${item.title}: not judged ${place}${reason}`)
              .exhaustive()
          : match(item.status)
              .with('fixed', () => `✅ ${item.title}: ${answer} accepted`)
              .with('not-fixed', () => `❌ ${item.title}: ${answer} not accepted${reason}`)
              .with('unjudged', () => `❔ ${item.title}: ${answer} not judged${reason}`)
              .exhaustive();

      lines.push(line);
    }
  }

  if (result.findings.length > 0) {
    lines.push('', '| | Finding | File |', '|---|---|---|');

    for (const finding of sortFindings(result.findings)) {
      const title = finding.title.replaceAll('|', String.raw`\|`);
      const link = links.get(finding.id);
      const file = `\`${basename(finding.anchor.path)}:${finding.anchor.startLine}\``;

      lines.push(
        `| ${finding.severity} | ${link === undefined ? title : `[${title}](${link})`} | ${file} |`,
      );
    }
  }

  const notWorthFixing = result.dropped.filter((item) => item.reason === 'not-worth-fixing');

  if (notWorthFixing.length > 0) {
    lines.push('', formatNotWorthFixing(notWorthFixing));
  }

  lines.push('', '<details><summary>Review details</summary>', '', formatDetails(result));

  for (const call of result.failedCalls) {
    lines.push('', `Failed call \`${call.id}\` (${call.lenses.join(', ')}): ${call.reason}`);
  }

  lines.push('</details>', formatMarker('summary', marker));

  return lines.join('\n');
}

const SEVERITIES: readonly Severity[] = ['P1', 'P2', 'P3'];

function formatHeadline(findings: readonly Finding[], fixes: FixStatus): string {
  const fixed = fixes.confirmations.filter(
    (item) => item.kind === 'fixed' && item.status === 'fixed',
  ).length;

  if (findings.length === 0 && fixed > 0 && fixed === fixes.posted) {
    return fixed === 1 ? '1 finding fixed' : `all ${fixed} findings fixed`;
  }

  if (findings.length === 0) {
    return fixes.posted > 0 ? 'no new findings' : 'no findings';
  }

  const counts = SEVERITIES.map(
    (severity) =>
      [severity, findings.filter((finding) => finding.severity === severity).length] as const,
  ).filter(([, count]) => count > 0);

  const total = findings.length === 1 ? '1 finding' : `${findings.length} findings`;
  const [only] = counts;

  if (counts.length === 1 && only !== undefined) {
    const [severity] = only;

    if (findings.length === 1) {
      return `${total}, ${severity}`;
    }

    return `${total}, ${findings.length === 2 ? 'both' : 'all'} ${severity}`;
  }

  return `${total}: ${counts.map(([severity, count]) => `${count} ${severity}`).join(', ')}`;
}

function pickRisk(findings: readonly Finding[]): 'high' | 'medium' | 'low' {
  if (findings.some((finding) => finding.severity === 'P1' || finding.riskClass !== undefined)) {
    return 'high';
  }

  return findings.some((finding) => finding.severity === 'P2') ? 'medium' : 'low';
}

const NOT_REVIEWED_REASONS: Readonly<Record<NotReviewedFile['reason'], string>> = {
  data: 'data file',
  'too-large': 'too large',
};

// GitHub refuses a comment body past its length limit, so the summary names the first files and
// counts the rest, and cuts a long path
const NOT_REVIEWED_SHOWN = 20;
const PATH_SHOWN = 200;

function formatNotReviewed(files: readonly NotReviewedFile[]): string {
  const count = files.length === 1 ? '1 file' : `${files.length} files`;
  const rest = files.length - NOT_REVIEWED_SHOWN;

  const lines = files
    .slice(0, NOT_REVIEWED_SHOWN)
    .map(
      (file) =>
        `- ${formatPathCode(cutText(file.path, PATH_SHOWN))}: not reviewed: ${NOT_REVIEWED_REASONS[file.reason]}`,
    );

  if (rest > 0) {
    lines.push(`- and ${rest} more`);
  }

  return [`⚠️ ${count} left out of the review:`, ...lines].join('\n');
}

function cutText(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length)}…` : text;
}

function sortFindings(findings: readonly Finding[]): Finding[] {
  return findings.toSorted(
    (left, right) =>
      SEVERITIES.indexOf(left.severity) - SEVERITIES.indexOf(right.severity) ||
      left.anchor.path.localeCompare(right.anchor.path),
  );
}

const DROPPED_SHOWN = 20;
const REASON_SHOWN = 300;

function formatNotWorthFixing(dropped: readonly DroppedFinding[]): string {
  const count = dropped.length === 1 ? '1 finding' : `${dropped.length} findings`;
  const rest = dropped.length - DROPPED_SHOWN;

  const lines = dropped.slice(0, DROPPED_SHOWN).map((item) => {
    const title = formatInertText(cutText(item.title, REASON_SHOWN));

    const place = formatPathCode(
      `${cutText(item.anchor.path, PATH_SHOWN)}:${item.anchor.startLine}`,
    );

    const why = formatInertText(cutText(item.why ?? 'no reason recorded', REASON_SHOWN));

    return `- ${title} (${place}): ${why}`;
  });

  if (rest > 0) {
    lines.push(`- and ${rest} more`);
  }

  return [
    `<details><summary>${count} dropped as not worth fixing</summary>`,
    '',
    ...lines,
    '</details>',
  ].join('\n');
}

function formatDetails(result: ReviewResult): string {
  const parts = [
    `\`${result.head.slice(0, 12)}\` against \`${result.base.slice(0, 12)}\``,
    `${result.depth} depth`,
    `lenses ${result.lenses.length === 0 ? 'none' : result.lenses.join(', ')}`,
  ];

  if (result.special !== null) {
    parts.push(`special change: ${result.special}`);
  }

  return parts.join(' · ');
}
