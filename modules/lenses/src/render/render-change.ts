import { formatPathCode } from '@noslop/contract';
import type { ChangedFile } from '@noslop/static-stage';
import { renderHunks } from './render-hunks';
import type { LeftOutFile } from './render-left-out';
import { renderLeftOut } from './render-left-out';

export interface RenderedChange {
  files: readonly ChangedFile[];
  leftOut: readonly LeftOutFile[];

  hunksFile: string | null;
}

export function renderChange(change: RenderedChange): string[] {
  const sections: string[] = [];

  if (change.files.length > 0) {
    const hunks =
      change.hunksFile === null
        ? `## Hunks\n\n${renderHunks(change.files)}`
        : renderHunksFile(change.files, change.hunksFile);

    sections.push(hunks);
  }

  if (change.leftOut.length > 0) {
    sections.push(renderLeftOut(change.leftOut));
  }

  return sections;
}

function renderHunksFile(files: readonly ChangedFile[], hunksFile: string): string {
  return [
    '## Hunks',
    `The hunks of this pull request are too large for this input, so the file ${formatPathCode(hunksFile)} in your working directory holds them, in the form this section would, with the head line number beside each line. Read that file whole before you answer. It holds the hunks of these files:`,
    files.map((file) => `- ${formatPathCode(file.path)}`).join('\n'),
  ].join('\n\n');
}
