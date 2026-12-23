import { relative } from 'node:path'
import ts from 'typescript'

const TEST_FOLDERS = /^(e2e|exploration|scripts)\//
const WRITES = new Set(['delete', 'update'])
const SESSION_READERS = new Set(['currentSession', 'sessionFor'])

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

function unwrap(node: ts.Expression): ts.Expression {
  while (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isAwaitExpression(node)
  ) {
    node = node.expression
  }
  return node
}

function declarationOf(node: ts.Node): ts.Declaration | undefined {
  const symbol = checker.getSymbolAtLocation(node)
  const target =
    symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol
  return target?.valueDeclaration
}

function constantValue(node: ts.Expression): ts.Expression | undefined {
  const declaration = ts.isIdentifier(node) ? declarationOf(node) : undefined
  return declaration &&
    ts.isVariableDeclaration(declaration) &&
    ts.isIdentifier(declaration.name) &&
    ts.getCombinedNodeFlags(declaration) & ts.NodeFlags.Const
    ? declaration.initializer
    : undefined
}

function isDrizzle(declaration: ts.Node): boolean {
  return declaration.getSourceFile().fileName.includes('/drizzle-orm/')
}

function drizzleWrite(call: ts.CallExpression): string | undefined {
  const declaration = checker.getResolvedSignature(call)?.declaration
  if (!declaration || !isDrizzle(declaration)) return undefined
  const member = ts.isFunctionTypeNode(declaration) ? declaration.parent : declaration
  const name =
    ts.isMethodDeclaration(member) || ts.isPropertySignature(member) ? member.name.getText() : ''
  return WRITES.has(name) ? name : undefined
}

function drizzleOperator({ expression }: ts.CallExpression): string | undefined {
  const declaration = declarationOf(
    ts.isPropertyAccessExpression(expression) ? expression.name : expression,
  )
  if (!declaration || !isDrizzle(declaration)) return undefined
  return ts.getNameOfDeclaration(declaration)?.getText()
}

function isSession(expression: ts.Expression): boolean {
  const node = unwrap(expression)
  if (ts.isCallExpression(node))
    return ts.isIdentifier(node.expression) && SESSION_READERS.has(node.expression.text)
  const value = constantValue(node)
  return !!value && isSession(value)
}

function returnedValues(call: ts.CallExpression): ts.Expression[] {
  const declaration = ts.isIdentifier(call.expression) ? declarationOf(call.expression) : undefined
  const callee =
    declaration && ts.isVariableDeclaration(declaration) ? declaration.initializer : declaration
  if (!callee || !ts.isFunctionLike(callee) || !('body' in callee) || !callee.body) return []
  if (!ts.isBlock(callee.body)) return [callee.body]
  const values: ts.Expression[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node)) return
    if (ts.isReturnStatement(node) && node.expression) values.push(node.expression)
    ts.forEachChild(node, visit)
  }
  visit(callee.body)
  return values
}

function isCurrentUser(expression: ts.Expression): boolean {
  const node = unwrap(expression)
  if (ts.isPropertyAccessExpression(node))
    return (
      node.name.text === 'id' &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'user' &&
      isSession(node.expression.expression)
    )
  if (ts.isCallExpression(node)) {
    const values = returnedValues(node)
    return values.length > 0 && values.every(isCurrentUser)
  }
  if (!ts.isIdentifier(node)) return false
  const declaration = declarationOf(node)
  if (declaration && ts.isParameter(declaration)) {
    const [first] = node.getSourceFile().statements
    const callableByTheBrowser =
      first &&
      ts.isExpressionStatement(first) &&
      ts.isStringLiteral(first.expression) &&
      first.expression.text === 'use server'
    return node.text === 'userId' && !callableByTheBrowser
  }
  const value = constantValue(node)
  return !!value && isCurrentUser(value)
}

function isOwnerColumn(expression: ts.Expression, table: ts.Declaration): boolean {
  const node = unwrap(expression)
  if (!ts.isPropertyAccessExpression(node)) return false
  const owner = ts.isPropertyAccessExpression(node.expression)
    ? node.expression.name
    : node.expression
  const isUserTable =
    ts.isVariableDeclaration(table) && ts.isIdentifier(table.name) && table.name.text === 'user'
  return declarationOf(owner) === table && node.name.text === (isUserTable ? 'id' : 'userId')
}

function limitsToUser(expression: ts.Expression, table: ts.Declaration): boolean {
  const node = unwrap(expression)
  const value = constantValue(node)
  if (value) return limitsToUser(value, table)
  if (!ts.isCallExpression(node)) return false
  const conditions = [...node.arguments]
  const operator = drizzleOperator(node)
  if (operator === 'and') return conditions.some((condition) => limitsToUser(condition, table))
  if (operator === 'or')
    return conditions.length > 0 && conditions.every((condition) => limitsToUser(condition, table))
  const [left, right] = conditions
  if (operator !== 'eq' || !left || !right) return false
  return isOwnerColumn(left, table) && isCurrentUser(right)
}

function chainedConditions(write: ts.CallExpression): ts.Expression[] {
  const conditions: ts.Expression[] = []
  let call = write
  while (
    ts.isPropertyAccessExpression(call.parent) &&
    ts.isCallExpression(call.parent.parent) &&
    call.parent.parent.expression === call.parent
  ) {
    const method = call.parent.name.text
    call = call.parent.parent
    if (method === 'where') conditions.push(...call.arguments)
  }
  return conditions
}

const failures: string[] = []
let writes = 0

for (const file of program.getSourceFiles()) {
  const path = relative('', file.fileName)
  if (!project.fileNames.includes(file.fileName) || TEST_FOLDERS.test(path)) continue
  const visit = (node: ts.Node): void => {
    ts.forEachChild(node, visit)
    if (!ts.isCallExpression(node)) return
    const operation = drizzleWrite(node)
    if (!operation) return
    writes++
    const [target] = node.arguments
    const name = target && ts.isPropertyAccessExpression(target) ? target.name : target
    const table = name && declarationOf(name)
    const conditions = chainedConditions(node)
    const problem = !conditions.length
      ? 'has no .where() in the same statement, so it changes every row'
      : !table || !conditions.every((condition) => limitsToUser(condition, table))
        ? 'has a .where() that does not limit it to the current user'
        : undefined
    if (!problem) return
    const position = ts.isPropertyAccessExpression(node.expression) ? node.expression.name : node
    const line = file.getLineAndCharacterOfPosition(position.getStart()).line + 1
    failures.push(`${path}:${line} .${operation}(${target?.getText() ?? ''}) ${problem}`)
  }
  visit(file)
}

if (failures.length) {
  console.error(`Scoped writes check failed with ${failures.length} violation(s):`)
  for (const failure of failures) console.error(`  - ${failure}`)
  console.error(
    '\nLimit the rows with .where(and(eq(table.userId, userId), …)) in the same statement. Take userId from the session, or from a parameter named userId outside a "use server" file.',
  )
  process.exit(1)
}
console.log(`Scoped writes check passed: ${writes} writes are limited to the current user.`)

