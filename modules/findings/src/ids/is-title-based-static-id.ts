import type { Finding } from '@noslop/contract';
import { buildFindingID } from './build-finding-id';
import { buildPlacedID } from './build-placed-id';

const MAX_PLACE = 50;

// True when the ID names the finding only by its path, criterion and title, as the ID of a static
// finding did when several findings of one file could share it. Such an ID says nothing about which
// of them it was given to.
export function isTitleBasedStaticID(id: string, finding: Finding): boolean {
  const first = buildFindingID(
    'static',
    finding.anchor.path,
    finding.rule ?? finding.criterion,
    finding.title,
  );

  return Array.from({ length: MAX_PLACE }, (_, index) => buildPlacedID(first, index + 1)).includes(
    id,
  );
}
