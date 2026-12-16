import { readlinkSync } from 'node:fs';
import { buildPIDNamespace } from '../build-pid-namespace';
import { buildTempPrefix } from '../build-temp-prefix';

// The prefix that a test's temp folder starts with, so a sweep can tell which run made it.
export function readTempPrefix(): string {
  return buildTempPrefix(process.pid, buildPIDNamespace(readPIDNamespaceLink()));
}

function readPIDNamespaceLink(): string | null {
  try {
    return readlinkSync('/proc/self/ns/pid');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null;
    }

    throw error;
  }
}
