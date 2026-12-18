#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import ts from 'typescript'

export const REPO_ROOT = join(import.meta.dirname, '..')
const WEB_CONFIG = 'apps/web/tsconfig.json'
export const SOURCE_DIR = 'apps/web/src'
const SOURCE_FILE = /\.(?:ts|tsx|mts)$/
const REQUEST_JSON = { file: 'apps/web/src/lib/request-json.ts', name: 'requestJson' }
const MODULE_CONTEXT = '<module>'

export type Capability = 'http' | 'read' | 'action' | 'mutate'
type RootRole = 'query' | 'mutation' | 'effect' | 'handler' | 'render'
type Role = RootRole | 'deferred' | 'inline'
export type Rule = 'unmanaged-http' | 'unmanaged-read' | 'automatic-write' | 'privileged-import'

const POLICY: Record<Capability, Record<RootRole, Rule | undefined>> = {
  http: {
    query: 'unmanaged-http',
    mutation: 'unmanaged-http',
    effect: 'unmanaged-http',
    handler: 'unmanaged-http',
    render: 'unmanaged-http',
  },
  read: {
    query: undefined,
    mutation: 'unmanaged-read',
    effect: 'unmanaged-read',
    handler: 'unmanaged-read',
    render: 'unmanaged-read',
  },
  action: {
    query: 'automatic-write',
    mutation: undefined,
    effect: 'automatic-write',
    handler: undefined,
    render: 'automatic-write',
  },
  mutate: {
    query: 'automatic-write',
    mutation: undefined,
    effect: 'automatic-write',
    handler: undefined,
    render: 'automatic-write',
  },
}

const ADVICE: Record<Rule, string> = {
  'unmanaged-http':
    'Browser code must not send its own HTTP requests. Read with useQuery and requestJson from @/lib/request-json, and write through a Server Action called from a user event or useMutation.',
  'unmanaged-read':
    'requestJson belongs in a TanStack Query queryFn. Move this read into useQuery({ queryKey, queryFn }) so the cache owns loading, errors and refetching.',
  'automatic-write':
    'Writes run only after a user acts. Call the Server Action or mutate from an event handler, or from useMutation triggered by one, never from a query, an effect or render.',
  'privileged-import':
    'Server secrets and session cookies must stay on the server. Read through a Route Handler with useQuery and requestJson, or write through a Server Action.',
}

const CAPABILITY_LABELS: Record<Capability, string> = {
  http: 'Raw HTTP request',
  read: 'requestJson read',
  action: 'Server Action call',
  mutate: 'Mutation call',
}

const ROLE_LABELS: Record<RootRole, string> = {
  query: 'query function',
  mutation: 'mutation function',
  effect: 'effect',
  handler: 'event handler',
  render: 'render',
}

const ROOT_ROLES: ReadonlySet<Role> = new Set(['query', 'mutation', 'effect', 'handler', 'render'])
const isRootRole = (role: Role): role is RootRole => ROOT_ROLES.has(role)

const PROPERTY_ROLES: ReadonlyMap<string, Role> = new Map([
  ['queryFn', 'query'],
  ['mutationFn', 'mutation'],
])
const FIRST_ARGUMENT_ROLES: ReadonlyMap<string, Role> = new Map([
  ['useEffect', 'effect'],
  ['useLayoutEffect', 'effect'],
  ['useInsertionEffect', 'effect'],
  ['useCallback', 'deferred'],
])
const HANDLER_PROPERTY = /^on[A-Z]/
const HANDLER_ATTRIBUTE = /^(?:on[A-Z].*|action|formAction)$/
const RENDER_NAME = /^(?:[A-Z]|use[A-Z])/

type Position =
  | { kind: 'property'; name: string }
  | { kind: 'attribute'; name: string }
  | { kind: 'argument'; name: string; index: number }

const roleOfPosition = (position: Position): Role => {
  switch (position.kind) {
    case 'property':
      return (
        PROPERTY_ROLES.get(position.name) ??
        (HANDLER_PROPERTY.test(position.name) ? 'handler' : 'deferred')
      )
    case 'attribute':
      return HANDLER_ATTRIBUTE.test(position.name) ? 'handler' : 'deferred'
    case 'argument':
      return (
        (position.index === 0 ? FIRST_ARGUMENT_ROLES.get(position.name) : undefined) ?? 'inline'
      )
  }
}

