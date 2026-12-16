import { expect, test } from 'bun:test';
import { buildPIDNamespace } from './build-pid-namespace';

test('it gives the inode that a PID namespace link target names', () => {
  expect(buildPIDNamespace('pid:[4026531836]')).toBe('4026531836');
});

test('it gives none for a system with no PID namespace link', () => {
  expect(buildPIDNamespace(null)).toBe('none');
});
