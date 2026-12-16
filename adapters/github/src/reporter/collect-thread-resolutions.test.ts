import { expect, test } from 'bun:test';
import { collectThreadResolutions } from './collect-thread-resolutions';

test.each([
  {
    outcome: 'resolves',
    case: 'a fixed finding in an open thread',
    isFixed: true,
    isRestored: false,
    isResolved: false,
    expected: [
      { threadID: 'PRRT_a', commentID: 41, findingID: '1111111111111111', isResolved: true },
    ],
  },
  {
    outcome: 'leaves',
    case: 'a fixed finding in a resolved thread',
    isFixed: true,
    isRestored: false,
    isResolved: true,
    expected: [],
  },
  {
    outcome: 'unresolves',
    case: 'a restored finding in a resolved thread',
    isFixed: false,
    isRestored: true,
    isResolved: true,
    expected: [
      { threadID: 'PRRT_a', commentID: 41, findingID: '1111111111111111', isResolved: false },
    ],
  },
  {
    outcome: 'leaves',
    case: 'a restored finding in an open thread',
    isFixed: false,
    isRestored: true,
    isResolved: false,
    expected: [],
  },
  {
    outcome: 'leaves',
    case: 'an open finding in a thread a person resolved',
    isFixed: false,
    isRestored: false,
    isResolved: true,
    expected: [],
  },
  {
    outcome: 'leaves',
    case: 'an open finding in an open thread',
    isFixed: false,
    isRestored: false,
    isResolved: false,
    expected: [],
  },
])('it $outcome the thread of $case', (row) => {
  const resolutions = collectThreadResolutions(
    [
      {
        commentID: 41,
        findingID: '1111111111111111',
        isFixed: row.isFixed,
        isRestored: row.isRestored,
      },
    ],
    [{ id: 'PRRT_a', isResolved: row.isResolved, rootCommentID: '41' }],
  );

  expect(resolutions).toStrictEqual([...row.expected]);
});

test('it changes no thread that another comment starts', () => {
  const resolutions = collectThreadResolutions(
    [{ commentID: 41, findingID: '1111111111111111', isFixed: true, isRestored: false }],
    [
      { id: 'PRRT_person', isResolved: false, rootCommentID: '42' },
      { id: 'PRRT_unknown', isResolved: false, rootCommentID: null },
    ],
  );

  expect(resolutions).toStrictEqual([]);
});
