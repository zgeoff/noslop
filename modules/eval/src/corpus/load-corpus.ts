import { join } from 'node:path';
import type { Case } from './case';
import { caseSchema } from './case';

export interface CorpusFiles {
  // The names of the folders in a folder. Rejects when the folder does not exist.
  listFolders: (directory: string) => Promise<string[]>;

  // Whether the file exists.
  exists: (path: string) => Promise<boolean>;

  // The parsed JSON of the file. Rejects when the file does not exist or is not JSON.
  readJson: (path: string) => Promise<unknown>;
}

export async function loadCorpus(corpusDir: string, files: CorpusFiles): Promise<Case[]> {
  const folders = await files.listFolders(corpusDir);

  const names = folders.toSorted();
  const cases: Case[] = [];

  for (const name of names) {
    const path = join(corpusDir, name, 'case.json');

    if (!(await files.exists(path))) {
      continue;
    }

    const raw = await files.readJson(path);

    const parsed = caseSchema.safeParse(raw);

    if (!parsed.success) {
      throw new Error(`case ${name} is not a valid case: ${parsed.error.message}`);
    }

    cases.push(parsed.data);
  }

  return cases;
}
