import { expect, test } from 'bun:test';
import { parseDisposition } from './parse-disposition';

test.each<[string, ReturnType<typeof parseDisposition>]>([
  ['fixed 1a2b3c4', { kind: 'fixed', value: '1a2b3c4' }],
  ['fixed', { kind: 'fixed', value: '' }],
  ['fixed 1a2b3c4.', { kind: 'fixed', value: '1a2b3c4' }],
  ['fixed 1a2b3c4 and 5d6e7f8.', { kind: 'fixed', value: '1a2b3c4' }],
  ['fixed 1a2b3c4 — renamed the helper', { kind: 'fixed', value: '1a2b3c4' }],
  ['fixed 1a2b3c4: the loop stops at the last row', { kind: 'fixed', value: '1a2b3c4' }],
  [
    'fixed 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b',
    { kind: 'fixed', value: '1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b' },
  ],
  ['fixed\n\nThe loop stops at the last row now.', { kind: 'fixed', value: '' }],
  [
    'not-a-defect the caller holds the lock: src/queue/claim.ts:41',
    { kind: 'not-a-defect', value: 'the caller holds the lock: src/queue/claim.ts:41' },
  ],
  ['fixed: the title marks the break now', { kind: 'fixed', value: '' }],
  ['fixed the loop', { kind: 'fixed', value: '' }],
  ['fixed:done', { kind: 'fixed', value: '' }],
  ['fixed, the loop stops now', { kind: 'fixed', value: '' }],
  ['fixed in 1a2b3c4', { kind: 'fixed', value: '' }],
  ['fixed 1a2b3c.', { kind: 'fixed', value: '' }],
  ['fixed 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1', { kind: 'fixed', value: '' }],
  ['fixed 1a2b3c4xyz', { kind: 'fixed', value: '' }],
  ['fixed 1a2b3c4_x', { kind: 'fixed', value: '' }],
  ['fixed 1A2B3C4', { kind: 'fixed', value: '' }],
  ['fixed: 1a2b3c4', { kind: 'fixed', value: '1a2b3c4' }],
  [
    'not-a-defect: the caller holds the lock',
    { kind: 'not-a-defect', value: 'the caller holds the lock' },
  ],
  ['deferred #123', { kind: 'deferred', value: '#123' }],
  [
    'accepted-risk single-tenant deploy; no shared rows\n\nMore context.',
    { kind: 'accepted-risk', value: 'single-tenant deploy; no shared rows\n\nMore context.' },
  ],
  ['deferred #12\n\nFiled with the other parser work.', { kind: 'deferred', value: '#12' }],
])('it parses %p as a disposition', (reply, expected) => {
  expect(parseDisposition(reply)).toStrictEqual(expected);
});

test.each([
  ['free text', 'Good catch, I will look at it.'],
  ['a kind with no value', 'not-a-defect'],
  ['a kind joined to other text', 'not-a-defect/typo'],
  ['a kind with a colon and no value', 'not-a-defect:'],
  ['a word that starts with a kind', 'fixedly wrong'],
  ['an unknown kind', 'wontfix later'],
  ['a disposition after the first line', 'Thanks!\nfixed 1a2b3c4'],
])('it reads %s as no disposition', (_, reply) => {
  expect(parseDisposition(reply)).toBeNull();
});
