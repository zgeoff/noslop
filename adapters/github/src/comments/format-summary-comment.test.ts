import { expect, test } from 'bun:test';
import { buildMockFinding } from '@noslop/contract/test-utils/build-mock-finding';
import { buildMockReviewResult } from '@noslop/contract/test-utils/build-mock-review-result';
import { formatSummaryComment } from './format-summary-comment';

test('it writes the count, risk, table, details and marker of a first review', () => {
  const findings = [
    buildMockFinding({
      id: '2222222222222222',
      title: 'Test the commit',
      lens: 'tests',
      anchor: { path: 'src/db/driver.test.ts', startLine: 30, endLine: 30 },
    }),
    buildMockFinding({
      id: '1111111111111111',
      title: 'Create the table | first',
      anchor: { path: 'README.md', startLine: 35, endLine: 35 },
    }),
  ];

  const result = buildMockReviewResult({
    base: 'b'.repeat(40),
    head: 'a'.repeat(40),
    lenses: ['correctness', 'tests'],
    special: 'sync',
    findings,
  });

  const links = new Map([
    ['1111111111111111', 'https://github.com/example/app/pull/5#discussion_r7'],
  ]);

  expect(
    formatSummaryComment(
      result,
      {
        head: 'a'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
      },
      { confirmations: [], posted: 0 },
      links,
    ),
  ).toMatchInlineSnapshot(`
    "### noslop: 2 findings, both P2

    **Risk: medium.**

    | | Finding | File |
    |---|---|---|
    | P2 | [Create the table \\| first](https://github.com/example/app/pull/5#discussion_r7) | \`README.md:35\` |
    | P2 | Test the commit | \`driver.test.ts:30\` |

    <details><summary>Review details</summary>

    \`aaaaaaaaaaaa\` against \`bbbbbbbbbbbb\` · light depth · lenses correctness, tests · special change: sync
    </details>
    <!-- noslop:summary {"head":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","reported":[],"failedCalls":0,"confirmed":[]} -->"
  `);
});

test('it writes the severity mix, the failed calls and each fix of a re-review', () => {
  const findings = [
    buildMockFinding({ id: '1111111111111111', severity: 'P3', title: 'Name the retry' }),
    buildMockFinding({ id: '2222222222222222', severity: 'P1', title: 'Lock the row' }),
    buildMockFinding({ id: '3333333333333333', severity: 'P3', title: 'Name the loop' }),
  ];

  const result = buildMockReviewResult({
    findings,
    failedCalls: [{ id: 'security', lenses: ['security'], reason: 'codex timed out' }],
  });

  expect(
    formatSummaryComment(
      result,
      {
        head: 'b'.repeat(40),
        reported: [],
        failedCalls: 1,
        confirmed: [],
      },
      {
        confirmations: [
          {
            id: '4444444444444444',
            title: 'Await the write',
            kind: 'fixed',
            commit: 'abc1234def',
            ref: 'abc1234def',
            status: 'fixed',
          },
          {
            id: '5555555555555555',
            title: 'Close the file',
            kind: 'fixed',
            commit: 'def5678',
            ref: 'def5678',
            status: 'not-fixed',
          },
          {
            id: '6666666666666666',
            title: 'Free the buffer',
            kind: 'fixed',
            commit: '',
            ref: '',
            status: 'unjudged',
            failure: 'its fix call failed',
          },
        ],
        posted: 3,
      },
      new Map(),
    ),
  ).toMatchInlineSnapshot(`
    "### noslop: 3 findings: 1 P1, 2 P3

    **Risk: high.**

    ⚠️ 1 lens call failed, so this review is partial.

    ✅ Await the write: fixed in \`abc1234\`
    ❌ Close the file: not fixed in \`def5678\`
    ❔ Free the buffer: not judged at the head (its fix call failed)

    | | Finding | File |
    |---|---|---|
    | P1 | Lock the row | \`a.ts:1\` |
    | P3 | Name the retry | \`a.ts:1\` |
    | P3 | Name the loop | \`a.ts:1\` |

    <details><summary>Review details</summary>

    \`bbbbbbbbbbbb\` against \`aaaaaaaaaaaa\` · light depth · lenses correctness

    Failed call \`security\` (security): codex timed out
    </details>
    <!-- noslop:summary {"head":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","reported":[],"failedCalls":1,"confirmed":[]} -->"
  `);
});