const PRIVILEGED_MODULES: ReadonlySet<string> = new Set(['next/headers', 'server-only'])
const PUBLIC_ENV = /^(?:NEXT_PUBLIC_.*|NODE_ENV)$/

const isPlatformFile = (program: ts.Program, file: ts.SourceFile) =>
  program.isSourceFileDefaultLibrary(file) ||
  /\/node_modules\/(?:@types\/node|undici-types)\//.test(file.fileName)

const LIBRARY_CAPABILITIES: {
  capability: Capability
  names: ReadonlySet<string>
  owns: (program: ts.Program, file: ts.SourceFile) => boolean
}[] = [
  {
    capability: 'http',
    names: new Set(['fetch', 'sendBeacon', 'XMLHttpRequest', 'EventSource']),
    owns: isPlatformFile,
  },
  {
    capability: 'mutate',
    names: new Set(['mutate', 'mutateAsync', 'UseMutateFunction', 'MutateFunction']),
    owns: (_, file) => file.fileName.includes('/node_modules/@tanstack/'),
  },
]

export type Finding = {
  rule: Rule
  file: string
  line: number
  column: number
  context: string
  origin: string
  message: string
}

export type Analysis = { browserModules: number; findings: Finding[] }

export class SetupError extends Error {
  override name = 'SetupError'
}

type FunctionUnit = ts.FunctionLikeDeclaration
type Unit = FunctionUnit | ts.SourceFile
type Target =
  | { kind: 'capability'; capability: Capability; via: string; origin: string | undefined }
  | { kind: 'function'; unit: FunctionUnit }
type Fact = { entry: ts.Node; target: Target }
type Witness = { capability: Capability; origin: string; via: string; chain: readonly string[] }
type Root = { role: RootRole; file: ts.SourceFile; context: string; facts: Fact[] }

const isFunctionUnit = (node: ts.Node): node is FunctionUnit =>
  ts.isFunctionDeclaration(node) ||
  ts.isFunctionExpression(node) ||
  ts.isArrowFunction(node) ||
  ts.isMethodDeclaration(node) ||
  ts.isGetAccessorDeclaration(node) ||
  ts.isSetAccessorDeclaration(node) ||
  ts.isConstructorDeclaration(node)

const directivesOf = (statements: readonly ts.Statement[]) => {
  const directives = new Set<string>()
  for (const statement of statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) break
    directives.add(statement.expression.text)
  }
  return directives
}

const nameText = (name: ts.Node | undefined) =>
  name !== undefined &&
  (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isPrivateIdentifier(name))
    ? name.text
    : undefined

const calleeName = (callee: ts.Expression) =>
  ts.isIdentifier(callee)
    ? callee.text
    : ts.isPropertyAccessExpression(callee)
      ? callee.name.text
      : ''

const isWrapper = (
  node: ts.Node,
): node is
  | ts.ParenthesizedExpression
  | ts.AsExpression
  | ts.SatisfiesExpression
  | ts.NonNullExpression =>
  ts.isParenthesizedExpression(node) ||
  ts.isAsExpression(node) ||
  ts.isSatisfiesExpression(node) ||
  ts.isNonNullExpression(node)

const unwrap = (node: ts.Node): ts.Node => (isWrapper(node) ? unwrap(node.expression) : node)

const positionOf = (node: ts.Node): Position | undefined => {
  let child = node
  let parent = node.parent
  while (isWrapper(parent)) {
    child = parent
    parent = parent.parent
  }
  if (ts.isMethodDeclaration(node) && ts.isObjectLiteralExpression(parent))
    return { kind: 'property', name: nameText(node.name) ?? '' }
  if (ts.isPropertyAssignment(parent) && parent.initializer === child)
    return { kind: 'property', name: nameText(parent.name) ?? '' }
  if (ts.isShorthandPropertyAssignment(parent)) return { kind: 'property', name: parent.name.text }
  if (ts.isJsxExpression(parent) && ts.isJsxAttribute(parent.parent))
    return { kind: 'attribute', name: parent.parent.name.getText() }
  if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) {
    const index = parent.arguments?.findIndex((argument) => argument === child) ?? -1
    if (index >= 0) return { kind: 'argument', name: calleeName(parent.expression), index }
  }
  return undefined
}

