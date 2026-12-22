import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { createFileSystem } from './create-file-system';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), `${readRunFolderPrefix('')}noslop-filesystem-`));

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

test('it reads the JSON null of a file as null', async () => {
  const ctx = await setupTest();

  await Bun.write(join(ctx.directory, 'a.json'), 'null');

  const received = await ctx.files.readJson(join(ctx.directory, 'a.json'));

  expect(received).toBeNull();
});

test('it rejects reading the JSON of a missing file with the no-such-file error', async () => {
  const ctx = await setupTest();

  await expect(ctx.files.readJson(join(ctx.directory, 'missing.json'))).rejects.toThrow(/ENOENT/u);
});

test('it says whether a file exists', async () => {
  const ctx = await setupTest();

  await Bun.write(join(ctx.directory, 'a.json'), 'null');

  const found = await ctx.files.exists(join(ctx.directory, 'a.json'));
  const missing = await ctx.files.exists(join(ctx.directory, 'missing.json'));

  expect(found).toBe(true);
  expect(missing).toBe(false);
});

test('it rejects a file whose text is not JSON', async () => {
  const ctx = await setupTest();

  await Bun.write(join(ctx.directory, 'a.json'), '{');

  await expect(ctx.files.readJson(join(ctx.directory, 'a.json'))).rejects.toThrow();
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

  await expect(ctx.files.listFolders(join(ctx.directory, 'missing'))).rejects.toThrow();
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

test('it leaves one whole file and no part file when writers write one path at once', async () => {
  const ctx = await setupTest();

  const path = join(ctx.directory, 'cache', 'index.json');
  const texts = [1, 2, 3, 4].map((digit) => `${digit}`.repeat(200_000));

  await Promise.all(texts.map((text) => ctx.files.writeTextAtomically(path, text)));

  const received = await Bun.file(path).text();
  const names = await readdir(join(ctx.directory, 'cache'));

  expect(texts).toContain(received);
  expect(names).toStrictEqual(['index.json']);
});

test('it never lets a reader see a part of a file that is being written', async () => {
  const ctx = await setupTest();

  const path = join(ctx.directory, 'cache', 'index.json');
  const whole = 'a'.repeat(500_000);

  await ctx.files.writeTextAtomically(path, whole);

  const writing = Promise.all(
    Array.from({ length: 4 }, () => ctx.files.writeTextAtomically(path, whole)),
  );

  const reads = await Promise.all(Array.from({ length: 20 }, () => ctx.files.readText(path)));

  await writing;

  expect(reads).toSatisfyAll((text: string | null) => text === whole);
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

  await expect(ctx.files.remove(join(ctx.directory, 'missing'))).resolves.toBeUndefined();
});

test('it makes a folder that starts with the prefix', async () => {
  const ctx = await setupTest();
  const made = await ctx.files.makeTempDir(ctx.directory, '.design-');

  expect(made.startsWith(join(ctx.directory, '.design-'))).toBe(true);

  const info = await stat(made);

  expect(info.isDirectory()).toBe(true);
});
