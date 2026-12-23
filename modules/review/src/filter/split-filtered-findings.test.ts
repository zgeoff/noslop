import { expect, test } from 'bun:test';
import type { Finding } from '@noslop/contract';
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
      { id: 'c', verdict: 'keep', of: null, why: '' },
    ],
    kept: ['a', 'static'],
    dropped: [],
  },
  {
    name: 'one finding of several duplicates of it',
    verdicts: [
      { id: 'a', verdict: 'duplicate', of: 'c', why: '' },
      { id: 'b', verdict: 'duplicate', of: 'c', why: '' },
      { id: 'c', verdict: 'keep', of: null, why: '' },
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
  const split = splitFilteredFindings({
    findings: [
      buildMockFinding({ id: 'a' }),
      buildMockFinding({ id: 'b' }),
      buildMockFinding({ id: 'c' }),
      buildMockFinding({ id: 'static', lens: 'static' }),
    ],
    staticIDs: new Set(['static']),
    verdicts: row.verdicts,
  });

  expect({
    kept: split.kept.map((finding) => finding.id),
    dropped: split.dropped.map((item) => item.finding.id),
  }).toStrictEqual({ kept: row.kept, dropped: row.dropped });
});

test.each<{
  name: string;
  findings: Partial<Finding>[];
  verdicts: FilterVerdict[];
  kept: string[];
  dropped: string[];
}>([
  {
    name: 'each finding of a chain of duplicates that runs through another file',
    findings: [
      { id: 'a', severity: 'P1', anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 } },
      { id: 'b', severity: 'P2', anchor: { path: 'src/b.ts', startLine: 1, endLine: 1 } },
      { id: 'c', severity: 'P3', anchor: { path: 'src/a.ts', startLine: 9, endLine: 9 } },
    ],
    verdicts: [
      { id: 'a', verdict: 'duplicate', of: 'b', why: '' },
      { id: 'b', verdict: 'duplicate', of: 'c', why: '' },
    ],
    kept: ['a', 'b', 'c'],
    dropped: [],
  },
  {
    name: 'a finding with no verdict that a higher-severity finding repeats',
    findings: [
      { id: 'a', severity: 'P3' },
      { id: 'b', severity: 'P1' },
    ],
    verdicts: [{ id: 'b', verdict: 'duplicate', of: 'a', why: '' }],
    kept: ['a', 'b'],
    dropped: [],
  },
  {
    name: 'a finding dropped with a blank reason that a higher-severity finding repeats',
    findings: [
      { id: 'a', severity: 'P3' },
      { id: 'b', severity: 'P1' },
    ],
    verdicts: [
      { id: 'a', verdict: 'drop', of: null, why: ' ' },
      { id: 'b', verdict: 'duplicate', of: 'a', why: '' },
    ],
    kept: ['a', 'b'],
    dropped: [],
  },
  {
    name: 'a duplicate of a dropped finding that a higher-severity finding repeats',
    findings: [
      { id: 'a', severity: 'P2' },
      { id: 'b', severity: 'P3' },
      { id: 'c', severity: 'P1' },
    ],
    verdicts: [
      { id: 'a', verdict: 'drop', of: null, why: 'The next run shows the failure.' },
      { id: 'b', verdict: 'duplicate', of: 'a', why: '' },
      { id: 'c', verdict: 'duplicate', of: 'b', why: '' },
    ],
    kept: ['b', 'c'],
    dropped: ['a'],
  },
  {
    name: 'only the higher-severity finding that repeats a finding the model keeps',
    findings: [
      { id: 'a', severity: 'P3' },
      { id: 'b', severity: 'P1' },
    ],
    verdicts: [
      { id: 'a', verdict: 'keep', of: null, why: 'The write is lost.' },
      { id: 'b', verdict: 'duplicate', of: 'a', why: '' },
    ],
    kept: ['b'],
    dropped: [],
  },
  {
    name: 'a finding with no verdict in place of the lower-severity finding that repeats it',
    findings: [
      { id: 'a', severity: 'P1' },
      { id: 'b', severity: 'P3' },
    ],
    verdicts: [{ id: 'b', verdict: 'duplicate', of: 'a', why: '' }],
    kept: ['a'],
    dropped: [],
  },
  {
    name: 'a model finding that took the place of a static one, whatever its verdict',
    findings: [{ id: 'static', lens: 'correctness', severity: 'P1' }],
    verdicts: [{ id: 'static', verdict: 'drop', of: null, why: 'It costs too much.' }],
    kept: ['static'],
    dropped: [],
  },
])('it keeps $name', (row) => {
  const split = splitFilteredFindings({
    findings: row.findings.map((finding) => buildMockFinding(finding)),
    staticIDs: new Set(['static']),
    verdicts: row.verdicts,
  });

  expect({
    kept: split.kept.map((finding) => finding.id),
    dropped: split.dropped.map((item) => item.finding.id),
  }).toStrictEqual({ kept: row.kept, dropped: row.dropped });
});
