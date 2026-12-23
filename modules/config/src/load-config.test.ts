import { expect, test } from 'bun:test';
import { join, relative } from 'node:path';
import { BUILT_IN_DEFAULTS } from './built-in-defaults';
import { loadConfig } from './load-config';
import { MissingConfigFileError } from './missing-config-file-error';
import { buildFakeFiles } from './test-utils/build-fake-files';

function setupTest() {
  const files = buildFakeFiles();

  return {
    directory: '/work/checkout',
    files,
    loadConfig: (options: Omit<Parameters<typeof loadConfig>[0], 'readLocalFile'>) =>
      loadConfig({ readLocalFile: files.readLocalFile, ...options }),
  };
}

test('it runs the built-in defaults when the repo has no review.json', async () => {
  const ctx = setupTest();

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(loaded).toMatchObject({ config: BUILT_IN_DEFAULTS, chain: [], rules: null });
  expect(loaded.sources['thresholds.lightMaxLines']).toBe('built-in');
});

test('it returns only the config, sources, chain, rules, vision, missing rules and hash', async () => {
  const ctx = setupTest();

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(loaded).toContainAllKeys([
    'config',
    'sources',
    'chain',
    'rules',
    'vision',
    'missingRules',
    'hash',
  ]);
});

test('it merges the repo file over its local parent over the defaults', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'shared', 'base.json'),
    JSON.stringify({ lenses: { security: { effort: 'high' } }, report: ['json', 'sqlite'] }),
  );

  ctx.files.write(
    join(ctx.directory, 'repo', 'review.json'),
    JSON.stringify({
      extends: '../shared/base.json',
      lenses: { reuse: { model: 'small' } },
      riskClasses: { money: null },
    }),
  );

  const loaded = await ctx.loadConfig({ repoDir: join(ctx.directory, 'repo') });

  expect(loaded.config.lenses).toStrictEqual({
    security: { effort: 'high' },
    reuse: { model: 'small' },
  });

  expect(loaded.config.report).toStrictEqual(['json', 'sqlite']);
  expect(Object.keys(loaded.config.riskClasses)).not.toContain('money');

  expect(loaded.chain).toStrictEqual([
    join(ctx.directory, 'shared', 'base.json'),
    join(ctx.directory, 'repo', 'review.json'),
  ]);

  expect(loaded.sources).toMatchObject({
    'lenses.security.effort': join(ctx.directory, 'shared', 'base.json'),
    'lenses.reuse.model': join(ctx.directory, 'repo', 'review.json'),
    'thresholds.lightMaxLines': 'built-in',
  });
});

test('it gives the file that sets a key to null as the source of that key', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'shared', 'base.json'),
    JSON.stringify({ adapter: 'claude' }),
  );

  ctx.files.write(
    join(ctx.directory, 'repo', 'review.json'),
    JSON.stringify({ extends: '../shared/base.json', adapter: null }),
  );

  const loaded = await ctx.loadConfig({ repoDir: join(ctx.directory, 'repo') });

  expect([loaded.config.adapter, loaded.sources['adapter']]).toStrictEqual([
    null,
    join(ctx.directory, 'repo', 'review.json'),
  ]);
});

test('it reads a parent from a github config repo through the remote reader', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ extends: 'github:example/noslop-config@v1' }),
  );

  const remoteFiles: Record<string, string> = {
    'review.json@v1': JSON.stringify({ rules: './patterns.md', thresholds: { lightMaxLines: 90 } }),
    'patterns.md@v1': '## Context goes last\n\n1. Take the context last.',
  };

  const loaded = await ctx.loadConfig({
    repoDir: ctx.directory,
    readRemoteFile: (location) =>
      Promise.resolve(remoteFiles[`${location.path}@${location.ref}`] ?? null),
  });

  expect(loaded.config.thresholds.lightMaxLines).toBe(90);

  expect(loaded.config.rules).toStrictEqual([
    { label: 'patterns.md', path: 'github:example/noslop-config/patterns.md@v1' },
  ]);

  expect(loaded.rules).toStrictEqual([
    { name: 'patterns.md', body: '## Context goes last\n\n1. Take the context last.', paths: null },
  ]);
});

