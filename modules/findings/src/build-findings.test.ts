import { expect, test } from 'bun:test';
import { BUILT_IN_DEFAULTS } from '@noslop/config';
import { buildMockChangedFile } from '@noslop/contract/test-utils/build-mock-changed-file';
import { buildMockModelFinding } from '@noslop/contract/test-utils/build-mock-model-finding';
import { buildFindings } from './build-findings';
import { buildFindingID } from './ids/build-finding-id';
import { splitDismissedFindings } from './split-dismissed-findings';

test('it keeps a finding on a changed line with its ID, severity and change marker', () => {
  const result = buildFindings({
    raw: [
      {
        lens: 'correctness',
        callID: 'correctness',
        finding: {
          title: 'Keep the items until the write succeeds',
          body: 'The loop deletes each item before the write, so a failed write loses them.',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
          secondLocation: null,
          severity: 'P2',
          criterion: 'data-loss',
          rule: null,
          ruleQuote: null,
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: 'Delete each item after the write.',
        },
      },
    ],
    files: [buildMockChangedFile()],
    rules: [],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect(result).toStrictEqual({
    findings: [
      {
        id: buildFindingID(
          'correctness',
          'src/a.ts',
          'data-loss',
          'Keep the items until the write succeeds',
        ),
        lens: 'correctness',
        callID: 'correctness',
        title: 'Keep the items until the write succeeds',
        body: 'The loop deletes each item before the write, so a failed write loses them.',
        anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
        severity: 'P1',
        criterion: 'data-loss',
        verdict: 'CONFIRMED',
        writtenByChange: true,
        fix: 'Delete each item after the write.',
      },
    ],
    dropped: [],
    ruleQuotes: new Map(),
    staticIDs: new Set(),
  });
});

test('it gives the quoted rule of each finding that cites one by the ID of the finding', () => {
  const result = buildFindings({
    raw: [
      {
        lens: 'naming-shape-and-comments',
        callID: 'architecture',
        finding: {
          title: 'Rename the helper',
          body: 'The name does not say what it returns.',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
          secondLocation: null,
          severity: 'P2',
          criterion: 'taste-rule',
          rule: 'RULES.md',
          ruleQuote: 'Name a helper for what it returns.',
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
    ],
    files: [buildMockChangedFile()],
    rules: [{ name: 'RULES.md', body: '1. Name a helper for what it returns.' }],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect([...result.ruleQuotes]).toStrictEqual([
    [result.findings[0]?.id ?? '', 'Name a helper for what it returns.'],
  ]);
});

test('it drops findings that break the finding rules, each with its reason', () => {
  const result = buildFindings({
    raw: [
      {
        lens: 'correctness',
        callID: 'correctness',
        finding: {
          title: 'Off the diff',
          body: 'The anchor sits in a file the change leaves alone.',
          anchor: { path: 'src/other.ts', startLine: 1, endLine: 1 },
          secondLocation: null,
          severity: 'P2',
          criterion: 'wrong-behaviour-edge-path',
          rule: null,
          ruleQuote: null,
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
      {
        lens: 'naming-shape-and-comments',
        callID: 'architecture',
        finding: {
          title: 'Rename the helper',
          body: 'The name breaks a rule the rules file does not hold.',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
          secondLocation: null,
          severity: 'P2',
          criterion: 'taste-rule',
          rule: 'RULES.md',
          ruleQuote: 'Name a helper for what it returns.',
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
      {
        lens: 'deploy-and-config',
        callID: 'platform',
        finding: {
          title: 'Check the port in production',
          body: 'The port may differ in production.',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
          secondLocation: null,
          severity: 'P2',
          criterion: 'outage',
          rule: null,
          ruleQuote: null,
          verdict: 'PLAUSIBLE',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
    ],
    files: [buildMockChangedFile()],
    rules: [{ name: 'RULES.md', body: '## Context goes last\n\n1. Take the context last.' }],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect([
    result.findings,
    result.dropped.map((item) => [item.raw.lens, item.reason]),
  ]).toStrictEqual([
    [],
    [
      ['correctness', 'anchor-outside-diff'],
      ['naming-shape-and-comments', 'unknown-rule'],
      ['deploy-and-config', 'plausible-without-fact'],
    ],
  ]);
});

test('it drops a finding on a context line unless it cites a second location or a missing change', () => {
  const file = buildMockChangedFile({
    hunks: [
      {
        oldStart: 1,
        oldLines: 2,
        newStart: 1,
        newLines: 3,
        lines: [
          { kind: 'context', text: 'const a = 1;', oldLine: 1, newLine: 1 },
          { kind: 'added', text: 'const b = 2;', oldLine: null, newLine: 2 },
          { kind: 'context', text: 'const c = 3;', oldLine: 2, newLine: 3 },
        ],
      },
    ],
  });

  const result = buildFindings({
    raw: [
      {
        lens: 'correctness',
        callID: 'correctness',
        finding: {
          title: 'Fix the context line',
          body: 'The line the change left alone is wrong.',
          anchor: { path: 'src/a.ts', startLine: 3, endLine: 3 },
          secondLocation: null,
          severity: 'P2',
          criterion: 'wrong-behaviour-edge-path',
          rule: null,
          ruleQuote: null,
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
      {
        lens: 'cross-repo-and-platform-limits',
        callID: 'platform',
        finding: {
          title: 'Update the consumer that reads the old shape',
          body: 'The consumer still reads the field the change renamed.',
          anchor: { path: 'src/a.ts', startLine: 3, endLine: 3 },
          secondLocation: null,
          severity: 'P1',
          criterion: 'outage',
          rule: null,
          ruleQuote: null,
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: true,
          fix: null,
        },
      },
    ],
    files: [file],
    rules: [],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect([
    result.findings.map((finding) => [finding.lens, finding.writtenByChange]),
    result.dropped.map((item) => item.reason),
  ]).toStrictEqual([
    [['cross-repo-and-platform-limits', false]],
    ['outside-diff-without-location'],
  ]);
});

test('it reads a second location that names no repo as none, so only a finding that needs it drops', () => {
  const file = buildMockChangedFile({
    hunks: [
      {
        oldStart: 1,
        oldLines: 2,
        newStart: 1,
        newLines: 3,
        lines: [
          { kind: 'context', text: 'const a = 1;', oldLine: 1, newLine: 1 },
          { kind: 'added', text: 'const b = 2;', oldLine: null, newLine: 2 },
          { kind: 'context', text: 'const c = 3;', oldLine: 2, newLine: 3 },
        ],
      },
    ],
  });

  const result = buildFindings({
    raw: [
      {
        lens: 'correctness',
        callID: 'correctness',
        finding: {
          title: 'Read the total from the ledger',
          body: 'The added line reads the total from a cache that the ledger never updates.',
          anchor: { path: 'src/a.ts', startLine: 2, endLine: 2 },
          secondLocation: {
            repo: '',
            commit: 'c'.repeat(40),
            path: 'src/ledger.ts',
            startLine: 4,
            endLine: 6,
          },
          severity: 'P2',
          criterion: 'wrong-behaviour-edge-path',
          rule: null,
          ruleQuote: null,
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
      {
        lens: 'correctness',
        callID: 'correctness',
        finding: {
          title: 'Fix the context line',
          body: 'The line the change left alone is wrong.',
          anchor: { path: 'src/a.ts', startLine: 3, endLine: 3 },
          secondLocation: {
            repo: '',
            commit: 'c'.repeat(40),
            path: 'src/ledger.ts',
            startLine: 4,
            endLine: 6,
          },
          severity: 'P2',
          criterion: 'wrong-behaviour-edge-path',
          rule: null,
          ruleQuote: null,
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
    ],
    files: [file],
    rules: [],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect([
    result.findings.map((finding) => [finding.title, finding.secondLocation]),
    result.dropped.map((item) => [item.raw.finding.title, item.reason]),
  ]).toStrictEqual([
    [['Read the total from the ledger', undefined]],
    [['Fix the context line', 'outside-diff-without-location']],
  ]);
});

test.each([
  ['vendor/rules/naming.md', ['vendor/**'], false],
  ['docs/naming.md', ['vendor/**'], true],
])(
  'it marks a finding on an added line of %s, with the synced globs %j, as written by the change: %p',
  (path, synced, writtenByChange) => {
    const result = buildFindings({
      raw: [
        {
          lens: 'documentation',
          callID: 'documentation',
          finding: {
            title: 'Name the rule the list repeats',
            body: 'The list repeats a rule that another file owns.',
            anchor: { path, startLine: 1, endLine: 1 },
            secondLocation: null,
            severity: 'P3',
            criterion: 'documentation-prose',
            rule: null,
            ruleQuote: null,
            verdict: 'CONFIRMED',
            unverifiedFact: null,
            missingChange: false,
            fix: null,
          },
        },
      ],
      files: [buildMockChangedFile({ path, status: 'added' })],
      rules: [],
      riskClasses: [],
      config: { ...BUILT_IN_DEFAULTS, synced },
    });

    expect(result.findings.map((finding) => finding.writtenByChange)).toStrictEqual([
      writtenByChange,
    ]);
  },
);

test('it merges 2 findings of one defect into the one with the higher severity', () => {
  const result = buildFindings({
    raw: [
      {
        lens: 'failure-handling-and-observability',
        callID: 'correctness',
        finding: {
          title: 'Catch the failed write',
          body: 'A failed write leaves the job running.',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
          secondLocation: null,
          severity: 'P2',
          criterion: 'wrong-behaviour-edge-path',
          rule: null,
          ruleQuote: null,
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
      {
        lens: 'correctness',
        callID: 'correctness',
        finding: {
          title: 'Catch the failed write!',
          body: 'A failed write loses the batch.',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
          secondLocation: null,
          severity: 'P1',
          criterion: 'data-loss',
          rule: null,
          ruleQuote: null,
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
    ],
    files: [buildMockChangedFile()],
    rules: [],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect(result.findings.map((finding) => [finding.lens, finding.severity])).toStrictEqual([
    ['correctness', 'P1'],
  ]);
});

test('it names the finding that stands for a static one, also when a model finding took its place', () => {
  const result = buildFindings({
    raw: [
      {
        lens: 'static',
        callID: null,
        identity: 'src/a.ts\nwrite',
        finding: buildMockModelFinding({ title: 'Catch the failed write' }),
      },
      {
        lens: 'correctness',
        callID: 'correctness',
        finding: buildMockModelFinding({
          title: 'Catch the failed write!',
          criterion: 'data-loss',
        }),
      },
      {
        lens: 'correctness',
        callID: 'correctness',
        finding: buildMockModelFinding({ title: 'Return the total of every item' }),
      },
    ],
    files: [buildMockChangedFile()],
    rules: [],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect(
    result.findings.map((finding) => [
      finding.lens,
      finding.title,
      result.staticIDs.has(finding.id),
    ]),
  ).toStrictEqual([
    ['correctness', 'Catch the failed write!', true],
    ['correctness', 'Return the total of every item', false],
  ]);
});

test('it merges a shorter wording of one defect on overlapping lines', () => {
  const result = buildFindings({
    raw: [
      {
        lens: 'correctness',
        callID: 'correctness',
        finding: {
          title: "Keep the transient watcher's interval when replacing it",
          body: 'The new unit starts at the default interval, so the watcher runs 10 times as often.',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 2 },
          secondLocation: null,
          severity: 'P2',
          criterion: 'wrong-behaviour-edge-path',
          rule: null,
          ruleQuote: null,
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
      {
        lens: 'deploy-and-config',
        callID: 'platform',
        finding: {
          title: "Keep the transient watcher's interval when replacing it on the first install",
          body: 'The first install drops the interval the transient unit ran with.',
          anchor: { path: 'src/a.ts', startLine: 2, endLine: 2 },
          secondLocation: null,
          severity: 'P2',
          criterion: 'wrong-behaviour-edge-path',
          rule: null,
          ruleQuote: null,
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
    ],
    files: [buildMockChangedFile()],
    rules: [],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect(result.findings.map((finding) => [finding.lens, finding.callID])).toStrictEqual([
    ['correctness', 'correctness'],
  ]);
});

test('it keeps a test finding apart from a fix finding on the same lines', () => {
  const result = buildFindings({
    raw: [
      {
        lens: 'correctness',
        callID: 'correctness',
        finding: {
          title: 'Stop piping the find into sort so a failed listing stops the reset',
          body: 'The pipe takes the exit status of sort, so a failed find goes unseen.',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
          secondLocation: null,
          severity: 'P2',
          criterion: 'wrong-behaviour-edge-path',
          rule: null,
          ruleQuote: null,
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
      {
        lens: 'tests',
        callID: 'intent',
        finding: {
          title: 'Add a failed-listing test so a failed find stops the reset',
          body: 'No test makes the find fail, so the pipe hides it.',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
          secondLocation: null,
          severity: 'P2',
          criterion: 'wrong-behaviour-edge-path',
          rule: null,
          ruleQuote: null,
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
    ],
    files: [buildMockChangedFile()],
    rules: [],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect(result.findings.map((finding) => finding.lens)).toStrictEqual(['correctness', 'tests']);
});

test('it keeps 2 findings on overlapping lines whose titles each hold a word the other lacks', () => {
  const result = buildFindings({
    raw: [
      {
        lens: 'correctness',
        callID: 'correctness',
        finding: {
          title: 'Reject null values in the request body',
          body: 'A null field in the request reaches the write.',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
          secondLocation: null,
          severity: 'P2',
          criterion: 'wrong-behaviour-edge-path',
          rule: null,
          ruleQuote: null,
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
      {
        lens: 'failure-handling-and-observability',
        callID: 'correctness',
        finding: {
          title: 'Reject null values in the response body',
          body: 'A null field in the response reaches the client.',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
          secondLocation: null,
          severity: 'P2',
          criterion: 'wrong-behaviour-edge-path',
          rule: null,
          ruleQuote: null,
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
    ],
    files: [buildMockChangedFile()],
    rules: [],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect(result.findings).toHaveLength(2);
});

test('it marks the risk class whose paths hold the anchor', () => {
  const result = buildFindings({
    raw: [
      {
        lens: 'security',
        callID: 'security',
        finding: {
          title: 'Refuse a session with no user',
          body: 'The check lets a session with no user through.',
          anchor: { path: 'src/auth/session.ts', startLine: 1, endLine: 1 },
          secondLocation: null,
          severity: 'P1',
          criterion: 'security-defect',
          rule: null,
          ruleQuote: null,
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
    ],
    files: [buildMockChangedFile({ path: 'src/auth/session.ts' })],
    rules: [],
    riskClasses: ['auth'],
    config: BUILT_IN_DEFAULTS,
  });

  expect(result.findings.map((finding) => finding.riskClass)).toStrictEqual(['auth']);
});

test('it keeps 2 taste findings on one line that quote different rules', () => {
  const result = buildFindings({
    raw: [
      {
        lens: 'naming-shape-and-comments',
        callID: 'architecture',
        finding: {
          title: 'Name the helper for what it returns',
          body: 'The name hides the value the helper returns.',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
          secondLocation: null,
          severity: 'P2',
          criterion: 'taste-rule',
          rule: 'skills/code/SKILL.md',
          ruleQuote: 'A name says what the function returns.',
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
      {
        lens: 'naming-shape-and-comments',
        callID: 'architecture',
        finding: {
          title: 'Move the helper below its caller',
          body: 'The helper sits above the export that calls it.',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
          secondLocation: null,
          severity: 'P2',
          criterion: 'taste-rule',
          rule: 'skills/code/SKILL.md',
          ruleQuote: 'Private helpers follow the primary export.',
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
    ],
    files: [buildMockChangedFile()],
    rules: [
      {
        name: 'skills/code/SKILL.md',
        body: [
          '## Names',
          '',
          'A name says what the function returns.',
          '',
          '## Files',
          '',
          'Private helpers follow the primary export.',
        ].join('\n'),
      },
    ],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect(result.findings.map((finding) => finding.rule)).toStrictEqual([
    'skills/code/SKILL.md: Names',
    'skills/code/SKILL.md: Files',
  ]);
});

test('it keeps the criterion and severity of a finding that quotes a rule', () => {
  const result = buildFindings({
    raw: [
      {
        lens: 'naming-shape-and-comments',
        callID: 'architecture',
        finding: {
          title: 'Drop the comment that restates the loop',
          body: 'The comment says what the loop does, which the loop already shows.',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
          secondLocation: null,
          severity: 'P3',
          criterion: 'comments',
          rule: 'skills/code/SKILL.md',
          ruleQuote: 'A comment gives the reason, never the steps.',
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
    ],
    files: [buildMockChangedFile()],
    rules: [
      {
        name: 'skills/code/SKILL.md',
        body: '## Comments\n\nA comment gives the reason, never the steps.',
      },
    ],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect(
    result.findings.map((finding) => [finding.criterion, finding.severity, finding.rule]),
  ).toStrictEqual([['comments', 'P3', 'skills/code/SKILL.md: Comments']]);
});

test('it keeps a finding that quotes a rule after the same finding without a quote was dismissed', () => {
  const unquoted = {
    title: 'Drop the comment that restates the loop',
    body: 'The comment says what the loop does, which the loop already shows.',
    anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
    secondLocation: null,
    severity: 'P3',
    criterion: 'comments',
    rule: null,
    ruleQuote: null,
    verdict: 'CONFIRMED',
    unverifiedFact: null,
    missingChange: false,
    fix: null,
  } as const;

  const rules = [
    {
      name: 'skills/code/SKILL.md',
      body: '## Comments\n\nA comment gives the reason, never the steps.',
    },
  ];

  const [dismissedFinding] = buildFindings({
    raw: [{ lens: 'naming-shape-and-comments', callID: 'architecture', finding: unquoted }],
    files: [buildMockChangedFile()],
    rules,
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  }).findings;

  const [quotedFinding] = buildFindings({
    raw: [
      {
        lens: 'naming-shape-and-comments',
        callID: 'architecture',
        finding: {
          ...unquoted,
          rule: 'skills/code/SKILL.md',
          ruleQuote: 'A comment gives the reason, never the steps.',
        },
      },
    ],
    files: [buildMockChangedFile()],
    rules,
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  }).findings;

  if (dismissedFinding === undefined || quotedFinding === undefined) {
    throw new Error('expected a finding from each build');
  }

  const split = splitDismissedFindings({
    findings: [{ finding: quotedFinding, code: '// adds each item to the total' }],
    dismissed: [
      {
        finding: {
          id: dismissedFinding.id,
          path: 'src/a.ts',
          criterion: 'comments',
          rule: null,
          head: 'a'.repeat(40),
          startLine: 1,
          endLine: 1,
        },
        code: '// adds each item to the total',
      },
    ],
    maxLines: 5,
  });

  expect(split).toStrictEqual({ kept: [quotedFinding], dismissed: [] });
});

test('it drops a finding of any criterion whose quote the rules file lacks', () => {
  const result = buildFindings({
    raw: [
      {
        lens: 'architecture-and-boundaries',
        callID: 'architecture',
        finding: {
          title: 'Remove the wrapper that only forwards',
          body: 'The wrapper passes its arguments through and adds nothing.',
          anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
          secondLocation: null,
          severity: 'P2',
          criterion: 'design-defect',
          rule: 'skills/code/SKILL.md',
          ruleQuote: 'A layer adds behaviour.',
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
    ],
    files: [buildMockChangedFile()],
    rules: [{ name: 'skills/code/SKILL.md', body: '## Names\n\nA name says what it returns.' }],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect(result.findings).toStrictEqual([]);

  expect(result.dropped.map((item) => [item.raw.lens, item.reason])).toStrictEqual([
    ['architecture-and-boundaries', 'unknown-rule'],
  ]);
});

test('it anchors a deleted line to the head line after it, as the static stage does', () => {
  const file = buildMockChangedFile({
    hunks: [
      {
        oldStart: 1,
        oldLines: 3,
        newStart: 1,
        newLines: 2,
        lines: [
          { kind: 'context', text: 'const a = 1;', oldLine: 1, newLine: 1 },
          { kind: 'deleted', text: 'await rollback();', oldLine: 2, newLine: null },
          { kind: 'context', text: 'const c = 3;', oldLine: 3, newLine: 2 },
        ],
      },
    ],
  });

  const result = buildFindings({
    raw: [
      {
        lens: 'failure-handling-and-observability',
        callID: 'correctness',
        finding: {
          title: 'Restore the rollback on a failed write',
          body: 'The change deletes the rollback, so a failed write leaves the partial state.',
          anchor: { path: 'src/a.ts', startLine: 2, endLine: 2 },
          secondLocation: null,
          severity: 'P1',
          criterion: 'data-loss',
          rule: null,
          ruleQuote: null,
          verdict: 'CONFIRMED',
          unverifiedFact: null,
          missingChange: false,
          fix: null,
        },
      },
    ],
    files: [file],
    rules: [],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect([result.findings.map((finding) => finding.anchor), result.dropped]).toStrictEqual([
    [{ path: 'src/a.ts', startLine: 2, endLine: 2 }],
    [],
  ]);
});

test('it gives one defect reported at 2 places of a file 2 different IDs', () => {
  const file = buildMockChangedFile({
    hunks: [
      {
        oldStart: 1,
        oldLines: 0,
        newStart: 1,
        newLines: 3,
        lines: [
          { kind: 'added', text: 'write(a);', oldLine: null, newLine: 1 },
          { kind: 'added', text: '', oldLine: null, newLine: 2 },
          { kind: 'added', text: 'write(b);', oldLine: null, newLine: 3 },
        ],
      },
    ],
  });

  const result = buildFindings({
    raw: [1, 3].map((line) => ({
      lens: 'correctness' as const,
      callID: 'correctness',
      finding: {
        title: 'Await the write',
        body: 'The write is not awaited, so its failure goes unseen.',
        anchor: { path: 'src/a.ts', startLine: line, endLine: line },
        secondLocation: null,
        severity: 'P2' as const,
        criterion: 'wrong-behaviour-edge-path' as const,
        rule: null,
        ruleQuote: null,
        verdict: 'CONFIRMED' as const,
        unverifiedFact: null,
        missingChange: false,
        fix: null,
      },
    })),
    files: [file],
    rules: [],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  const ids = result.findings.map((finding) => finding.id);

  expect(ids[0]).toBe(
    buildFindingID('correctness', 'src/a.ts', 'wrong-behaviour-edge-path', 'Await the write'),
  );

  expect(new Set(ids).size).toBe(2);
});

test.each([
  [
    'a deleted file',
    buildMockChangedFile({
      path: 'vendor/shared.ts',
      status: 'deleted',
      hunks: [
        {
          oldStart: 1,
          oldLines: 1,
          newStart: 0,
          newLines: 0,
          lines: [{ kind: 'deleted', text: 'export const a = 1;', oldLine: 1, newLine: null }],
        },
      ],
    }),
  ],
  [
    'a renamed file with no changed line',
    buildMockChangedFile({ path: 'vendor/shared.ts', status: 'renamed', hunks: [] }),
  ],
])('it keeps a finding on line 1 of %s and drops one on another line', (_, file) => {
  const finding = {
    title: 'Edit to the synced copy shared.ts',
    body: 'The next sync overwrites this edit.',
    secondLocation: null,
    severity: 'P2' as const,
    criterion: 'intent-mismatch' as const,
    rule: null,
    ruleQuote: null,
    verdict: 'CONFIRMED' as const,
    unverifiedFact: null,
    missingChange: false,
    fix: null,
  };

  const result = buildFindings({
    raw: [1, 2].map((line) => ({
      lens: 'static' as const,
      callID: null,
      finding: {
        ...finding,
        anchor: { path: 'vendor/shared.ts', startLine: line, endLine: line },
      },
    })),
    files: [file],
    rules: [],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect([
    result.findings.map((item) => [item.anchor.startLine, item.writtenByChange]),
    result.dropped.map((item) => [item.raw.finding.anchor.startLine, item.reason]),
  ]).toStrictEqual([[[1, false]], [[2, 'anchor-outside-diff']]]);
});

test('it assembles the findings of the longest body over a large diff in under 2 seconds', () => {
  const lines = Array.from({ length: 20_000 }, (_, index) => ({
    kind: 'added' as const,
    text: 'export {};',
    oldLine: null,
    newLine: index + 1,
  }));

  const raw = Array.from({ length: 5000 }, (_, index) => ({
    lens: 'static' as const,
    callID: null,
    finding: {
      title: `The pull request names ${index.toString(2).replaceAll('0', 'a').replaceAll('1', 'b')}`,
      body: 'The change does not add the test.',
      anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
      secondLocation: null,
      severity: 'P2' as const,
      criterion: 'intent-mismatch' as const,
      rule: null,
      ruleQuote: null,
      verdict: 'CONFIRMED' as const,
      unverifiedFact: null,
      missingChange: true,
      fix: null,
    },
  }));

  const file = buildMockChangedFile({
    path: 'src/a.ts',
    hunks: [{ oldStart: 1, oldLines: 0, newStart: 1, newLines: lines.length, lines }],
  });

  const startedAtMs = performance.now();

  const result = buildFindings({
    raw,
    files: [file],
    rules: [],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect(performance.now() - startedAtMs).toBeLessThan(2000);
  expect(result.findings).toHaveLength(5000);
});

test('it keeps one of 2 static findings with one title, body and place, and each that differs', () => {
  const finding = {
    title: 'Type test checks key "width" that Panel lacks',
    body: 'Panel declares height, so the type test cannot pass as written.',
    anchor: { path: 'src/a.ts', startLine: 1, endLine: 1 },
    secondLocation: null,
    severity: 'P2' as const,
    criterion: 'untested-change' as const,
    rule: null,
    ruleQuote: null,
    verdict: 'CONFIRMED' as const,
    unverifiedFact: null,
    missingChange: false,
    fix: null,
  };

  const other = {
    ...finding,
    body: 'Panel declares depth, so the type test cannot pass as written.',
  };

  const result = buildFindings({
    raw: [finding, finding, other].map((item) => ({
      lens: 'static' as const,
      callID: null,
      finding: item,
    })),
    files: [buildMockChangedFile({ path: 'src/a.ts' })],
    rules: [],
    riskClasses: [],
    config: BUILT_IN_DEFAULTS,
  });

  expect(result.findings.map((item) => item.body)).toStrictEqual([finding.body, other.body]);
});