const declaredName = (fn: FunctionUnit) =>
  nameText(ts.getNameOfDeclaration(fn)) ??
  (ts.isFunctionDeclaration(fn) &&
  fn.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword)
    ? 'default'
    : undefined)

const roleOf = (fn: FunctionUnit): Role => {
  const position = positionOf(fn)
  if (position !== undefined) return roleOfPosition(position)
  const name = declaredName(fn)
  return name !== undefined && (name === 'default' || RENDER_NAME.test(name))
    ? 'render'
    : 'deferred'
}

const unitName = (fn: FunctionUnit) => declaredName(fn) ?? positionOf(fn)?.name ?? '<anonymous>'

const contextOf = (node: ts.Node) => {
  const names: string[] = []
  for (let current = node; !ts.isSourceFile(current); current = current.parent) {
    if (isFunctionUnit(current) && roleOf(current) !== 'inline') names.unshift(unitName(current))
  }
  return names.length === 0 ? MODULE_CONTEXT : names.join(' > ')
}

const declarationName = (declaration: ts.Node) => {
  for (let current = declaration; !ts.isSourceFile(current); current = current.parent) {
    const name = nameText(ts.getNameOfDeclaration(current as ts.Declaration))
    if (name !== undefined) return name
  }
  return ''
}

const functionOf = (declaration: ts.Node): FunctionUnit | undefined => {
  if (isFunctionUnit(declaration)) return declaration.body === undefined ? undefined : declaration
  if (ts.isVariableDeclaration(declaration) && declaration.initializer !== undefined) {
    const initializer = unwrap(declaration.initializer)
    return isFunctionUnit(initializer) ? initializer : undefined
  }
  return undefined
}

type ModuleImport = { node: ts.Node; specifier: string }

const isValueImport = (clause: ts.ImportClause | undefined) =>
  clause === undefined ||
  (!clause.isTypeOnly &&
    (clause.name !== undefined ||
      clause.namedBindings === undefined ||
      ts.isNamespaceImport(clause.namedBindings) ||
      clause.namedBindings.elements.some((element) => !element.isTypeOnly)))

const isValueExport = (statement: ts.ExportDeclaration) =>
  !statement.isTypeOnly &&
  (statement.exportClause === undefined ||
    ts.isNamespaceExport(statement.exportClause) ||
    statement.exportClause.elements.some((element) => !element.isTypeOnly))

const valueImportsOf = (file: ts.SourceFile): ModuleImport[] =>
  file.statements.flatMap((statement) => {
    const specifier =
      (ts.isImportDeclaration(statement) && isValueImport(statement.importClause)) ||
      (ts.isExportDeclaration(statement) && isValueExport(statement))
        ? statement.moduleSpecifier
        : undefined
    return specifier !== undefined && ts.isStringLiteral(specifier)
      ? [{ node: statement, specifier: specifier.text }]
      : []
  })

const isProcessEnv = (node: ts.Expression) =>
  ts.isPropertyAccessExpression(node) &&
  node.name.text === 'env' &&
  ts.isIdentifier(node.expression) &&
  node.expression.text === 'process'

