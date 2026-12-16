// Linux names the PID namespace as `pid:[<inode>]`; a sandbox with its own namespace can share the
// temp folder, so the PID alone does not name the run that made a folder. A system with no procfs,
// such as macOS, has no such link, and its target is null.
export function buildPIDNamespace(linkTarget: string | null): string {
  return linkTarget === null ? 'none' : linkTarget.slice('pid:['.length, -1);
}
