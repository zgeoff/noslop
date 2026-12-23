import type { Finding } from '@noslop/contract';
import { formatPathCode } from '@noslop/contract';
import type { ChangedFile } from '@noslop/static-stage';
import { getLensPrompt } from './get-lens-prompt';
import { renderCriteria } from './render/render-criteria';
import { renderHunks } from './render/render-hunks';
import type { LeftOutFile } from './render/render-left-out';
import { renderLeftOut } from './render/render-left-out';
import { renderVision } from './render/render-vision';

export interface DesignPromptInput {
  title: string;
  body: string;

  findings: readonly Finding[];
  files: readonly ChangedFile[];
  leftOut: readonly LeftOutFile[];
  base: string;
  head: string;

  hunksFile: string | null;

  vision?: string | null;
}

export function buildDesignPrompt(input: DesignPromptInput): string {
  const sections = [
    getLensPrompt('shared-header').replace('{{criteria}}', renderCriteria()),
    `# Lens: design\n\n${getLensPrompt('design')}`,
    '# Input',
    `The pull request runs from commit ${input.base} to commit ${input.head}.`,
    `## Pull request\n\nTitle: ${input.title}\n\n${input.body.trim() || 'The body is empty.'}`,
    ...(input.vision === undefined || input.vision === null ? [] : [renderVision(input.vision)]),
    renderFindings(
      '## Findings of this review',
      'This review reports no finding.',
      input.findings.map((finding) => ({
        id: finding.id,
        lens: finding.lens,
        severity: finding.severity,
        title: finding.title,
        body: finding.body,
        anchor: finding.anchor,
      })),
    ),
  ];

  if (input.files.length > 0) {
    const diff =
      input.hunksFile === null
        ? `## Hunks\n\n${renderHunks(input.files)}`
        : renderHunksFile(input.files, input.hunksFile);

    sections.push(diff);
  }

  if (input.leftOut.length > 0) {
    sections.push(renderLeftOut(input.leftOut));
  }

  return `${sections.join('\n\n')}\n`;
}

function renderFindings(heading: string, empty: string, findings: readonly unknown[]): string {
  if (findings.length === 0) {
    return `${heading}\n\n${empty}`;
  }

  return `${heading}\n\n\`\`\`json\n${JSON.stringify(findings, null, 2)}\n\`\`\``;
}

function renderHunksFile(files: readonly ChangedFile[], hunksFile: string): string {
  return [
    '## Hunks',
    `The hunks of this pull request are too large for this input, so the file ${formatPathCode(hunksFile)} in your working directory holds them, in the form this section would, with the head line number beside each line. Read that file whole before you judge the approach. It holds the hunks of these files:`,
    files.map((file) => `- ${formatPathCode(file.path)}`).join('\n'),
  ].join('\n\n');
}
