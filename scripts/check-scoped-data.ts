import { relative } from 'node:path'
import ts from 'typescript'
import {
  checker,
  declarationOf,
  drizzleWrite,
  isDrizzle,
  program,
  projectFiles,
} from './drizzle-writes.ts'

const TEST_FOLDERS = /^(e2e|exploration|scripts)\//
const WRITES = new Set(['delete', 'update', 'onConflictDoUpdate'])
const SESSION_READERS = new Set(['currentSession', 'sessionFor'])
const SESSION_FILE = /^app\/_shared\/_lib\/(auth|current-session)\.ts$/
const DATABASES = new Set(['LibSQLDatabase', 'BaseSQLiteDatabase'])
const JOINS = new Set(['innerJoin', 'leftJoin', 'rightJoin', 'fullJoin', 'crossJoin'])
const SUBQUERIES = new Set(['Subquery', 'WithSubquery', 'SubqueryWithSelection'])
const ROUTED_FILE = /\/(page|layout|template|default|error|not-found|route)\.tsx?$/
const GENERATED_FOLDER = '/_lib/api/'
const KNOWS_THE_USER_FIRST: Record<string, readonly string[]> = {
  'app/_shared/_lib/auth.ts': ['schema.user', 'schema.instance'],
  'app/(mcp)/_lib/outside-access.ts': ['oauthConsent'],
}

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

