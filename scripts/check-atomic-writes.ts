import { globSync, readFileSync } from 'node:fs'
import ts from 'typescript'

const WRITES = new Set(['insert', 'update', 'delete'])
const REPEATS = new Set(['map', 'flatMap', 'forEach', 'reduce', 'reduceRight', 'filter', 'from'])
const failures: string[] = []
let functions = 0

function enclosing(node: ts.Node, matches: (parent: ts.Node) => boolean): ts.Node | undefined {
  let parent = node.parent
  while (parent && !matches(parent)) parent = parent.parent
  return parent
}

const isBatch = (node: ts.Node): boolean =>
  ts.isCallExpression(node) &&
  ts.isPropertyAccessExpression(node.expression) &&
  node.expression.name.text === 'batch'

const isNamedFunction = (node: ts.Node): boolean =>
  ts.isFunctionDeclaration(node) ||
  ts.isMethodDeclaration(node) ||
  ((ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
    ts.isVariableDeclaration(node.parent))

const isRepeatedCallback = (node: ts.Node): boolean =>
  (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
  ts.isCallExpression(node.parent) &&
  ts.isPropertyAccessExpression(node.parent.expression) &&
  REPEATS.has(node.parent.expression.name.text)

const isRepeated = (node: ts.Node, owner: ts.Node): boolean =>
  enclosing(
    node,
    (parent) =>
      parent === owner || ts.isIterationStatement(parent, false) || isRepeatedCallback(parent),
  ) !== owner

const isReturnedToRepeat = (node: ts.Node): boolean =>
  ts.isReturnStatement(node) && isRepeatedCallback(enclosing(node, ts.isFunctionLike) ?? node)

function endsInReturn(branch: ts.Statement): boolean {
  const last = ts.isBlock(branch) ? branch.statements.at(-1) : branch
  return last !== undefined && (ts.isReturnStatement(last) || ts.isThrowStatement(last))
}

function exclusive(one: ts.Node, other: ts.Node): boolean {
  let branch: ts.Node = one
  while (branch.parent) {
    const { parent } = branch
    if (ts.isIfStatement(parent) && branch !== parent.expression) {
      const holdsOther = other.pos >= parent.pos && other.end <= parent.end
      const inSameBranch = other.pos >= branch.pos && other.end <= branch.end
      if (holdsOther && !inSameBranch && other.pos >= parent.thenStatement.pos) return true
      if (!holdsOther && other.pos >= parent.end && endsInReturn(parent.thenStatement))
        return branch === parent.thenStatement
    }
    if (ts.isConditionalExpression(parent) && branch !== parent.condition) {
      const sibling = branch === parent.whenTrue ? parent.whenFalse : parent.whenTrue
      if (other.pos >= sibling.pos && other.end <= sibling.end) return true
    }
    branch = parent
  }
  return false
}

for (const file of globSync('app/**/*.{ts,tsx}').sort()) {
  const text = readFileSync(file, 'utf8')
  if (!/\/schema'/.test(text)) continue
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const tables = new Set<string>()
  const namespaces = new Set<string>()
  const units = new Map<ts.Node, Map<ts.Node, ts.Node[]>>()

  const isTable = (node?: ts.Expression): boolean =>
    node !== undefined &&
    (tables.has(node.getText()) ||
      (ts.isPropertyAccessExpression(node) && namespaces.has(node.expression.getText())))

  const add = (query: ts.Node, runsAt: ts.Node, owner: ts.Node): void => {
    const writes = units.get(owner) ?? new Map<ts.Node, ts.Node[]>()
    const batch = enclosing(runsAt, isBatch)
    writes.set(batch ?? runsAt, batch ? [batch] : [...(writes.get(runsAt) ?? []), query])
    units.set(owner, writes)
  }

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && /\/schema'$/.test(node.moduleSpecifier.getText())) {
      const names = node.importClause?.namedBindings
      if (names && ts.isNamespaceImport(names)) namespaces.add(names.name.text)
      if (names && ts.isNamedImports(names))
        for (const { name } of names.elements) tables.add(name.text)
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      WRITES.has(node.expression.name.text) &&
      isTable(node.arguments[0])
    ) {
      const owner = enclosing(node, isNamedFunction)
      const saved = enclosing(
        node,
        (parent) =>
          ts.isVariableDeclaration(parent) ||
          isBatch(parent) ||
          (ts.isStatement(parent) && !ts.isBlock(parent) && !isReturnedToRepeat(parent)),
      )
      const runsNow = enclosing(node, (parent) => ts.isAwaitExpression(parent) || parent === saved)
      if (owner && saved && ts.isVariableDeclaration(saved) && runsNow === saved) {
        const name = saved.name.getText()
        const findUses = (use: ts.Node): void => {
          if (ts.isIdentifier(use) && use.text === name && use.parent !== saved)
            add(node, use, owner)
          ts.forEachChild(use, findUses)
        }
        findUses(owner)
      } else if (owner) add(node, node, owner)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)

  for (const [owner, owned] of units) {
    functions++
    const writes = [...owned].sort(([one], [other]) => one.end - other.end)
    const again = writes.find(
      ([runsAt, queries], index) =>
        isRepeated(runsAt, owner) ||
        queries.some(
          (query, position) =>
            isRepeated(query, owner) ||
            queries.slice(0, position).some((earlier) => !exclusive(earlier, query)),
        ) ||
        writes.slice(0, index).some(([earlier]) => !exclusive(earlier, runsAt)),
    )
    if (!again) continue
    const line = source.getLineAndCharacterOfPosition(again[0].end).line + 1
    failures.push(`${file}:${line} writes more than once in the same function`)
  }
}

if (failures.length) {
  console.error(
    `Atomic writes check failed:\n${failures.map((failure) => `  - ${failure}`).join('\n')}`,
  )
  console.error(
    '\nIf the second write fails, the first one stays saved. Put every write of one change in a single db.batch([…]). When a row needs the id of another new row, create that id in the app with crypto.randomUUID().',
  )
  process.exit(1)
}
console.log(`Atomic writes check passed: ${functions} functions write once.`)
