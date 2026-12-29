import { execFileSync } from 'node:child_process'
import ts from 'typescript'
import type { Inventory, Place, Promised } from './lost-tests.model.ts'

const TURNED_OFF = /^(?:skip|fixme|fail)$/
const TURNS_OFF = /\.(?:skip|fixme|fail)\(/
const RUNS_ITS_CALLBACK = /(?:^expect|\.(?:poll|step|transaction|map|flatMap|forEach))$/
const EVERY_PRESS = /^\w+ <= presses$/
const MAX_OUTPUT = 256 * 1024 * 1024

const git = (...args: string[]): string =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: MAX_OUTPUT })

const oneLine = (node: ts.Node): string => node.getText().replace(/\s+/g, ' ')

export const without = (from: string[], less: string[]): string[] => {
  const left = [...less]
  return from.filter((one) => {
    const index = left.indexOf(one)
    if (index < 0) return true
    left.splice(index, 1)
    return false
  })
}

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
    return ts.createSourceFile(`/${file}`, text, ts.ScriptTarget.Latest, true)
  })
}

function checkerOf(sources: ts.SourceFile[]): ts.TypeChecker {
  const files = new Map(sources.map((source) => [source.fileName, source]))
  const options = {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowImportingTsExtensions: true,
    noEmit: true,
    noLib: true,
    types: [],
  }
  const program = ts.createProgram([...files.keys()], options, {
    fileExists: (file) => files.has(file),
    readFile: (file) => files.get(file)?.text,
    getSourceFile: (file) => files.get(file),
    getDefaultLibFileName: () => '',
    getCurrentDirectory: () => '/',
    getCanonicalFileName: (file) => file,
    getNewLine: () => '\n',
    useCaseSensitiveFileNames: () => true,
    writeFile: () => undefined,
  })
  return program.getTypeChecker()
}

function bodyOf(node?: ts.Node): ts.ConciseBody | undefined {
  if (!node) return undefined
  if (ts.isFunctionDeclaration(node)) return node.body
  return ts.isVariableDeclaration(node) && isFunction(node.initializer)
    ? node.initializer.body
    : undefined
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

const isLoop = (node: ts.Node): boolean =>
  ts.isIterationStatement(node, false) || ts.isSwitchStatement(node)

function mayEnd(node: ts.Node, insideLoop: boolean = false): boolean {
  if (ts.isReturnStatement(node)) return true
  if (ts.isBreakOrContinueStatement(node)) return !insideLoop
  if (ts.isFunctionLike(node)) return false
  if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    TURNED_OFF.test(node.expression.name.text)
  )
    return true
  return ts.forEachChild(node, (child) => mayEnd(child, insideLoop || isLoop(node))) ?? false
}

function alwaysRuns(node: ts.Node): ts.Node[] | undefined {
  if (ts.isBlock(node)) {
    const end = node.statements.findIndex((statement) => mayEnd(statement))
    if (end < 0) return undefined
    const last = node.statements[end]
    return [...node.statements.slice(0, end), ...(last && ts.isReturnStatement(last) ? [last] : [])]
  }
  if (ts.isForStatement(node)) return node.initializer ? [node.initializer] : []
  if (
    ts.isIfStatement(node) ||
    ts.isWhileStatement(node) ||
    ts.isForInStatement(node) ||
    ts.isSwitchStatement(node)
  )
    return [node.expression]
  if (ts.isConditionalExpression(node)) return [node.condition]
  if (ts.isBinaryExpression(node) && /^(?:&&|\|\||\?\?)$/.test(node.operatorToken.getText()))
    return [node.left]
  if (ts.isTryStatement(node) && node.catchClause)
    return node.finallyBlock ? [node.finallyBlock] : []
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
    if (node.expression.name.text === 'catch') return []
    if (/^Promise\.(?:race|any|allSettled)$/.test(node.expression.getText())) return []
  }
  return undefined
}

