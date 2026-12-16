import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readTempPrefix } from '@noslop/runner/test-utils/read-temp-prefix';
import { createFileSystem } from './create-file-system';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), `${readTempPrefix()}noslop-filesystem-`));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return { directory, files: createFileSystem() };
}

test('it reads the text of a file', async () => {
  const ctx = await setupTest();

  await Bun.write(join(ctx.directory, 'a.txt'), 'hello');

  const received = await ctx.files.readText(join(ctx.directory, 'a.txt'));

  expect(received).toBe('hello');
});

test('it reads the text of a missing file as null', async () => {
  const ctx = await setupTest();
  const received = await ctx.files.readText(join(ctx.directory, 'missing.txt'));

  expect(received).toBeNull();
});

test('it reads the JSON of a file', async () => {
  const ctx = await setupTest();

  await Bun.write(join(ctx.directory, 'a.json'), '{"items":[1,2]}');

  const received = await ctx.files.readJson(join(ctx.directory, 'a.json'));

  expect(received).toStrictEqual({ items: [1, 2] });
});

test('it reads the JSON of a missing file as null', async () => {
  const ctx = await setupTest();
  const received = await ctx.files.readJson(join(ctx.directory, 'missing.json'));

  expect(received).toBeNull();
});

test('it rejects a file whose text is not JSON', async () => {
  const ctx = await setupTest();

  await Bun.write(join(ctx.directory, 'a.json'), '{');

  expect(ctx.files.readJson(join(ctx.directory, 'a.json'))).rejects.toThrow();
});

test('it lists the folders of a folder and leaves out its files', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, 'one'));
  await mkdir(join(ctx.directory, 'two'));

  await Bun.write(join(ctx.directory, 'file.txt'), '');

  const received = await ctx.files.listFolders(ctx.directory);

  expect(received.toSorted()).toStrictEqual(['one', 'two']);
});

test('it rejects listing a folder that does not exist', async () => {
  const ctx = await setupTest();

  expect(ctx.files.listFolders(join(ctx.directory, 'missing'))).rejects.toThrow();
});

test('it writes a file in folders that do not exist yet', async () => {
  const ctx = await setupTest();

  await ctx.files.writeText(join(ctx.directory, 'a', 'b', 'c.txt'), 'text');

  const received = await Bun.file(join(ctx.directory, 'a', 'b', 'c.txt')).text();

  expect(received).toBe('text');
});

test('it writes a file atomically and leaves no part file behind', async () => {
  const ctx = await setupTest();

  await ctx.files.writeTextAtomically(join(ctx.directory, 'cache', 'index.json'), '[1]');

  const received = await Bun.file(join(ctx.directory, 'cache', 'index.json')).text();

  expect(received).toBe('[1]');

  const names = await readdir(join(ctx.directory, 'cache'));

  expect(names).toStrictEqual(['index.json']);
});

test('it removes a folder with what it holds', async () => {
  const ctx = await setupTest();

  await Bun.write(join(ctx.directory, 'a', 'b.txt'), '');
  await ctx.files.remove(join(ctx.directory, 'a'));

  const received = await readdir(ctx.directory);

  expect(received).toStrictEqual([]);
});

test('it removes nothing for a path that does not exist', async () => {
  const ctx = await setupTest();

  expect(ctx.files.remove(join(ctx.directory, 'missing'))).resolves.toBeUndefined();
});

test('it makes a folder that starts with the prefix', async () => {
  const ctx = await setupTest();
  const made = await ctx.files.makeTempDir(ctx.directory, '.design-');

  expect(made.startsWith(join(ctx.directory, '.design-'))).toBe(true);

  const info = await stat(made);

  expect(info.isDirectory()).toBe(true);
});
