import { expect, test } from 'bun:test';
import { buildFakeFiles } from './build-fake-files';

test('it reads a file it was given', async () => {
  const files = buildFakeFiles();

  files.write('/repo/review.json', '{}');

  const received = await files.readLocalFile('/repo/review.json');

  expect(received).toBe('{}');
});

test('it reads a file it was not given as null', async () => {
  const files = buildFakeFiles();

  const received = await files.readLocalFile('/repo/review.json');

  expect(received).toBeNull();
});
