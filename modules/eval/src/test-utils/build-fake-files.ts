import { dirname } from 'node:path';
import type { CorpusFiles } from '../corpus/load-corpus';
import type { RunFiles } from '../runs/load-runs';

export interface FakeFiles extends CorpusFiles, RunFiles {
  // Puts a file in the fake, and each folder above it.
  write: (path: string, text: string) => void;

  // Puts an empty folder in the fake, and each folder above it.
  makeFolder: (path: string) => void;
}

export function buildFakeFiles(): FakeFiles {
  const texts = new Map<string, string>();
  const folders = new Set<string>();

  const makeFolder = (path: string): void => {
    for (let folder = path; !folders.has(folder); folder = dirname(folder)) {
      folders.add(folder);
    }
  };

  return {
    write: (path, text) => {
      texts.set(path, text);

      makeFolder(dirname(path));
    },
    makeFolder,
    exists: (path) => Promise.resolve(texts.has(path)),
    readJson: (path) => {
      const text = texts.get(path);

      if (text === undefined) {
        return Promise.reject(new Error(`ENOENT: no such file or directory, open '${path}'`));
      }

      const parsed: unknown = JSON.parse(text);

      return Promise.resolve(parsed);
    },
    listFolders: (directory) => {
      if (!folders.has(directory)) {
        return Promise.reject(new Error(`no folder ${directory}`));
      }

      return Promise.resolve(
        [...folders]
          .filter((folder) => dirname(folder) === directory && folder !== directory)
          .map((folder) => folder.slice(directory.length).replace(/^\//u, '')),
      );
    },
  };
}
