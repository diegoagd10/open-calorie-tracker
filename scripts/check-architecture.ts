import { rules } from './architecture-rules.ts'
import type { Rule, Violation, Owner, Problem, Classified } from './architecture.model.ts'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, extname, join, normalize, sep } from 'node:path'
import ts from 'typescript'

const appDir = 'app'
const e2eDir = 'e2e'
const explorationDir = 'exploration'
const rootLayout = 'app/layout.tsx'
const globalStyles = 'app/globals.css'
const sharedDir = '_shared'
const componentsDir = '_components'
const libDir = '_lib'
const componentExtensions = new Set(['.tsx', '.jsx'])
const sourceExtensions = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'])
const resolvableExtensions = ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx']
const appRootFile =
  /^(layout|not-found|global-error|global-not-found)\.(tsx?|jsx?)$|^globals\.css$|^favicon\.ico$|^(sitemap|robots|manifest)\.(ts|js|xml|txt|json|webmanifest)$/
const metadataFile =
  /^(opengraph-image|twitter-image|icon|apple-icon)\d*(\.alt\.txt|\.(tsx?|jsx?|png|jpe?g|gif|svg|ico))$/
const routingFile =
  /^(page|layout|template|loading|error|not-found|default|forbidden|unauthorized)\.tsx$|^route\.ts$/
const rootSourceFile =
  /^[^/]+\.config\.(ts|mts|js|mjs|cjs)$|^next-env\.d\.ts$|^(proxy|instrumentation|instrumentation-client)\.(ts|js)$/
const checkedFile = /\.tsx?$/
const testFile = /\.(test|spec)\.[cm]?[jt]sx?$/
const mcpRoute = 'app/(mcp)/mcp/route.ts'
const mcpTools = /^app\/.+\/_lib\/mcp\/[\w-]+-tools\.ts$/
const pathAlias = /^(@\/|~\/|#|app\/)/

const isGroup = (segment: string): boolean => /^\([^)]+\)$/.test(segment)
const isPrivate = (segment: string): boolean => segment.startsWith('_')
const isSource = (file: string): boolean => sourceExtensions.has(extname(file))
const toPosix = (path: string): string => path.split(sep).join('/')

function listFiles(): string[] {
  const output = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    encoding: 'utf8',
  })
  return output
    .split('\n')
    .filter(Boolean)
    .filter((file) => existsSync(file))
}

function childGroups(dirSegments: string[], files: string[]): Set<string> {
  const prefix = dirSegments.join('/') + '/'
  const groups = new Set<string>()
  for (const file of files) {
    if (!file.startsWith(prefix)) continue
    const rest = file.slice(prefix.length).split('/')
    if (rest.length > 1 && rest[0] && isGroup(rest[0])) groups.add(rest[0])
  }
  return groups
}

function classify(file: string, files: string[]): Classified {
  const segments = file.split('/')

  if (segments[0] !== appDir) {
    const misplaced =
      isSource(file) &&
      segments[0] !== 'scripts' &&
      segments[0] !== e2eDir &&
      segments[0] !== explorationDir &&
      !rootSourceFile.test(file)
    return {
      owner: null,
      problem: misplaced ? { rule: 'code-outside-app', detail: 'outside app/' } : null,
    }
  }

  if (segments.length === 2 && segments[1] !== undefined) {
    const allowed = appRootFile.test(segments[1]) || metadataFile.test(segments[1])
    return {
      owner: { kind: 'app-root' },
      problem: allowed ? null : { rule: 'app-root', detail: `"${segments[1]}" at app/` },
    }
  }

  const groups: string[] = []
  for (const [i, segment] of segments.entries()) {
    if (i === 0) continue
    const isLast = i === segments.length - 1

    if (segment === sharedDir && !isLast) {
      return {
        owner: groups.length === 0 ? { kind: 'app-shared' } : { kind: 'domain-shared', groups },
        problem: null,
      }
    }
    if (isLast || !isGroup(segment)) {
      return groups.length === 0
        ? { owner: null, problem: { rule: 'app-root', detail: `"${segment}" at app/` } }
        : {
            owner: { kind: 'domain-shared', groups },
            problem: {
              rule: 'domain-contents',
              detail: `"${segment}" in domain ${groups.join('/')}`,
            },
          }
    }

    groups.push(segment)
    if (childGroups(segments.slice(0, i + 1), files).size === 0) {
      return { owner: { kind: 'feature', groups }, problem: featureProblem(segments.slice(i + 1)) }
    }
  }
  return { owner: null, problem: null }
}

