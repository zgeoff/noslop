const HEADING = /^ {0,3}(?<marks>#{1,6})[ \t]+(?<text>.*?)(?:[ \t]+#+)?[ \t]*$/u;
const UNDERLINE = /^ {0,3}(?<marks>=+|-+)[ \t]*$/u;
const FENCE = /^ {0,3}(?<fence>`{3,}|~{3,})/u;

// a line that opens a list, a quote, a table, HTML or an indented block, none of which an underline
// turns into a heading
const OTHER_BLOCK = /^(?: {4}| {0,3}(?:[-+*][ \t]|\d{1,9}[.)][ \t]|>|\||<|(?:[-*_][ \t]*){3,}$))/u;

// The body under the first heading with this text, up to the next heading of its level or above. A
// `#` line inside a fenced block is code, never a heading.
export function findMarkdownSection(markdown: string, heading: string): string | null {
  const body: string[] = [];
  let level: number | null = null;
  let fence: string | null = null;

  // the lines an underline would make a heading, and null inside another kind of block
  let paragraph: string[] | null = [];

  for (const line of markdown.split(/\r?\n/u)) {
    const mark = FENCE.exec(line)?.groups?.['fence'];
    const isCode: boolean = fence !== null || mark !== undefined;
    const atx = isCode ? undefined : HEADING.exec(line)?.groups;
    const underline = isCode ? undefined : UNDERLINE.exec(line)?.groups?.['marks'];
    const isUnderline = underline !== undefined && paragraph !== null && paragraph.length > 0;
    const depth = isUnderline ? pickUnderlineDepth(underline) : atx?.['marks']?.length;
    const text = isUnderline ? paragraph?.join(' ') : atx?.['text'];

    if (level !== null && depth !== undefined && depth <= level) {
      // the text of an underlined heading went into the body before its underline was read
      if (isUnderline) {
        body.splice(body.length - (paragraph?.length ?? 0));
      }

      break;
    }

    if (level !== null) {
      body.push(line);
    } else if (depth !== undefined && text === heading) {
      level = depth;
    }

    if (isCode || depth !== undefined || line.trim() === '') {
      paragraph = [];
    } else if (OTHER_BLOCK.test(line)) {
      paragraph = null;
    } else {
      paragraph?.push(line.trim());
    }

    if (fence === null) {
      fence = mark ?? null;
    } else if (mark?.startsWith(fence) === true && line.trim() === mark) {
      fence = null;
    }
  }

  const section = body.join('\n').trim();

  return section === '' ? null : section;
}

function pickUnderlineDepth(underline: string): number {
  return underline.startsWith('=') ? 1 : 2;
}
