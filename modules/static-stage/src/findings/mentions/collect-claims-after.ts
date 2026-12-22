import type { ProseToken } from './split-prose';

// for each count of tokens, whether the words from there on say that a test named just before was
// edited, or null when they say neither that nor how it ran
export function collectClaimsAfter(tokens: readonly ProseToken[]): (boolean | null)[] {
  const claims: (boolean | null)[] = [null];
  let isPassive = false;
  let isResult = false;

  for (let index = tokens.length - 1; index >= 0; index -= 1) {
    const text = tokens[index]?.text ?? '';

    if (!/^(?:_+|[,&*)]|and)$/u.test(text)) {
      isPassive = isPassiveEdit(tokens, index);
    }

    if (tokens[index]?.isWord === true) {
      isResult = isResultWord(tokens, index);
    }

    claims.push(isPassive || (isResult ? false : null));
  }

  return claims.toReversed();
}

const AUXILIARIES = new Set('is are was were get gets'.split(' '));

const PASSIVES = new Set(
  'added created written extended edited updated changed rewritten'.split(' '),
);

function isPassiveEdit(tokens: readonly ProseToken[], index: number): boolean {
  const text = tokens[index]?.text ?? '';
  const isPerfect = (text === 'has' || text === 'have') && tokens[index + 1]?.text === 'been';

  if (!isPerfect && !AUXILIARIES.has(text)) {
    return false;
  }

  const next = isPerfect ? index + 2 : index + 1;
  const word = tokens[next]?.text ?? '';
  const participle = word === 'also' || word === 'now' ? tokens[next + 1]?.text : word;

  return PASSIVES.has(participle ?? '');
}

const RESULT_STEM = /^(?:pass|fail|stay|cover)/u;

function isResultWord(tokens: readonly ProseToken[], index: number): boolean {
  const first = tokens[index]?.text ?? '';
  const start = first === 'still' || first === 'now' || first === 'also' ? index + 1 : index;
  const text = tokens[start]?.text ?? '';

  return (
    RESULT_STEM.test(text) ||
    ((text === 'is' || text === 'are') && tokens[start + 1]?.text === 'green')
  );
}
