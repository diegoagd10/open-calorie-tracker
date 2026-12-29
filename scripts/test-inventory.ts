import { execFileSync } from 'node:child_process'
import ts from 'typescript'
import type { FunctionBody, Inventory, Place, Promised } from './lost-tests.model.ts'

const TURNED_OFF = /^(?:skip|fixme|fail)$/
const TURNS_OFF = /\.(?:skip|fixme|fail)\(/
const ONLY_EXISTS = /^toBe(?:Visible|Hidden|Attached|Defined|Truthy|InViewport|Enabled)$/
const EVERY_PRESS = /^\w+ <= presses$/
const MAX_OUTPUT = 256 * 1024 * 1024

const git = (...args: string[]): string =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: MAX_OUTPUT })

const oneLine = (node: ts.Node): string => node.getText().replace(/\s+/g, ' ')

const isFunction = (node?: ts.Node): node is ts.ArrowFunction | ts.FunctionExpression =>
  !!node && (ts.isArrowFunction(node) || ts.isFunctionExpression(node))

const statementsIn = (node: ts.Node): readonly ts.Statement[] =>
  ts.isBlock(node) ? node.statements : ts.isStatement(node) ? [node] : []

function sourcesOf(commit: string): ts.SourceFile[] {
  const files = git('ls-tree', '-r', '--name-only', '-z', commit, 'e2e', 'exploration')
    .split('\0')
    .filter((file) => file.endsWith('.ts'))
  const packed = execFileSync('git', ['cat-file', '--batch'], {
    input: files.map((file) => `${commit}:${file}\n`).join(''),
    maxBuffer: MAX_OUTPUT,
  })
  let offset = 0
  return files.map((file) => {
    const start = packed.indexOf('\n', offset) + 1
    const size = Number(packed.toString('utf8', offset, start).trim().split(' ').at(-1))
    offset = start + size + 1
    const text = packed.toString('utf8', start, start + size)
    return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  })
}

function withoutCast(node: ts.Expression): ts.Expression {
  return ts.isAsExpression(node) ||
    ts.isParenthesizedExpression(node) ||
    ts.isSatisfiesExpression(node)
    ? withoutCast(node.expression)
    : node
}

function readsSomething(node: ts.Node): boolean {
  if (ts.isIdentifier(node)) return node.text !== 'undefined'
  return ts.forEachChild(node, readsSomething) ?? false
}

function matcherOf(node: ts.CallExpression): string | undefined {
  if (!ts.isPropertyAccessExpression(node.expression)) return undefined
  let subject: ts.Expression = node.expression.expression
  while (ts.isPropertyAccessExpression(subject)) subject = subject.expression
  if (!ts.isCallExpression(subject)) return undefined
  if (!/^expect(?:\.\w+)?$/.test(subject.expression.getText())) return undefined
  const [value] = subject.arguments
  return value && readsSomething(value) ? node.expression.name.text : undefined
}

function mayEnd(node: ts.Node): boolean {
  if (ts.isReturnStatement(node)) return true
  if (ts.isFunctionLike(node)) return false
  if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    TURNED_OFF.test(node.expression.name.text)
  )
    return true
  return ts.forEachChild(node, mayEnd) ?? false
}

function alwaysRuns(node: ts.Node): ts.Node[] | undefined {
  if (ts.isBlock(node)) {
    const end = node.statements.findIndex(mayEnd)
    if (end < 0) return undefined
    const last = node.statements[end]
    return [...node.statements.slice(0, end), ...(last && ts.isReturnStatement(last) ? [last] : [])]
  }
  if (ts.isIfStatement(node)) return [node.expression]
  if (ts.isConditionalExpression(node)) return [node.condition]
  if (ts.isBinaryExpression(node) && /^(?:&&|\|\||\?\?)$/.test(node.operatorToken.getText()))
    return [node.left]
  if (ts.isTryStatement(node) && node.catchClause)
    return node.finallyBlock ? [node.finallyBlock] : []
  if (ts.isForOfStatement(node)) {
    const list = withoutCast(node.expression)
    return ts.isArrayLiteralExpression(list) && !list.elements.length ? [] : undefined
  }
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
    if (node.expression.name.text === 'catch') return []
    if (/^Promise\.(?:race|any|allSettled)$/.test(node.expression.getText())) return []
  }
  return undefined
}

