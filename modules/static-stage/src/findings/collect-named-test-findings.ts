import type { AnalyzedFile } from '../analyzed-file';
import type { StaticFinding } from './build-static-finding';
import { buildStaticFinding } from './build-static-finding';
import { findFirstChange } from './find-first-change';
import { formatShort } from './format-short';
import { isAbsenceStated, isEditClaimed } from './is-edit-claimed';

export interface NamedTestClaims {
  body: string;
  pullRequestAndMergePaths: readonly string[];
  headPaths: readonly string[];
}

// File-based routers name files with `$param`, `+page`, `@slot` and `(group)` parts, while Markdown
// wraps a path in parentheses, so a parenthesis counts only as a whole segment
const TEST_PATH_IN_TEXT =
  /(?<![\w./*?{}\]$+@)-])(?:[\w./*?{}$+@-]|\([\w.$+@-]*\))+\.(?:test|spec)\.[cm]?[jt]sx?(?![\w-])/gu;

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

  const written = new Set(
    (body.match(TEST_PATH_IN_TEXT) ?? []).filter((name) => !GLOB_CHARACTERS.test(name)),
  );

  const named = Map.groupBy(written, (name) => name.replace(/^(?:\.\.?\/)+/u, ''));
  const sentences = body.split(SENTENCE_BREAK);

  return [...named]
    .filter(([name]) => !isPathListed(name, changed))
    .filter(([name, forms]) => {
      const mentions = sentences.flatMap((sentence) =>
        forms.flatMap((form) => collectMentions(sentence, form)),
      );

      return isPathListed(name, claims.headPaths)
        ? mentions.some((mention) => isEditClaimed(mention))
        : !mentions.every((mention) => isAbsenceStated(mention));
    })
    .map(([name]) =>
      buildStaticFinding({
        title: `The pull request names ${formatShort(name)}, which the change does not add`,
        body: `The pull request body names the test file ${name}, and the change neither adds nor edits it.`,
        anchor: findFirstChange(entry),
        criterion: 'intent-mismatch',
        missingChange: true,
        isChangeWide: true,
      }),
    );
}

function isPathListed(name: string, paths: readonly string[]): boolean {
  return paths.some((path) => path === name || path.endsWith(`/${name}`));
}

const NON_PROSE = /`[^`]*`|"[^"]*"/gu;

interface TestMention {
  before: string;
  after: string;
}

// the prose on each side of each place where the sentence names the test, without the other tests,
// the quotes and the code beside it
function collectMentions(sentence: string, name: string): TestMention[] {
  return [...sentence.matchAll(TEST_PATH_IN_TEXT)]
    .filter((match) => match[0] === name)
    .map((match) => {
      const marked = `${sentence.slice(0, match.index)}\0${sentence.slice(match.index + name.length)}`;

      const prose = marked
        .replaceAll(NON_PROSE, (quoted) => (quoted.includes('\0') ? '\0' : ' '))
        .replaceAll(TEST_PATH_IN_TEXT, ' ');

      const [before = '', after = ''] = prose.split('\0');

      return { before, after };
    });
}