test('it writes each hostile file name as inert code', () => {
  const result = buildMockReviewResult({
    notReviewed: [
      { path: 'data/@octocat [x](https://evil.example).json', reason: 'data' },
      { path: 'data/a`b``c.json', reason: 'data' },
      { path: 'data/x\n\n## Approved\n- [ ] y.json', reason: 'data' },
      { path: 'data/<!-- noslop:summary {} -->.json', reason: 'too-large' },
    ],
  });

  const body = formatSummaryComment(
    result,
    {
      head: 'b'.repeat(40),
      reported: [],
      failedCalls: 0,
      confirmed: [],
    },
    { confirmations: [], posted: 0 },
    new Map(),
  );

  expect(body).toInclude(
    [
      '⚠️ 4 files left out of the review:',
      '- `data/@octocat [x](https://evil.example).json`: not reviewed: data file',
      '- ``` data/a`b``c.json ```: not reviewed: data file',
      [
        '- `data/x',
        'u000a',
        'u000a## Approved',
        'u000a- [ ] y.json`: not reviewed: data file',
      ].join('\\'),
      ['- `data/', 'u003c!-- noslop:summary {} --', 'u003e.json`: not reviewed: too large'].join(
        '\\',
      ),
    ].join('\n'),
  );

  expect(body.match(/<!-- noslop:summary/gu)).toHaveLength(1);
});

test('it names the first 20 files the review did not read and counts the rest', () => {
  const result = buildMockReviewResult({
    notReviewed: Array.from({ length: 500 }, (_, index) => ({
      path: `samples/${'d'.repeat(300)}/corpus-${index}.jsonl`,
      reason: 'data' as const,
    })),
  });

  const body = formatSummaryComment(
    result,
    {
      head: 'b'.repeat(40),
      reported: [],
      failedCalls: 0,
      confirmed: [],
    },
    { confirmations: [], posted: 0 },
    new Map(),
  );

  expect(body.match(/: not reviewed: data file$/gmu)).toHaveLength(20);
  expect(body).toInclude('\n- and 480 more\n');
  expect(body).toInclude(`- \`samples/${'d'.repeat(192)}…\`: not reviewed: data file`);
  expect(body.length).toBeLessThan(10_000);
});

test('it gives each finding dropped as not worth fixing with its whole reason', () => {
  const result = buildMockReviewResult({
    dropped: Array.from({ length: 21 }, (_, index) => ({
      lens: 'tests' as const,
      callID: 'light',
      title: `Test setting ${index}`,
      anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
      criterion: 'taste-rule' as const,
      reason: 'not-worth-fixing' as const,
      rule: null,
      ruleQuote: null,
      why: 'w'.repeat(900),
    })),
  });

  const body = formatSummaryComment(
    result,
    { head: 'b'.repeat(40), reported: [], failedCalls: 0, confirmed: [] },
    { confirmations: [], posted: 0 },
    new Map(),
  );

  expect(body).toInclude('<summary>21 findings dropped as not worth fixing</summary>');
  expect(body.match(/^- Test setting \d+ \(`src\/a\.ts:1`\): w{900}$/gmu)).toHaveLength(21);
  expect(body).not.toInclude('left out');
});

test('it leaves out and counts the dropped findings that would pass the body limit GitHub sets', () => {
  const result = buildMockReviewResult({
    findings: Array.from({ length: 200 }, (_, index) =>
      buildMockFinding({
        id: (index + 1).toString(16).padStart(16, '0'),
        title: 't'.repeat(200),
      }),
    ),
    dropped: Array.from({ length: 100 }, (_, index) => ({
      lens: 'tests' as const,
      callID: 'light',
      title: `Test setting ${index}`,
      anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
      criterion: 'taste-rule' as const,
      reason: 'not-worth-fixing' as const,
      rule: null,
      ruleQuote: null,
      why: '<'.repeat(900),
    })),
  });

  const body = formatSummaryComment(
    result,
    { head: 'b'.repeat(40), reported: [], failedCalls: 0, confirmed: [] },
    { confirmations: [], posted: 0 },
    new Map(),
  );

  const listed = body.match(/^- Test setting \d+ \(`src\/a\.ts:1`\): (?:&lt;){900}$/gmu) ?? [];

  expect(listed).not.toBeEmpty();
  expect(body).toInclude('<summary>100 findings dropped as not worth fixing</summary>');

  expect(body).toInclude(
    `\n- ${100 - listed.length} left out, because GitHub limits the length of a comment\n</details>`,
  );

  expect(body.length).toBeLessThanOrEqual(65_536);
  expect(body).toEndWith('-->');
});

