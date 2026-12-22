import { expect, test } from 'bun:test';
import { buildFakeFiles } from './build-fake-files';

test('it reads back the JSON of a file it was given', async () => {
  const files = buildFakeFiles();

  files.write('/corpus/a/case.json', '{"id":"a"}');

  const received = await files.readJson('/corpus/a/case.json');

  expect(received).toStrictEqual({ id: 'a' });
});

test('it rejects reading a file it was not given', async () => {
  const files = buildFakeFiles();

  await expect(files.readJson('/corpus/a/case.json')).rejects.toThrow(/ENOENT/u);
});

test('it says whether it was given a file', async () => {
  const files = buildFakeFiles();

  files.write('/corpus/a/case.json', 'null');

  await expect(files.exists('/corpus/a/case.json')).resolves.toBe(true);
  await expect(files.exists('/corpus/b/case.json')).resolves.toBe(false);
});

test('it lists the folders directly under a folder, with the ones above a file and the empty ones', async () => {
  const files = buildFakeFiles();

  files.write('/corpus/a/case.json', '{}');
  files.write('/corpus/b/nested/case.json', '{}');
  files.makeFolder('/corpus/empty');

  const received = await files.listFolders('/corpus');

  expect(received.toSorted()).toStrictEqual(['a', 'b', 'empty']);
});

test('it rejects listing a folder it holds nothing under', async () => {
  const files = buildFakeFiles();

  await expect(files.listFolders('/corpus')).rejects.toThrow();
});
