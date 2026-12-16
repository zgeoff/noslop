import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readTempPrefix } from '@noslop/runner/test-utils/read-temp-prefix';
import { loadStore } from '../store/load-store';
import { writeDispositions } from './write-dispositions';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), `${readTempPrefix()}noslop-store-`));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const store = await loadStore(join(directory, 'store.sqlite'));

  onTestFinished(() => store.destroy());

  return { store };
}

test('it records a disposition read twice from one source once', async () => {
  const ctx = await setupTest();

  const disposition = {
    findingID: '1111111111111111',
    kind: 'deferred',
    value: '#123',
    author: 'dev',
    authorIsOwner: true,
    source: 'github',
    at: '2026-10-17T11:00:00.000Z',
  } as const;

  await writeDispositions(ctx.store, 'example/app', 7, [disposition]);
  await writeDispositions(ctx.store, 'example/app', 7, [disposition]);

  const rows = await ctx.store.selectFrom('dispositions').selectAll().execute();

  expect(rows).toStrictEqual([
    {
      repo: 'example/app',
      finding_id: '1111111111111111',
      kind: 'deferred',
      value: '#123',
      author: 'dev',
      author_is_owner: 1,
      source: 'github',
      at: '2026-10-17T11:00:00.000Z',
      pull_request: 7,
    },
  ]);
});

test('it records one finding ID from 2 repos as 2 dispositions', async () => {
  const ctx = await setupTest();

  const disposition = {
    findingID: '1111111111111111',
    kind: 'deferred',
    value: '#123',
    author: 'dev',
    authorIsOwner: true,
    source: 'github',
    at: '2026-10-17T11:00:00.000Z',
  } as const;

  await writeDispositions(ctx.store, 'example/x', 7, [disposition]);
  await writeDispositions(ctx.store, 'example/y', 7, [disposition]);

  const rows = await ctx.store
    .selectFrom('dispositions')
    .select(['repo', 'finding_id'])
    .orderBy('repo')
    .execute();

  expect(rows).toStrictEqual([
    { repo: 'example/x', finding_id: '1111111111111111' },
    { repo: 'example/y', finding_id: '1111111111111111' },
  ]);
});

test('it records one disposition key from 2 pull requests of a repo as 2 dispositions', async () => {
  const ctx = await setupTest();

  await writeDispositions(ctx.store, 'example/app', 7, [
    {
      findingID: '1111111111111111',
      kind: 'fixed',
      value: '1a2b3c4',
      author: 'dev',
      authorIsOwner: true,
      source: 'github',
      at: '2026-10-17T11:00:00.000Z',
    },
  ]);

  await writeDispositions(ctx.store, 'example/app', 8, [
    {
      findingID: '1111111111111111',
      kind: 'not-a-defect',
      value: 'the caller holds the lock',
      author: 'dev',
      authorIsOwner: true,
      source: 'github',
      at: '2026-10-17T11:00:00.000Z',
    },
  ]);

  const rows = await ctx.store
    .selectFrom('dispositions')
    .select(['pull_request', 'kind', 'value'])
    .orderBy('pull_request')
    .execute();

  expect(rows).toStrictEqual([
    { pull_request: 7, kind: 'fixed', value: '1a2b3c4' },
    { pull_request: 8, kind: 'not-a-defect', value: 'the caller holds the lock' },
  ]);
});
