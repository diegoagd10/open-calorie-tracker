import { relative } from 'node:path'
import ts from 'typescript'

const project = ts.getParsedCommandLineOfConfigFile(
  'tsconfig.json',
  {},
  {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic(error: ts.Diagnostic): never {
      throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'))
    },
  },
)
if (!project || project.errors.length) throw new Error('Cannot load tsconfig.json')
const program = ts.createProgram(project.fileNames, project.options)
const checker = program.getTypeChecker()
const sources = program
  .getSourceFiles()
  .filter((file) => !file.isDeclarationFile && !program.isSourceFileFromExternalLibrary(file))
const references = new Map<ts.Symbol, ts.Identifier[]>()

function symbol(node: ts.Identifier): ts.Symbol | undefined {
  const value = ts.isShorthandPropertyAssignment(node.parent)
    ? checker.getShorthandAssignmentValueSymbol(node.parent)
    : checker.getSymbolAtLocation(node)
  return value && value.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(value) : value
}

function index(node: ts.Node): void {
  if (ts.isIdentifier(node) && !ts.isImportSpecifier(node.parent)) {
    const key = symbol(node)
    if (key) {
      const uses = references.get(key) ?? []
      uses.push(node)
      references.set(key, uses)
    }
  }
  ts.forEachChild(node, index)
}

function location(node: ts.Node): string {
  const file = node.getSourceFile()
  return (
    relative(process.cwd(), file.fileName) +
    ':' +
    (file.getLineAndCharacterOfPosition(node.getStart()).line + 1)
  )
}

function inspect(helper: ts.Identifier, literal: ts.ObjectLiteralExpression): void {
  const reads = new Set<string>()
  const uncertain = new Set<string>()
  const seen = new Set<ts.Node>()
  let called = false

  function visitName(name: ts.Identifier, callable: boolean): void {
    const key = symbol(name)
    if (!key) {
      uncertain.add(location(name))
      return
    }
    for (const ref of references.get(key) ?? []) {
      if (ref !== name) follow(ref, callable)
    }
  }

  function follow(node: ts.Node, callable: boolean): void {
    if (seen.has(node)) return
    seen.add(node)
    const parent = node.parent
    if (ts.isParenthesizedExpression(parent) || ts.isNonNullExpression(parent))
      return follow(parent, callable)
    if (
      ts.isVariableDeclaration(parent) &&
      parent.initializer === node &&
      parent.parent.flags & ts.NodeFlags.Const
    ) {
      if (ts.isIdentifier(parent.name)) {
        visitName(parent.name, callable)
        return
      }
      if (!callable && ts.isObjectBindingPattern(parent.name)) {
        for (const binding of parent.name.elements) {
          const name = binding.propertyName ?? binding.name
          if (binding.dotDotDotToken || !(ts.isIdentifier(name) || ts.isStringLiteral(name)))
            uncertain.add(location(binding))
          else reads.add(name.text)
        }
        return
      }
    }
    if (callable && ts.isCallExpression(parent) && parent.expression === node) {
      called = true
      return follow(parent, false)
    }
    if (
      !callable &&
      (ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) &&
      parent.expression === node
    ) {
      const assignment = parent.parent
      if (
        ts.isBinaryExpression(assignment) &&
        assignment.left === parent &&
        assignment.operatorToken.kind === ts.SyntaxKind.EqualsToken
      )
        return
      if (ts.isPropertyAccessExpression(parent)) reads.add(parent.name.text)
      else if (ts.isStringLiteralLike(parent.argumentExpression))
        reads.add(parent.argumentExpression.text)
      else uncertain.add(location(parent))
      return
    }
    uncertain.add(location(node))
  }

  visitName(helper, true)
  if (uncertain.size) {
    console.warn('Inconclusive property use for', helper.text, ...uncertain)
    return
  }
  if (!called) return
  for (const field of literal.properties) {
    if (field.name && ts.isIdentifier(field.name) && !reads.has(field.name.text)) {
      console.error(
        location(field),
        'Unused returned property',
        helper.text + '.' + field.name.text,
      )
      process.exitCode = 1
    }
  }
}

function returnedObject(fn: ts.ArrowFunction): ts.ObjectLiteralExpression | undefined {
  if (fn.modifiers?.length) return
  let body: ts.Node | undefined = fn.body
  if (ts.isBlock(body)) {
    const last = body.statements.at(-1)
    if (
      !last ||
      !ts.isReturnStatement(last) ||
      !body.statements.slice(0, -1).every(ts.isVariableStatement)
    )
      return
    body = last.expression
  }
  while (body && ts.isParenthesizedExpression(body)) body = body.expression
  if (
    body &&
    ts.isObjectLiteralExpression(body) &&
    body.properties.every(
      (field) =>
        (ts.isPropertyAssignment(field) || ts.isShorthandPropertyAssignment(field)) &&
        ts.isIdentifier(field.name),
    )
  )
    return body
}

sources.forEach(index)
for (const file of sources) {
  const path = relative(process.cwd(), file.fileName)
  if (!path.startsWith('e2e/') || path.endsWith('.spec.ts')) continue
  for (const statement of file.statements) {
    if (
      !ts.isVariableStatement(statement) ||
      !statement.modifiers?.some((token) => token.kind === ts.SyntaxKind.ExportKeyword)
    )
      continue
    for (const { name, initializer } of statement.declarationList.declarations) {
      if (!initializer || !ts.isArrowFunction(initializer) || !ts.isIdentifier(name)) continue
      const literal = returnedObject(initializer)
      if (literal) inspect(name, literal)
    }
  }
}
