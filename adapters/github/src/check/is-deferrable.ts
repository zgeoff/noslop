import type { FindingMarker } from '../markers/finding-marker';

export type DeferralSubject = Pick<
  FindingMarker,
  'writtenByChange' | 'severity' | 'lens' | 'riskClass'
>;

export function isDeferrable(finding: DeferralSubject): boolean {
  return (
    !finding.writtenByChange &&
    finding.severity !== 'P1' &&
    finding.lens !== 'security' &&
    finding.riskClass === null
  );
}
