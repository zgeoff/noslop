export interface Mention {
  before: string;
  after: string;
}

// a noun such as "this change" looks like a verb, so a word that can be both counts only where a
// clause starts or after a subject
const CLAUSE_START = String.raw`(?:^[\s*_>#+-]*(?:\[[ x]\]\s*)?|[,;:]\s*|\b(?:and|also|then|it|we|i|pr|request|commit|change|patch|branch)\s+)`;
const VERB = String.raw`\b(?:adds?|added|adding|creates?|created|writes|wrote|written|extends?|extended|edited|updated|changed|rewrites?|rewrote|rewritten)\b`;
const NOUN_OR_VERB = String.raw`(?:edits?|updates?|changes?|write)\b(?!\s*:)`;

const EDIT_VERB = new RegExp(`(?<=${CLAUSE_START})${NOUN_OR_VERB}|${VERB}`, 'giu');

// a participle here describes a noun, as in "the added cases"
const ADJECTIVE_PLACE = /\b(?:the|an?|this|that|these|those|newly|recently)\s+$/iu;

const NOT_DONE =
  /(?:\b(?:no|not|never|without|cannot|will|would|should|could|might|later|already|previously|earlier|follow-?ups?)|n't)\b(?:\s+\w+){0,3}\s*$/iu;

// the words between the verb and the test: nothing, a noun phrase that names a test, or a phrase that
// ends by placing the edit in the test
const DIRECT_OBJECT =
  /^(?:[\s,&(:*_-]|\b(?:and|the|an?|new|existing|missing|files?|both)\b)*$|^(?:(?!\b(?:to|of|from|in|on|with|for|by)\b)[^,;:])*[^\s,;:]\s+(?:tests?|cases?|specs?|suites?|coverage)(?:\s+files?)?[\s,(:*_-]*$|^\s*(?:tests?|cases?|specs?|suites?|coverage)[\s,(:*_-]*$/iu;

const PLACED_OBJECT = /\b(?:to|in|into|inside|under)\s+(?:(?:the|existing|new)\s+)*[(*_]*$/iu;

const RUN_WORD =
  /\b(?:pass(?:es|ed|ing)?|ran|runs?|rerun|running|verif\w*|check(?:s|ed)?|tested|covered|prove[ns]?|exercised|links?|references?|mentions?|see|fails?|failed)\b/iu;

const RESULT_AFTER = /^\W*(?:(?:still|now|also)\s+)?(?:pass|fail|stay|cover|is green|are green)/iu;

const PASSIVE_AFTER =
  /^(?:[\s,&*_)]|\band\b)*(?:is|are|was|were|has been|have been|gets?)\s+(?:(?:also|now)\s+)?(?:added|created|written|extended|edited|updated|changed|rewritten)\b/iu;

// True only when the sentence says that the change edited the test it names. A mention, a run or a
// denied edit is no claim.
export function isEditClaimed(mention: Mention): boolean {
  if (PASSIVE_AFTER.test(mention.after)) {
    return true;
  }

  if (RESULT_AFTER.test(mention.after)) {
    return false;
  }

  return [...mention.before.matchAll(EDIT_VERB)].some((verb) => {
    const lead = mention.before.slice(0, verb.index);
    const object = mention.before.slice(verb.index + verb[0].length);

    return (
      !ADJECTIVE_PLACE.test(lead) &&
      !NOT_DONE.test(lead) &&
      !RUN_WORD.test(object) &&
      (DIRECT_OBJECT.test(object) || PLACED_OBJECT.test(object))
    );
  });
}

const ABSENCE =
  /\b(?:not|no|never|without|instead|will|would|should|could|later|follow-?ups?|remov\w*|delet\w*|drop\w*|renam\w*|replac\w*|former\w*|old)\b|n't\b/iu;

// True when the sentence itself gives a reason for the test to be absent, such as a removal or a
// plan.
export function isAbsenceStated(mention: Mention): boolean {
  return ABSENCE.test(mention.before) && !isEditClaimed(mention);
}