const readsPrivateEnv = (file: ts.SourceFile) => {
  let found = false
  const visit = (node: ts.Node): void => {
    if (found) return
    const key =
      ts.isPropertyAccessExpression(node) && isProcessEnv(node.expression)
        ? node.name.text
        : ts.isElementAccessExpression(node) &&
            isProcessEnv(node.expression) &&
            ts.isStringLiteralLike(node.argumentExpression)
          ? node.argumentExpression.text
          : undefined
    if (key !== undefined && !PUBLIC_ENV.test(key)) found = true
    else ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}

const isPrivileged = (file: ts.SourceFile) =>
  valueImportsOf(file).some(({ specifier }) => PRIVILEGED_MODULES.has(specifier)) ||
  readsPrivateEnv(file)

const sharedSourceFiles = new Map<string, ts.SourceFile>()
const parsedConfigs = new Map<string, ts.CompilerOptions>()

const compilerOptions = (root: string) => {
  const cached = parsedConfigs.get(root)
  if (cached !== undefined) return cached
  const configPath = join(root, WEB_CONFIG)
  const parsed = ts.getParsedCommandLineOfConfigFile(
    configPath,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        throw new SetupError(
          `cannot parse ${WEB_CONFIG}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`,
        )
      },
    },
  )
  if (parsed === undefined || parsed.errors.length > 0)
    throw new SetupError(
      `cannot parse ${WEB_CONFIG}: ${(parsed?.errors ?? [])
        .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
        .join('; ')}`,
    )
  const options = { ...parsed.options, incremental: false, noEmit: true }
  parsedConfigs.set(root, options)
  return options
}

const createOverlayHost = (
  root: string,
  options: ts.CompilerOptions,
  sources: ReadonlyMap<string, string>,
): ts.CompilerHost => {
  const sourceDir = join(root, SOURCE_DIR)
  const files = new Map([...sources].map(([path, text]) => [join(root, path), text]))
  const inSources = (path: string) => path === sourceDir || path.startsWith(sourceDir + sep)
  const host = ts.createCompilerHost(options, true)
  return {
    ...host,
    fileExists: (path) => (inSources(path) ? files.has(path) : host.fileExists(path)),
    readFile: (path) => (inSources(path) ? files.get(path) : host.readFile(path)),
    directoryExists: (path) =>
      inSources(path)
        ? [...files.keys()].some((file) => file.startsWith(path + sep))
        : (host.directoryExists?.(path) ?? true),
    realpath: (path) => (inSources(path) ? path : (host.realpath?.(path) ?? path)),
    getSourceFile: (path, languageVersion) => {
      if (inSources(path)) {
        const text = files.get(path)
        return text === undefined
          ? undefined
          : ts.createSourceFile(path, text, languageVersion, true)
      }
      const cached = sharedSourceFiles.get(path)
      if (cached !== undefined) return cached
      const text = host.readFile(path)
      if (text === undefined) return undefined
      const file = ts.createSourceFile(path, text, languageVersion, true)
      sharedSourceFiles.set(path, file)
      return file
    },
  }
}

