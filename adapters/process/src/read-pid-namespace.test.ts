import { expect, test } from 'bun:test';
import { symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { readPIDNamespace } from './read-pid-namespace';

function setupTest() {
  return { directory: createTempDir('noslop-namespace').path };
}

test('it gives the inode that a PID namespace link names', async () => {
  const ctx = setupTest();
  const link = join(ctx.directory, 'pid');

  await symlink('pid:[4026531836]', link);

  expect(readPIDNamespace(link)).toBe('4026531836');
});

test('it gives none on a system with no PID namespace link', () => {
  const ctx = setupTest();

  expect(readPIDNamespace(join(ctx.directory, 'missing'))).toBe('none');
});

test('it throws when the path exists but is no link', () => {
  const ctx = setupTest();

  expect(() => readPIDNamespace(ctx.directory)).toThrow();
});
