import type { ASTNode } from './ast-node';
import { findField } from './find-field';
import { getFields } from './get-fields';

const TYPE_WRAPPERS = new Set([
  'ParenthesizedExpression',
  'TSAsExpression',
  'TSNonNullExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
]);

// The names an exported expression hands on, such as `save` in `memo(save)` or `{ save }`.
export function collectReferencedNames(node: ASTNode | null): string[] {
  if (node === null) {
    return [];
  }

  if (node.type === 'Identifier') {
    return typeof node['name'] === 'string' ? [node['name']] : [];
  }

  if (TYPE_WRAPPERS.has(node.type)) {
    return collectReferencedNames(findField(node, 'expression'));
  }

  if (node.type === 'CallExpression') {
    return getFields(node, 'arguments').flatMap((argument) => collectReferencedNames(argument));
  }

  if (node.type === 'ObjectExpression') {
    return getFields(node, 'properties').flatMap((property) =>
      collectReferencedNames(findField(property, 'value')),
    );
  }

  return [];
}
