import { expect, test } from 'bun:test';
import { collectTestMentions } from './collect-test-mentions';

test.each([
  ['Adds ', ''],
  ['_Adds_ ', ''],
  ['Adds the "slow" cases to `', '`.'],
  ['Updates ', ': one more case.'],
  ['- [x] Update the (', ').'],
  ['Adds a regression case to\n', '.'],
  ['Updated ', ' with a new case.'],
  ['- Changes ', ' to cover the empty list.'],
  ['This change updates ', '.'],
  ['Raises the value, and also edits ', '.'],
  ['Adds a regression test (', ').'],
  ['Adds `b.test.ts` and ', '.'],
  ['We added a table-driven regression test, ', '.'],
  ['Remove the legacy parser and add ', '.'],
  ['', ' was updated with a new case.'],
  ['', ' and `b.test.ts` were rewritten.'],
])('it reads "%s<test>%s" as a claimed edit', (before, after) => {
  expect(collectTestMentions(`${before}a.test.ts${after}`)[0]?.isEditClaimed).toBe(true);
});

test.each([
  ['Ran ', ' to check the change.'],
  ['Changes: ', '.'],
  ["Didn't add ", '.'],
  ['A follow-up edits ', '.'],
  ['No changes to ', ' were needed.'],
  ['No tests were added in ', '.'],
  ['Ran newly added cases in ', '.'],
  ['Updated the parser, tests: ', ' is green.'],
  ['Added a link to the regression test ', '.'],
  ['Added a link to ', '.'],
  ['We added the settings test, file `', '`.'],
  ['Added a guard for the test ', '.'],
  ['The change passes ', '.'],
  ['Updated the parser, verified with ', '.'],
  ['Updated the parser to pass ', '.'],
  ['Adds a guard; ', ' still passes.'],
  ['Adds a guard and ', ' passes.'],
  ['This does not add a case to ', '.'],
  ['A later pull request will update ', '.'],
  ['', ' passes after the change adds a guard.'],
])('it reads "%s<test>%s" as no claimed edit', (before, after) => {
  expect(collectTestMentions(`${before}a.test.ts${after}`)[0]?.isEditClaimed).toBe(false);
});

test.each([
  ['Raises the value that ', false],
  ['Adds ', false],
  ['A follow-up will add ', true],
  ['This does not add ', true],
  ['Removes the need for ', true],
  ['Remove the legacy parser and add ', false],
])('it reads the absence that "%s<test>" states as %p', (before, expected) => {
  expect(collectTestMentions(`${before}a.test.ts.`)[0]?.isAbsenceStated).toBe(expected);
});

test('it reads each test of a sentence by the words around that test', () => {
  expect(
    collectTestMentions('Adds src/a.test.ts, then ran "bun test b.test.ts" and (group)/c.test.ts.'),
  ).toStrictEqual([
    { name: 'src/a.test.ts', isEditClaimed: true, isAbsenceStated: false },
    { name: 'b.test.ts', isEditClaimed: false, isAbsenceStated: false },
    { name: '(group)/c.test.ts', isEditClaimed: false, isAbsenceStated: false },
  ]);
});