test('it loads the rules file named relative to the repo file', async () => {
  const ctx = setupTest();

  ctx.files.write(join(ctx.directory, 'review.json'), JSON.stringify({ rules: './patterns.md' }));

  ctx.files.write(
    join(ctx.directory, 'patterns.md'),
    '## No positional booleans\n\n1. Pass an object.',
  );

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(loaded.rules).toStrictEqual([
    { name: 'patterns.md', body: '## No positional booleans\n\n1. Pass an object.', paths: null },
  ]);
});

test('it loads each file of a rules list as one rule under its path', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ rules: ['skills/code/SKILL.md', { path: 'skills/tests/SKILL.md' }] }),
  );

  ctx.files.write(
    join(ctx.directory, 'skills/code/SKILL.md'),
    '## Naming\n\n1. Start with a verb.',
  );

  ctx.files.write(join(ctx.directory, 'skills/tests/SKILL.md'), '## Naming\n\n1. Start with "it".');

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(loaded.rules).toStrictEqual([
    { name: 'skills/code/SKILL.md', body: '## Naming\n\n1. Start with a verb.', paths: null },
    { name: 'skills/tests/SKILL.md', body: '## Naming\n\n1. Start with "it".', paths: null },
  ]);
});

test('it labels the rules of an absolute rules path with the file name alone', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'repo', 'review.json'),
    JSON.stringify({ rules: join(ctx.directory, 'shared', 'patterns.md') }),
  );

  ctx.files.write(
    join(ctx.directory, 'shared', 'patterns.md'),
    '## Naming\n\n1. Start with a verb.',
  );

  const loaded = await ctx.loadConfig({ repoDir: join(ctx.directory, 'repo') });

  expect(loaded.rules).toStrictEqual([
    { name: 'patterns.md', body: '## Naming\n\n1. Start with a verb.', paths: null },
  ]);
});

test('it fails the load when a rules file entry lists skip', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ rules: ['a.md', { path: 'b.md', skip: ['Loading the skill'] }] }),
  );

  ctx.files.write(join(ctx.directory, 'a.md'), '## Naming\n\n1. Start with a verb.');
  ctx.files.write(join(ctx.directory, 'b.md'), '## Naming\n\n1. Start with a verb.');

  await expect(ctx.loadConfig({ repoDir: ctx.directory })).rejects.toThrowWithMessage(
    Error,
    /rules\.1: Unrecognized key: "skip"/u,
  );
});

test('it replaces an inherited repo: entry that the child writes with a leading ./', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({
      extends: './shared/review.json',
      rules: [{ path: 'repo:./skills/SKILL.md', references: { 'nix.md': ['**/*.nix'] } }],
    }),
  );

  ctx.files.write(
    join(ctx.directory, 'shared', 'review.json'),
    JSON.stringify({ rules: ['repo:skills/SKILL.md'] }),
  );

  ctx.files.write(join(ctx.directory, 'skills/SKILL.md'), 'Use test.each.');
  ctx.files.write(join(ctx.directory, 'skills/nix.md'), 'Boot once.');

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(loaded.config.rules).toStrictEqual([
    {
      label: 'skills/SKILL.md',
      path: 'repo:skills/SKILL.md',
      references: { 'nix.md': ['**/*.nix'] },
    },
  ]);
});

test('it appends the rules of a file to the rules it inherits', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ extends: './shared/review.json', rules: ['skills/project/SKILL.md'] }),
  );

  ctx.files.write(
    join(ctx.directory, 'shared', 'review.json'),
    JSON.stringify({ rules: ['code.md', 'tests.md'] }),
  );

  ctx.files.write(join(ctx.directory, 'shared', 'code.md'), 'Start a name with a verb.');
  ctx.files.write(join(ctx.directory, 'shared', 'tests.md'), 'Title a test with it.');
  ctx.files.write(join(ctx.directory, 'skills/project/SKILL.md'), 'Keep the store in one file.');

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(loaded.rules?.map((rule) => rule.name)).toStrictEqual([
    'code.md',
    'tests.md',
    'skills/project/SKILL.md',
  ]);
});

