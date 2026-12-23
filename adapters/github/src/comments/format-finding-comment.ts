import type { Finding } from '@noslop/contract';
import { isDeferrable } from '../check/is-deferrable';
import type { FindingMarker, FoldedFinding } from '../markers/finding-marker';
import { formatMarker } from '../markers/format-marker';
import { formatDispositionForms } from './format-disposition-forms';
import { formatFindingHeading } from './format-finding-heading';

export function formatFindingComment(
  finding: Finding,
  head: string,
  folded: readonly Finding[] = [],
): string {
  // one reply answers the whole comment, so it offers a deferral only when each finding takes one
  const canDeferAll = [finding, ...folded].every((item) =>
    isDeferrable(toFindingMarker(item, head, [])),
  );

  const lines = [
    formatFindingHeading(finding.severity, finding.lens, finding.title),
    '',
    finding.body,
  ];

  if (finding.unverifiedFact !== undefined) {
    lines.push('', `**Not checked:** ${finding.unverifiedFact}`);
  }

  if (finding.fix !== undefined) {
    lines.push('', `**Fix:** ${finding.fix}`);
  }

  if (folded.length > 0) {
    lines.push(
      '',
      `<details><summary>The same finding at ${folded.length} more places, which one reply answers</summary>`,
      '',
      ...folded.map(
        (other) =>
          `- <code>${escapeHTML(other.anchor.path)}:${other.anchor.startLine}-${other.anchor.endLine}</code> \`${other.id}\``,
      ),
      '</details>',
    );
  }

  lines.push(
    '',
    '<details><summary>Reply options</summary>',
    '',
    `Start your reply with one of: ${formatDispositionForms(canDeferAll).join(', ')}.`,
    ...(folded.length === 0
      ? []
      : [
          '',
          `To answer the findings of this comment apart, start the reply with one line per finding: its id, a space, and one of those forms, as \`${finding.id} fixed <sha>\`.`,
        ]),
    '</details>',
    '<details><summary>Details</summary>',
    '',
    `Finding \`${finding.id}\` · lens ${finding.lens} · criterion ${finding.criterion} · rule ${finding.rule ?? 'none'}`,
    '</details>',
    formatMarker('finding', toFindingMarker(finding, head, folded)),
  );

  return lines.join('\n');
}

function toFindingMarker(
  finding: Finding,
  head: string,
  folded: readonly Finding[],
): FindingMarker {
  return {
    id: finding.id,
    title: finding.title,
    path: finding.anchor.path,
    lens: finding.lens,
    severity: finding.severity,
    riskClass: finding.riskClass ?? null,
    writtenByChange: finding.writtenByChange,
    criterion: finding.criterion,
    rule: finding.rule ?? null,
    head,
    ...(folded.length === 0 ? {} : { folded: folded.map((other) => toFoldedFinding(other)) }),
  };
}

function toFoldedFinding(finding: Finding): FoldedFinding {
  return {
    id: finding.id,
    title: finding.title,
    path: finding.anchor.path,
    startLine: finding.anchor.startLine,
    line: finding.anchor.endLine,
    riskClass: finding.riskClass ?? null,
    writtenByChange: finding.writtenByChange,
    body: finding.body,
    fix: finding.fix ?? null,
  };
}

// a file path comes from the change, so its markup is escaped and no comment or marker can form
function escapeHTML(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}
