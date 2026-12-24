import { readFileSync } from 'node:fs'
import ts from 'typescript'

const SCHEMA = 'app/_shared/_lib/schema.ts'
const ONE_DECIMAL = new Set(['waterEntry.amount'])

const source = ts.createSourceFile(
  SCHEMA,
  readFileSync(SCHEMA, 'utf8'),
  ts.ScriptTarget.Latest,
  true,
)
const realNames = new Set<string>()
const failures: string[] = []
const report = (node: ts.Node, message: string): number =>
  failures.push(
    `${SCHEMA}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${message}`,
  )

function visit(node: ts.Node, table: string): void {
  if (ts.isImportSpecifier(node) && (node.propertyName ?? node.name).text === 'real')
    realNames.add(node.name.text)
  if (ts.isStringLiteral(node) && /^(real|float|double|numeric)$/i.test(node.text))
    if (!ts.isImportDeclaration(node.parent)) report(node, `a column type of ${node.text}`)
  if (ts.isCallExpression(node) && realNames.has(node.expression.getText())) {
    let column: ts.Node = node
    while (column.parent && !ts.isPropertyAssignment(column)) column = column.parent
    const name = ts.isPropertyAssignment(column) ? column.name.getText() : '?'
    if (!ONE_DECIMAL.has(`${table}.${name}`)) report(node, `${table}.${name} is a real column`)
  }
  const inside =
    ts.isVariableDeclaration(node) && node.parent.parent.parent === source
      ? node.name.getText()
      : table
  ts.forEachChild(node, (child) => visit(child, inside))
}
visit(source, '')

if (failures.length) {
  console.error(
    `Exact numbers check failed:\n${failures.map((failure) => `  - ${failure}`).join('\n')}`,
  )
  console.error(
    '\nSQLite real columns hold 0.1 + 0.2 as 0.30000000000000004. Store an integer in the smallest unit, such as hundredths, and round once, when you show it.',
  )
  process.exit(1)
}
console.log('Exact numbers check passed.')