test('it replaces an inherited rules entry for the same path with the child entry', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({
      extends: './shared/review.json',
      rules: [{ path: './shared/SKILL.md', references: { 'nix.md': ['**/*.nix'] } }],
    }),
  );

  ctx.files.write(
    join(ctx.directory, 'shared', 'review.json'),
    JSON.stringify({ rules: ['SKILL.md'] }),
  );

  ctx.files.write(join(ctx.directory, 'shared', 'SKILL.md'), 'Use test.each.');
  ctx.files.write(join(ctx.directory, 'shared', 'nix.md'), 'Boot once.');

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(loaded.rules?.map((rule) => [rule.body, rule.paths])).toStrictEqual([
    ['Use test.each.', null],
    ['Boot once.', ['**/*.nix']],
  ]);
});

test('it drops the inherited rules when a file sets rules to null', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ extends: './shared/review.json', rules: null }),
  );

  ctx.files.write(
    join(ctx.directory, 'shared', 'review.json'),
    JSON.stringify({ rules: ['code.md'] }),
  );

  ctx.files.write(join(ctx.directory, 'shared', 'code.md'), 'Start a name with a verb.');

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(loaded.rules).toBeNull();
});

test('it appends the synced globs of a file to the ones it inherits, once each', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ extends: './shared/review.json', synced: ['vendor/**', 'docs/shared/**'] }),
  );

  ctx.files.write(
    join(ctx.directory, 'shared', 'review.json'),
    JSON.stringify({ synced: ['.claude/skills/shared/**', 'vendor/**'] }),
  );

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect([loaded.config.synced, loaded.sources['synced']]).toStrictEqual([
    ['.claude/skills/shared/**', 'vendor/**', 'docs/shared/**'],
    join(ctx.directory, 'review.json'),
  ]);
});

test('it drops the inherited synced globs when a file sets synced to null', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ extends: './shared/review.json', synced: null }),
  );

  ctx.files.write(
    join(ctx.directory, 'shared', 'review.json'),
    JSON.stringify({ synced: ['vendor/**'] }),
  );

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(loaded.config.synced).toStrictEqual([]);
});

test('it fails the load on an issue key pattern that is not a valid regex', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ issueKeys: [String.raw`^TASK-(\d+$`] }),
  );

  await expect(ctx.loadConfig({ repoDir: ctx.directory })).rejects.toThrowWithMessage(
    Error,
    /issueKeys\.0: .*not a valid regex/u,
  );
});

test('it loads each reference of a rules file with the globs that gate it', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({
      rules: [
        { path: 'skills/testing/SKILL.md', references: { 'references/nix.md': ['**/*.nix'] } },
      ],
    }),
  );

  ctx.files.write(join(ctx.directory, 'skills/testing/SKILL.md'), '## Loops\n\n1. Use test.each.');

  ctx.files.write(
    join(ctx.directory, 'skills/testing/references/nix.md'),
    '## VM tests\n\n1. Boot once.',
  );

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(loaded.rules).toStrictEqual([
    { name: 'skills/testing/SKILL.md', body: '## Loops\n\n1. Use test.each.', paths: null },
    {
      name: 'skills/testing/references/nix.md',
      body: '## VM tests\n\n1. Boot once.',
      paths: ['**/*.nix'],
    },
  ]);
});

test('it reads a repo: rules path from the reviewed repo when a remote parent names it', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ extends: 'github:example/noslop-config' }),
  );

  ctx.files.write(
    join(ctx.directory, 'skills/code/SKILL.md'),
    '## Naming\n\n1. Start with a verb.',
  );

  const remoteFiles: Record<string, string> = {
    'review.json': JSON.stringify({ rules: ['repo:skills/code/SKILL.md'] }),
  };

  const loaded = await ctx.loadConfig({
    repoDir: ctx.directory,
    readRemoteFile: (location) => Promise.resolve(remoteFiles[location.path] ?? null),
  });

  expect(loaded.rules).toStrictEqual([
    { name: 'skills/code/SKILL.md', body: '## Naming\n\n1. Start with a verb.', paths: null },
  ]);
});

