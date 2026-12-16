import { buildTempPrefix } from '../build-temp-prefix';
import { PID_NAMESPACE_LINK, readPIDNamespace } from './read-pid-namespace';

// The prefix that a test's temp folder starts with, so a sweep can tell which run made it.
export function readTempPrefix(): string {
  return buildTempPrefix(process.pid, readPIDNamespace(PID_NAMESPACE_LINK));
}
