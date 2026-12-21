import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { extname } from 'node:path'
import ts from 'typescript'

const databaseFile = 'app/_shared/_lib/database.ts'

const rules = {
  'driver-import': `Only ${databaseFile} may import a SQLite or SQL driver (node:sqlite, better-sqlite3, @libsql/client, sqlite3, bun:sqlite, pg, mysql2). Everything else reads and writes through the Drizzle database() it exports.`,
  'driver-client':
    'Do not reach the raw driver through Drizzle: $client hands you a connection that runs any string. Write the query with the Drizzle query builder instead.',
  'driver-call':
    'Do not call prepare() or exec() (except exec() on a regular expression), nor run(), all(), values(), query(), execute() or iterate() with a string. Those run text as a statement. Use the Drizzle query builder: select(), insert(), update(), delete(), transaction().',
  'sql-tag':
    'Do not import or use the sql tag (or sql.raw, sql.identifier) from drizzle-orm or kysely. It is a way to write statements by hand. Use the builder helpers from drizzle-orm (eq, and, gt, inArray, count, ...). Schema changes go in app/_shared/_lib/schema.ts and pnpm exec drizzle-kit generate writes the migration into drizzle/.',
  'sql-string':
    'A string or template literal reads like a statement (an uppercase select-from, insert-into, update-set, delete-from, create/alter/drop table, pragma, begin/commit/rollback). Write it with the Drizzle query builder, or for the schema edit app/_shared/_lib/schema.ts and generate a migration.',
} as const

type Rule = keyof typeof rules
type Violation = { file: string; line: number; rule: Rule; detail: string }

