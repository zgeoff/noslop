import { expect, test } from 'bun:test';
import { isAdminOnlyRisk } from './is-admin-only-risk';

test.each([
  ['of the security lens', { lens: 'security' as const, criterion: 'outage' as const }],
  ['of a security defect', { lens: 'correctness' as const, criterion: 'security-defect' as const }],
  ['of a data loss', { lens: 'correctness' as const, criterion: 'data-loss' as const }],
])('it keeps the risk of a finding %s to a repo admin', (_name, finding) => {
  expect(isAdminOnlyRisk(finding)).toBeTrue();
});

test('it leaves the risk of any other finding to a re-check', () => {
  expect(isAdminOnlyRisk({ lens: 'correctness', criterion: 'outage' })).toBeFalse();
});
