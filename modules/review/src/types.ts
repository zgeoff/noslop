// The part of the disk that a review writes to and removes from.
export interface ReviewFiles {
  // Removes a file or a folder with what it holds, and nothing when it does not exist.
  remove: (path: string) => Promise<void>;

  // Makes a folder in the parent with a random suffix after the prefix, and returns its path.
  makeTempDir: (parent: string, prefix: string) => Promise<string>;

  // Writes the file and the folders above it that do not exist.
  writeText: (path: string, text: string) => Promise<void>;
}
