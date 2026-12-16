import { join } from 'node:path';
import type { Case } from './case';
import { caseSchema } from './case';

export interface CorpusFiles {
  // The names of the folders in a folder. Rejects when the folder does not exist.
  listFolders: (directory: string) => Promise<string[]>;

  // The parsed JSON of the file, or null when it does not exist.
  readJson: (path: string) => Promise<unknown>;
}

export async function loadCorpus(corpusDir: string, files: CorpusFiles): Promise<Case[]> {
  const folders = await files.listFolders(corpusDir);

  const names = folders.toSorted();
  const cases: Case[] = [];

  for (const name of names) {
    const raw = await files.readJson(join(corpusDir, name, 'case.json'));

    if (raw === null) {
      continue;
    }

    const parsed = caseSchema.safeParse(raw);

    if (!parsed.success) {
      throw new Error(`case ${name} is not a valid case: ${parsed.error.message}`);
    }

    cases.push(parsed.data);
  }

  return cases;
}
