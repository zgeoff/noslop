import type { Criterion } from './criterion';
import type { FindingLens } from './finding';

export interface RiskSubject {
  lens: FindingLens;
  criterion?: Criterion | null | undefined;
}

// whether only a repo admin accepts the risk of the finding: a security defect or a data loss
export function isAdminOnlyRisk(finding: RiskSubject): boolean {
  return (
    finding.lens === 'security' ||
    finding.criterion === 'security-defect' ||
    finding.criterion === 'data-loss'
  );
}
