import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { ReviewFiles } from '../types';

// Review files on the real disk, for a test whose stub adapter lists the folder of a real git
// worktree that the review writes to and removes from.
export function buildDiskReviewFiles(): ReviewFiles {
  return {
    remove: (path) => rm(path, { recursive: true, force: true }),
    makeTempDir: (parent, prefix) => mkdtemp(join(parent, prefix)),
    writeText: async (path, text) => {
      await Bun.write(path, text);
    },
  };
}
