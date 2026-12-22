import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { buildFakeFiles } from '../test-utils/build-fake-files';
import type { Case } from './case';
import { loadCorpus } from './load-corpus';

function setupTest() {
  const files = buildFakeFiles();

  return {
    directory: '/corpus',
    files,
    loadCorpus: (directory: string) => loadCorpus(directory, files),
  };
}

test('it loads each case folder in name order', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'b-case', 'case.json'),
    JSON.stringify({
      id: 'b-case',
      repo: '/repos/app',
      base: 'a'.repeat(40),
      head: 'b'.repeat(40),
      title: 'feat: b',
      body: '',
      findings: [],
      escapes: [],
    }),
  );

  ctx.files.write(
    join(ctx.directory, 'a-case', 'case.json'),
    JSON.stringify({
      id: 'a-case',
      repo: '/repos/app',
      base: 'c'.repeat(40),
      head: 'd'.repeat(40),
      title: 'feat: a',
      body: '',
      findings: [],
      escapes: [],
    }),
  );

  ctx.files.makeFolder(join(ctx.directory, 'not-a-case'));

  const cases = await ctx.loadCorpus(ctx.directory);

  expect(cases.map((corpusCase) => corpusCase.id)).toStrictEqual(['a-case', 'b-case']);
});

test('it loads the last reviewed head and the linked issue of a re-review case', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'push', 'case.json'),
    JSON.stringify({
      id: 'push',
      repo: '/repos/app',
      base: 'a'.repeat(40),
      head: 'b'.repeat(40),
      reviewedHead: 'c'.repeat(40),
      title: 'feat: add the queue',
      body: 'Adds src/queue.ts and src/worker.ts.',
      linkedIssue: 'Add a queue and a worker that drains it.',
      findings: [],
      escapes: [],
    }),
  );

  const cases = await ctx.loadCorpus(ctx.directory);

  expect(cases).toStrictEqual([
    {
      id: 'push',
      repo: '/repos/app',
      base: 'a'.repeat(40),
      head: 'b'.repeat(40),
      reviewedHead: 'c'.repeat(40),
      title: 'feat: add the queue',
      body: 'Adds src/queue.ts and src/worker.ts.',
      linkedIssue: 'Add a queue and a worker that drains it.',
      findings: [],
      escapes: [],
    },
  ]);
});

test('it loads the silences a case expects, with and without an anchor', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'quiet', 'case.json'),
    JSON.stringify({
      id: 'quiet',
      repo: '/repos/app',
      base: 'a'.repeat(40),
      head: 'b'.repeat(40),
      title: 'feat: add the queue',
      body: '',
      findings: [],
      escapes: [],
      silences: [
        { lens: 'intent', reason: 'The body names files an earlier push changed' },
        {
          lens: 'design',
          anchor: { path: 'src/queue.ts', startLine: 3, endLine: 9 },
          reason: 'The queue keeps the shape the issue asks for',
        },
      ],
    }),
  );

  const cases = await ctx.loadCorpus(ctx.directory);

  expect(cases).toStrictEqual([
    {
      id: 'quiet',
      repo: '/repos/app',
      base: 'a'.repeat(40),
      head: 'b'.repeat(40),
      title: 'feat: add the queue',
      body: '',
      findings: [],
      escapes: [],
      silences: [
        { lens: 'intent', reason: 'The body names files an earlier push changed' },
        {
          lens: 'design',
          anchor: { path: 'src/queue.ts', startLine: 3, endLine: 9 },
          reason: 'The queue keeps the shape the issue asks for',
        },
      ],
    },
  ]);
});

test('it rejects a silence that names no lens a finding can carry', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'bad', 'case.json'),
    JSON.stringify({
      id: 'bad',
      repo: '/repos/app',
      base: 'a'.repeat(40),
      head: 'b'.repeat(40),
      title: 'feat: bad',
      body: '',
      findings: [],
      escapes: [],
      silences: [{ lens: 'description', reason: 'The body names files an earlier push changed' }],
    }),
  );

  await expect(ctx.loadCorpus(ctx.directory)).rejects.toThrowWithMessage(Error, /silences/u);
});

