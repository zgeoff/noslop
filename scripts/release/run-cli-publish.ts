import { dirname, resolve } from 'node:path';
import type { RunProgram } from '../run-program.ts';

export interface CLIPublishOptions {
  // The packed tarball of the built package, as the pack job uploads it.
  readonly tarball: string;

  readonly env: Readonly<Record<string, string | undefined>>;
  readonly runProgram: RunProgram;
}

export interface CLIPublishResult {
  readonly published: boolean;
  readonly spec: string;

  // What npm publish printed, for the run's log.
  readonly log: string;
}

// A version npm holds already is skipped, so a rerun after a failed step publishes nothing twice.
// The step installs nothing and runs no package script: it reads the manifest from the tarball and
// publishes the tarball itself.
export function runCLIPublish(options: Readonly<CLIPublishOptions>): CLIPublishResult {
  // An absolute path, because npm reads a relative `dir/name.tgz` as a GitHub shorthand.
  const tarball = resolve(options.tarball);
  const cwd = dirname(tarball);

  const manifestText = runChecked(options, cwd, [
    'tar',
    '-xOf',
    tarball,
    'package/package.json',
  ]).stdout;

  const manifest = parseManifest(manifestText);
  const spec = `${manifest.name}@${manifest.version}`;

  // npm view exits non-zero for a version the registry lacks.
  const view = options.runProgram(['npm', 'view', spec, 'version'], {
    cwd,
    env: options.env,
  });

  if (view.exitCode === 0 && view.stdout.trim() === manifest.version) {
    return { published: false, spec, log: '' };
  }

  // npm publishes, not bun: trusted publishing (OIDC) needs npm 11.5.1 or later, which node 24
  // bundles, and bun publish has no OIDC support (oven-sh/bun#15601). --ignore-scripts keeps the
  // package's own lifecycle scripts off while the job holds the OIDC token.
  const publish = runChecked(options, cwd, [
    'npm',
    'publish',
    tarball,
    '--provenance',
    '--access',
    'public',
    '--ignore-scripts',
  ]);

  return { published: true, spec, log: publish.stdout + publish.stderr };
}

function runChecked(options: Readonly<CLIPublishOptions>, cwd: string, argv: readonly string[]) {
  const result = options.runProgram(argv, { cwd, env: options.env });

  if (result.exitCode !== 0) {
    throw new Error(`${argv.join(' ')} exited with ${result.exitCode}: ${result.stderr.trim()}`);
  }

  return result;
}

interface Manifest {
  readonly name: string;
  readonly version: string;
}

function parseManifest(text: string): Manifest {
  const manifest: unknown = JSON.parse(text);

  if (
    typeof manifest !== 'object' ||
    manifest === null ||
    !('name' in manifest) ||
    typeof manifest.name !== 'string' ||
    !('version' in manifest) ||
    typeof manifest.version !== 'string'
  ) {
    throw new Error('the package manifest holds no name and version');
  }

  return { name: manifest.name, version: manifest.version };
}
