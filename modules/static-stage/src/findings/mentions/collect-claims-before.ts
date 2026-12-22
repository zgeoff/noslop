import { isEditVerb } from './is-edit-verb';
import { isFollowUp } from './is-follow-up';
import type { ProseToken } from './split-prose';

export interface ClaimBefore {
  isEditClaimed: boolean;
  isAbsent: boolean;
}

const RUN_WORDS = new Set(
  'pass passes passed passing ran run runs rerun running check checks checked tested covered prove proves proven exercised link links reference references mention mentions see fail fails failed'.split(
    ' ',
  ),
);

const TEST_NOUNS = new Set('test tests case cases spec specs suite suites coverage'.split(' '));
const PREPOSITIONS = new Set('to of from in on with for by'.split(' '));
const FILLERS = new Set('and the a an new existing missing file files both , & ( : * -'.split(' '));

// where the words that place an edit have got to: "in the", then marks such as "("
type Place = 'none' | 'words' | 'marks';

// for each count of tokens, what the words up to there say about a test named next
export function collectClaimsBefore(
  tokens: readonly ProseToken[],
  places: ReadonlySet<number>,
): ClaimBefore[] {
  const claims: ClaimBefore[] = [{ isEditClaimed: false, isAbsent: false }];
  const leadEnd = getLeadEnd(tokens);

  // an edit verb with no word of a run after it
  let isOpen = false;

  // the verb, then only words such as "the new"
  let isDirect = false;

  // the verb, then a phrase that no comma or preposition ends
  let isPhrase = false;

  // the phrase ended by naming a test
  let isNamed = false;

  // the words end by placing the edit in the test
  let place: Place = 'none';
  let isAbsent = false;

  for (const [index, token] of tokens.entries()) {
    const text = token.text;

    if (isEditVerb(tokens, index, leadEnd, places)) {
      isOpen = true;
      isDirect = true;
      isPhrase = true;
      isNamed = false;
      place = 'none';
    } else if (RUN_WORDS.has(text) || text.startsWith('verif')) {
      isOpen = false;
      isDirect = false;
      isPhrase = false;
      isNamed = false;
      place = 'none';
    } else {
      const isMark = text.startsWith('_') || text === '(' || text === '*';

      isNamed =
        (isPhrase && token.isSpaced && TEST_NOUNS.has(text)) ||
        (isNamed && (isMark || isFileOfTest(tokens, index) || /^[,:-]$/u.test(text)));

      isDirect &&= isMark || FILLERS.has(text);
      isPhrase &&= !PREPOSITIONS.has(text) && !/^[,;:]$/u.test(text);
      place = pickPlace(place, token, isMark);
    }

    isAbsent ||= isAbsenceWord(tokens, index);

    claims.push({ isEditClaimed: isDirect || isNamed || (isOpen && place !== 'none'), isAbsent });
  }

  return claims;
}

// the number of tokens in the list, quote or heading marks and the checkbox that open the sentence
function getLeadEnd(tokens: readonly ProseToken[]): number {
  const found = tokens.findIndex((token) => !/^(?:_+|[*>#+-])$/u.test(token.text));
  const end = found === -1 ? tokens.length : found;

  if (tokens[end]?.text !== '[') {
    return end;
  }

  const close = tokens[end + 1]?.text === 'x' ? end + 2 : end + 1;

  return tokens[close]?.text === ']' ? close + 1 : end;
}

const FILE_NOUNS = new Set(['file', 'files']);

// "the parser test file", while a comma before "file" starts another noun
function isFileOfTest(tokens: readonly ProseToken[], index: number): boolean {
  return FILE_NOUNS.has(tokens[index]?.text ?? '') && TEST_NOUNS.has(tokens[index - 1]?.text ?? '');
}

const PLACES = new Set('to in into inside under'.split(' '));
const PLACE_FILLERS = new Set(['the', 'existing', 'new']);

function pickPlace(place: Place, token: ProseToken, isMark: boolean): Place {
  if (PLACES.has(token.text)) {
    return 'words';
  }

  if (place === 'words' && token.isSpaced && PLACE_FILLERS.has(token.text)) {
    return 'words';
  }

  return place !== 'none' && isMark ? 'marks' : 'none';
}

const ABSENCES = new Set(
  'not no never without instead will would should could later old'.split(' '),
);

const ABSENCE_STEM = /^(?:remov|delet|drop|renam|replac|former)/u;

function isAbsenceWord(tokens: readonly ProseToken[], index: number): boolean {
  const text = tokens[index]?.text ?? '';

  return (
    ABSENCES.has(text) ||
    ABSENCE_STEM.test(text) ||
    text.endsWith("n't") ||
    isFollowUp(tokens, index)
  );
}
