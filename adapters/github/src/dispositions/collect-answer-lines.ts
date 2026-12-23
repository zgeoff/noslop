import { parseDisposition } from './parse-disposition';

export interface AnswerLine {
  findingID: string;

  // the text after the id, with the lines below it up to the next answer
  answer: string | null;
}

const FENCE = /^ {0,3}(?<fence>`{3,}|~{3,})/u;
const ANSWER_LINE = /^(?<id>[0-9a-f]{16})(?:\s+(?<answer>\S.*))?$/u;

export function collectAnswerLines(reply: string): AnswerLine[] {
  const lines: AnswerLine[] = [];
  let isListOpen = true;
  let fence: string | null = null;

  for (const line of reply.trim().split(/\r?\n/u)) {
    const mark = FENCE.exec(line)?.groups?.['fence'];

    // a fenced block is evidence, whatever its lines look like
    const isEvidence = fence !== null || mark !== undefined;

    if (fence === null) {
      fence = mark ?? null;
    } else if (mark?.startsWith(fence) === true && line.trim() === mark) {
      fence = null;
    }

    const groups = isEvidence ? undefined : ANSWER_LINE.exec(line.trim())?.groups;
    const findingID = groups?.['id'];
    const answer = groups?.['answer'] ?? null;

    // below the list, only a line that answers starts an answer, so evidence can hold a bare id
    if (
      findingID !== undefined &&
      (isListOpen || (answer !== null && parseDisposition(answer) !== null))
    ) {
      lines.push({ findingID, answer });
      continue;
    }

    const last = lines.at(-1);

    if (last === undefined) {
      break;
    }

    isListOpen = false;

    if (last.answer !== null) {
      last.answer = `${last.answer}\n${line}`;
    }
  }

  for (const line of lines) {
    line.answer = line.answer?.trimEnd() ?? null;
  }

  return lines;
}
