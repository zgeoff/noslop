import type { ASTNode } from './ast-node';
import { findField } from './find-field';

const ANONYMOUS_FUNCTION = '<anonymous>';

export function getFunctionName(node: ASTNode, parent: ASTNode | null): string {
  const id = findField(node, 'id');

  if (typeof id?.['name'] === 'string') {
    return id['name'];
  }

  if (parent === null) {
    return ANONYMOUS_FUNCTION;
  }

  const key =
    parent.type === 'VariableDeclarator' ? findField(parent, 'id') : findField(parent, 'key');

  // the name in a computed key is a variable that holds the member's name
  if (typeof key?.['name'] === 'string' && parent['computed'] !== true) {
    return key['name'];
  }

  if (typeof key?.['value'] === 'string') {
    return key['value'];
  }

  return ANONYMOUS_FUNCTION;
}