test('it rejects a last reviewed head that is not a full commit sha', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'bad', 'case.json'),
    JSON.stringify({
      id: 'bad',
      repo: '/repos/app',
      base: 'a'.repeat(40),
      head: 'b'.repeat(40),
      reviewedHead: 'main',
      title: 'feat: bad',
      body: '',
      findings: [],
      escapes: [],
    }),
  );

  await expect(ctx.loadCorpus(ctx.directory)).rejects.toThrowWithMessage(Error, /reviewedHead/u);
});

test('it rejects a case that does not match the case schema', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'bad', 'case.json'),
    JSON.stringify({
      id: 'bad',
      repo: '/repos/app',
      base: 'main',
      head: 'b'.repeat(40),
      title: 'feat: bad',
      body: '',
      findings: [],
      escapes: [],
    }),
  );

  await expect(ctx.loadCorpus(ctx.directory)).rejects.toThrowWithMessage(
    Error,
    /case bad is not a valid case/u,
  );
});

test('it loads the answered fixes of a fix-check case with the verdict each one expects', async () => {
  const ctx = setupTest();

  const corpusCase: Case = {
    id: 'cart-refusal',
    repo: '/repos/shop',
    base: 'a'.repeat(40),
    head: 'b'.repeat(40),
    title: 'Refuse an empty cart',
    body: '',
    findings: [],
    escapes: [],
    fixes: [
      {
        id: '1111111111111111',
        title: 'Return the empty-cart refusal as a result',
        lens: 'failure-handling-and-observability',
        path: 'src/checkout.ts',
        line: null,
        comment: 'The checkout throws for an empty cart.',
        postedHead: 'a'.repeat(40),
        commit: 'b'.repeat(7),
        expected: 'fixed',
      },
    ],
  };

  ctx.files.write(join(ctx.directory, 'cart-refusal', 'case.json'), JSON.stringify(corpusCase));

  const cases = await ctx.loadCorpus(ctx.directory);

  expect(cases).toStrictEqual([corpusCase]);
});

test('it rejects an answered fix whose expected verdict is neither fixed nor not-fixed', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'cart-refusal', 'case.json'),
    JSON.stringify({
      id: 'cart-refusal',
      repo: '/repos/shop',
      base: 'a'.repeat(40),
      head: 'b'.repeat(40),
      title: 'Refuse an empty cart',
      body: '',
      findings: [],
      escapes: [],
      fixes: [
        {
          id: '1111111111111111',
          title: 'Return the empty-cart refusal as a result',
          lens: 'failure-handling-and-observability',
          path: 'src/checkout.ts',
          line: null,
          comment: 'The checkout throws for an empty cart.',
          postedHead: 'a'.repeat(40),
          commit: 'b'.repeat(7),
          expected: 'maybe',
        },
      ],
    }),
  );

  await expect(ctx.loadCorpus(ctx.directory)).rejects.toThrowWithMessage(
    Error,
    /case cart-refusal is not a valid case[\s\S]*fixes/u,
  );
});

test('it rejects a case whose list of answered fixes is empty', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'cart-refusal', 'case.json'),
    JSON.stringify({
      id: 'cart-refusal',
      repo: '/repos/shop',
      base: 'a'.repeat(40),
      head: 'b'.repeat(40),
      title: 'Refuse an empty cart',
      body: '',
      findings: [],
      escapes: [],
      fixes: [],
    }),
  );

  await expect(ctx.loadCorpus(ctx.directory)).rejects.toThrowWithMessage(
    Error,
    /case cart-refusal is not a valid case[\s\S]*fixes/u,
  );
});

test('it rejects a case file that holds JSON null', async () => {
  const ctx = setupTest();

  ctx.files.write(join(ctx.directory, 'empty', 'case.json'), 'null');

  await expect(ctx.loadCorpus(ctx.directory)).rejects.toThrowWithMessage(
    Error,
    /case empty is not a valid case/u,
  );
});

test('it skips a case folder that has no case file', async () => {
  const ctx = setupTest();

  ctx.files.makeFolder(join(ctx.directory, 'bare'));

  const received = await ctx.loadCorpus(ctx.directory);

  expect(received).toStrictEqual([]);
});
