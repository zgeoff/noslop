import type { AnalyzedFile } from '../analyzed-file';
import type { StaticFinding } from './build-static-finding';
import { buildStaticFinding } from './build-static-finding';
import { findFirstChange } from './find-first-change';
import { formatShort } from './format-short';
import type { TestMention } from './mentions/collect-test-mentions';
import { collectTestMentions } from './mentions/collect-test-mentions';

export interface NamedTestClaims {
  body: string;
  pullRequestAndMergePaths: readonly string[];
  headPaths: readonly string[];
}

const GLOB_CHARACTERS = /[*?{}]/u;

// a link can point at a test in another repo or at another commit
const URL_IN_TEXT = /\bhttps?:\/\/[^\s<>)\]]+/gu;

// Markdown wraps a sentence over several lines, so a line ends a sentence only before a blank line, a
// list item, a heading, a quote, a table row or a code fence
const SENTENCE_BREAK = /(?<=[.!?])\s+|\n(?=[ \t]*(?:\n|$|[-*+>#|]|\d+[.)]|```))/mu;

export function collectNamedTestFindings(
  files: readonly AnalyzedFile[],
  claims: NamedTestClaims,
): StaticFinding[] {
  const entry = files.find((item) => !item.isContext);

  if (entry === undefined) {
    return [];
  }

  const changed = [
    ...files.flatMap((item) =>
      item.isContext ? [] : [item.file.path, item.file.oldPath ?? item.file.path],
    ),
    ...claims.pullRequestAndMergePaths,
  ];

  const body = claims.body.replaceAll(URL_IN_TEXT, ' ');

  const named = Map.groupBy(
    body
      .split(SENTENCE_BREAK)
      .flatMap((sentence) => collectTestMentions(sentence))
      .filter((mention) => !GLOB_CHARACTERS.test(mention.name)),
    (mention) => mention.name.replace(/^(?:\.\.?\/)+/u, ''),
  );

  const anchor = findFirstChange(entry);
  const changedNames = collectListedNames(named, changed);
  const headNames = collectListedNames(named, claims.headPaths);

  return [...named]
    .filter(([name]) => !changedNames.has(name))
    .filter(([name, mentions]) =>
      headNames.has(name)
        ? mentions.some((mention) => mention.isEditClaimed)
        : !mentions.every((mention) => mention.isAbsenceStated),
    )
    .map(([name]) =>
      buildStaticFinding({
        identity: `named-test\n${name}`,
        title: `The pull request names ${formatShort(name)}, which the change does not add`,
        body: `The pull request body names the test file ${name}, and the change neither adds nor edits it.`,
        anchor,
        criterion: 'intent-mismatch',
        missingChange: true,
        isChangeWide: true,
      }),
    );
}

// The names that are one of the paths, or its end from a slash on. A lookup for each end keeps the
// time off the product of the names and the paths.
function collectListedNames(
  named: ReadonlyMap<string, TestMention[]>,
  paths: readonly string[],
): Set<string> {
  const listed = new Set<string>();

  if (named.size === 0) {
    return listed;
  }

  for (const path of paths) {
    for (let start = 0; ;) {
      const end = path.slice(start);

      if (named.has(end)) {
        listed.add(end);
      }

      const slash = path.indexOf('/', start);

      if (slash === -1) {
        break;
      }

      start = slash + 1;
    }
  }

  return listed;
}