export const analyze = (sources: ReadonlyMap<string, string>, root = REPO_ROOT): Analysis => {
  const options = compilerOptions(root)
  const host = createOverlayHost(root, options, sources)
  const program = ts.createProgram({
    rootNames: [...sources.keys()].map((path) => join(root, path)),
    options,
    host,
  })
  const checker = program.getTypeChecker()
  const repoPath = (file: ts.SourceFile) => relative(root, file.fileName).split(sep).join('/')
  const sourceFiles = [...sources.keys()].flatMap((path) => {
    const file = program.getSourceFile(join(root, path))
    return file === undefined ? [] : [file]
  })
  const findings: Finding[] = []
  const report = (rule: Rule, node: ts.Node, context: string, origin: string, detail: string) => {
    const file = node.getSourceFile()
    const { line, character } = file.getLineAndCharacterOfPosition(node.getStart())
    findings.push({
      rule,
      file: repoPath(file),
      line: line + 1,
      column: character + 1,
      context,
      origin,
      message: `${detail} ${ADVICE[rule]}`,
    })
  }

  const resolveImport = (from: ts.SourceFile, specifier: string) => {
    const resolved = ts.resolveModuleName(specifier, from.fileName, options, host).resolvedModule
    return resolved === undefined ? undefined : program.getSourceFile(resolved.resolvedFileName)
  }

  const browser = new Set<ts.SourceFile>()
  const queue = sourceFiles.filter((file) => directivesOf(file.statements).has('use client'))
  for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
    if (browser.has(file)) continue
    browser.add(file)
    for (const { node, specifier } of valueImportsOf(file)) {
      const target = resolveImport(file, specifier)
      const privileged = PRIVILEGED_MODULES.has(specifier)
        ? specifier
        : target !== undefined && sources.has(repoPath(target)) && isPrivileged(target)
          ? repoPath(target)
          : undefined
      if (privileged !== undefined) {
        report(
          'privileged-import',
          node,
          MODULE_CONTEXT,
          privileged,
          `Browser module ${repoPath(file)} imports ${privileged}, which reads private environment variables or session state.`,
        )
        continue
      }
      if (
        target === undefined ||
        !sources.has(repoPath(target)) ||
        directivesOf(target.statements).has('use server')
      )
        continue
      queue.push(target)
    }
  }

  const siteOf = (unit: Unit) => `${repoPath(unit.getSourceFile())}#${contextOf(unit)}`

  const isServerAction = (declaration: ts.Node) => {
    const fn = functionOf(declaration)
    return (
      directivesOf(declaration.getSourceFile().statements).has('use server') ||
      (fn?.body !== undefined &&
        ts.isBlock(fn.body) &&
        directivesOf(fn.body.statements).has('use server'))
    )
  }

  const targetOf = (declaration: ts.Node): Target | undefined => {
    const file = declaration.getSourceFile()
    const name = declarationName(declaration)
    if (repoPath(file) === REQUEST_JSON.file && name === REQUEST_JSON.name)
      return { kind: 'capability', capability: 'read', via: name, origin: undefined }
    if (sources.has(repoPath(file)) && isServerAction(declaration))
      return {
        kind: 'capability',
        capability: 'action',
        via: name,
        origin: `${repoPath(file)}#${name}`,
      }
    const library = LIBRARY_CAPABILITIES.find(
      ({ names, owns }) => names.has(name) && owns(program, file),
    )
    if (library !== undefined)
      return { kind: 'capability', capability: library.capability, via: name, origin: undefined }
    const unit = functionOf(declaration)
    return unit !== undefined && browser.has(file) ? { kind: 'function', unit } : undefined
  }

  const callTargets = (call: ts.CallExpression | ts.NewExpression): Target[] => {
    const declaration = checker.getResolvedSignature(call)?.declaration
    if (declaration !== undefined && !ts.isJSDocSignature(declaration)) {
      const target = targetOf(declaration)
      return target === undefined ? [] : [target]
    }
    const symbol = checker.getSymbolAtLocation(call.expression)
    if (symbol === undefined) return []
    const resolved = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol
    return (resolved.declarations ?? []).flatMap((item) => targetOf(item) ?? [])
  }

  const referenceTargets = (node: ts.Node): Target[] => {
    const expression = unwrap(node)
    if (!ts.isIdentifier(expression) && !ts.isPropertyAccessExpression(expression)) return []
    return checker
      .getTypeAtLocation(expression)
      .getCallSignatures()
      .flatMap(({ declaration }) =>
        declaration === undefined || ts.isJSDocSignature(declaration)
          ? []
          : (targetOf(declaration) ?? []),
      )
  }

  const factsCache = new Map<Unit, Fact[]>()
  const factsOf = (unit: Unit) => {
    const cached = factsCache.get(unit)
    if (cached !== undefined) return cached
    const facts: Fact[] = []
    const visit = (node: ts.Node): void => {
      if (node !== unit && isFunctionUnit(node) && roleOf(node) !== 'inline') return
      if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
        for (const target of callTargets(node)) facts.push({ entry: node, target })
        for (const argument of node.arguments ?? []) {
          const position = positionOf(argument)
          if (isFunctionUnit(unwrap(argument))) continue
          if (position === undefined || roleOfPosition(position) !== 'inline') continue
          for (const target of referenceTargets(argument)) facts.push({ entry: argument, target })
        }
      }
      ts.forEachChild(node, visit)
    }
    if (ts.isSourceFile(unit)) unit.statements.forEach(visit)
    else ts.forEachChild(unit, visit)
    factsCache.set(unit, facts)
    return facts
  }

  const effectFactsOf = (unit: FunctionUnit) => {
    const facts: Fact[] = []
    const visit = (node: ts.Node): void => {
      if (isFunctionUnit(node)) {
        const role = roleOf(node)
        if (role === 'effect') facts.push(...factsOf(node))
        if (role !== 'inline') return
      }
      ts.forEachChild(node, visit)
    }
    ts.forEachChild(unit, visit)
    return facts
  }

  const summaryFactsOf = (unit: FunctionUnit) =>
    roleOf(unit) === 'render' ? [...factsOf(unit), ...effectFactsOf(unit)] : factsOf(unit)

  const roots: Root[] = []
  for (const file of browser) {
    roots.push({ role: 'render', file, context: MODULE_CONTEXT, facts: factsOf(file) })
    const visit = (node: ts.Node): void => {
      if (isFunctionUnit(node)) {
        const role = roleOf(node)
        if (isRootRole(role))
          roots.push({ role, file, context: contextOf(node), facts: factsOf(node) })
      } else if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)) {
        const position = positionOf(node)
        const role = position === undefined ? undefined : roleOfPosition(position)
        if (position !== undefined && role !== undefined && isRootRole(role)) {
          const context = [contextOf(node.parent), position.name]
            .filter((name) => name !== MODULE_CONTEXT)
            .join(' > ')
          roots.push({
            role,
            file,
            context,
            facts: referenceTargets(node).map((target) => ({ entry: node, target })),
          })
          return
        }
      }
      ts.forEachChild(node, visit)
    }
    ts.forEachChild(file, visit)
  }

  const summaries = new Map<FunctionUnit, Map<string, Witness>>()
  const pending = roots.flatMap(({ facts }) => facts)
  for (let fact = pending.pop(); fact !== undefined; fact = pending.pop()) {
    if (fact.target.kind !== 'function' || summaries.has(fact.target.unit)) continue
    summaries.set(fact.target.unit, new Map())
    pending.push(...summaryFactsOf(fact.target.unit))
  }

  const witnessesOf = (fact: Fact, site: string): Witness[] => {
    const { target } = fact
    if (target.kind === 'capability')
      return [
        {
          capability: target.capability,
          origin: target.origin ?? site,
          via: target.via,
          chain: [site],
        },
      ]
    return [...(summaries.get(target.unit)?.values() ?? [])].map((witness) => ({
      ...witness,
      chain: [site, ...witness.chain],
    }))
  }

  for (let changed = true; changed;) {
    changed = false
    for (const [unit, summary] of summaries) {
      const site = siteOf(unit)
      for (const fact of summaryFactsOf(unit)) {
        for (const witness of witnessesOf(fact, site)) {
          const key = `${witness.capability}|${witness.origin}`
          if (summary.has(key)) continue
          summary.set(key, witness)
          changed = true
        }
      }
    }
  }

  for (const root of roots) {
    const site = `${repoPath(root.file)}#${root.context}`
    const reported = new Set<string>()
    for (const fact of root.facts) {
      for (const witness of witnessesOf(fact, site)) {
        const rule = POLICY[witness.capability][root.role]
        const key = `${fact.entry.pos}|${rule}|${witness.origin}`
        if (rule === undefined || reported.has(key)) continue
        reported.add(key)
        report(
          rule,
          fact.entry,
          root.context,
          witness.origin,
          `${CAPABILITY_LABELS[witness.capability]} in ${ROLE_LABELS[root.role]} ${root.context}: ${[...witness.chain, witness.via].join(' -> ')}.`,
        )
      }
    }
  }

  return { browserModules: browser.size, findings: findings.toSorted(byPosition) }
}

