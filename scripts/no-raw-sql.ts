import { databaseFile, rules } from './sql-rules.ts'
import type { Rule, Violation } from './sql.model.ts'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { extname } from 'node:path'
import ts from 'typescript'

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
const runners = new Set(['run', 'all', 'query', 'execute', 'executeMultiple', 'iterate'])
const databaseRunners = /\/drizzle-orm\/sqlite-core\/db\.d\.c?ts$/
const databaseMethods = new Set(['run', 'all', 'get', 'values'])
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

const isStringLike = (node?: ts.Node): boolean =>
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

const memberName = (node: ts.Node): ts.Node | undefined => {
  if (ts.isPropertyAccessExpression(node)) return node.name
  if (ts.isElementAccessExpression(node)) return node.argumentExpression
  return undefined
}

const nameText = (node?: ts.Node): string =>
  node && (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) ? node.text : ''

function fileViolations(file: string, program: ts.Program): Violation[] {
  const source = program.getSourceFile(file)
  if (!source) throw new Error(`Cannot read ${file}`)
  const checker = program.getTypeChecker()
  const violations: Violation[] = []
  const regexNames = new Set<string>()
  const collectRegexNames = (node: ts.Node): void => {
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
  const isRegexReceiver = (receiver: ts.Expression): boolean =>
    receiver.kind === ts.SyntaxKind.RegularExpressionLiteral ||
    (ts.isIdentifier(receiver) && regexNames.has(receiver.text))
  const isPromise = (receiver: ts.Expression): boolean =>
    ts.isIdentifier(receiver) && receiver.text === 'Promise'
  const isDatabaseRunner = (name: string, symbol?: ts.Symbol): boolean =>
    databaseMethods.has(name) &&
    !!symbol?.declarations?.some((declaration) =>
      databaseRunners.test(declaration.getSourceFile().fileName),
    )
  const report = (node: ts.Node, rule: Rule, detail: string): void => {
    violations.push({
      file,
      line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
      rule,
      detail,
    })
  }

  const visit = (node: ts.Node): void => {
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
      report(node, 'sql-tag', node.getText(source).replace(/\n[\s\S]*/u, ''))
    }

    if (ts.isPropertyAccessExpression(node)) {
      const imported =
        node.name.text === 'sql' &&
        checker
          .getSymbolAtLocation(node.name)
          ?.declarations?.some((declaration) =>
            declaration.getSourceFile().fileName.includes('/drizzle-orm/'),
          )
      if (imported) report(node, 'sql-tag', node.getText(source))
      if (node.name.text === '$client') report(node, 'driver-client', node.getText(source))
    }

    const member = memberName(node)
    if (member && isDatabaseRunner(nameText(member), checker.getSymbolAtLocation(member))) {
      report(node, 'driver-call', node.getText(source))
    }

    if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
      const name = nameText(node.propertyName ?? node.name)
      const property = checker.getTypeAtLocation(node.parent).getProperty(name)
      if (isDatabaseRunner(name, property)) report(node, 'driver-call', node.getText(source))
    }

    if (
      ts.isCallExpression(node) &&
      (ts.isPropertyAccessExpression(node.expression) ||
        ts.isElementAccessExpression(node.expression))
    ) {
      const method = nameText(memberName(node.expression))
      const receiver = node.expression.expression
      const [argument] = node.arguments
      const raw =
        (alwaysRaw.has(method) && !isRegexReceiver(receiver)) ||
        (runners.has(method) && argument && !isPromise(receiver)) ||
        (method === 'values' && isStringLike(argument))
      if (raw) {
        report(node, 'driver-call', `.${method}(${argument?.getText(source).split('\n')[0] ?? ''})`)
      }
    }

    const literal = literalText(node)
    if (literal !== undefined && statementLike.test(literal)) {
      report(
        node,
        'sql-string',
        JSON.stringify(
          literal
            .trim()
            .replace(/\n[\s\S]*/u, '')
            .slice(0, 80),
        ),
      )
    }

    if (!ts.isTemplateExpression(node)) ts.forEachChild(node, visit)
    else node.templateSpans.forEach((span) => visit(span.expression))
  }
  visit(source)
  return violations
}

function printRules(only: Set<Rule>): void {
  for (const [rule, text] of Object.entries(rules)) {
    if (only.has(rule as Rule)) console.error(`\n[${rule}] ${text}`)
  }
}

if (process.argv.includes('--rules')) {
  for (const [rule, text] of Object.entries(rules)) console.log(`[${rule}] ${text}\n`)
  process.exit(0)
}

const files = listFiles(process.argv.slice(2)).filter((file) => codeExtensions.has(extname(file)))
const project = ts.getParsedCommandLineOfConfigFile(
  'tsconfig.json',
  {},
  {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic(error: ts.Diagnostic): never {
      throw new Error(String(error.messageText))
    },
  },
)
if (!project) throw new Error('Cannot load tsconfig.json')
const program = ts.createProgram(files, project.options)
const violations = files.flatMap((file) => fileViolations(file, program))

if (violations.length > 0) {
  console.error(`Hand-written SQL check failed with ${violations.length} violation(s):`)
  for (const v of violations) console.error(`  - [${v.rule}] ${v.file}:${v.line} ${v.detail}`)
  printRules(new Set(violations.map((v) => v.rule)))
  process.exit(1)
}

console.log(
  `Hand-written SQL check passed: ${files.length} code files follow its ${Object.keys(rules).length} rules.`,
)
