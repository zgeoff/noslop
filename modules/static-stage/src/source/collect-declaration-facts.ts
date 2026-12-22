import { match } from 'ts-pattern';
import type { AnalyzeContext } from './analyze-context';
import type { ASTNode } from './ast-node';
import { collectExportFacts } from './collect-export-facts';
import { findCalleeName } from './find-callee-name';
import { findField } from './find-field';
import { getFields } from './get-fields';
import { getFunctionName } from './get-function-name';
import { getNodeText } from './get-node-text';
import { getOwnerPath } from './get-owner-path';
import { isFunctionNode } from './is-function-node';

export function collectDeclarationFacts(
  node: ASTNode,
  ancestors: readonly ASTNode[],
  ctx: AnalyzeContext,
): void {
  const line = ctx.parsed.getLine(node.start);

  const exported =
    ['ExportNamedDeclaration', 'ExportDefaultDeclaration'].includes(ancestors.at(-1)?.type ?? '') ||
    ctx.exportedDeclarations.has(node);

  match(node.type)
    .with('ImportDeclaration', () => {
      collectImport(node, line, ctx);
    })
    .with('ExportNamedDeclaration', 'ExportDefaultDeclaration', 'ExportAllDeclaration', () => {
      collectExportFacts(node, ctx);
    })
    .with('TSInterfaceDeclaration', 'TSTypeAliasDeclaration', () => {
      collectType(node, exported, ctx);
    })
    .with('TSAnyKeyword', () => {
      ctx.analysis.anyTypes.push(line);
    })
    .with('CallExpression', () => {
      collectAnyCall(node, line, ctx);
    })
    .with('MemberExpression', () => {
      collectConfigRead(node, line, ctx);
    })
    .with('Literal', () => {
      collectCredentialPath(node, line, ctx);
    })
    .with('Property', () => {
      collectInstructionText(node, line, ctx);
    })
    .otherwise(() => {
      if (isFunctionNode(node)) {
        collectSecurityFunction(node, ancestors, ctx);
      }
    });
}

function collectImport(node: ASTNode, line: number, ctx: AnalyzeContext): void {
  const source = findField(node, 'source')?.['value'];

  if (typeof source !== 'string') {
    return;
  }

  const names = getFields(node, 'specifiers').flatMap((specifier) => {
    const local = findField(specifier, 'local')?.['name'];

    return typeof local === 'string' ? [local] : [];
  });

  for (const name of names) {
    ctx.importSources.set(name, source);
  }

  ctx.analysis.imports.push({ source, names, line });
}

function collectType(node: ASTNode, exported: boolean, ctx: AnalyzeContext): void {
  const name = findField(node, 'id')?.['name'];
  const body = findField(node, 'body') ?? findField(node, 'typeAnnotation');
  const memberField = body?.type === 'TSInterfaceBody' ? 'body' : 'members';
  const members = body === null ? [] : getFields(body, memberField);

  if (typeof name !== 'string') {
    return;
  }

  ctx.analysis.types.push({
    name,
    keys: members.flatMap((member) => {
      const key = findField(member, 'key');
      const keyName = key?.['name'] ?? key?.['value'];

      return typeof keyName === 'string' ? [keyName] : [];
    }),
    startLine: ctx.parsed.getLine(node.start),
    endLine: ctx.parsed.getLine(node.end),
    exported,
    isComplete:
      getFields(node, 'extends').length === 0 &&
      (body?.type === 'TSInterfaceBody' || body?.type === 'TSTypeLiteral'),
  });
}

// `JSON.parse` is the one call whose result is typed `any` by its name alone; any other call, such as
// a `.json()` reader, needs its receiver's type, which the syntax tree does not hold
function collectAnyCall(node: ASTNode, line: number, ctx: AnalyzeContext): void {
  if (findCalleeName(node) === 'JSON.parse') {
    ctx.analysis.jsonParses.push(line);
  }
}

const CREDENTIAL_NAME = /TOKEN|SECRET|PASSWORD|API_KEY|PRIVATE_KEY|CREDENTIAL/u;

