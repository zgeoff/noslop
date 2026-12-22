import { expect, test } from 'bun:test';
import { buildMockFinding } from '@noslop/contract/test-utils/build-mock-finding';
import { buildFindingID } from './build-finding-id';
import { buildPlacedID } from './build-placed-id';
import { collectTitleBasedIDs } from './collect-title-based-ids';

test.each([
  ['the first finding of a title', 1],
  ['the third finding of a title', 3],
])('it accepts the ID of %s', (_, place) => {
  const finding = buildMockFinding({ lens: 'static' });
  const first = buildFindingID('static', finding.anchor.path, finding.criterion, finding.title);

  expect(collectTitleBasedIDs(finding).has(buildPlacedID(first, place))).toBe(true);
});

test('it refuses the ID of a finding with another title', () => {
  const finding = buildMockFinding({ lens: 'static' });
  const other = buildFindingID('static', finding.anchor.path, finding.criterion, 'Other');

  expect(collectTitleBasedIDs(finding).has(other)).toBe(false);
});
