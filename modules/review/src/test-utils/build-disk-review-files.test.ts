import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readTempPrefix } from '@noslop/runner/test-utils/read-temp-prefix';
import { buildDiskReviewFiles } from './build-disk-review-files';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), `${readTempPrefix()}noslop-disk-files-`));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return { directory, files: buildDiskReviewFiles() };
}

test('it writes a file in folders that do not exist yet', async () => {
  const ctx = await setupTest();

  await ctx.files.writeText(join(ctx.directory, 'a', 'b.txt'), 'text');

  const received = await Bun.file(join(ctx.directory, 'a', 'b.txt')).text();

  expect(received).toBe('text');
});

test('it removes a folder with what it holds', async () => {
  const ctx = await setupTest();

  await ctx.files.writeText(join(ctx.directory, 'a', 'b.txt'), 'text');
  await ctx.files.remove(join(ctx.directory, 'a'));

  const received = await readdir(ctx.directory);

  expect(received).toStrictEqual([]);
});

test('it makes a folder that starts with the prefix', async () => {
  const ctx = await setupTest();
  const made = await ctx.files.makeTempDir(ctx.directory, '.design-');

  expect(made.startsWith(join(ctx.directory, '.design-'))).toBe(true);
});