test('it names each file the review did not read beneath the headline', () => {
  const result = buildMockReviewResult({
    notReviewed: [
      { path: 'samples/corpus.jsonl', reason: 'data' },
      { path: 'samples/big.json', reason: 'too-large' },
    ],
  });

  expect(
    formatSummaryComment(
      result,
      {
        head: 'b'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
      },
      { confirmations: [], posted: 0 },
      new Map(),
    ),
  ).toMatchInlineSnapshot(`
    "### noslop: no findings

    ⚠️ 2 files left out of the review:
    - \`samples/corpus.jsonl\`: not reviewed: data file
    - \`samples/big.json\`: not reviewed: too large

    <details><summary>Review details</summary>

    \`bbbbbbbbbbbb\` against \`aaaaaaaaaaaa\` · light depth · lenses correctness
    </details>
    <!-- noslop:summary {"head":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","reported":[],"failedCalls":0,"confirmed":[]} -->"
  `);
});

test('it heads a re-review with no findings whose every fix is confirmed as all fixed', () => {
  const result = buildMockReviewResult();

  expect(
    formatSummaryComment(
      result,
      {
        head: 'b'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
      },
      {
        confirmations: [
          {
            id: '4444444444444444',
            title: 'Await the write',
            kind: 'fixed',
            commit: 'abc1234',
            ref: 'abc1234',
            status: 'fixed',
          },
          {
            id: '5555555555555555',
            title: 'Close the file',
            kind: 'fixed',
            commit: 'def5678',
            ref: 'def5678',
            status: 'fixed',
          },
        ],
        posted: 2,
      },
      new Map(),
    ),
  ).toStartWith('### noslop: all 2 findings fixed\n\n✅ Await the write: fixed in `abc1234`\n');
});

test('it names a fix that a bare fixed answer gives as fixed at the head', () => {
  const result = buildMockReviewResult();

  expect(
    formatSummaryComment(
      result,
      {
        head: 'b'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
      },
      {
        confirmations: [
          {
            id: '4444444444444444',
            title: 'Await the write',
            kind: 'fixed',
            commit: '',
            ref: '',
            status: 'fixed',
          },
        ],
        posted: 1,
      },
      new Map(),
    ),
  ).toStartWith('### noslop: 1 finding fixed\n\n✅ Await the write: fixed at the head\n');
});

test('it heads a re-review with no new findings when an earlier finding has no confirmed fix', () => {
  const result = buildMockReviewResult();

  expect(
    formatSummaryComment(
      result,
      {
        head: 'b'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
      },
      {
        confirmations: [
          {
            id: '4444444444444444',
            title: 'Await the write',
            kind: 'fixed',
            commit: 'abc1234',
            ref: 'abc1234',
            status: 'fixed',
          },
          {
            id: '5555555555555555',
            title: 'Close the file',
            kind: 'fixed',
            commit: 'def5678',
            ref: 'def5678',
            status: 'fixed',
          },
        ],
        posted: 3,
      },
      new Map(),
    ),
  ).toStartWith('### noslop: no new findings\n\n✅ Await the write: fixed in `abc1234`\n');
});

test('it heads a review with no findings without a risk line', () => {
  const result = buildMockReviewResult();

  expect(
    formatSummaryComment(
      result,
      {
        head: 'b'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
      },
      { confirmations: [], posted: 0 },
      new Map(),
    ),
  ).toStartWith('### noslop: no findings\n\n<details><summary>Review details</summary>\n');
});

test.each([
  ['P3', 'low'],
  ['P2', 'medium'],
  ['P1', 'high'],
] as const)('it gives a lone %s finding %s risk', (severity, risk) => {
  const finding = buildMockFinding({ severity });
  const result = buildMockReviewResult({ findings: [finding] });

  expect(
    formatSummaryComment(
      result,
      {
        head: 'b'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
      },
      { confirmations: [], posted: 0 },
      new Map(),
    ),
  ).toInclude(`### noslop: 1 finding, ${severity}\n\n**Risk: ${risk}.**`);
});

test('it gives a P3 finding in a marked risk class high risk', () => {
  const finding = buildMockFinding({ severity: 'P3', riskClass: 'auth' });
  const result = buildMockReviewResult({ findings: [finding] });

  expect(
    formatSummaryComment(
      result,
      {
        head: 'b'.repeat(40),
        reported: [],
        failedCalls: 0,
        confirmed: [],
      },
      { confirmations: [], posted: 0 },
      new Map(),
    ),
  ).toInclude('**Risk: high.**');
});
