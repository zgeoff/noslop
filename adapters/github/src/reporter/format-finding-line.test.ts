import { expect, test } from 'bun:test';
import { buildMockFinding } from '@noslop/contract/test-utils/build-mock-finding';
import { formatFindingLine } from './format-finding-line';

test('it gives the file, the first line and the title of a finding, with control characters escaped', () => {
  const line = formatFindingLine(
    buildMockFinding({
      title: 'Check the\nempty list',
      anchor: { path: `src/${String.fromCodePoint(27)}[2Ja.ts`, startLine: 4, endLine: 6 },
    }),
  );

  expect(line).toBe(String.raw`src/\x1b[2Ja.ts:4 Check the\x0aempty list`);
});