function featureProblem(insideFeature: string[]): Problem | null {
  const folders = insideFeature.slice(0, -1)
  const privateIndex = folders.findIndex(isPrivate)
  const routeFolders = privateIndex === -1 ? folders : folders.slice(0, privateIndex)
  const nestedGroup = routeFolders.find(isGroup)
  if (nestedGroup) return { rule: 'feature-nesting', detail: `route group ${nestedGroup}` }
  if (privateIndex !== -1) return null
  const name = insideFeature.at(-1)
  if (!name) return { rule: 'feature-contents', detail: 'missing file name' }
  return routingFile.test(name) || metadataFile.test(name)
    ? null
    : { rule: 'feature-contents', detail: `"${name}" outside a _private folder` }
}

function placementViolations(files: string[]): Violation[] {
  return files.flatMap((file) => {
    if (testFile.test(file) && file.split('/')[0] !== e2eDir) {
      return [{ file, rule: 'no-unit-tests' as const, detail: 'test file outside e2e/' }]
    }
    const { problem } = classify(file, files)
    return problem ? [{ file, ...problem }] : []
  })
}

function fileTypeViolations(files: string[]): Violation[] {
  const ignored = execFileSync('git', ['ls-files', '-z', '-ci', '--exclude-standard'], {
    encoding: 'utf8',
  })
    .split('\0')
    .filter(Boolean)
  return [
    ...ignored.map((file) => ({
      file,
      rule: 'ignored-files' as const,
      detail: 'committed, but .gitignore lists it',
    })),
    ...files
      .filter((file) => [appDir, e2eDir, explorationDir].includes(file.split('/')[0] ?? ''))
      .filter((file) => !checkedFile.test(file) && file !== globalStyles)
      .filter((file) => !file.startsWith(appDir + '/') || !metadataFile.test(basename(file)))
      .map((file) => ({
        file,
        rule: 'typescript-only' as const,
        detail: 'not a .ts or .tsx file',
      })),
  ]
}

function ownerDir(owner: Owner): string[] {
  if (owner.kind === 'feature') return [appDir, ...owner.groups]
  if (owner.kind === 'domain-shared') return [appDir, ...owner.groups, sharedDir]
  if (owner.kind === 'app-shared') return [appDir, sharedDir]
  return [appDir]
}

function codeFolderViolations(files: string[]): Violation[] {
  return files.flatMap((file): Violation[] => {
    if (!isSource(file)) return []
    const { owner, problem } = classify(file, files)
    if (!owner || problem || owner.kind === 'app-root') return []
    const inside = file.split('/').slice(ownerDir(owner).length)
    const routing = owner.kind === 'feature' && !inside.slice(0, -1).some(isPrivate)
    if (routing) return []
    const [folder] = inside
    if (inside.length < 2 || (folder !== componentsDir && folder !== libDir)) {
      const place = ownerDir(owner).join('/')
      return [
        { file, rule: 'code-folders', detail: `not in ${place}/_components/ or ${place}/_lib/` },
      ]
    }
    const isComponent = componentExtensions.has(extname(file))
    if (folder === componentsDir && !isComponent) {
      return [
        { file, rule: 'components-contents', detail: `"${extname(file)}" file in _components/` },
      ]
    }
    if (folder === libDir && isComponent) {
      return [{ file, rule: 'lib-contents', detail: `"${extname(file)}" file in _lib/` }]
    }
    return []
  })
}

function domainSizeViolations(files: string[]): Violation[] {
  const domains = new Set<string>()
  for (const file of files) {
    const segments = file.split('/')
    if (segments[0] !== appDir) continue
    for (const [i, segment] of segments.entries()) {
      if (i === 0) continue
      if (i === segments.length - 1 || !isGroup(segment)) break
      const dir = segments.slice(0, i + 1)
      if (childGroups(dir, files).size > 0) domains.add(dir.join('/'))
    }
  }
  return [...domains].flatMap((domain) => {
    const count = childGroups(domain.split('/'), files).size
    return count < 2
      ? [{ file: domain, rule: 'domain-size' as const, detail: `has ${count} feature` }]
      : []
  })
}

function resolveImport(fromFile: string, specifier: string): string {
  const base = normalize(join(dirname(fromFile), specifier))
  for (const suffix of resolvableExtensions) {
    if (existsSync(base + suffix) && extname(base + suffix) !== '') return toPosix(base + suffix)
  }
  return toPosix(base)
}

function describe(owner: Owner | null, file: string): string {
  if (!owner) return file
  if (owner.kind === 'feature') return `feature ${owner.groups.join('/')}`
  if (owner.kind === 'domain-shared') return `${owner.groups.join('/')}/_shared`
  if (owner.kind === 'app-shared') return 'app/_shared'
  return 'app root'
}

function isAncestorOrSelf(ancestor: string[], groups: string[]): boolean {
  return ancestor.length <= groups.length && ancestor.every((group, i) => groups[i] === group)
}

function importAllowed(from: Owner, to: Owner | null): boolean {
  if (!to) return false
  if (to.kind === 'app-shared') return true
  if (to.kind === 'app-root') return false
  if (from.kind === 'app-shared' || from.kind === 'app-root') return false
  if (to.kind === 'domain-shared') return isAncestorOrSelf(to.groups, from.groups)
  return from.kind === 'feature' && to.groups.join('/') === from.groups.join('/')
}

