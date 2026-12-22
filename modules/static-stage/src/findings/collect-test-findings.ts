import { basename } from 'node:path';
import type { AnalyzedFile } from '../analyzed-file';
import type { SecurityEntry } from '../types';
import type { StaticFinding } from './build-static-finding';
import { buildStaticFinding } from './build-static-finding';
import { formatShort } from './format-short';

export function collectTestFindings(
  files: readonly AnalyzedFile[],
  security: readonly SecurityEntry[],
  baseChecks: ReadonlyMap<string, readonly string[]>,
): StaticFinding[] {
  return [
    ...collectUnassertedTests(files),
    ...collectDuplicateTests(files),
    ...collectMissingTypeKeys(files),
    ...collectUntabledChecks(files, security, baseChecks),
  ];
}

function collectUnassertedTests(files: readonly AnalyzedFile[]): StaticFinding[] {
  return files.flatMap((entry) =>
    (entry.analysis?.tests ?? [])
      .filter(
        (test) => !entry.isContext && entry.lines.added.has(test.startLine) && !test.hasAssertion,
      )
      .map((test) =>
        buildStaticFinding({
          identity: `unasserted-test\n${test.owner}\n${test.title}`,
          title: `Test "${formatShort(test.title)}" asserts nothing`,
          body: 'The test body holds no assertion, so it passes whatever the code under test does.',
          anchor: { path: entry.file.path, startLine: test.startLine, endLine: test.startLine },
          criterion: 'untested-change',
          fix: 'Assert the result the test name promises.',
        }),
      ),
  );
}

function collectDuplicateTests(files: readonly AnalyzedFile[]): StaticFinding[] {
  const seen = new Map<string, { path: string; line: number; title: string }>();

  const findings: StaticFinding[] = [];

  const ordered = files
    .flatMap((entry) =>
      (entry.analysis?.tests ?? []).map((test) => ({
        entry,
        test,
        isNew: entry.lines.added.has(test.startLine),
      })),
    )
    .toSorted((left, right) => Number(left.isNew) - Number(right.isNew));

  for (const item of ordered) {
    const first = seen.get(item.test.fingerprint);

    if (first === undefined) {
      seen.set(item.test.fingerprint, {
        path: item.entry.file.path,
        line: item.test.startLine,
        title: item.test.title,
      });

      continue;
    }

    if (item.isNew && !item.entry.isContext) {
      findings.push(
        buildStaticFinding({
          identity: `repeated-test\n${item.test.owner}\n${item.test.title}`,
          title: `Test "${formatShort(item.test.title)}" repeats another test's body`,
          body: `The body is the same as the body of "${first.title}" at ${first.path}:${first.line}, so one of the 2 tests checks nothing the other does not.`,
          anchor: {
            path: item.entry.file.path,
            startLine: item.test.startLine,
            endLine: item.test.startLine,
          },
          criterion: 'duplicate-helper',
          fix: 'Remove the copy, or change it to test the case its name describes.',
        }),
      );
    }
  }

  return findings;
}

function collectMissingTypeKeys(files: readonly AnalyzedFile[]): StaticFinding[] {
  const types = new Map(
    files.flatMap((entry) =>
      (entry.analysis?.types ?? []).map((declared) => [declared.name, declared]),
    ),
  );

  return files.flatMap((entry) =>
    (entry.analysis?.typeTests ?? []).flatMap((typeTest) => {
      const declared = types.get(typeTest.typeName);

      if (entry.isContext || !entry.lines.added.has(typeTest.line) || declared === undefined) {
        return [];
      }

      if (!declared.isComplete || declared.keys.includes(typeTest.key)) {
        return [];
      }

      return [
        buildStaticFinding({
          identity: `missing-type-key\n${typeTest.owner}\n${typeTest.typeName}\n${typeTest.key}`,
          title: `Type test checks key "${typeTest.key}" that ${typeTest.typeName} lacks`,
          body: `${typeTest.typeName} declares ${declared.keys.join(', ') || 'no keys'}, so the type test cannot pass as written.`,
          anchor: { path: entry.file.path, startLine: typeTest.line, endLine: typeTest.line },
          criterion: 'untested-change',
        }),
      ];
    }),
  );
}

function collectUntabledChecks(
  files: readonly AnalyzedFile[],
  security: readonly SecurityEntry[],
  baseChecks: ReadonlyMap<string, readonly string[]>,
): StaticFinding[] {
  const facts = files.flatMap((entry) =>
    entry.isContext
      ? []
      : (entry.analysis?.security ?? []).flatMap((fact) =>
          fact.part === 'allow-deny-check' ? [{ path: entry.file.path, fact }] : [],
        ),
  );

  const factsByPlace = Map.groupBy(facts, (item) =>
    JSON.stringify([item.path, item.fact.line, item.fact.endLine, item.fact.detail]),
  );

  const headCounts = countBodies(facts.map((item) => ({ path: item.path, body: item.fact.body })));

  const baseCounts = countBodies(
    [...baseChecks].flatMap(([path, bodies]) => bodies.map((body) => ({ path, body }))),
  );

  // 2 checks can share a line and a detail, so each one takes the next fact of its place
  const placeCounts = new Map<string, number>();

  const checks = security.flatMap((check) => {
    if (check.part !== 'allow-deny-check') {
      return [];
    }

    const path = check.location.path;

    const place = JSON.stringify([
      path,
      check.location.startLine,
      check.location.endLine,
      check.detail,
    ]);

    const placeCount = placeCounts.get(place) ?? 0;

    placeCounts.set(place, placeCount + 1);

    const fact = factsByPlace.get(place)?.[placeCount]?.fact;
    const body = JSON.stringify([path, fact?.body]);

    const isChanged =
      fact?.body === undefined ||
      !baseChecks.has(path) ||
      (headCounts.get(body) ?? 0) > (baseCounts.get(body) ?? 0);

    return isChanged ? [{ check, subject: fact?.subject ?? check.detail }] : [];
  });

  return checks.flatMap((item) => {
    const check = item.check;
    const stem = basename(check.location.path).replace(/\.[cm]?[jt]sx?$/u, '');

    const tests = files.filter(
      (entry) =>
        (entry.file.kind === 'test' && basename(entry.file.path).startsWith(`${stem}.`)) ||
        entry.analysis?.imports.some((imported) => imported.source.endsWith(`/${stem}`)) === true,
    );

    const hasTable = tests.some((entry) =>
      (entry.analysis?.tests ?? []).some((test) => test.isTable),
    );

    if (hasTable) {
      return [];
    }

    return [
      buildStaticFinding({
        identity: `untabled-check\n${item.subject}`,
        title: 'New allow-or-deny check has no table of hostile inputs',
        body: `${check.detail}, and no test of this file runs a test.each table over the inputs the check must refuse.`,
        anchor: check.location,
        criterion: 'untested-change',
        missingChange: true,
        fix: 'Add a test.each table of refused inputs beside the allowed case.',
      }),
    ];
  });
}

function countBodies(
  checks: readonly { path: string; body: string | undefined }[],
): Map<string, number> {
  const counts = new Map<string, number>();

  for (const check of checks) {
    const key = JSON.stringify([check.path, check.body]);

    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return counts;
}
