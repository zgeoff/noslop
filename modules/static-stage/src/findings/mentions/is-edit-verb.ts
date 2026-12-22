import { isFollowUp } from './is-follow-up';
import type { ProseToken } from './split-prose';

const EDIT_VERBS = new Set(
  'add adds added adding create creates created writes wrote written extend extends extended edited updated changed rewrite rewrites rewrote rewritten'.split(
    ' ',
  ),
);

// a noun such as "this change" looks like a verb, so a word that can be both counts only where a
// clause starts or after a subject
const NOUNS_OR_VERBS = new Set('edit edits update updates change changes write'.split(' '));
const SUBJECTS = new Set('and also then it we i pr request commit change patch branch'.split(' '));

// a participle after one of these describes a noun, as in "the added cases"
const DETERMINERS = new Set('the a an this that these those newly recently'.split(' '));

export function isEditVerb(
  tokens: readonly ProseToken[],
  index: number,
  leadEnd: number,
  places: ReadonlySet<number>,
): boolean {
  const token = tokens[index];
  const previous = tokens[index - 1];

  if (token === undefined) {
    return false;
  }

  if (NOUNS_OR_VERBS.has(token.text)) {
    const isAfterSubject =
      previous !== undefined &&
      (/^[,;:]$/u.test(previous.text) || (token.isSpaced && SUBJECTS.has(previous.text)));

    // "Changes:" opens a list, while "Updates <test>: …" names what it edits
    const isLabel = tokens[index + 1]?.text === ':' && !places.has(index + 1);

    if (isLabel || !(index === leadEnd || isAfterSubject)) {
      return false;
    }
  } else if (!EDIT_VERBS.has(token.text)) {
    return false;
  }

  const isAdjective = token.isSpaced && previous !== undefined && DETERMINERS.has(previous.text);

  return !isAdjective && !isDenied(tokens, index);
}

const DENIALS = new Set(
  'no not never without cannot will would should could might later already previously earlier'.split(
    ' ',
  ),
);

// a denial counts up to 3 words before the verb, as in "does not yet really add"
function isDenied(tokens: readonly ProseToken[], index: number): boolean {
  for (let distance = 1; distance <= 4; distance += 1) {
    const word = tokens[index - distance];

    if (word === undefined || !word.isWord || tokens[index - distance + 1]?.isSpaced !== true) {
      return false;
    }

    if (
      DENIALS.has(word.text) ||
      word.text.endsWith("n't") ||
      isFollowUp(tokens, index - distance)
    ) {
      return true;
    }
  }

  return false;
}
