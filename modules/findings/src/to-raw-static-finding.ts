import type { StaticFinding } from '@noslop/static-stage';
import type { RawFinding } from './build-findings';

export function toRawStaticFinding(finding: StaticFinding): RawFinding {
  // the anchor of a claim about the whole change can move to another file, so its path is no part of
  // what the finding is
  const place = finding.isChangeWide ? '' : finding.anchor.path;

  return { lens: 'static', callID: null, finding, identity: `${place}\n${finding.identity}` };
}
