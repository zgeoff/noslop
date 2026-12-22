// git takes a relative hooks path from the root of the worktree it changes, which holds the files of
// the change under review
export const NO_HOOK_FLAGS: readonly string[] = [
  '-c',
  'core.hooksPath=/dev/null',
  '-c',
  'core.fsmonitor=false',
];
