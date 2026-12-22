import type { ASTNode } from './ast-node';
import { findField } from './find-field';
import { getFields } from './get-fields';

// The names of the declarations, members and titled blocks around a node, from the outside in, such
// as `Notes.canEdit`.
export function getOwnerPath(ancestors: readonly ASTNode[]): string {
  return ancestors.flatMap((ancestor) => findOwnerName(ancestor) ?? []).join('.');
}

function findOwnerName(node: ASTNode): string | null {
  const label = findField(node, 'id') ?? findField(node, 'key');

  // a call with a title, such as a suite of tests, sets its block apart from the others
  const title = node.type === 'CallExpression' ? getFields(node, 'arguments')[0] : null;
  const name = label?.['name'] ?? label?.['value'] ?? title?.['value'];

  return typeof name === 'string' ? name : null;
}
