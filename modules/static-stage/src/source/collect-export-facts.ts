import type { AnalyzeContext } from './analyze-context';
import type { ASTNode } from './ast-node';
import { collectReferencedNames } from './collect-referenced-names';
import { findField } from './find-field';
import { getFields } from './get-fields';

export function collectExportFacts(node: ASTNode, ctx: AnalyzeContext): void {
  if (node.type === 'ExportAllDeclaration') {
    const name = findField(node, 'exported')?.['name'];
    const exportedName = typeof name === 'string' ? name : '*';

    pushExport(exportedName, node, ctx);

    return;
  }

  const declaration = findField(node, 'declaration');

  if (node.type === 'ExportDefaultDeclaration') {
    pushNamedExport('default', declaration, node, ctx);

    return;
  }

  if (declaration !== null) {
    for (const declared of [declaration, ...getFields(declaration, 'declarations')]) {
      const name = findField(declared, 'id')?.['name'];

      if (typeof name === 'string') {
        pushExport(name, node, ctx);
      }
    }
  }

  const isReexport = findField(node, 'source') !== null;

  for (const specifier of getFields(node, 'specifiers')) {
    const exported = findField(specifier, 'exported');
    const name = exported?.['name'] ?? exported?.['value'];

    if (typeof name !== 'string') {
      continue;
    }

    if (isReexport) {
      pushExport(name, node, ctx);
    } else {
      pushNamedExport(name, findField(specifier, 'local'), node, ctx);
    }
  }
}

function pushExport(name: string, node: ASTNode, ctx: AnalyzeContext): void {
  ctx.analysis.exports.push({
    name,
    line: ctx.parsed.getLine(node.start),
    endLine: ctx.parsed.getLine(node.end),
  });
}

// a consumer sees a change to the declaration and a change to the export line, so each one gets an
// entry, the declaration first
function pushNamedExport(
  name: string,
  local: ASTNode | null,
  statement: ASTNode,
  ctx: AnalyzeContext,
): void {
  for (const localName of new Set(collectReferencedNames(local))) {
    for (const declared of ctx.declarations.get(localName) ?? []) {
      pushExport(name, declared, ctx);
    }
  }

  pushExport(name, statement, ctx);
}
