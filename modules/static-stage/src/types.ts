export type {
  Change,
  ChangedFile,
  CommentDensity,
  ConfigEntry,
  DiffLine,
  EdgeEntry,
  FileKind,
  FileStatus,
  FunctionEntry,
  GuardEntry,
  Hunk,
  InstructionsEntry,
  ProseEntry,
  ReuseEntry,
  RiskSignals,
  SecurityEntry,
  SecurityPart,
  Slices,
  SourceLocation,
  TestsEntry,
  ThrowEntry,
  TypeClaimEntry,
  ValueOrigin,
  WriteEntry,
} from '@noslop/contract';

// The part of the disk that the index cache reads and writes.
export interface IndexFiles {
  // The text of the file, or null when it does not exist.
  readText: (path: string) => Promise<string | null>;

  // Writes beside the path and moves into place, so a reader never sees a part of the text.
  writeTextAtomically: (path: string, text: string) => Promise<void>;
}

export interface IndexCache {
  directory: string;
  files: IndexFiles;
}
