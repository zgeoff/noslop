import { expect, test } from 'bun:test';
import { collectAnswerLines } from './collect-answer-lines';

test.each<[string, string, ReturnType<typeof collectAnswerLines>]>([
  ['a one-answer reply', 'fixed 1a2b3c4', []],
  [
    'one line per finding',
    '1111111111111111 fixed 1a2b3c4\n2222222222222222 not-a-defect the guard runs first',
    [
      { findingID: '1111111111111111', answer: 'fixed 1a2b3c4' },
      { findingID: '2222222222222222', answer: 'not-a-defect the guard runs first' },
    ],
  ],
  [
    'each answer with the evidence on the lines below it',
    '1111111111111111 not-a-defect the guard runs first\nIt sits in the caller.\n\n2222222222222222 fixed 1a2b3c4\nThe loop starts at 0.',
    [
      {
        findingID: '1111111111111111',
        answer: 'not-a-defect the guard runs first\nIt sits in the caller.',
      },
      { findingID: '2222222222222222', answer: 'fixed 1a2b3c4\nThe loop starts at 0.' },
    ],
  ],
  [
    'an id with no disposition below an answer as part of its evidence',
    '1111111111111111 not-a-defect the guard runs first\nThe trace names\n2222222222222222',
    [
      {
        findingID: '1111111111111111',
        answer: 'not-a-defect the guard runs first\nThe trace names\n2222222222222222',
      },
    ],
  ],
  [
    'an answer below a blank line as another answer',
    '1111111111111111 fixed\n\n2222222222222222 fixed 1a2b3c4',
    [
      { findingID: '1111111111111111', answer: 'fixed' },
      { findingID: '2222222222222222', answer: 'fixed 1a2b3c4' },
    ],
  ],
  [
    'an answer in a fenced block as part of the evidence above it',
    '1111111111111111 not-a-defect the guard runs first\n```text\n1111111111111111 fixed 1a2b3c4\n```\n2222222222222222 fixed',
    [
      {
        findingID: '1111111111111111',
        answer: 'not-a-defect the guard runs first\n```text\n1111111111111111 fixed 1a2b3c4\n```',
      },
      { findingID: '2222222222222222', answer: 'fixed' },
    ],
  ],
  ['an id with no answer', '1111111111111111', [{ findingID: '1111111111111111', answer: null }]],
  [
    'a last line that holds an id with no answer',
    '1111111111111111 not-a-defect the guard runs first\n2222222222222222',
    [
      { findingID: '1111111111111111', answer: 'not-a-defect the guard runs first' },
      { findingID: '2222222222222222', answer: null },
    ],
  ],
  ['an id of 15 characters', '111111111111111 fixed', []],
])('it reads %s', (_, reply, expected) => {
  expect(collectAnswerLines(reply)).toStrictEqual(expected);
});
