import type { AnalyzedFile } from '../analyzed-file';
import type { SourceLocation } from '../types';

// a file whose patch holds no line, such as a rename, stands on its first line
export function findFirstChange(entry: AnalyzedFile): SourceLocation {
  const first = Math.min(...entry.lines.touched);
  const line = Number.isFinite(first) ? first : 1;

  return { path: entry.file.path, startLine: line, endLine: line };
}
