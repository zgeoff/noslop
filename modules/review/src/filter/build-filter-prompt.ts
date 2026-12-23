import type { Finding } from '@noslop/contract';
import type { RenderedChange } from '@noslop/lenses';
import { renderChange, renderRules, renderVision } from '@noslop/lenses';

export interface FilterPromptInput extends RenderedChange {
  findings: readonly Finding[];

  ruleQuotes: ReadonlyMap<string, string>;
  title: string;
  body: string;
  base: string;
  head: string;
  rules: readonly { name: string; body: string }[] | null;
  vision: string | null;
}

const TASK = [
  "Other reviewers read one change and raised the findings below. They were told to find problems, never to weigh them. You weigh them, as an engineer who follows the rules files and wants what the repo's vision states. Your working directory is the repository at the head commit, read-only. Read the code a finding is about before you decide on it.",
  'Give each finding one verdict:',
  [
    '- `keep`: the changed code is wrong, does not do what the change set out to do, or breaks a written rule on how that code or its tests are written. Also keep a finding when the change itself can cause a failure that would go unnoticed by the person it reaches, or that could not be undone. A mistake that someone might make in a later edit is not a failure of this change.',
    '- `duplicate`: another finding here has the same cause in the same file, and one fix removes both. Name that finding in `of`. A finding that asks for a test is never a duplicate of one that asks for a fix.',
    "- `drop`: acting on it costs more than the failure it prevents. The person the failure reaches would notice it and could put it right, and the fix adds machinery out of proportion to the change, such as a script, a check, a fallback, or a permanent test of a config line or of another tool's behaviour. A one-time check by hand is enough for those.",
  ].join('\n'),
  'A small fix to the changed code is never out of proportion: keep it. When you are unsure, keep. When a finding is false, because the code does not do what it says, drop it and say what the code does. Drop a duplicate of a finding you drop. Judge only these findings: add none and reword none. In `why`, give the reason in one sentence, written for the author of the change.',
];

export function buildFilterPrompt(input: FilterPromptInput): string {
  const findings = input.findings.map((finding) => ({
    id: finding.id,
    lens: finding.lens,
    severity: finding.severity,
    criterion: finding.criterion,
    title: finding.title,
    body: finding.body,
    fix: finding.fix ?? null,
    anchor: finding.anchor,
    secondLocation: finding.secondLocation ?? null,
    rule: finding.rule ?? null,
    ruleQuote: input.ruleQuotes.get(finding.id) ?? null,
  }));

  const sections = [
    ...TASK,
    '# Input',
    `## Findings\n\n\`\`\`json\n${JSON.stringify(findings, null, 2)}\n\`\`\``,
    `The change runs from commit ${input.base} to commit ${input.head}.`,
    `## Pull request\n\nTitle: ${input.title}\n\n${input.body.trim() || 'The body is empty.'}`,
    ...renderChange(input),
    ...(input.rules === null || input.rules.length === 0 ? [] : [renderRules(input.rules)]),
    ...(input.vision === null ? [] : [renderVision(input.vision)]),
  ];

  return `${sections.join('\n\n')}\n`;
}
