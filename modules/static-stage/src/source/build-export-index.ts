import type { ASTNode } from './ast-node';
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
        declarations.set(name, [...(declarations.get(name) ?? []), node]);
      }
    }
  }

  const exportedNames = statements.flatMap((statement) => collectExportedNames(statement));

  return {
    declarations,
    exportedDeclarations: new Set(exportedNames.flatMap((name) => declarations.get(name) ?? [])),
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
    const declaration = findField(statement, 'declaration');
    const name = declaration?.type === 'Identifier' ? declaration['name'] : null;

    return typeof name === 'string' ? [name] : [];
  }

  if (statement.type !== 'ExportNamedDeclaration' || findField(statement, 'source') !== null) {
    return [];
  }

  return getFields(statement, 'specifiers').flatMap((specifier) => {
    const name = findField(specifier, 'local')?.['name'];

    return typeof name === 'string' ? [name] : [];
  });
}
