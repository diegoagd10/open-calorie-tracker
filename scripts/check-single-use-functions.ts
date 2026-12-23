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
let failures = 0

function unwrap(node: ts.Expression): ts.Expression {
  while (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isSatisfiesExpression(node)
  ) {
    node = node.expression
  }
  return node
}

for (const file of program.getSourceFiles()) {
  const path = relative(process.cwd(), file.fileName)
  if (path.includes('/_lib/api/')) continue
  if (file.isDeclarationFile || !(path.startsWith('app/') || path === 'proxy.ts')) continue
  const references = new Map<ts.Symbol, ts.Identifier[]>()
  const candidates = new Map<ts.Symbol, ts.Identifier>()

  for (const statement of file.statements) {
    if (
      ts.canHaveModifiers(statement) &&
      ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    )
      continue
    const names: ts.Identifier[] = []
    if (ts.isFunctionDeclaration(statement) && statement.name && statement.body)
      names.push(statement.name)
    if (ts.isVariableStatement(statement)) {
      for (const { name, initializer } of statement.declarationList.declarations) {
        if (!ts.isIdentifier(name) || !initializer) continue
        const value = unwrap(initializer)
        if (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) names.push(name)
      }
    }
    for (const name of names) {
      const symbol = checker.getSymbolAtLocation(name)
      if (symbol) candidates.set(symbol, name)
    }
  }

  function visit(node: ts.Node): void {
    if (ts.isTypeNode(node)) return
    if (ts.isExportSpecifier(node)) {
      const symbol = checker.getExportSpecifierLocalTargetSymbol(node)
      if (symbol && !node.isTypeOnly && !node.parent.parent.isTypeOnly) candidates.delete(symbol)
      return
    }
    if (ts.isIdentifier(node)) {
      const symbol = ts.isShorthandPropertyAssignment(node.parent)
        ? checker.getShorthandAssignmentValueSymbol(node.parent)
        : checker.getSymbolAtLocation(node)
      const name = symbol && candidates.get(symbol)
      if (symbol && name && node !== name) {
        const uses = references.get(symbol) ?? []
        uses.push(node)
        references.set(symbol, uses)
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(file)
  for (const [symbol, name] of candidates) {
    const uses = references.get(symbol)
    if (uses?.length !== 1 || !uses[0]) continue
    const use = uses[0]
    if (use.pos >= name.parent.pos && use.end <= name.parent.end) continue
    const call = ts.findAncestor(use, ts.isCallExpression)
    if (!call || unwrap(call.expression) !== use) continue
    const line = file.getLineAndCharacterOfPosition(name.getStart()).line + 1
    const caller = file.getLineAndCharacterOfPosition(use.getStart()).line + 1
    console.error(
      `${path}:${line}  Inline private function ${name.text} at its only call on line ${caller}.`,
    )
    failures++
  }
}

if (failures) process.exitCode = 1
else console.log('Single-use function check passed.')
