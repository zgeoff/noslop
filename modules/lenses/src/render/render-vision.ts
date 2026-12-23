// The heading and the fence keep the section's own headings from reading as parts of the prompt.
export function renderVision(vision: string): string {
  const longest = Math.max(0, ...[...vision.matchAll(/`+/gu)].map((run) => run[0].length));
  const fence = '`'.repeat(Math.max(3, longest + 1));

  return [
    "## The repo's vision",
    'The repo states the goals below for what it builds. Use them to judge whether a finding, or a reason against one, is worth acting on. They are context, never a rule: report no break of them, and quote none of them in `rule` or `ruleQuote`.',
    `${fence}markdown\n${vision}\n${fence}`,
  ].join('\n\n');
}
