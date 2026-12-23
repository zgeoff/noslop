import { expect, test } from 'bun:test';
import { isDeferrable } from './is-deferrable';

function setupTest() {
  const older = {
    writtenByChange: false,
    severity: 'P2' as const,
    lens: 'correctness' as const,
    riskClass: null,
  };

  return { older };
}

test('it defers a lesser finding on code from before the change', () => {
  const ctx = setupTest();

  expect(isDeferrable(ctx.older)).toBeTrue();
});

test.each([
  ['on code the change wrote', { writtenByChange: true }],
  ['of severity P1', { severity: 'P1' as const }],
  ['of the security lens', { lens: 'security' as const }],
  ['in a risk class', { riskClass: 'migrations' }],
])('it never defers a finding %s', (_name, override) => {
  const ctx = setupTest();

  expect(isDeferrable({ ...ctx.older, ...override })).toBeFalse();
});
