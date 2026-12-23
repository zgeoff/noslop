const HEADING = /^ {0,3}(?<marks>#{1,6})[ \t]+(?<text>.*?)(?:[ \t]+#+)?[ \t]*$/u;
const FENCE = /^ {0,3}(?<fence>`{3,}|~{3,})/u;

// The body under the first `#` heading with this text, up to the next `#` heading of its level or
// above. A `#` line inside a fenced block is code, and an underlined heading is body text.
export function findMarkdownSection(markdown: string, heading: string): string | null {
  const body: string[] = [];
  let level: number | null = null;
  let fence: string | null = null;

  for (const line of markdown.split(/\r?\n/u)) {
    const mark = FENCE.exec(line)?.groups?.['fence'];
    const isCode = fence !== null || mark !== undefined;
    const found = isCode ? undefined : HEADING.exec(line)?.groups;
    const depth = found?.['marks']?.length;

    if (level !== null && depth !== undefined && depth <= level) {
      break;
    }

    if (level !== null) {
      body.push(line);
    } else if (depth !== undefined && found?.['text'] === heading) {
      level = depth;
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
