import { join } from 'node:path';
import type { ReviewFiles } from '../types';

export interface FakeReviewFiles extends ReviewFiles {
  // The text of each file written so far, by path.
  texts: Map<string, string>;

  // The paths removed so far, in order.
  removed: string[];
}

export function buildFakeReviewFiles(): FakeReviewFiles {
  const texts = new Map<string, string>();

  const removed: string[] = [];
  let made = 0;

  return {
    texts,
    removed,
    remove: (path) => {
      removed.push(path);

      return Promise.resolve();
    },
    makeTempDir: (parent, prefix) => {
      made += 1;

      return Promise.resolve(join(parent, `${prefix}${made}`));
    },
    writeText: (path, text) => {
      texts.set(path, text);

      return Promise.resolve();
    },
  };
}