const codeExtensions = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'])
const driverModules = new Set([
  'node:sqlite',
  'sqlite',
  'better-sqlite3',
  '@libsql/client',
  'sqlite3',
  'bun:sqlite',
  'pg',
  'mysql2',
  'mysql2/promise',
])
const sqlTagModules = /^(drizzle-orm|kysely)(\/|$)/
const alwaysRaw = new Set(['prepare', 'exec'])
const stringRunners = new Set(['run', 'all', 'values', 'query', 'execute', 'iterate'])
const statementLike =
  /\bSELECT\b[\s\S]*\bFROM\b|\bSELECT\s+(\d|\*)|\bINSERT\s+(OR\s+[A-Z]+\s+)?INTO\b|\bUPDATE\s+[`"[\w.]+\s+SET\b|\bDELETE\s+FROM\b|\b(CREATE|ALTER|DROP)\s+(TEMP\s+|TEMPORARY\s+|UNIQUE\s+|VIRTUAL\s+)?(TABLE|INDEX|VIEW|TRIGGER)\b|\bPRAGMA\s+\w|\bBEGIN\s+(IMMEDIATE|EXCLUSIVE|DEFERRED|TRANSACTION)\b|^\s*(BEGIN|COMMIT|ROLLBACK|VACUUM)\s*;?\s*$|\bON\s+CONFLICT\b/

function listFiles(args: string[]): string[] {
  const files =
    args.length > 0
      ? args
      : execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
          encoding: 'utf8',
        }).split('\n')
  return files.filter(Boolean).filter((file) => existsSync(file))
}

const isStringLike = (node: ts.Node | undefined): boolean =>
  node !== undefined &&
  (ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isTemplateExpression(node) ||
    (ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.PlusToken &&
      (isStringLike(node.left) || isStringLike(node.right))))

const literalText = (node: ts.Node): string | undefined => {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  if (ts.isTemplateExpression(node)) {
    return [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join(' ? ')
  }
  return undefined
}

const isSqlTag = (tag: ts.Expression): boolean => {
  if (ts.isIdentifier(tag)) return tag.text === 'sql'
  if (ts.isPropertyAccessExpression(tag)) {
    return tag.name.text === 'sql' || isSqlTag(tag.expression)
  }
  if (ts.isCallExpression(tag)) return isSqlTag(tag.expression)
  return false
}

function moduleSpecifiers(node: ts.Node): string[] {
  if (
    (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
    node.moduleSpecifier &&
    ts.isStringLiteral(node.moduleSpecifier)
  ) {
    return [node.moduleSpecifier.text]
  }
  if (ts.isCallExpression(node)) {
    const callee = node.expression
    const loads =
      callee.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(callee) && callee.text === 'require')
    const [first] = node.arguments
    if (loads && first && ts.isStringLiteral(first)) return [first.text]
  }
  return []
}

function fileViolations(file: string): Violation[] {
  const text = readFileSync(file, 'utf8')
  const kind = file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind)
  const violations: Violation[] = []
  const regexNames = new Set<string>()
  const collectRegexNames = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const value = node.initializer
      const isRegex =
        value.kind === ts.SyntaxKind.RegularExpressionLiteral ||
        ((ts.isNewExpression(value) || ts.isCallExpression(value)) &&
          ts.isIdentifier(value.expression) &&
          value.expression.text === 'RegExp')
      if (isRegex) regexNames.add(node.name.text)
    }
    ts.forEachChild(node, collectRegexNames)
  }
  collectRegexNames(source)
  const isRegexReceiver = (receiver: ts.Expression) =>
    receiver.kind === ts.SyntaxKind.RegularExpressionLiteral ||
    (ts.isIdentifier(receiver) && regexNames.has(receiver.text))
  const report = (node: ts.Node, rule: Rule, detail: string) =>
    violations.push({
      file,
      line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
      rule,
      detail,
    })

  const visit = (node: ts.Node) => {
    for (const specifier of moduleSpecifiers(node)) {
      if (driverModules.has(specifier) && file !== databaseFile) {
        report(node, 'driver-import', `imports "${specifier}"`)
      }
    }

    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      sqlTagModules.test(node.moduleSpecifier.text)
    ) {
      const bindings = node.importClause?.namedBindings
      if (bindings && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          if ((element.propertyName ?? element.name).text === 'sql') {
            report(element, 'sql-tag', `imports sql from "${node.moduleSpecifier.text}"`)
          }
        }
      }
    }

    if (ts.isTaggedTemplateExpression(node) && isSqlTag(node.tag)) {
      report(node, 'sql-tag', node.getText(source).split('\n')[0])
    }

    if (ts.isPropertyAccessExpression(node)) {
      if (node.name.text === '$client') report(node, 'driver-client', node.getText(source))
    }

    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text
      const receiver = node.expression.expression
      const firstArgument = node.arguments[0]?.getText(source).split('\n')[0] ?? ''
      const raw =
        (alwaysRaw.has(method) && !isRegexReceiver(receiver)) ||
        (stringRunners.has(method) && isStringLike(node.arguments[0]))
      if (raw) report(node, 'driver-call', `.${method}(${firstArgument})`)
    }

    const literal = literalText(node)
    if (literal !== undefined && statementLike.test(literal)) {
      report(node, 'sql-string', JSON.stringify(literal.trim().split('\n')[0].slice(0, 80)))
    }

    if (!ts.isTemplateExpression(node)) ts.forEachChild(node, visit)
    else node.templateSpans.forEach((span) => visit(span.expression))
  }
  visit(source)
  return violations
}

function printRules(only: Set<Rule>) {
  for (const [rule, text] of Object.entries(rules)) {
    if (only.has(rule as Rule)) console.error(`\n[${rule}] ${text}`)
  }
}

if (process.argv.includes('--rules')) {
  for (const [rule, text] of Object.entries(rules)) console.log(`[${rule}] ${text}\n`)
  process.exit(0)
}

const files = listFiles(process.argv.slice(2)).filter((file) => codeExtensions.has(extname(file)))
const violations = files.flatMap(fileViolations)

if (violations.length > 0) {
  console.error(`Hand-written SQL check failed with ${violations.length} violation(s):`)
  for (const v of violations) console.error(`  - [${v.rule}] ${v.file}:${v.line} ${v.detail}`)
  printRules(new Set(violations.map((v) => v.rule)))
  process.exit(1)
}

console.log(
  `Hand-written SQL check passed: ${files.length} code files follow its ${Object.keys(rules).length} rules.`,
)
