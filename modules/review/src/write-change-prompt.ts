import { join, relative } from 'node:path';
import type { ChangedFile } from '@noslop/contract';
import type { RenderedChange } from '@noslop/lenses';
import { renderHunks } from '@noslop/lenses';
import type { ReviewFiles } from './types';

export interface ChangePromptInput {
  files: readonly ChangedFile[];

  data: readonly string[];
  maxCallChars: number;
  disk: Pick<ReviewFiles, 'makeTempDir' | 'writeText'>;
  worktree: string;

  folderPrefix: string;
  buildPrompt: (change: RenderedChange) => string;
}

export async function writeChangePrompt(input: ChangePromptInput): Promise<string> {
  const globs = input.data.map((glob) => new Bun.Glob(glob));
  const isData = (file: ChangedFile) => globs.some((glob) => glob.match(file.path));
  const files = input.files.filter((file) => !isData(file));

  const leftOut = input.files
    .filter((file) => isData(file))
    .map((file) => ({ path: file.path, reason: 'data' as const }));

  const inline = input.buildPrompt({ files, leftOut, hunksFile: null });

  if (inline.length <= input.maxCallChars) {
    return inline;
  }

  // mkdtemp adds a random suffix, so the folder's name matches no checked-out path and the hunks
  // file never replaces a file of the repo
  const directory = await input.disk.makeTempDir(input.worktree, input.folderPrefix);

  const hunksFile = join(relative(input.worktree, directory), 'hunks.md');

  await input.disk.writeText(join(input.worktree, hunksFile), `${renderHunks(files)}\n`);

  return input.buildPrompt({ files, leftOut, hunksFile });
}
