import type { ASTNode } from './ast-node';
import { findField } from './find-field';

const ANONYMOUS_FUNCTION = '<anonymous>';

// callers use the name of the member or variable that holds a function, never the function's own
export function getFunctionName(node: ASTNode, parent: ASTNode | null): string {
  const key =
    parent?.type === 'VariableDeclarator' ? findField(parent, 'id') : findMemberKey(parent);

  const name = key?.['name'] ?? key?.['value'] ?? findField(node, 'id')?.['name'];

  return typeof name === 'string' ? name : ANONYMOUS_FUNCTION;
}

function findMemberKey(parent: ASTNode | null): ASTNode | null {
  const key = parent === null ? null : findField(parent, 'key');

  // the name in a computed key is a variable that holds the member's name
  return parent?.['computed'] === true && key?.type !== 'Literal' ? null : key;
}
