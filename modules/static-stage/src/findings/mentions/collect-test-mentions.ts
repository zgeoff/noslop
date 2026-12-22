import { collectClaimsAfter } from './collect-claims-after';
import { collectClaimsBefore } from './collect-claims-before';
import { splitProse } from './split-prose';

export interface TestMention {
  name: string;

  // the sentence says that the change edited the test. A mention, a run or a denied edit is no claim
  isEditClaimed: boolean;

  // the sentence itself gives a reason for the test to be absent, such as a removal or a plan
  isAbsenceStated: boolean;
}

// Reads the sentence once in each direction, so the time grows in line with its length: anyone who
// opens a pull request chooses the text.
export function collectTestMentions(sentence: string): TestMention[] {
  const prose = splitProse(sentence);

  if (prose.mentions.length === 0) {
    return [];
  }

  const places = new Set(prose.mentions.map((mention) => mention.index));

  const before = collectClaimsBefore(prose.tokens, places);
  const after = collectClaimsAfter(prose.tokens);

  return prose.mentions.map((mention) => {
    const lead = before[mention.index];
    const isEditClaimed = after[mention.index] ?? lead?.isEditClaimed === true;

    return {
      name: mention.name,
      isEditClaimed,
      isAbsenceStated: lead?.isAbsent === true && !isEditClaimed,
    };
  });
}