export function inventoryOf(commit: string): Inventory {
  const sources = sourcesOf(commit)
  const checker = checkerOf(sources)
  const helpers = new Set<ts.Node>()
  const replacesExpect: string[] = []

  for (const source of sources) {
    const remember = (node: ts.Node): void => {
      if (bodyOf(node)) helpers.add(node)
      if (ts.isVariableDeclaration(node) && /\bexpect\b/.test(node.name.getText()))
        replacesExpect.push(source.fileName.slice(1))
      ts.forEachChild(node, remember)
    }
    remember(source)
  }

  function declarationOf(name: ts.Node): ts.Node | undefined {
    const symbol = checker.getSymbolAtLocation(name)
    const original =
      symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol
    return original?.valueDeclaration
  }

  function lengthOf(node: ts.Expression): number {
    const list = withoutCast(node)
    if (ts.isIdentifier(list)) {
      const declared = declarationOf(list)
      return declared && ts.isVariableDeclaration(declared) && declared.initializer
        ? lengthOf(declared.initializer)
        : 1
    }
    if (!ts.isArrayLiteralExpression(list)) return 1
    return list.elements.reduce(
      (length, element) =>
        length + (ts.isSpreadElement(element) ? lengthOf(element.expression) : 1),
      0,
    )
  }

  function neverCalled(node: ts.Node): boolean {
    if (!isFunction(node)) return false
    const call = node.parent
    if (!ts.isCallExpression(call)) return true
    if (RUNS_ITS_CALLBACK.test(call.expression.getText())) return false
    const helper = declarationOf(call.expression)
    const body = bodyOf(helper)
    const made = helper && ts.isVariableDeclaration(helper) ? helper.initializer : helper
    if (!body || !made || !ts.isFunctionLike(made)) return true
    const given = made.parameters[call.arguments.indexOf(node)]
    const callsIt = (inside: ts.Node): boolean =>
      (ts.isCallExpression(inside) && declarationOf(inside.expression) === given) ||
      (ts.forEachChild(inside, callsIt) ?? false)
    return !given || !callsIt(body)
  }

  const certainOf = new Map<ts.Node, string[]>()
  const writtenOf = new Map<ts.Node, string[]>()

  function checksIn(
    root: ts.Node,
    onlyCertain: boolean,
    certainHelpers: boolean = onlyCertain,
  ): string[] {
    const checks: string[] = []
    const visit = (node: ts.Node): void => {
      if (ts.isFunctionDeclaration(node)) return
      if (ts.isVariableDeclaration(node) && isFunction(node.initializer)) return
      if (ts.isForOfStatement(node)) {
        visit(node.expression)
        const once = checksIn(node.statement, onlyCertain, certainHelpers)
        const length = lengthOf(node.expression)
        for (let turn = 0; turn < length; turn++) checks.push(...once)
        return
      }
      if (onlyCertain && neverCalled(node)) return
      const certain = onlyCertain ? alwaysRuns(node) : undefined
      if (certain) return certain.forEach(visit)
      if (ts.isCallExpression(node)) {
        if (matcherOf(node)) checks.push(oneLine(node))
        const helper = declarationOf(node.expression)
        if (helper) checks.push(...checksOfHelper(helper, certainHelpers))
      }
      ts.forEachChild(node, visit)
    }
    visit(root)
    return checks
  }

  function checksOfHelper(helper: ts.Node, onlyCertain: boolean): string[] {
    const known = onlyCertain ? certainOf : writtenOf
    const found = known.get(helper)
    if (found) return found
    known.set(helper, [])
    const body = bodyOf(helper)
    const checks = body ? checksIn(body, onlyCertain) : []
    known.set(helper, checks)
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
    return `${source.fileName.slice(1)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`
  }

  function readTests(statements: readonly ts.Statement[], place: Place): void {
    let { off } = place
    const hooks = {
      certain: [...place.hooks.certain],
      strict: [...place.hooks.strict],
      written: [...place.hooks.written],
    }
    for (const statement of statements) {
      if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression))
        continue
      const { expression: called, arguments: values } = statement.expression
      const name = called.getText()
      if (/^test\.(?:before|after)/.test(name) && TURNS_OFF.test(values.at(-1)?.getText() ?? ''))
        off ||= `${name} turns it off`
      const hook = values.at(-1)
      if (/^test\.(?:before|after)(?:Each|All)$/.test(name) && isFunction(hook)) {
        hooks.certain.push(...checksIn(hook.body, true, false))
        hooks.strict.push(...checksIn(hook.body, true))
        hooks.written.push(...checksIn(hook.body, false))
      }
      const [first] = values
      if (/^test\.(?:skip|fixme|fail)$/.test(name) && !(first && ts.isStringLiteralLike(first)))
        off ||= `${name}() turns it off`
    }
    for (const statement of statements) {
      if (ts.isForOfStatement(statement)) {
        readTests(statementsIn(statement.statement), {
          ...place,
          cases: place.cases * lengthOf(statement.expression),
          off,
          hooks,
        })
      }
      if (ts.isIfStatement(statement))
        readTests(statementsIn(statement.thenStatement), {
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
        readTests(statementsIn(body.body), { ...place, groups, off: turnedOff, hooks })
        continue
      }
      const own = checksIn(body.body, true)
      const written = checksIn(body.body, false)
      add({
        id: groups.join(' > '),
        place: placeOf(statement),
        own,
        hook: hooks.certain,
        strict: [...hooks.strict, ...own],
        written: [...hooks.written, ...written],
        conditional: without(written, own),
        cases: place.cases,
        earlyEnds: 0,
        off: turnedOff,
      })
    }
  }

  function answersOf(given: ts.Expression, seen: ts.Node[] = []): string[] {
    const answer = withoutCast(given)
    if (ts.isAwaitExpression(answer)) return answersOf(answer.expression, seen)
    if (answer.getText() === 'undefined') return []
    const declared = declarationOf(ts.isCallExpression(answer) ? answer.expression : answer)
    if (!declared || seen.includes(declared)) return [oneLine(answer)]
    const path = [...seen, declared]
    if (!ts.isCallExpression(answer))
      return ts.isVariableDeclaration(declared) && declared.initializer
        ? answersOf(declared.initializer, path)
        : [oneLine(answer)]
    const body = bodyOf(declared)
    if (!body) return [oneLine(answer)]
    if (!ts.isBlock(body)) return answersOf(body, path)
    const answers: string[] = []
    const visit = (node: ts.Node): void => {
      if (ts.isFunctionLike(node)) return
      if (ts.isReturnStatement(node)) {
        const answered = node.expression ? answersOf(node.expression, path) : []
        const endsEarly = !answered.length && node !== body.statements.at(-1)
        answers.push(...(endsEarly ? ['undefined'] : answered))
      }
      ts.forEachChild(node, visit)
    }
    visit(body)
    return answers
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
          const found = node.expression ? answersOf(node.expression) : []
          const answers = found.filter((one) => one !== 'undefined')
          earlyEnds += found.length - answers.length
          written.push(...answers)
          if (reached) checks.push(...answers)
        }
        if (node.parent === run.body) reached = false
      }
      ts.forEachChild(node, visit)
    }
    visit(run.body)
    add({
      id: `scenario ${name.getText().replace(/^['"`]|['"`]$/g, '')}`,
      place: placeOf(item),
      own: checks,
      hook: [],
      strict: checks,
      written,
      conditional: without(written, checks),
      cases: 1,
      earlyEnds,
      off: '',
    })
  }

  for (const source of sources) {
    if (source.fileName.endsWith('.spec.ts'))
      readTests(source.statements, {
        groups: [],
        cases: 1,
        off: '',
        hooks: { certain: [], strict: [], written: [] },
      })
    if (!source.fileName.endsWith('.scenarios.ts')) continue
    const list = source.statements
      .filter((statement) => ts.isVariableStatement(statement))
      .flatMap((statement) => [...statement.declarationList.declarations])
      .find((one) => one.name.getText() === 'scenarios')?.initializer
    if (list && ts.isArrayLiteralExpression(list))
      list.elements.filter((item) => ts.isObjectLiteralExpression(item)).forEach(readScenario)
  }

  return {
    promises: [...promises.values()],
    helpers: [...helpers].map((helper) => ({
      name:
        ts.isFunctionDeclaration(helper) || ts.isVariableDeclaration(helper)
          ? (helper.name?.getText() ?? '')
          : '',
      checks: checksOfHelper(helper, true),
      written: checksOfHelper(helper, false),
    })),
    replacesExpect,
  }
}
