import type { DispositionKind } from '@noslop/contract';
import { dispositionKindSchema } from '@noslop/contract';

export interface ParsedDisposition {
  kind: DispositionKind;
  value: string;
}

export function parseDisposition(reply: string): ParsedDisposition | null {
  const [first = '', ...rest] = reply.trim().split(/\r?\n/u);
  const firstLine = first.trim();
  const match = /^(?<kind>[a-z-]+)(?![\w-])(?<separator>[:.,]?\s*)(?<value>.*)$/u.exec(firstLine);
  const kind = dispositionKindSchema.safeParse(match?.groups?.['kind']);
  const value = match?.groups?.['value']?.trim() ?? '';

  if (!kind.success) {
    return null;
  }

  // a review confirms every fix at the head, so text that names no commit can't close a finding
  if (kind.data === 'fixed') {
    return { kind: 'fixed', value: findSha(value) ?? '' };
  }

  if (value === '' || match?.groups?.['separator'] === '') {
    return null;
  }

  if (kind.data === 'deferred') {
    return { kind: kind.data, value };
  }

  // the lines below the first hold the evidence that a re-check reads with the reason
  return { kind: kind.data, value: [value, ...rest].join('\n').trim() };
}

function findSha(value: string): string | undefined {
  return /^(?<sha>[0-9a-f]{7,40})(?!\w)/u.exec(value)?.groups?.['sha'];
}
