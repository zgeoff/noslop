import { expect, test } from 'bun:test';
import { pickLaterStart } from './pick-later-start';

test.each([
  ['the run when no summary holds a start', undefined, '2026-10-17T10:00:00.000Z'],
  ['the run when it started later', '2026-10-17T09:00:00.000Z', '2026-10-17T10:00:00.000Z'],
  [
    'the summary when the run started earlier',
    '2026-10-17T11:00:00.000Z',
    '2026-10-17T11:00:00.000Z',
  ],
])('it picks the start of %s', (_, previous, expected) => {
  expect(pickLaterStart('2026-10-17T10:00:00.000Z', previous)).toBe(expected);
});
