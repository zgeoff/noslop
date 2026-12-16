import { resolve } from 'node:path';
import type { ReadLocalFile } from '../load-config';

export interface FakeFiles {
  // Puts a file in the fake. A relative path counts from the working folder, as on a disk.
  write: (path: string, text: string) => void;
  readLocalFile: ReadLocalFile;
}

export function buildFakeFiles(): FakeFiles {
  const texts = new Map<string, string>();

  return {
    write: (path, text) => {
      texts.set(resolve(path), text);
    },
    readLocalFile: (path) => Promise.resolve(texts.get(resolve(path)) ?? null),
  };
}
