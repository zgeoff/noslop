export interface ProseToken {
  // a lower-case word, a run of underscores or one other character
  text: string;
  isWord: boolean;

  // whitespace, or a quote or a test name that the prose leaves out, stands before the token
  isSpaced: boolean;
}

interface ProseMention {
  name: string;

  // the number of tokens before the mention
  index: number;
}

export interface Prose {
  tokens: ProseToken[];
  mentions: ProseMention[];
}

// File-based routers name files with `$param`, `+page`, `@slot` and `(group)` parts, while Markdown
// wraps a path in parentheses, so a parenthesis counts only as a whole segment
const TEST_PATH =
  /(?<![\w./*?{}\]$+@)-])(?:[\w./*?{}$+@-]|\([\w.$+@-]*\))+\.(?:test|spec)\.[cm]?[jt]sx?(?![\w-])/gu;

const QUOTE = /`[^`]*`|"[^"]*"/gu;

// The words of a sentence and the tests it names, without the quotes and the code beside them.
export function splitProse(sentence: string): Prose {
  const names = [...sentence.matchAll(TEST_PATH)].map((match) => ({
    name: match[0],
    start: match.index,
    end: match.index + match[0].length,
  }));

  const quotes = [...sentence.matchAll(QUOTE)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));

  const prose: Prose = { tokens: [], mentions: [] };
  let end = 0;
  let nameIndex = 0;

  // a name inside a quote starts after the quote does, so the quote comes first
  for (const gap of [...quotes, ...names].toSorted((left, right) => left.start - right.start)) {
    if (gap.start >= end) {
      appendTokens(prose.tokens, sentence.slice(end, gap.start), end > 0);

      end = gap.end;
    }

    for (let name = names[nameIndex]; name !== undefined && name.end <= end;) {
      prose.mentions.push({ name: name.name, index: prose.tokens.length });

      nameIndex += 1;
      name = names[nameIndex];
    }
  }

  appendTokens(prose.tokens, sentence.slice(end), end > 0);

  return prose;
}

const TOKEN = /_+|[a-z0-9]+(?:_+[a-z0-9]+)*(?:'t\b)?|[^\s_a-z0-9]/giu;
const WORD_START = /^[a-z0-9]/iu;

function appendTokens(tokens: ProseToken[], text: string, isAfterGap: boolean): void {
  let end = isAfterGap ? -1 : 0;

  for (const match of text.matchAll(TOKEN)) {
    tokens.push({
      text: match[0].toLowerCase(),
      isWord: WORD_START.test(match[0]),
      isSpaced: match.index > end,
    });

    end = match.index + match[0].length;
  }
}
