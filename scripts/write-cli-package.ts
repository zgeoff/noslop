import { cp, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'tsdown';
import cliPackage from '../apps/cli/package.json' with { type: 'json' };
import rootPackage from '../package.json' with { type: 'json' };

const REPO_DIR = join(import.meta.dir, '..');
const CLI_DIR = join(REPO_DIR, 'apps', 'cli');

// A native addon ships one build per platform, so it stays out of the bundle, and npm installs the
// build for the user's platform.
const EXTERNAL = ['oxc-parser'] as const;

// TypeScript rejects a schema built on one copy of zod where code expects a type from another copy.
// So the build leaves zod out of the library bundle and its .d.ts files, and the published package
// takes zod as a peer dependency, so the project's own zod is the one copy.
const LIBRARY_EXTERNAL = ['zod'] as const;

// Raise this floor only when noslop needs a newer zod API or a security floor moves. A catalog bump
// leaves it, so a project on any zod since this version keeps one copy.
const ZOD_PEER_RANGE = '^4.6.7';

// The published package supports this Bun. Raise it only when noslop needs a newer one; a bump of the
// repo's own pin in .bun-version leaves it.
const BUN_ENGINE = '1.4.5';

const LIBRARY_ENTRIES = {
  '.': 'index',
  './contract': 'contract',
  './verify': 'verify',
  './post': 'send-result',
  './check': 'check',
} as const;

// TypeScript under node10 resolution skips the exports map and reads `<subpath>.d.ts` at the
// package root, so an entry whose source is another entry's still ships its own files.
const ALIAS_ENTRIES: Readonly<Record<string, string>> = { contract: 'index' };

export interface CLIPackageManifest {
  name: string;
  version: string;
  description: string;
  license: string;
  repository: { type: string; url: string };
  type: 'module';
  bin: { noslop: string };
  exports: Record<string, { types: string; default: string }>;
  files: string[];
  engines: { bun: string };
  dependencies: Record<string, string>;
  peerDependencies: Record<string, string>;
}

// The declarations take about 300 MiB however few entries they cover, so a test of the rest of the
// package passes a stand-in. The package-types check packs the real declarations and compiles
// against them.
type DeclarationWriter = (outDir: string, entryNames: readonly string[]) => Promise<void>;

export async function writeCLIPackage(
  outDir: string,
  writeDeclarationFiles: DeclarationWriter = writeDeclarations,
): Promise<CLIPackageManifest> {
  const manifest = readCLIManifest();

  const entryNames = Object.values(LIBRARY_ENTRIES).filter(
    (name) => ALIAS_ENTRIES[name] === undefined,
  );

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  await Bun.build({
    entrypoints: [join(CLI_DIR, 'src', 'cli.ts')],
    outdir: outDir,
    target: 'bun',
    external: [...EXTERNAL],
  });

  await Bun.build({
    entrypoints: entryNames.map((name) => join(CLI_DIR, 'src', `${name}.ts`)),
    outdir: outDir,
    target: 'bun',
    splitting: true,
    external: [...EXTERNAL, ...LIBRARY_EXTERNAL],
  });

  await writeDeclarationFiles(outDir, entryNames);
  await writeAliasEntries(outDir);

  await Bun.write(join(outDir, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  await cp(join(REPO_DIR, 'README.md'), join(outDir, 'README.md'));
  await cp(join(REPO_DIR, 'LICENSE'), join(outDir, 'LICENSE'));

  return manifest;
}

export function readCLIManifest(): CLIPackageManifest {
  return {
    name: cliPackage.name,
    version: cliPackage.version,
    description: rootPackage.description,
    license: rootPackage.license,

    // the README sits at the repo root, and npm resolves its relative links against this repository
    repository: rootPackage.repository,
    type: 'module',
    bin: { noslop: './cli.js' },
    exports: Object.fromEntries(
      Object.entries(LIBRARY_ENTRIES).map(([subpath, name]) => [
        subpath,
        { types: `./${name}.d.ts`, default: `./${name}.js` },
      ]),
    ),
    files: ['*.js', '*.d.ts'],
    engines: { bun: BUN_ENGINE },
    dependencies: Object.fromEntries(
      EXTERNAL.map((name) => [name, rootPackage.workspaces.catalog[name]]),
    ),
    peerDependencies: { zod: ZOD_PEER_RANGE },
  };
}

async function writeDeclarations(outDir: string, entryNames: readonly string[]): Promise<void> {
  await build({
    config: false,
    cwd: CLI_DIR,
    entry: entryNames.map((name) => `src/${name}.ts`),
    outDir,
    format: 'esm',
    platform: 'node',
    fixedExtension: false,
    clean: false,
    logLevel: 'warn',

    // TypeScript writes a declaration for a file outside the tsconfig's folder beside its source,
    // so the declarations' tsconfig sits at the repo root.
    tsconfig: join(REPO_DIR, 'tsconfig.cli-types.json'),
    dts: {
      dtsOnly: true,
      generator: 'tsrs',
    },
    deps: {
      alwaysBundle: [/^@noslop\//u],
      neverBundle: [...LIBRARY_EXTERNAL],

      // npm installs no LogTape for a user of the published package, so the declarations carry
      // the logger type that the contract's types name.
      dts: {
        alwaysBundle: [/^@noslop\//u, '@logtape/logtape'],
        neverBundle: [...LIBRARY_EXTERNAL],
      },
    },
  });
}

async function writeAliasEntries(outDir: string): Promise<void> {
  for (const [alias, target] of Object.entries(ALIAS_ENTRIES)) {
    const reexport = `export * from './${target}.js';\n`;

    await Bun.write(join(outDir, `${alias}.js`), reexport);
    await Bun.write(join(outDir, `${alias}.d.ts`), reexport);
  }
}

if (import.meta.main) {
  const manifest = await writeCLIPackage(join(CLI_DIR, 'dist'));

  process.stdout.write(`built ${manifest.name}@${manifest.version} in apps/cli/dist\n`);
}
