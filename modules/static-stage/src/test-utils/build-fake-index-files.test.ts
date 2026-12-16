import { expect, test } from 'bun:test';
import { buildFakeIndexFiles } from './build-fake-index-files';

test('it reads back the text it was given to write', async () => {
  const files = buildFakeIndexFiles();

  await files.writeTextAtomically('/cache/a.json', '[]');

  const received = await files.readText('/cache/a.json');

  expect(received).toBe('[]');
});

test('it reads a file that was never written as null', async () => {
  const files = buildFakeIndexFiles();

  const received = await files.readText('/cache/a.json');

  expect(received).toBeNull();
});

test('it lists each path once, in the order it was first written', async () => {
  const files = buildFakeIndexFiles();

  await files.writeTextAtomically('/cache/b.json', '1');
  await files.writeTextAtomically('/cache/a.json', '2');
  await files.writeTextAtomically('/cache/b.json', '3');

  expect(files.readPaths()).toStrictEqual(['/cache/b.json', '/cache/a.json']);
});