test('it fails the load when a file of the rules list does not exist', async () => {
  const ctx = setupTest();

  ctx.files.write(join(ctx.directory, 'review.json'), JSON.stringify({ rules: ['missing.md'] }));

  await expect(ctx.loadConfig({ repoDir: ctx.directory })).rejects.toThrowWithMessage(
    MissingConfigFileError,
    /the rules file .*missing\.md does not exist/u,
  );
});

test('it gives the location of a missing file of the rules list on its error', async () => {
  const ctx = setupTest();

  ctx.files.write(join(ctx.directory, 'review.json'), JSON.stringify({ rules: ['missing.md'] }));

  await expect(ctx.loadConfig({ repoDir: ctx.directory })).rejects.toMatchObject({
    location: { kind: 'local', path: join(ctx.directory, 'missing.md') },
  });
});

test('it gives 2 rules lists that differ only in a file text 2 hashes', async () => {
  const ctx = setupTest();

  ctx.files.write(join(ctx.directory, 'review.json'), JSON.stringify({ rules: ['a.md'] }));
  ctx.files.write(join(ctx.directory, 'a.md'), '## Naming\n\n1. Start with a verb.');

  const first = await ctx.loadConfig({ repoDir: ctx.directory });

  ctx.files.write(join(ctx.directory, 'a.md'), '## Naming\n\n1. Start with a noun.');

  const second = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(first.hash).not.toBe(second.hash);
});

test('it gives 2 configs that differ only in the App slug 2 hashes', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ github: { app: 'example-reviewer' } }),
  );

  const first = await ctx.loadConfig({ repoDir: ctx.directory });

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ github: { app: 'other-reviewer' } }),
  );

  const second = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(first.hash).not.toBe(second.hash);
});

test('it reads no App slug from a config that removes the inherited one', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'shared', 'base.json'),
    JSON.stringify({ github: { app: 'example-reviewer' } }),
  );

  ctx.files.write(
    join(ctx.directory, 'repo', 'review.json'),
    JSON.stringify({ extends: '../shared/base.json', github: { app: null } }),
  );

  const loaded = await ctx.loadConfig({ repoDir: join(ctx.directory, 'repo') });

  expect(loaded.config.github).toStrictEqual({ app: null });
});

test('it refuses an App slug that holds the bot suffix', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ github: { app: 'example-reviewer[bot]' } }),
  );

  await expect(ctx.loadConfig({ repoDir: ctx.directory })).rejects.toThrowWithMessage(
    Error,
    'the merged config is not valid:\ngithub.app: a slug holds lowercase letters, digits and hyphens, with no [bot]',
  );
});

test('it loads the rules file when the repo directory is a relative path', async () => {
  const ctx = setupTest();

  ctx.files.write(join(ctx.directory, 'review.json'), JSON.stringify({ rules: './patterns.md' }));

  ctx.files.write(
    join(ctx.directory, 'patterns.md'),
    '## No positional booleans\n\n1. Pass an object.',
  );

  const loaded = await ctx.loadConfig({ repoDir: relative(process.cwd(), ctx.directory) });

  expect(loaded.rules).toStrictEqual([
    { name: 'patterns.md', body: '## No positional booleans\n\n1. Pass an object.', paths: null },
  ]);
});

test('it fails the load on a cycle in the extends chain', async () => {
  const ctx = setupTest();

  ctx.files.write(join(ctx.directory, 'review.json'), JSON.stringify({ extends: './a.json' }));
  ctx.files.write(join(ctx.directory, 'a.json'), JSON.stringify({ extends: './review.json' }));

  await expect(ctx.loadConfig({ repoDir: ctx.directory })).rejects.toThrowWithMessage(
    Error,
    /the extends chain has a cycle/u,
  );
});

test('it fails the load when a parent does not exist', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ extends: './missing.json' }),
  );

  await expect(ctx.loadConfig({ repoDir: ctx.directory })).rejects.toThrowWithMessage(
    MissingConfigFileError,
    /does not exist/u,
  );
});

