import { mkdir, mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

// The local disk, as every module that reads or writes a file needs it. Each module declares the
// part it uses, and this object satisfies all of them.
export interface FileSystem {
  // The text of the file, or null when it does not exist.
  readText: (path: string) => Promise<string | null>;

  // The parsed JSON of the file, or null when it does not exist. Throws on text that is not JSON.
  readJson: (path: string) => Promise<unknown>;

  // The names of the folders in a folder. Throws when the folder does not exist.
  listFolders: (directory: string) => Promise<string[]>;

  // Writes the file and the folders above it that do not exist.
  writeText: (path: string, text: string) => Promise<void>;

  // Writes the text beside the path and then moves it into place, so a reader never sees a part of
  // it.
  writeTextAtomically: (path: string, text: string) => Promise<void>;

  // Removes a file or a folder with what it holds, and nothing when it does not exist.
  remove: (path: string) => Promise<void>;

  // Makes a folder in the parent with a random suffix after the prefix, and returns its path.
  makeTempDir: (parent: string, prefix: string) => Promise<string>;
}

export function createFileSystem(): FileSystem {
  return {
    readText: async (path) => {
      const file = Bun.file(path);

      const exists = await file.exists();

      return exists ? file.text() : null;
    },
    readJson: async (path) => {
      const file = Bun.file(path);

      const exists = await file.exists();

      if (!exists) {
        return null;
      }

      const parsed: unknown = await file.json();

      return parsed;
    },
    listFolders: async (directory) => {
      const entries = await readdir(directory, { withFileTypes: true });

      return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    },
    writeText: async (path, text) => {
      await Bun.write(path, text);
    },
    writeTextAtomically: async (path, text) => {
      const partPath = `${path}.${crypto.randomUUID()}.part`;

      await mkdir(dirname(path), { recursive: true });
      await writeFile(partPath, text);
      await rename(partPath, path);
    },
    remove: (path) => rm(path, { recursive: true, force: true }),
    makeTempDir: (parent, prefix) => mkdtemp(join(parent, prefix)),
  };
}
