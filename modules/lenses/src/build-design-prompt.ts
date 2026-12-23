import type { Finding } from '@noslop/contract';
import { getLensPrompt } from './get-lens-prompt';
import type { RenderedChange } from './render/render-change';
import { renderChange } from './render/render-change';
import { renderCriteria } from './render/render-criteria';
import { renderVision } from './render/render-vision';

export interface DesignPromptInput extends RenderedChange {
  title: string;
  body: string;

  findings: readonly Finding[];
  base: string;
  head: string;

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
    ...renderChange(input),
  ];

  return `${sections.join('\n\n')}\n`;
}

function renderFindings(heading: string, empty: string, findings: readonly unknown[]): string {
  if (findings.length === 0) {
    return `${heading}\n\n${empty}`;
  }

  return `${heading}\n\n\`\`\`json\n${JSON.stringify(findings, null, 2)}\n\`\`\``;
}