test('it gives the location of a missing parent on its error', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ extends: './missing.json' }),
  );

  await expect(ctx.loadConfig({ repoDir: ctx.directory })).rejects.toMatchObject({
    location: { kind: 'local', path: join(ctx.directory, 'missing.json') },
  });
});

test('it fails the load when the merged config breaks the schema', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ lenses: { security: { effort: 'max' } } }),
  );

  await expect(ctx.loadConfig({ repoDir: ctx.directory })).rejects.toThrowWithMessage(
    Error,
    /lenses\.security\.effort/u,
  );
});

test('it fails the load when a call takes the name of a lens it does not list', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ calls: { security: ['tests'], intent: ['intent'] } }),
  );

  await expect(ctx.loadConfig({ repoDir: ctx.directory })).rejects.toThrowWithMessage(
    Error,
    'the merged config is not valid:\ncalls.security: the call security takes the name of the lens security but does not list it; list the lens in the call, or rename the call',
  );
});

test('it loads a file that names its JSON Schema', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ $schema: './review.schema.json', report: ['json'] }),
  );

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(loaded.config.report).toStrictEqual(['json']);
});

test('it gives 2 loads of the same config the same hash', async () => {
  const ctx = setupTest();

  ctx.files.write(join(ctx.directory, 'review.json'), JSON.stringify({ report: ['json'] }));

  const loads = await Promise.all([
    ctx.loadConfig({ repoDir: ctx.directory }),
    ctx.loadConfig({ repoDir: ctx.directory }),
  ]);

  expect(loads[0]?.hash).toBe(loads[1]?.hash ?? '');
});

test('it gives 2 checkouts of one commit in 2 folders the same hash', async () => {
  const ctx = setupTest();
  const checkouts = [join(ctx.directory, 'one'), join(ctx.directory, 'nested', 'two')];

  for (const directory of checkouts) {
    ctx.files.write(
      join(directory, 'review.json'),
      JSON.stringify({ rules: ['./RULES.md', { path: './docs/style.md' }] }),
    );

    ctx.files.write(join(directory, 'RULES.md'), '# Rules\n\nName things well.\n');
    ctx.files.write(join(directory, 'docs', 'style.md'), '# Style\n\nKeep it short.\n');
  }

  const loads = await Promise.all(
    checkouts.map((directory) => ctx.loadConfig({ repoDir: directory })),
  );

  expect(loads[0]?.hash).toBe(loads[1]?.hash ?? '');
});

test('it gives a checkout named by an absolute and a relative path the same hash', async () => {
  const ctx = setupTest();

  ctx.files.write(join(ctx.directory, 'review.json'), JSON.stringify({ rules: './RULES.md' }));
  ctx.files.write(join(ctx.directory, 'RULES.md'), '# Rules\n\nName things well.\n');

  const relativeDir = relative(process.cwd(), ctx.directory);

  const loads = await Promise.all([
    ctx.loadConfig({ repoDir: ctx.directory }),
    ctx.loadConfig({ repoDir: relativeDir }),
  ]);

  expect(loads[0]?.hash).toBe(loads[1]?.hash ?? '');
});

test('it loads no rules from a repo: file or a reference that the repo does not hold', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({
      rules: [
        { path: 'repo:skills/code/SKILL.md', references: { 'references/nix.md': ['**/*.nix'] } },
        'repo:skills/testing/SKILL.md',
      ],
    }),
  );

  ctx.files.write(
    join(ctx.directory, 'skills/code/SKILL.md'),
    '## Naming\n\n1. Start with a verb, as [Nix](./references/nix.md) does.',
  );

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(loaded.rules).toStrictEqual([
    {
      name: 'skills/code/SKILL.md',
      body: '## Naming\n\n1. Start with a verb, as [Nix](./references/nix.md) does.',
      paths: null,
    },
  ]);

  expect(loaded.missingRules).toStrictEqual([
    'skills/code/references/nix.md',
    'skills/testing/SKILL.md',
  ]);
});

