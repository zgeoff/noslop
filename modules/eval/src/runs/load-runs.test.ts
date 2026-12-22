import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { buildFakeFiles } from '../test-utils/build-fake-files';
import { loadRuns } from './load-runs';

function setupTest() {
  const files = buildFakeFiles();

  return { directory: '/runs', files, loadRuns: (path: string) => loadRuns(path, files) };
}

test('it reads a recorded run of case reviews', async () => {
  const ctx = setupTest();

  const runs = [
    {
      caseID: 'case-1',
      review: {
        findings: [
          {
            lens: null,
            title: 'Wrap the warning',
            severity: 'P2' as const,
            anchor: { path: 'src/a.ts', startLine: 4, endLine: 6 },
          },
        ],
        failed: false,
        tokens: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 },
        durationMs: 1200,
        calls: 1,
        depth: null,
      },
    },
  ];

  ctx.files.write(join(ctx.directory, 'run.json'), JSON.stringify(runs));

  const loaded = await ctx.loadRuns(join(ctx.directory, 'run.json'));

  expect(loaded).toStrictEqual(runs);
});

test('it reads the verdicts of the fix checks a case ran, with an unjudged one as null', async () => {
  const ctx = setupTest();

  const runs = [
    {
      caseID: 'cart-refusal',
      review: {
        findings: [],
        failed: false,
        tokens: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 },
        durationMs: 900,
        calls: 1,
        depth: null,
        fixChecks: [
          { findingID: '1111111111111111', fixed: true, reason: 'It returns the refusal.' },
          { findingID: '2222222222222222', fixed: null, reason: 'its fix call failed' },
        ],
      },
    },
  ];

  ctx.files.write(join(ctx.directory, 'run.json'), JSON.stringify(runs));

  const loaded = await ctx.loadRuns(join(ctx.directory, 'run.json'));

  expect(loaded).toStrictEqual(runs);
});

test('it reads the lenses of the calls that failed', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'run.json'),
    JSON.stringify([
      {
        caseID: 'case-1',
        review: {
          findings: [],
          failed: false,
          tokens: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 },
          durationMs: 1200,
          calls: 2,
          depth: 'standard',
          failedLenses: ['intent', 'design'],
        },
      },
    ]),
  );

  const runs = await ctx.loadRuns(join(ctx.directory, 'run.json'));

  expect(runs[0]?.review.failedLenses).toStrictEqual(['intent', 'design']);
});

test('it reads the criterion and the rule of a taste finding', async () => {
  const ctx = setupTest();

  const finding = {
    lens: 'naming-shape-and-comments' as const,
    title: 'Start the name with a verb',
    severity: 'P2' as const,
    anchor: { path: 'src/a.ts', startLine: 4, endLine: 4 },
    criterion: 'taste-rule' as const,
    rule: 'SKILL.md: Function naming',
  };

  ctx.files.write(
    join(ctx.directory, 'run.json'),
    JSON.stringify([
      {
        caseID: 'case-1',
        review: {
          findings: [finding],
          failed: false,
          tokens: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 },
          durationMs: 1200,
          calls: 1,
          depth: 'standard',
        },
      },
    ]),
  );

  const runs = await ctx.loadRuns(join(ctx.directory, 'run.json'));

  expect(runs[0]?.review.findings).toStrictEqual([finding]);
});

test('it reads the findings a review dropped, with the rule and the quote', async () => {
  const ctx = setupTest();

  const dropped = [
    {
      lens: 'naming-shape-and-comments',
      title: 'Start the name with a verb',
      reason: 'unknown-rule',
      rule: 'SKILL.md',
      ruleQuote: 'Start every name with a verb.',
    },
  ];

  ctx.files.write(
    join(ctx.directory, 'run.json'),
    JSON.stringify([
      {
        caseID: 'case-1',
        review: {
          findings: [],
          failed: false,
          tokens: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 },
          durationMs: 1200,
          calls: 1,
          depth: 'standard',
          dropped,
        },
      },
    ]),
  );

  const runs = await ctx.loadRuns(join(ctx.directory, 'run.json'));

  expect(runs[0]?.review.dropped).toStrictEqual(dropped);
});

test('it reads no cache counts from a run recorded before them', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'run.json'),
    JSON.stringify([
      {
        caseID: 'case-1',
        review: {
          findings: [],
          failed: false,
          tokens: { input: 9000, output: 300 },
          durationMs: 1200,
          calls: 2,
          depth: 'standard',
        },
      },
    ]),
  );

  const loaded = await ctx.loadRuns(join(ctx.directory, 'run.json'));

  expect(loaded[0]?.review.tokens).toStrictEqual({
    input: 9000,
    cachedInput: 0,
    cacheWrite: 0,
    output: 300,
  });
});

test('it rejects a run whose finding has no anchor', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'run.json'),
    JSON.stringify([
      {
        caseID: 'case-1',
        review: {
          findings: [{ lens: null, title: 'Wrap the warning', severity: 'P2' }],
          failed: false,
          tokens: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 },
          durationMs: 1200,
          calls: 1,
          depth: null,
        },
      },
    ]),
  );

  await expect(ctx.loadRuns(join(ctx.directory, 'run.json'))).rejects.toMatchObject({
    issues: [{ path: [0, 'review', 'findings', 0, 'anchor'] }],
  });
});

test('it rejects a recorded run that does not exist with the no-such-file error', async () => {
  const ctx = setupTest();

  await expect(ctx.loadRuns(join(ctx.directory, 'run.json'))).rejects.toThrow(/ENOENT/u);
});
