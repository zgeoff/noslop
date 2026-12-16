import type { IndexFiles } from '../types';

export interface FakeIndexFiles extends IndexFiles {
  // The paths of the files written so far, in the order of the first write.
  readPaths: () => string[];
}

export function buildFakeIndexFiles(): FakeIndexFiles {
  const texts = new Map<string, string>();

  return {
    readText: (path) => Promise.resolve(texts.get(path) ?? null),
    writeTextAtomically: (path, text) => {
      texts.set(path, text);

      return Promise.resolve();
    },
    readPaths: () => [...texts.keys()],
  };
}
