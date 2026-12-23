import { expect, test } from 'bun:test';
import { buildMockFinding } from '@noslop/contract/test-utils/build-mock-finding';
import type { FilterVerdict } from './split-filtered-findings';
import { splitFilteredFindings } from './split-filtered-findings';

test.each<{ name: string; verdicts: FilterVerdict[]; kept: string[]; dropped: string[] }>([
  {
    name: 'every finding with no verdict',
    verdicts: [],
    kept: ['a', 'b', 'c', 'static'],
    dropped: [],
  },
  {
    name: 'one finding of a chain of duplicates',
    verdicts: [
      { id: 'a', verdict: 'duplicate', of: 'b', why: '' },
      { id: 'b', verdict: 'duplicate', of: 'c', why: '' },
    ],
    kept: ['a', 'static'],
    dropped: [],
  },
  {
    name: 'one finding of several duplicates of it',
    verdicts: [
      { id: 'a', verdict: 'duplicate', of: 'c', why: '' },
      { id: 'b', verdict: 'duplicate', of: 'c', why: '' },
    ],
    kept: ['a', 'static'],
    dropped: [],
  },
  {
    name: 'one of 2 findings that each repeat the other',
    verdicts: [
      { id: 'a', verdict: 'duplicate', of: 'b', why: '' },
      { id: 'b', verdict: 'duplicate', of: 'a', why: '' },
    ],
    kept: ['a', 'c', 'static'],
    dropped: [],
  },
  {
    name: 'a duplicate of an unknown finding, of itself, of none and of a static finding',
    verdicts: [
      { id: 'a', verdict: 'duplicate', of: 'missing', why: '' },
      { id: 'b', verdict: 'duplicate', of: 'b', why: '' },
      { id: 'c', verdict: 'duplicate', of: 'static', why: '' },
    ],
    kept: ['a', 'b', 'c', 'static'],
    dropped: [],
  },
  {
    name: 'a duplicate of a dropped finding',
    verdicts: [
      { id: 'a', verdict: 'drop', of: null, why: 'The next run shows the failure.' },
      { id: 'b', verdict: 'duplicate', of: 'a', why: '' },
    ],
    kept: ['b', 'c', 'static'],
    dropped: ['a'],
  },
  {
    name: 'a finding dropped with a blank reason',
    verdicts: [{ id: 'a', verdict: 'drop', of: null, why: ' \n' }],
    kept: ['a', 'b', 'c', 'static'],
    dropped: [],
  },
  {
    name: 'a static finding that a verdict drops',
    verdicts: [{ id: 'static', verdict: 'drop', of: null, why: 'It costs too much.' }],
    kept: ['a', 'b', 'c', 'static'],
    dropped: [],
  },
])('it keeps $name', (row) => {
  const split = splitFilteredFindings(
    [
      buildMockFinding({ id: 'a' }),
      buildMockFinding({ id: 'b' }),
      buildMockFinding({ id: 'c' }),
      buildMockFinding({ id: 'static', lens: 'static' }),
    ],
    row.verdicts,
  );

  expect({
    kept: split.kept.map((finding) => finding.id),
    dropped: split.dropped.map((item) => item.finding.id),
  }).toStrictEqual({ kept: row.kept, dropped: row.dropped });
});
