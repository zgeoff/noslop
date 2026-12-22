import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import rootPackage from '../package.json' with { type: 'json' };
import { readCLIManifest, writeCLIPackage } from './write-cli-package';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), `${readRunFolderPrefix('')}noslop-cli-package-`));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  // The real declarations take about 300 MiB to build, over the unit lane's memory cap, and the
  // package-types check compiles a project against them.
  const writeEmptyDeclarations = async (outDir: string, entryNames: readonly string[]) => {
    expect(outDir).toBe(directory);

    await Promise.all(entryNames.map((name) => Bun.write(join(directory, `${name}.d.ts`), '')));
  };

  return { directory, writeEmptyDeclarations };
}

test('it builds a manifest that names the bundle, the subpath exports and no workspace dependency', () => {
  const manifest = readCLIManifest();

  expect(manifest).toStrictEqual({
    name: '@noslop/cli',
    version: expect.any(String),
    description: 'A reviewer for pull requests that coding agents write',
    license: 'MIT',
    repository: { type: 'git', url: 'git+https://github.com/zgeoff/noslop.git' },
    type: 'module',
    bin: { noslop: './cli.js' },
    exports: {
      '.': { types: './index.d.ts', default: './index.js' },
      './contract': { types: './contract.d.ts', default: './contract.js' },
      './verify': { types: './verify.d.ts', default: './verify.js' },
      './post': { types: './send-result.d.ts', default: './send-result.js' },
      './check': { types: './check.d.ts', default: './check.js' },
    },
    files: ['*.js', '*.d.ts'],
    engines: { bun: '1.4.5' },
    dependencies: { 'oxc-parser': rootPackage.workspaces.catalog['oxc-parser'] },
    peerDependencies: { zod: '^4.6.7' },
  });
});

test('it pins the native parser at its catalog version and takes zod as a peer from a fixed floor', () => {
  const manifest = readCLIManifest();

  expect({
    dependencies: manifest.dependencies,
    peerDependencies: manifest.peerDependencies,
  }).toStrictEqual({
    dependencies: { 'oxc-parser': rootPackage.workspaces.catalog['oxc-parser'] },
    peerDependencies: { zod: '^4.6.7' },
  });
});

test('it writes the bundles, their declarations, the manifest, the README and the LICENSE', async () => {
  const ctx = await setupTest();

  await writeCLIPackage(ctx.directory, ctx.writeEmptyDeclarations);

  const files = await readdir(ctx.directory);

  expect(files).toIncludeAllMembers([
    'cli.js',
    'index.js',
    'index.d.ts',
    'contract.js',
    'contract.d.ts',
    'verify.js',
    'verify.d.ts',
    'send-result.js',
    'send-result.d.ts',
    'check.js',
    'check.d.ts',
    'package.json',
    'README.md',
    'LICENSE',
  ]);

  expect(files).toSatisfyAll(
    (file: string) =>
      /^[\w-]+\.(?:js|d\.ts)$/u.test(file) ||
      ['package.json', 'README.md', 'LICENSE'].includes(file),
  );
});

test('it bundles the lens prompts and leaves the native parser to npm', async () => {
  const ctx = await setupTest();

  await writeCLIPackage(ctx.directory, ctx.writeEmptyDeclarations);

  const bundle = await Bun.file(join(ctx.directory, 'cli.js')).text();

  expect(bundle).toStartWith('#!/usr/bin/env bun\n');
  expect(bundle).toInclude('{{criteria}}');
  expect(bundle).not.toInclude('oxc-parser/binding-');
});
