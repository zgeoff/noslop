import type { AnalyzeContext } from './analyze-context';
import type { ASTNode } from './ast-node';
import { findField } from './find-field';
import { getFields } from './get-fields';

// The names of the declarations, members and titled blocks around a node, from the outside in, as a
// JSON list: a title can hold any separator.
export function getOwnerPath(ancestors: readonly ASTNode[], ctx: AnalyzeContext): string {
  return JSON.stringify(ancestors.flatMap((ancestor) => findOwnerName(ancestor, ctx) ?? []));
}

function findOwnerName(node: ASTNode, ctx: AnalyzeContext): string | null {
  const label = findField(node, 'id') ?? findField(node, 'key');

  // a call with a title, such as a suite of tests, sets its block apart from the others
  const [title] = node.type === 'CallExpression' ? getFields(node, 'arguments') : [];

  const text =
    title?.type === 'TemplateLiteral'
      ? ctx.parsed.text.slice(title.start, title.end)
      : title?.['value'];

  const name = label?.['name'] ?? label?.['value'] ?? text;

  return typeof name === 'string' ? name : null;
}