const ENV_OBJECTS = new Set(['process.env', 'Bun.env', 'import.meta.env']);

function collectConfigRead(node: ASTNode, line: number, ctx: AnalyzeContext): void {
  const object = findField(node, 'object');
  const property = findField(node, 'property');

  if (object === null || property === null) {
    return;
  }

  const objectText = getNodeText(object, ctx, 40);
  const name = node['computed'] === true ? property['value'] : property['name'];

  if (!ENV_OBJECTS.has(objectText) || typeof name !== 'string') {
    return;
  }

  ctx.analysis.configReads.push({ name, line });

  if (CREDENTIAL_NAME.test(name)) {
    ctx.analysis.security.push({
      line,
      endLine: line,
      part: 'credential-read',
      detail: `reads ${objectText}.${name}`,
    });
  }
}

const CREDENTIAL_PATH =
  /(?:^|\/)\.env(?:\.|$)|credentials?(?:\.json)?$|\.npmrc$|\.netrc$|id_(?:rsa|ed25519)|\.aws\/|(?:^|\/)secrets?\//u;

function collectCredentialPath(node: ASTNode, line: number, ctx: AnalyzeContext): void {
  const value = node['value'];

  if (typeof value === 'string' && CREDENTIAL_PATH.test(value)) {
    ctx.analysis.security.push({
      line,
      endLine: line,
      part: 'credential-read',
      detail: `names the credential path ${value}`,
    });
  }
}

const INSTRUCTION_KEYS = new Set([
  'system',
  'systemPrompt',
  'instructions',
  'developer_instructions',
  'developerInstructions',
]);

function collectInstructionText(node: ASTNode, line: number, ctx: AnalyzeContext): void {
  const key = findField(node, 'key');
  const value = findField(node, 'value');
  const keyName = key?.['name'] ?? key?.['value'];

  if (typeof keyName !== 'string' || !INSTRUCTION_KEYS.has(keyName) || value === null) {
    return;
  }

  const isBuilt =
    (value.type === 'TemplateLiteral' && getFields(value, 'expressions').length > 0) ||
    value.type === 'BinaryExpression';

  if (isBuilt) {
    ctx.analysis.security.push({
      line,
      endLine: line,
      part: 'injection-sink',
      detail: `text built from input placed into the model's ${keyName}`,
    });
  }
}

const ALLOW_DENY_NAME =
  /^(?:can[A-Z]|is(?:Allowed|Authori[sz]ed|Admin|Owner|Permitted)|has(?:Permission|Access|Role|Scope)|authori[sz]e|check(?:Access|Permission|Auth)|require(?:Auth|Role|Permission|Owner|Admin)|verify(?:Token|Session|Signature|Access)|guard)/u;

const ROW_MAPPER_NAME = /^(?:to[A-Z]\w*(?:Data|DTO|Dto|Response|Row|JSON|Json)|map\w*Row)$/u;

function collectSecurityFunction(
  node: ASTNode,
  ancestors: readonly ASTNode[],
  ctx: AnalyzeContext,
): void {
  const parent = ancestors.at(-1) ?? null;
  const name = getFunctionName(node, parent);

  // a state machine names the condition of a transition `guard` in its config object
  if (parent?.type === 'Property' && name === 'guard') {
    return;
  }

  const line = ctx.parsed.getLine(node.start);
  const endLine = ctx.parsed.getLine(node.end);
  const body = findField(node, 'body');

  if (ALLOW_DENY_NAME.test(name)) {
    ctx.analysis.security.push({
      line,
      endLine,
      part: 'allow-deny-check',
      detail: `${name} decides access`,
      body: body === null ? '' : ctx.parsed.text.slice(body.start, body.end),
      subject: `function\n${getOwnerPath(ancestors, ctx)}\n${name}`,
    });
  }

  if (ROW_MAPPER_NAME.test(name)) {
    ctx.analysis.security.push({
      line,
      endLine,
      part: 'row-mapper',
      detail: `${name} maps a row to output`,
    });
  }
}
