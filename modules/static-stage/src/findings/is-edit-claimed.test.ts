import { expect, test } from 'bun:test';
import { isAbsenceStated, isEditClaimed } from './is-edit-claimed';

test.each([
  ['Adds ', ''],
  ['Adds a regression case to\n', '.'],
  ['Updated ', ' with a new case.'],
  ['- Changes ', ' to cover the empty list.'],
  ['This change updates ', '.'],
  ['Raises the value, and also edits ', '.'],
  ['Adds a regression test (', ').'],
  ['Adds   and ', '.'],
  ['We added a table-driven regression test, ', '.'],
  ['Remove the legacy parser and add ', '.'],
  ['', ' was updated with a new case.'],
  ['', ' and   were rewritten.'],
])('#isEditClaimed accepts "%s<test>%s"', (before, after) => {
  expect(isEditClaimed({ before, after })).toBe(true);
});

test.each([
  ['Ran ', ' to check the change.'],
  ['No changes to ', ' were needed.'],
  ['No tests were added in ', '.'],
  ['Ran newly added cases in ', '.'],
  ['Updated the parser, tests: ', ' is green.'],
  ['Added a link to the regression test ', '.'],
  ['Added a link to ', '.'],
  ['Added a guard for the test ', '.'],
  ['The change passes ', '.'],
  ['Updated the parser, verified with ', '.'],
  ['Updated the parser to pass ', '.'],
  ['Adds a guard; ', ' still passes.'],
  ['Adds a guard and ', ' passes.'],
  ['This does not add a case to ', '.'],
  ['A later pull request will update ', '.'],
  ['', ' passes after the change adds a guard.'],
])('#isEditClaimed refuses "%s<test>%s"', (before, after) => {
  expect(isEditClaimed({ before, after })).toBe(false);
});

test.each([
  ['Raises the value that ', false],
  ['Adds ', false],
  ['A follow-up will add ', true],
  ['This does not add ', true],
  ['Removes the need for ', true],
  ['Remove the legacy parser and add ', false],
])('#isAbsenceStated reads "%s<test>" as %p', (before, expected) => {
  expect(isAbsenceStated({ before, after: '.' })).toBe(expected);
});