const byPosition = (a: Finding, b: Finding) =>
  a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column

export const fingerprint = (finding: Finding) =>
  [finding.rule, finding.file, finding.context, finding.origin].join('|')

export const newFindings = (base: readonly Finding[], head: readonly Finding[]) => {
  const allowance = new Map<string, number>()
  for (const finding of base)
    allowance.set(fingerprint(finding), (allowance.get(fingerprint(finding)) ?? 0) + 1)
  const groups = Map.groupBy(head, fingerprint)
  return [...groups]
    .flatMap(([key, group]) => group.toSorted(byPosition).slice(allowance.get(key) ?? 0))
    .toSorted(byPosition)
}

const git = (args: string[], root: string, input?: string) => {
  try {
    return execFileSync('git', args, {
      cwd: root,
      input,
      maxBuffer: 1 << 28,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
  } catch (error) {
    const stderr =
      error instanceof Error && 'stderr' in error && Buffer.isBuffer(error.stderr)
        ? error.stderr.toString().trim()
        : String(error)
    throw new SetupError(`git ${args.join(' ')} failed: ${stderr}`, { cause: error })
  }
}

const isSourcePath = (path: string) => SOURCE_FILE.test(path)

export const readWorkingSources = (root = REPO_ROOT) =>
  new Map(
    git(['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', SOURCE_DIR], root)
      .toString()
      .split('\0')
      .filter((path) => isSourcePath(path) && existsSync(join(root, path)))
      .map((path) => [path, readFileSync(join(root, path), 'utf8')]),
  )

export const readSourcesAt = (revision: string, root = REPO_ROOT) => {
  const paths = git(['ls-tree', '-r', '-z', '--name-only', revision, '--', SOURCE_DIR], root)
    .toString()
    .split('\0')
    .filter(isSourcePath)
  const output = git(
    ['cat-file', '--batch'],
    root,
    paths.map((path) => `${revision}:${path}\n`).join(''),
  )
  const sources = new Map<string, string>()
  let offset = 0
  for (const path of paths) {
    const headerEnd = output.indexOf(10, offset)
    const [, type, size] = output.toString('utf8', offset, headerEnd).split(' ')
    if (type !== 'blob' || size === undefined)
      throw new SetupError(`git cat-file could not read ${revision}:${path}`)
    const start = headerEnd + 1
    const end = start + Number(size)
    sources.set(path, output.toString('utf8', start, end))
    offset = end + 1
  }
  return sources
}

export const resolveBase = (env: NodeJS.ProcessEnv, root = REPO_ROOT) => {
  const requested = env['WEB_REQUESTS_BASE']
  const base =
    requested === undefined || requested === ''
      ? git(['merge-base', 'HEAD', 'origin/main'], root).toString().trim()
      : requested
  return git(['rev-parse', '--verify', `${base}^{commit}`], root)
    .toString()
    .trim()
}

const requireBrowserModules = (analysis: Analysis, label: string) => {
  if (analysis.browserModules === 0)
    throw new SetupError(`found no browser modules ('use client') in ${SOURCE_DIR} at ${label}`)
  return analysis
}

const printFinding = (finding: Finding) =>
  `${finding.file}:${finding.line}:${finding.column} ${finding.rule} ${finding.message}`

const main = () => {
  const all = process.argv.includes('--all')
  try {
    if (all) {
      const head = requireBrowserModules(analyze(readWorkingSources()), 'the working tree')
      for (const finding of head.findings) console.log(printFinding(finding))
      console.log(
        `check-web-requests: ${head.findings.length} findings in ${head.browserModules} browser modules (no baseline).`,
      )
      return
    }
    const base = resolveBase(process.env)
    const baseAnalysis = requireBrowserModules(analyze(readSourcesAt(base)), base)
    const head = requireBrowserModules(analyze(readWorkingSources()), 'the working tree')
    const added = newFindings(baseAnalysis.findings, head.findings)
    const counts = `${head.browserModules} browser modules, ${baseAnalysis.findings.length} base findings, ${head.findings.length} head findings, base ${base.slice(0, 12)}`
    if (added.length === 0) {
      console.log(`check-web-requests: ok (${counts}).`)
      return
    }
    for (const finding of added) console.error(printFinding(finding))
    console.error(`check-web-requests: ${added.length} new unmanaged web requests (${counts}).`)
    process.exitCode = 1
  } catch (error) {
    if (!(error instanceof SetupError)) throw error
    console.error(`check-web-requests: setup error: ${error.message}`)
    process.exitCode = 1
  }
}

if (import.meta.main) main()
