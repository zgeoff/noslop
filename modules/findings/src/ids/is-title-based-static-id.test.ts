import { expect, test } from 'bun:test';
import { buildMockFinding } from '@noslop/contract/test-utils/build-mock-finding';
import { buildFindingID } from './build-finding-id';
import { buildPlacedID } from './build-placed-id';
import { isTitleBasedStaticID } from './is-title-based-static-id';

test.each([
  ['the first finding of a title', 1],
  ['the third finding of a title', 3],
])('it accepts the ID of %s', (_, place) => {
  const finding = buildMockFinding({ lens: 'static' });
  const first = buildFindingID('static', finding.anchor.path, finding.criterion, finding.title);

  expect(isTitleBasedStaticID(buildPlacedID(first, place), finding)).toBe(true);
});

test('it refuses the ID of a finding with another title', () => {
  const finding = buildMockFinding({ lens: 'static' });
  const other = buildFindingID('static', finding.anchor.path, finding.criterion, 'Other');

  expect(isTitleBasedStaticID(other, finding)).toBe(false);
});
