import { expect, test } from 'bun:test';
import { findMarkdownSection } from './find-markdown-section';

test.each([
  [
    'the section up to the next heading of its level',
    '## Aim\n\nBe small.\n\n## Other\n\nNo.',
    'Be small.',
  ],
  [
    'deeper headings as part of the section',
    '## Aim\n\n### One\n\nBe small.\n\n# Top',
    '### One\n\nBe small.',
  ],
  ['a section that ends the file', '# Aim\r\nBe small.\r\n', 'Be small.'],
  [
    'a hash line in a fenced block as code',
    '## Aim\n\n```sh\n# build\n```\n\nBe small.',
    '```sh\n# build\n```\n\nBe small.',
  ],
  ['a heading with closing marks', '## Aim ##\nBe small.', 'Be small.'],
  [
    'an underlined heading as part of the section',
    '## Aim\n\nBe small.\n\nOther\n-----\nStay small.',
    'Be small.\n\nOther\n-----\nStay small.',
  ],
])('it returns %s', (_name, markdown, expected) => {
  expect(findMarkdownSection(markdown, 'Aim')).toBe(expected);
});

test.each([
  ['no such heading', '## Other\n\nNo.'],
  ['an empty section', '## Aim\n\n## Other'],
  ['the heading only inside a fenced block', '```md\n## Aim\nBe small.\n```'],
])('it returns null for %s', (_name, markdown) => {
  expect(findMarkdownSection(markdown, 'Aim')).toBeNull();
});
