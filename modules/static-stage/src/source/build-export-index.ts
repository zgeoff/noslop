import type { ASTNode } from './ast-node';
import { collectReferencedNames } from './collect-referenced-names';
import { findField } from './find-field';
import { getFields } from './get-fields';

export interface ExportIndex {
  declarations: ReadonlyMap<string, readonly ASTNode[]>;

  // The declarations that a list or a default export names from elsewhere in the module.
  exportedDeclarations: ReadonlySet<ASTNode>;
}

// a module can export a name above or below its declaration, so the index is built before the walk
export function buildExportIndex(program: ASTNode): ExportIndex {
  const statements = getFields(program, 'body');

  const declarations = new Map<string, ASTNode[]>();

  for (const statement of statements) {
    for (const node of collectDeclarations(statement)) {
      const name = findField(node, 'id')?.['name'];

      if (typeof name === 'string') {
        const named = declarations.get(name) ?? [];

        named.push(node);
        declarations.set(name, named);
      }
    }
  }

  const exportedNames = statements.flatMap((statement) => collectExportedNames(statement));

  return {
    declarations,
    exportedDeclarations: new Set(
      [...new Set(exportedNames)].flatMap((name) => declarations.get(name) ?? []),
    ),
  };
}

function collectDeclarations(statement: ASTNode): ASTNode[] {
  const declaration =
    statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration'
      ? findField(statement, 'declaration')
      : statement;

  if (declaration === null) {
    return [];
  }

  return declaration.type === 'VariableDeclaration'
    ? getFields(declaration, 'declarations')
    : [declaration];
}

function collectExportedNames(statement: ASTNode): string[] {
  if (statement.type === 'ExportDefaultDeclaration') {
    return collectReferencedNames(findField(statement, 'declaration'));
  }

  if (statement.type !== 'ExportNamedDeclaration' || findField(statement, 'source') !== null) {
    return [];
  }

  return getFields(statement, 'specifiers').flatMap((specifier) => {
    const name = findField(specifier, 'local')?.['name'];

    return typeof name === 'string' ? [name] : [];
  });
}