function constantValue(node: ts.Expression): ts.Expression | undefined {
  const declaration = ts.isIdentifier(node) ? declarationOf(node) : undefined
  return declaration &&
    ts.isVariableDeclaration(declaration) &&
    ts.isIdentifier(declaration.name) &&
    ts.getCombinedNodeFlags(declaration) & ts.NodeFlags.Const
    ? declaration.initializer
    : undefined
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
  if (ts.isCallExpression(node)) {
    const reader = declarationOf(node.expression)
    return (
      ts.isIdentifier(node.expression) &&
      SESSION_READERS.has(node.expression.text) &&
      !!reader &&
      SESSION_FILE.test(relative('', reader.getSourceFile().fileName))
    )
  }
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

function calledFromOutside(node: ts.Node): boolean {
  const file = node.getSourceFile()
  const [first] = file.statements
  return (
    ROUTED_FILE.test(file.fileName) ||
    (!!first &&
      ts.isExpressionStatement(first) &&
      ts.isStringLiteral(first.expression) &&
      first.expression.text === 'use server')
  )
}

function isPassedTheUser(parameter: ts.ParameterDeclaration): boolean {
  const callback = parameter.parent
  const isCallback = ts.isArrowFunction(callback) || ts.isFunctionExpression(callback)
  if (!isCallback || ts.isVariableDeclaration(callback.parent)) return !calledFromOutside(callback)
  const expected = checker.getContextualType(callback)?.getCallSignatures()[0]
  return expected?.parameters[callback.parameters.indexOf(parameter)]?.name === 'userId'
}

function holdsUser(type: ts.Type): boolean {
  const property = type.getProperty('userId')?.valueDeclaration
  return (
    !!property &&
    ts.isPropertySignature(property) &&
    isInApp(property) &&
    !property.getSourceFile().fileName.includes(GENERATED_FOLDER)
  )
}

function receivesCheckedObject(parameter: ts.ParameterDeclaration): boolean {
  const callback = parameter.parent
  const isCallback = ts.isArrowFunction(callback) || ts.isFunctionExpression(callback)
  if (!isCallback || ts.isVariableDeclaration(callback.parent)) return !calledFromOutside(callback)
  const expected = checker.getContextualType(callback)?.getCallSignatures()[0]?.declaration
  return !!expected && isInApp(expected)
}

function isCheckedObject(expression?: ts.Expression): boolean {
  if (!expression) return false
  const node = unwrap(expression)
  if (ts.isObjectLiteralExpression(node))
    return node.properties.every(
      (property) => !ts.isSpreadAssignment(property) || isCheckedSpread(property.expression),
    )
  if (!ts.isIdentifier(node)) return false
  const declaration = declarationOf(node)
  if (declaration && ts.isParameter(declaration)) return receivesCheckedObject(declaration)
  return isCheckedObject(constantValue(node))
}

function isCheckedSpread(expression: ts.Expression): boolean {
  return !checker.getTypeAtLocation(expression).getProperty('userId') || isCheckedObject(expression)
}

function isBoundToTheUser(element: ts.BindingElement): boolean {
  const pattern = element.parent
  const from = element.propertyName ?? element.name
  if (!ts.isObjectBindingPattern(pattern) || !ts.isIdentifier(from) || from.text !== 'userId')
    return false
  if (!holdsUser(checker.getTypeAtLocation(pattern))) return false
  return ts.isParameter(pattern.parent)
    ? receivesCheckedObject(pattern.parent)
    : ts.isVariableDeclaration(pattern.parent) && isCheckedObject(pattern.parent.initializer)
}

function isInApp(node: ts.Node): boolean {
  return relative('', node.getSourceFile().fileName).startsWith('app/')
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
  if (declaration && ts.isParameter(declaration))
    return node.text === 'userId' && isPassedTheUser(declaration)
  if (declaration && ts.isBindingElement(declaration)) return isBoundToTheUser(declaration)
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

function insertedTable(upsert: ts.CallExpression): ts.Expression | undefined {
  let call: ts.Expression = upsert
  while (ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression)) {
    if (call.expression.name.text === 'insert') return call.arguments[0]
    call = call.expression.expression
  }
  return undefined
}

function upsertConditions(upsert: ts.CallExpression): ts.Expression[] {
  const [config] = upsert.arguments
  if (!config || !ts.isObjectLiteralExpression(config)) return []
  return config.properties.flatMap((property) =>
    ts.isPropertyAssignment(property) && property.name.getText() === 'setWhere'
      ? [property.initializer]
      : [],
  )
}

function calledMethod(call: ts.CallExpression): string | undefined {
  const { expression } = call
  const declaration = checker.getResolvedSignature(call)?.declaration
  if (!declaration || !isDrizzle(declaration)) return undefined
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text
  return ts.isElementAccessExpression(expression) &&
    ts.isStringLiteral(expression.argumentExpression)
    ? expression.argumentExpression.text
    : undefined
}

function tableOf(expression?: ts.Expression): ts.Declaration | undefined {
  if (!expression) return undefined
  return declarationOf(ts.isPropertyAccessExpression(expression) ? expression.name : expression)
}

function columnTable(expression: ts.Expression): ts.Declaration | undefined {
  const node = unwrap(expression)
  return ts.isPropertyAccessExpression(node) ? tableOf(node.expression) : undefined
}

function linksTables(
  joined: ts.Declaration,
  others: ts.Declaration[],
  expression?: ts.Expression,
): boolean {
  if (!expression) return false
  const node = unwrap(expression)
  if (!ts.isCallExpression(node)) return false
  const operator = drizzleOperator(node)
  if (operator === 'and') return node.arguments.some((one) => linksTables(joined, others, one))
  if (operator !== 'eq') return false
  const sides = node.arguments.map(columnTable)
  return sides.includes(joined) && sides.some((side) => !!side && others.includes(side))
}

function readProblem(read: ts.CallExpression): string | undefined {
  const [target] = read.arguments
  if (!target) return 'has no table'
  if (SUBQUERIES.has(checker.getTypeAtLocation(target).symbol?.name ?? '')) return undefined
  const from = tableOf(target)
  if (!from) return 'reads a table that this check cannot find'
  const conditions = chainedConditions(read)
  const isLimited = (table: ts.Declaration): boolean =>
    conditions.some((condition) => limitsToUser(condition, table))
  const tables = [from]
  let call = read
  while (
    ts.isPropertyAccessExpression(call.parent) &&
    ts.isCallExpression(call.parent.parent) &&
    call.parent.parent.expression === call.parent
  ) {
    const method = call.parent.name.text
    call = call.parent.parent
    if (!JOINS.has(method)) continue
    const [other, on] = call.arguments
    const joined = tableOf(other)
    if (method !== 'innerJoin' && !(method === 'leftJoin' && isLimited(from)))
      return `uses .${method}(), which can add rows of any user`
    if (!joined || !linksTables(joined, tables, on))
      return `joins ${other?.getText()} without matching its rows to the rows of the user`
    tables.push(joined)
  }
  return tables.some(isLimited)
    ? undefined
    : 'is not limited to the person who signed in, so a page without a session could show it'
}

function suppliedUsers(node: ts.Node): (ts.Expression | undefined)[] {
  if (ts.isCallExpression(node)) {
    const signature = checker.getResolvedSignature(node)
    if (!signature?.declaration || !isInApp(signature.declaration)) return []
    return node.arguments.filter((_, index) => signature.parameters[index]?.name === 'userId')
  }
  if (ts.isJsxAttribute(node) && node.name.getText() === 'userId')
    return [
      node.initializer && ts.isJsxExpression(node.initializer)
        ? node.initializer.expression
        : undefined,
    ]
  if (!ts.isPropertyAssignment(node) && !ts.isShorthandPropertyAssignment(node)) return []
  if (node.name.getText() !== 'userId') return []
  const value = ts.isPropertyAssignment(node) ? node.initializer : node.name
  return checker.getTypeAtLocation(value).flags & ts.TypeFlags.StringLike ? [value] : []
}

function hidesTheQuery(node: ts.Node): boolean {
  const source = ts.isElementAccessExpression(node)
    ? node.expression
    : ts.isObjectBindingPattern(node)
      ? node
      : undefined
  return !!source && DATABASES.has(checker.getTypeAtLocation(source).symbol?.name ?? '')
}

function uncheckedObjects(node: ts.Node): ts.Expression[] {
  if (ts.isCallExpression(node)) {
    const signature = checker.getResolvedSignature(node)
    if (!signature?.declaration || !isInApp(signature.declaration)) return []
    return node.arguments.filter((argument, index) => {
      const parameter = signature.parameters[index]
      return (
        !!parameter &&
        holdsUser(checker.getTypeOfSymbolAtLocation(parameter, node)) &&
        !isCheckedObject(argument)
      )
    })
  }
  return ts.isJsxSpreadAttribute(node) && !isCheckedSpread(node.expression) ? [node.expression] : []
}

function handsOverUserFunction(node: ts.Node): boolean {
  if (!ts.isIdentifier(node) || !ts.isExpression(node)) return false
  const { parent } = node
  if (!(ts.isCallExpression(parent) && parent.arguments.includes(node))) return false
  const passed = checker.getTypeAtLocation(node).getCallSignatures()[0]
  const at = passed?.parameters.findIndex(({ name }) => name === 'userId') ?? -1
  if (!passed?.declaration || !isInApp(passed.declaration) || at < 0) return false
  const expected = checker.getContextualType(node)?.getCallSignatures()[0]
  return expected?.parameters[at]?.name !== 'userId'
}

const failures: string[] = []
let writes = 0
let reads = 0

for (const file of program.getSourceFiles()) {
  const path = relative('', file.fileName)
  if (!projectFiles.has(file.fileName) || TEST_FOLDERS.test(path)) continue
  const visit = (node: ts.Node): void => {
    ts.forEachChild(node, visit)
    const report = (at: ts.Node, problem: string): void => {
      const line = file.getLineAndCharacterOfPosition(at.getStart()).line + 1
      failures.push(`${path}:${line} ${problem}`)
    }
    const allowed = KNOWS_THE_USER_FIRST[path]
    if (!allowed)
      for (const value of suppliedUsers(node))
        if (!value || !isCurrentUser(value))
          report(
            node,
            `gives ${value?.getText() ?? 'nothing'} as userId, not the person who signed in`,
          )
    for (const value of uncheckedObjects(node))
      report(value, `passes ${value.getText()}, whose userId may not be the person who signed in`)
    if (hidesTheQuery(node))
      report(
        node,
        'takes a method out of the database, which this check cannot follow. Use db.select()',
      )
    if (handsOverUserFunction(node))
      report(node, `hands over ${node.getText()}, so nothing says whose userId it receives`)
    if (ts.isPropertyAccessExpression(node) && node.name.text === 'query') {
      const declaration = declarationOf(node.name)
      if (declaration && isDrizzle(declaration))
        report(node.name, 'uses .query, which this check cannot follow. Use .select()')
    }
    if (!ts.isCallExpression(node)) return
    const method = calledMethod(node)
    if (method === '$count')
      report(node, 'uses .$count(), which this check cannot follow. Use .select()')
    if (method === 'from') {
      reads++
      const problem = readProblem(node)
      const target = node.arguments[0]?.getText() ?? ''
      if (problem && !allowed?.includes(target)) {
        const at = ts.isPropertyAccessExpression(node.expression) ? node.expression.name : node
        report(at, `.from(${target}) ${problem}`)
      }
    }
    const operation = drizzleWrite(node, WRITES)
    if (!operation) return
    writes++
    const isUpsert = operation === 'onConflictDoUpdate'
    const target = isUpsert ? insertedTable(node) : node.arguments[0]
    const name = target && ts.isPropertyAccessExpression(target) ? target.name : target
    const table = name && declarationOf(name)
    const conditions = isUpsert ? upsertConditions(node) : chainedConditions(node)
    const filter = isUpsert ? 'setWhere' : '.where()'
    const problem = !conditions.length
      ? `has no ${filter} in the same statement, so it changes rows of any user`
      : !table || !conditions.every((condition) => limitsToUser(condition, table))
        ? `has a ${filter} that does not limit it to the current user`
        : undefined
    if (!problem) return
    const position = ts.isPropertyAccessExpression(node.expression) ? node.expression.name : node
    report(position, `.${operation}(${target?.getText() ?? ''}) ${problem}`)
  }
  visit(file)
}

if (failures.length) {
  console.error(`Scoped data check failed with ${failures.length} violation(s):`)
  for (const failure of failures) console.error(`  - ${failure}`)
  console.error(
    '\nLimit the rows with .where(and(eq(table.userId, userId), …)) in the same statement, or with setWhere in .onConflictDoUpdate(). Take userId from ownerId(), which sends a person without a session to /login. A function can receive it in a parameter named userId, except in a page, a route or a "use server" file.',
  )
  process.exit(1)
}
console.log(
  `Scoped data check passed: ${reads} reads and ${writes} writes are limited to the current user.`,
)