const importsOf = (file: string): string[] =>
  ts.preProcessFile(readFileSync(file, 'utf8'), true, true).importedFiles.map((i) => i.fileName)

function importViolations(files: string[]): Violation[] {
  const violations: Violation[] = []
  for (const file of files) {
    if (!file.startsWith(appDir + '/') || !isSource(file)) continue
    const from = classify(file, files).owner
    if (!from) continue
    for (const fileName of importsOf(file)) {
      if (pathAlias.test(fileName)) {
        violations.push({ file, rule: 'relative-imports', detail: `"${fileName}"` })
        continue
      }
      if (!fileName.startsWith('.')) continue
      const target = resolveImport(file, fileName)
      if (file === rootLayout && target === globalStyles) continue
      const to = target.startsWith(appDir + '/') ? classify(target, files).owner : null
      if (importAllowed(from, to)) continue
      if (file === mcpRoute || target.includes('/_lib/mcp/')) {
        if (file === mcpRoute && mcpTools.test(target)) continue
        violations.push({ file, rule: 'mcp-imports', detail: `"${fileName}"` })
        continue
      }
      violations.push({
        file,
        rule: from.kind === 'feature' ? 'feature-imports' : 'shared-imports',
        detail: `${describe(from, file)} imports ${describe(to, target)} ("${fileName}")`,
      })
    }
  }
  return violations
}

function mcpViolations(files: string[]): Violation[] {
  const route = ts.createSourceFile(
    mcpRoute,
    existsSync(mcpRoute) ? readFileSync(mcpRoute, 'utf8') : '',
    ts.ScriptTarget.Latest,
    true,
  )
  const modules = route.statements
    .filter(ts.isVariableStatement)
    .flatMap(({ declarationList }) => [...declarationList.declarations])
    .find(({ name }) => name.getText() === 'MODULES')?.initializer
  const listed = new Set(
    modules && ts.isArrayLiteralExpression(modules)
      ? modules.elements.map((element) => element.getText())
      : [],
  )
  const registered = new Set(
    route.statements.filter(ts.isImportDeclaration).flatMap(({ importClause, moduleSpecifier }) => {
      const names = importClause?.namedBindings
      return names &&
        ts.isNamedImports(names) &&
        ts.isStringLiteral(moduleSpecifier) &&
        names.elements.some(({ name }) => listed.has(name.text))
        ? [resolveImport(mcpRoute, moduleSpecifier.text)]
        : []
    }),
  )
  return files.flatMap((file): Violation[] => {
    if (!file.startsWith(appDir + '/') || !isSource(file)) return []
    const violations: Violation[] = []
    const text = readFileSync(file, 'utf8')
    const isTools = mcpTools.test(file)
    if (file.includes('/_lib/mcp/') && !isTools)
      violations.push({ file, rule: 'mcp-tools-place', detail: 'not a <name>-tools.ts file' })
    if (!isTools && /\bregisterTool\b/.test(text))
      violations.push({ file, rule: 'mcp-tools-place', detail: 'registers a tool' })
    if (file !== mcpRoute && /\bnew McpServer\b/.test(text))
      violations.push({ file, rule: 'mcp-tools-place', detail: 'creates an McpServer' })
    if (isTools && !registered.has(file))
      violations.push({ file, rule: 'mcp-registration', detail: `missing from ${mcpRoute}` })
    return violations
  })
}

function e2eViolations(files: string[]): Violation[] {
  const violations: Violation[] = []
  for (const file of files) {
    if (!file.startsWith(e2eDir + '/') || !isSource(file)) continue
    for (const fileName of importsOf(file)) {
      const reachesOut =
        (fileName === 'zod' && !file.endsWith('.model.ts')) ||
        pathAlias.test(fileName) ||
        (fileName.startsWith('.') && !resolveImport(file, fileName).startsWith(e2eDir + '/'))
      if (reachesOut) violations.push({ file, rule: 'e2e-black-box', detail: `"${fileName}"` })
    }
  }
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

const files = listFiles()
const violations = [
  ...placementViolations(files),
  ...fileTypeViolations(files),
  ...codeFolderViolations(files),
  ...domainSizeViolations(files),
  ...importViolations(files),
  ...mcpViolations(files),
  ...e2eViolations(files),
]

if (violations.length > 0) {
  console.error(`Architecture check failed with ${violations.length} violation(s):`)
  for (const v of violations) console.error(`  - [${v.rule}] ${v.file}: ${v.detail}`)
  printRules(new Set(violations.map((v) => v.rule)))
  process.exit(1)
}

console.log(
  `Architecture check passed: ${files.length} files follow its ${Object.keys(rules).length} rules.`,
)
