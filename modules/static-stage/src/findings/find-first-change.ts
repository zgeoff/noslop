import type { AnalyzedFile } from '../analyzed-file';
import type { SourceLocation } from '../types';

// a file whose patch holds no line, such as a rename, stands on its first line
export function findFirstChange(entry: AnalyzedFile): SourceLocation {
  const [line = 1] = [...entry.lines.touched].toSorted((left, right) => left - right);

  return { path: entry.file.path, startLine: line, endLine: line };
}
