import { expect, test } from 'bun:test';
import { formatDispositionForms } from './format-disposition-forms';

test('it offers a deferral only for a finding that can take one', () => {
  expect([formatDispositionForms(true), formatDispositionForms(false)]).toStrictEqual([
    [
      '`fixed`',
      '`fixed <sha>`',
      '`not-a-defect <reason>`',
      '`deferred <issue>`',
      '`accepted-risk <reason>`',
    ],
    ['`fixed`', '`fixed <sha>`', '`not-a-defect <reason>`', '`accepted-risk <reason>`'],
  ]);
});
