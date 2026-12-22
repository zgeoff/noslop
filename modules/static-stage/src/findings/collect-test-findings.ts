import { basename } from 'node:path';
import type { AnalyzedFile } from '../analyzed-file';
import type { SourceAnalysis } from '../source/source-analysis';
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
  const checks = security.flatMap((check, index) => {
    if (check.part !== 'allow-deny-check') {
      return [];
    }

    const twins = security.slice(0, index).filter((earlier) => isSameCheckPlace(earlier, check));
    const headChecks = collectHeadChecks(check, files);
    const fact = headChecks.filter((item) => isFactOf(item, check))[twins.length];
    const isChanged = hasChangedBody(fact, headChecks, baseChecks.get(check.location.path));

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

function isSameCheckPlace(left: SecurityEntry, right: SecurityEntry): boolean {
  return (
    left.part === right.part &&
    left.detail === right.detail &&
    left.location.path === right.location.path &&
    left.location.startLine === right.location.startLine &&
    left.location.endLine === right.location.endLine
  );
}

type SecurityFact = SourceAnalysis['security'][number];

function collectHeadChecks(check: SecurityEntry, files: readonly AnalyzedFile[]): SecurityFact[] {
  const entry = files.find((item) => !item.isContext && item.file.path === check.location.path);

  return (entry?.analysis?.security ?? []).filter((item) => item.part === 'allow-deny-check');
}

function isFactOf(fact: SecurityFact, check: SecurityEntry): boolean {
  return (
    fact.line === check.location.startLine &&
    fact.endLine === check.location.endLine &&
    fact.detail === check.detail
  );
}

function hasChangedBody(
  fact: SecurityFact | undefined,
  headChecks: readonly SecurityFact[],
  baseBodies: readonly string[] | undefined,
): boolean {
  if (fact?.body === undefined || baseBodies === undefined) {
    return true;
  }

  const headCount = headChecks.filter((item) => item.body === fact.body).length;
  const baseCount = baseBodies.filter((body) => body === fact.body).length;

  return headCount > baseCount;
}
