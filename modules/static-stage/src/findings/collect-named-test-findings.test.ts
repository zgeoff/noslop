import { expect, test } from 'bun:test';
import { buildMockChangedFile } from '@noslop/contract/test-utils/build-mock-changed-file';
import { collectNamedTestFindings } from './collect-named-test-findings';

function setupTest() {
  const entry = {
    file: buildMockChangedFile(),
    isContext: false,
    text: null,
    parsed: null,
    analysis: null,
    lines: {
      added: new Set([1]),
      touched: new Set(Array.from({ length: 20_000 }, (_, index) => index + 1)),
    },
  };

  return {
    collectFindings: (body: string, headPaths: string[]) =>
      collectNamedTestFindings([entry], { body, headPaths, pullRequestAndMergePaths: [] }),
  };
}

// 65,536 characters is the longest body that GitHub takes
test.each([
  ['edit verbs and tests', 'added x tests ', ' z a.test.ts'],
  ['edit verbs', 'added ', ' z a.test.ts'],
  ['words that place an edit', 'added to the ', ' z a.test.ts'],
  ['one test name', 'adds a.test.ts ', ''],
  ['test names in quotes', '`a.test.ts` "', ''],
  ['spaces', ' ', 'a.test.ts'],
  ['line breaks', '\n ', 'a.test.ts'],
  ['links', 'https://', ' a.test.ts'],
  ['parentheses', '(a)(', ' a.test.ts'],
])('it reads the longest body that repeats %s in under a second', (_, part, end) => {
  const ctx = setupTest();
  const body = `${part.repeat(65_536).slice(0, 65_536 - end.length)}${end}`;
  const startedAtMs = performance.now();

  ctx.collectFindings(body, ['a.test.ts']);

  expect(performance.now() - startedAtMs).toBeLessThan(1000);
});

test('it reads the longest body of different test names in a large repo in under a second', () => {
  const ctx = setupTest();
  const names = Array.from({ length: 6000 }, (_, index) => `${index + 10_000}.test.ts`);
  const headPaths = Array.from({ length: 20_000 }, (_, index) => `src/notes/${index}.test.ts`);
  const body = `Adds ${names.join(' ')}`.slice(0, 65_536);
  const startedAtMs = performance.now();
  const findings = ctx.collectFindings(body, headPaths);

  expect(performance.now() - startedAtMs).toBeLessThan(1000);
  expect(findings).not.toBeEmpty();
});
