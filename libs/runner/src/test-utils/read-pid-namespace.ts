import { readlinkSync } from 'node:fs';
import { buildPIDNamespace } from '../build-pid-namespace';

export const PID_NAMESPACE_LINK = '/proc/self/ns/pid';

// The inode of the PID namespace that the link names, or none on a system with no such link.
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
