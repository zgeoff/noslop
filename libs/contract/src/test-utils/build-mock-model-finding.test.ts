import { expect, test } from 'bun:test';
import { modelFindingSchema } from '../index';
import { buildMockModelFinding } from './build-mock-model-finding';

test('it builds a default model finding that the model finding schema accepts', () => {
  const finding = buildMockModelFinding();

  expect(modelFindingSchema.parse(finding)).toStrictEqual(finding);
});

test('it applies overrides on top of the defaults', () => {
  expect(buildMockModelFinding({ criterion: 'data-loss', fix: 'Write first.' })).toMatchObject({
    criterion: 'data-loss',
    fix: 'Write first.',
    rule: null,
  });
});