export function inventoryOf(commit: string): Inventory {
  const sources = sourcesOf(commit)
  const functions = new Map<string, FunctionBody>()
  const shared = new Map<string, string>()
  const lists = new Map<string, ts.Expression>()
  const replacesExpect: string[] = []

  for (const source of sources) {
    const file = source.fileName
    const remember = (node: ts.Node): void => {
      const topLevel = ts.isSourceFile(node.parent?.parent?.parent ?? node)
      if (ts.isFunctionDeclaration(node) && node.name && node.body) {
        functions.set(`${file} ${node.name.text}`, { file, body: node.body })
        if (!file.endsWith('.spec.ts')) shared.set(node.name.text, `${file} ${node.name.text}`)
      }
      if (ts.isVariableDeclaration(node)) {
        if (/\bexpect\b/.test(node.name.getText())) replacesExpect.push(file)
        if (ts.isIdentifier(node.name) && node.initializer) {
          const name = node.name.text
          if (isFunction(node.initializer)) {
            functions.set(`${file} ${name}`, { file, body: node.initializer.body })
            if (topLevel && !file.endsWith('.spec.ts')) shared.set(name, `${file} ${name}`)
          } else if (topLevel) {
            lists.set(`${file} ${name}`, node.initializer)
            if (!file.endsWith('.spec.ts')) lists.set(name, node.initializer)
          }
        }
      }
      ts.forEachChild(node, remember)
    }
    remember(source)
  }

  const known = new Map<string, string[]>()

  function checksIn(
    root: ts.Node,
    file: string,
    onlyCertain: boolean,
    certainHelpers: boolean = onlyCertain,
  ): string[] {
    const checks: string[] = []
    const visit = (node: ts.Node): void => {
      if (ts.isFunctionDeclaration(node)) return
      if (ts.isVariableDeclaration(node) && isFunction(node.initializer)) return
      const certain = onlyCertain ? alwaysRuns(node) : undefined
      if (certain) return certain.forEach(visit)
      if (ts.isCallExpression(node)) {
        const matcher = matcherOf(node)
        if (matcher) checks.push(oneLine(node))
        if (ts.isIdentifier(node.expression)) {
          const name = node.expression.text
          const key = functions.has(`${file} ${name}`) ? `${file} ${name}` : shared.get(name)
          if (key) checks.push(...checksOfFunction(key, certainHelpers))
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(root)
    return checks
  }

  function checksOfFunction(key: string, onlyCertain: boolean): string[] {
    const memory = `${onlyCertain} ${key}`
    const found = known.get(memory)
    if (found) return found
    known.set(memory, [])
    const target = functions.get(key)
    const checks = target ? checksIn(target.body, target.file, onlyCertain) : []
    known.set(memory, checks)
    return checks
  }

  const promises = new Map<string, Promised>()
  const add = (promise: Promised): void => {
    let id = promise.id
    for (let copy = 2; promises.has(id); copy++) id = `${promise.id} #${copy}`
    promises.set(id, { ...promise, id })
  }
  const placeOf = (node: ts.Node): string => {
    const source = node.getSourceFile()
    return `${source.fileName}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`
  }

  function readTests(statements: readonly ts.Statement[], file: string, place: Place): void {
    let { off } = place
    const hooks = { certain: [...place.hooks.certain], written: [...place.hooks.written] }
    for (const statement of statements) {
      if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression))
        continue
      const { expression: called, arguments: values } = statement.expression
      const name = called.getText()
      if (/^test\.(?:before|after)/.test(name) && TURNS_OFF.test(values.at(-1)?.getText() ?? ''))
        off ||= `${name} turns it off`
      const hook = values.at(-1)
      if (/^test\.(?:before|after)(?:Each|All)$/.test(name) && isFunction(hook)) {
        hooks.certain.push(...checksIn(hook.body, file, true, false))
        hooks.written.push(...checksIn(hook.body, file, false))
      }
      const [first] = values
      if (/^test\.(?:skip|fixme|fail)$/.test(name) && !(first && ts.isStringLiteralLike(first)))
        off ||= `${name}() turns it off`
    }
    for (const statement of statements) {
      if (ts.isForOfStatement(statement)) {
        const list = withoutCast(statement.expression)
        const named = ts.isIdentifier(list)
          ? (lists.get(`${file} ${list.text}`) ?? lists.get(list.text))
          : list
        const values = named && withoutCast(named)
        const cases = values && ts.isArrayLiteralExpression(values) ? values.elements.length : 1
        readTests(statementsIn(statement.statement), file, {
          ...place,
          cases: place.cases * cases,
          off,
          hooks,
        })
      }
      if (ts.isIfStatement(statement))
        readTests(statementsIn(statement.thenStatement), file, {
          ...place,
          off: `it only runs if ${oneLine(statement.expression)}`,
          hooks,
        })
      if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression))
        continue
      const { expression: called, arguments: values } = statement.expression
      const [, group, mode] =
        called.getText().match(/^test(\.describe)?(?:\.(skip|fixme|fail|only|serial))?$/) ?? []
      const [title] = values
      const body = values.at(-1)
      if (!/^test(?:\.(?:describe|skip|fixme|fail|only|serial))*$/.test(called.getText())) continue
      if (!title || !isFunction(body)) continue
      const name = title === body ? '' : title.getText().replace(/^['"`]|['"`]$/g, '')
      const groups = [...place.groups, name]
      const turnedOff = mode && TURNED_OFF.test(mode) ? `it is marked ${mode}` : off
      if (group) {
        readTests(statementsIn(body.body), file, { ...place, groups, off: turnedOff, hooks })
        continue
      }
      const own = checksIn(body.body, file, true)
      const checks = [...hooks.certain, ...own]
      add({
        id: groups.join(' > '),
        place: placeOf(statement),
        own: own.length,
        checks,
        written: [...hooks.written, ...checksIn(body.body, file, false)],
        exact: checks.filter(
          (check) => !ONLY_EXISTS.test(check.match(/\.(\w+)\([^.]*\)$/)?.[1] ?? ''),
        ).length,
        cases: place.cases,
        earlyEnds: 0,
        off: turnedOff,
      })
    }
  }

  function readScenario(item: ts.ObjectLiteralExpression): void {
    const field = (key: string): ts.Expression | undefined =>
      item.properties
        .filter((property) => ts.isPropertyAssignment(property))
        .find((property) => property.name.getText() === key)?.initializer
    const name = field('name')
    const run = field('run')
    if (!name || !isFunction(run)) return
    const written: string[] = []
    const checks: string[] = []
    let earlyEnds = 0
    let reached = true
    const visit = (node: ts.Node): void => {
      if (ts.isFunctionLike(node)) return
      if (ts.isForStatement(node) && !EVERY_PRESS.test(node.condition?.getText() ?? '')) earlyEnds++
      if (ts.isReturnStatement(node)) {
        const answer = node.expression?.getText() ?? 'undefined'
        if (answer === 'undefined') earlyEnds++
        else {
          written.push(oneLine(node))
          if (reached) checks.push(oneLine(node))
        }
        if (node.parent === run.body) reached = false
      }
      ts.forEachChild(node, visit)
    }
    visit(run.body)
    add({
      id: `scenario ${name.getText().replace(/^['"`]|['"`]$/g, '')}`,
      place: placeOf(item),
      own: checks.length,
      checks,
      written,
      exact: checks.length,
      cases: 1,
      earlyEnds,
      off: '',
    })
  }

  for (const source of sources) {
    if (source.fileName.endsWith('.spec.ts'))
      readTests(source.statements, source.fileName, {
        groups: [],
        cases: 1,
        off: '',
        hooks: { certain: [], written: [] },
      })
    if (!source.fileName.endsWith('.scenarios.ts')) continue
    const list = lists.get(`${source.fileName} scenarios`)
    if (list && ts.isArrayLiteralExpression(list))
      list.elements.filter((item) => ts.isObjectLiteralExpression(item)).forEach(readScenario)
  }

  const helpers = [...functions.keys()].map((key) => ({
    name: key.split(' ').at(-1) ?? key,
    checks: checksOfFunction(key, true),
  }))
  return { promises: [...promises.values()], helpers, replacesExpect }
}
