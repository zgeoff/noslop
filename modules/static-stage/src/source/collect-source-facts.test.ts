import { expect, test } from 'bun:test';
import { BUILT_IN_DEFAULTS } from '@noslop/config';
import { collectSourceFacts } from './collect-source-facts';
import { parseSource } from './parse-source';

function setupTest() {
  return {
    readFacts: (text: string) => {
      const parsed = parseSource('src/a.ts', text);

      return parsed === null ? null : collectSourceFacts(parsed, BUILT_IN_DEFAULTS.stack);
    },
  };
}

test.each([
  ['export { save as store };', 'store'],
  ['export { save as "store-it" };', 'store-it'],
  ['export default save;', 'default'],
  ['export default save satisfies () => void;', 'default'],
  ['export default <() => void>save;', 'default'],
  ['export default memo(save);', 'default'],
  ['export default { save };', 'default'],
])('it places the export "%s" on the declaration and on its own line', (line, name) => {
  const ctx = setupTest();
  const facts = ctx.readFacts(`function save() {\n  return 1;\n}\n${line}\n`);

  expect([facts?.exports, facts?.functions.map((entry) => entry.exported)]).toStrictEqual([
    [
      { name, line: 1, endLine: 3 },
      { name, line: 4, endLine: 4 },
    ],
    [true],
  ]);
});

test.each([
  ['const access = { canEdit: function check() {} };', ['canEdit decides access']],
  ['const access = { "canEdit": () => true };', ['canEdit decides access']],
  ['class Access { #canEdit() {} }', ['canEdit decides access']],
  ['const access = { [canEdit]: () => true };', []],
  ['const move = { guard: function canEdit() {} };', []],
])('it reads the access checks of "%s" by the name callers use', (text, details) => {
  const ctx = setupTest();

  expect(ctx.readFacts(text)?.security.map((entry) => entry.detail)).toStrictEqual(details);
});
