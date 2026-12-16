import { readlinkSync } from 'node:fs';
import { buildPIDNamespace } from '@noslop/runner';

export const PID_NAMESPACE_LINK = '/proc/self/ns/pid';

export function readPIDNamespace(link: string): string {
  try {
    return buildPIDNamespace(readlinkSync(link));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return buildPIDNamespace(null);
    }

    throw error;
  }
}
