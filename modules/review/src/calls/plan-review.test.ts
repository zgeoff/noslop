import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BUILT_IN_DEFAULTS } from '@noslop/config';
import { createFixtureRepo } from '@noslop/runner/test-utils/create-fixture-repo';
import { createProcessRunner } from '@noslop/runner/test-utils/create-process-runner';
import { readTempPrefix } from '@noslop/runner/test-utils/read-temp-prefix';
import { planReview } from './plan-review';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), `${readTempPrefix()}noslop-plan-review-`));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return { directory, runner: createProcessRunner() };
}

test('it counts no merge pass in the most calls when the config turns it off', async () => {
  const ctx = await setupTest();

  const files = Object.fromEntries(
    ['a', 'b', 'c', 'd', 'e'].map((name) => [`src/auth/${name}.ts`, `export const ${name} = 2;\n`]),
  );

  const repo = await createFixtureRepo([
    {
      message: 'base',
      files: Object.fromEntries(Object.keys(files).map((path) => [path, 'export const x = 1;\n'])),
    },
    { message: 'head', files },
  ]);

  const plan = await planReview({
    runner: ctx.runner,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: { ...BUILT_IN_DEFAULTS, mergePass: { enabled: false, effort: 'low' } },
    cache: null,
    title: 'Rename the auth constants',
    body: '',
    linkedIssue: null,
    isPush: false,
    pastEscapes: [],
  });

  expect([plan.route.depth, plan.route.calls.length, plan.maxCalls]).toStrictEqual([
    'standard',
    2,
    2,
  ]);
});

test('it plans the depth and the calls of a change with no model call', async () => {
  const ctx = await setupTest();

  const repo = await createFixtureRepo([
    { message: 'base', files: { 'src/auth/session.ts': 'export const ttl = 60;\n' } },
    { message: 'head', files: { 'src/auth/session.ts': 'export const ttl = 6000;\n' } },
  ]);

  const plan = await planReview({
    runner: ctx.runner,
    repoDir: repo.path,
    base: repo.commits[0] ?? '',
    head: repo.commits[1] ?? '',
    config: BUILT_IN_DEFAULTS,
    cache: null,
    title: 'Lengthen the session',
    body: '',
    linkedIssue: null,
    isPush: false,
    pastEscapes: [],
  });

  expect([
    plan.route.depth,
    plan.stage.signals.riskClasses,
    plan.route.calls.map((call) => call.callID),
    plan.maxCalls,
  ]).toStrictEqual(['standard', ['auth'], ['correctness', 'security'], 3]);
});
