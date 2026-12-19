import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, extname, join, normalize, sep } from 'node:path'
import ts from 'typescript'

type Violation = { file: string; rule: string; detail: string }

type Owner =
  | { kind: 'feature'; groups: string[] }
  | { kind: 'domain-shared'; groups: string[] }
  | { kind: 'app-shared' }
  | { kind: 'app-root' }

const appDir = 'app'
const sharedDir = '_shared'
const sourceExtensions = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'])
const resolvableExtensions = ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx']
const appRootFile =
  /^(layout|not-found|global-error|global-not-found)\.(tsx?|jsx?)$|^globals\.css$|^favicon\.ico$|^(sitemap|robots|manifest)\.(ts|js|xml|txt|json|webmanifest)$/
const metadataFile =
  /^(opengraph-image|twitter-image|icon|apple-icon)\d*(\.alt\.txt|\.(tsx?|jsx?|png|jpe?g|gif|svg|ico))$/
const routingFile =
  /^(page|route|layout|template|loading|error|not-found|default|forbidden|unauthorized)(\.test)?\.(tsx?|jsx?)$/
const rootSourceFile =
  /^[^/]+\.config\.(ts|mts|js|mjs|cjs)$|^next-env\.d\.ts$|^(proxy|instrumentation|instrumentation-client)\.(ts|js)$/

const isGroup = (segment: string) => /^\([^)]+\)$/.test(segment)
const isPrivate = (segment: string) => segment.startsWith('_')
const toPosix = (path: string) => path.split(sep).join('/')

function listFiles(): string[] {
  const output = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    encoding: 'utf8',
  })
  return output
    .split('\n')
    .filter(Boolean)
    .filter((file) => existsSync(file))
}

function hasGroupChildren(dirSegments: string[], files: string[]): boolean {
  const prefix = dirSegments.join('/') + '/'
  return files.some((file) => {
    if (!file.startsWith(prefix)) return false
    const rest = file.slice(prefix.length).split('/')
    return rest.length > 1 && isGroup(rest[0])
  })
}

type Classified = { owner: Owner | null; problem: string | null }

function classify(file: string, files: string[]): Classified {
  const segments = file.split('/')

  if (segments[0] !== appDir) {
    const misplaced =
      sourceExtensions.has(extname(file)) && segments[0] !== 'scripts' && !rootSourceFile.test(file)
    return {
      owner: null,
      problem: misplaced
        ? 'application code belongs under app/, in a feature or in a _shared folder'
        : null,
    }
  }

  if (segments.length === 2) {
    return {
      owner: { kind: 'app-root' },
      problem:
        appRootFile.test(segments[1]) || metadataFile.test(segments[1])
          ? null
          : 'app/ may only hold Next.js root files (layout, not-found, global-error, globals.css, favicon.ico, metadata files), (feature) groups and _shared',
    }
  }

  const groups: string[] = []
  for (let i = 1; i < segments.length; i++) {
    const segment = segments[i]
    const container = groups.length === 0 ? 'app/' : `domain ${groups.join('/')}`
    const isLast = i === segments.length - 1

    if (segment === sharedDir && !isLast) {
      return {
        owner: groups.length === 0 ? { kind: 'app-shared' } : { kind: 'domain-shared', groups },
        problem: null,
      }
    }
    if (isLast || !isGroup(segment)) {
      return {
        owner: groups.length === 0 ? null : { kind: 'domain-shared', groups },
        problem: `${container} may only contain (feature) route groups and _shared, found "${segment}"`,
      }
    }

    groups.push(segment)
    if (!hasGroupChildren(segments.slice(0, i + 1), files)) {
      return { owner: { kind: 'feature', groups }, problem: featureProblem(segments.slice(i + 1)) }
    }
  }
  return { owner: null, problem: null }
}

function featureProblem(insideFeature: string[]): string | null {
  const folders = insideFeature.slice(0, -1)
  const privateIndex = folders.findIndex(isPrivate)
  const routeFolders = privateIndex === -1 ? folders : folders.slice(0, privateIndex)
  const nestedGroup = routeFolders.find(isGroup)
  if (nestedGroup) return `a feature may not contain the route group ${nestedGroup}`
  if (privateIndex !== -1) return null
  const name = insideFeature[insideFeature.length - 1]
  return routingFile.test(name) || metadataFile.test(name)
    ? null
    : `"${name}" must live in a _private folder; outside one a feature holds only Next.js routing files and their tests`
}

function placementViolations(files: string[]): Violation[] {
  return files.flatMap((file) => {
    const { problem } = classify(file, files)
    return problem ? [{ file, rule: 'placement', detail: problem }] : []
  })
}

function resolveImport(fromFile: string, specifier: string): string | null {
  if (!specifier.startsWith('.')) return null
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

function importViolations(files: string[]): Violation[] {
  const violations: Violation[] = []
  for (const file of files) {
    if (!file.startsWith(appDir + '/') || !sourceExtensions.has(extname(file))) continue
    const from = classify(file, files).owner
    if (!from) continue
    const imports = ts.preProcessFile(readFileSync(file, 'utf8'), true, true).importedFiles
    for (const { fileName } of imports) {
      const target = resolveImport(file, fileName)
      if (!target) continue
      const to = target.startsWith(appDir + '/') ? classify(target, files).owner : null
      if (importAllowed(from, to)) continue
      violations.push({
        file,
        rule: 'import',
        detail: `${describe(from, file)} may not import ${describe(to, target)} ("${fileName}")`,
      })
    }
  }
  return violations
}

const files = listFiles()
const violations = [...placementViolations(files), ...importViolations(files)]

if (violations.length > 0) {
  console.error(`Architecture check failed with ${violations.length} violation(s):`)
  for (const v of violations) console.error(`  - [${v.rule}] ${v.file}: ${v.detail}`)
  console.error('See ARCHITECTURE.md for the folder layout and import rules.')
  process.exit(1)
}

console.log(`Architecture check passed: ${files.length} files follow ARCHITECTURE.md.`)
