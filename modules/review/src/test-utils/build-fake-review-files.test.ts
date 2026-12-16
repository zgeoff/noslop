import { expect, test } from 'bun:test';
import { buildFakeReviewFiles } from './build-fake-review-files';

test('it keeps the text written to a path', async () => {
  const files = buildFakeReviewFiles();

  await files.writeText('/work/a.txt', 'text');

  expect(files.texts.get('/work/a.txt')).toBe('text');
});

test('it lists the paths removed, in order', async () => {
  const files = buildFakeReviewFiles();

  await files.remove('/work/a');
  await files.remove('/work/b');

  expect(files.removed).toStrictEqual(['/work/a', '/work/b']);
});

test('it makes each folder under the parent with the prefix and a name of its own', async () => {
  const files = buildFakeReviewFiles();

  const first = await files.makeTempDir('/work', '.design-');
  const second = await files.makeTempDir('/work', '.design-');

  expect(first.startsWith('/work/.design-')).toBe(true);
  expect(second).not.toBe(first);
});