test('it names no missing reference that its rules file never names', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({
      rules: [
        {
          path: 'repo:skills/code/SKILL.md',
          references: { 'references/nix.md': ['**/*.nix'], 'references/sql.md': ['**/*.sql'] },
        },
      ],
    }),
  );

  ctx.files.write(
    join(ctx.directory, 'skills/code/SKILL.md'),
    '## Naming\n\n1. Start with a verb, as [SQL](./references/sql.md) does.',
  );

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(loaded.missingRules).toStrictEqual(['skills/code/references/sql.md']);
});

test('it names a missing reference once when 2 rules files in one folder name it', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({
      rules: [
        { path: 'repo:skills/code/SKILL.md', references: { 'references/sql.md': ['**/*.sql'] } },
        { path: 'repo:skills/code/EXTRA.md', references: { 'references/sql.md': ['**/*.sql'] } },
      ],
    }),
  );

  ctx.files.write(join(ctx.directory, 'skills/code/SKILL.md'), '- [SQL](./references/sql.md)');
  ctx.files.write(join(ctx.directory, 'skills/code/EXTRA.md'), '- [SQL](./references/sql.md)');

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(loaded.missingRules).toStrictEqual(['skills/code/references/sql.md']);
});

test('it gives a missing repo: file and an empty one 2 hashes', async () => {
  const ctx = setupTest();

  ctx.files.write(join(ctx.directory, 'review.json'), JSON.stringify({ rules: ['repo:a.md'] }));

  const missing = await ctx.loadConfig({ repoDir: ctx.directory });

  ctx.files.write(join(ctx.directory, 'a.md'), '');

  const empty = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(missing.hash).not.toBe(empty.hash);
});

test.each([
  ['a repo: path above the repo', { rules: ['repo:../outside.md'] }],
  [
    'a reference above its file',
    { rules: [{ path: 'SKILL.md', references: { '../x.md': ['**'] } }] },
  ],
  [
    'an absolute reference',
    { rules: [{ path: 'SKILL.md', references: { '/x/rules.md': ['**'] } }] },
  ],
])('it fails the load on %s', async (_label, config) => {
  const ctx = setupTest();

  ctx.files.write(join(ctx.directory, 'repo', 'review.json'), JSON.stringify(config));
  ctx.files.write(join(ctx.directory, 'repo', 'SKILL.md'), '## Naming\n\n1. Start with a verb.');
  ctx.files.write(join(ctx.directory, 'outside.md'), '## Outside\n\n1. Read me.');
  ctx.files.write(join(ctx.directory, 'x.md'), '## Outside\n\n1. Read me.');

  await expect(ctx.loadConfig({ repoDir: join(ctx.directory, 'repo') })).rejects.toThrowWithMessage(
    Error,
    /leaves the folder it is relative to/u,
  );
});

test('it reads the section of the vision file the config names', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ vision: { path: 'GOALS.md', heading: 'Aim' } }),
  );

  ctx.files.write(join(ctx.directory, 'GOALS.md'), '## Aim\n\nBe small.\n\n## Other\n');

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(loaded.vision).toBe('Be small.');
});

test.each([
  ['the config names none', {}, '## Aim\n\nBe small.\n'],
  ['the file holds no such heading', { vision: { path: 'GOALS.md', heading: 'Aim' } }, '# Other'],
  ['the repo holds no such file', { vision: { path: 'NONE.md', heading: 'Aim' } }, '## Aim\nx'],
])('it gives no vision when %s', async (_name, config, goals) => {
  const ctx = setupTest();

  ctx.files.write(join(ctx.directory, 'review.json'), JSON.stringify(config));
  ctx.files.write(join(ctx.directory, 'GOALS.md'), goals);

  const loaded = await ctx.loadConfig({ repoDir: ctx.directory });

  expect(loaded.vision).toBeNull();
});

test('it refuses a vision path outside the repo', async () => {
  const ctx = setupTest();

  ctx.files.write(
    join(ctx.directory, 'review.json'),
    JSON.stringify({ vision: { path: '../GOALS.md', heading: 'Aim' } }),
  );

  await expect(ctx.loadConfig({ repoDir: ctx.directory })).rejects.toThrow('leaves the folder');
});
