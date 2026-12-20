import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, extname, join, normalize, sep } from 'node:path'
import ts from 'typescript'

const rules = {
  'app-root':
    'app/ holds only Next.js root files (layout, not-found, global-error, globals.css, favicon.ico, sitemap, robots, manifest, icon, opengraph-image), _shared/ and (feature) route groups. Move the file into its feature, for example app/(meals)/.',
  'domain-contents':
    'A domain is a route group that contains route groups, for example app/(auth)/(login)/ and app/(auth)/(permissions)/. It holds only those (feature) groups and _shared/. Move the file into one of its features, or into its _shared/ when several of its features use it.',
  'domain-size':
    'A domain groups two or more features. With only one, drop the outer group and keep a single app/(feature)/.',
  'feature-contents':
    'Outside _private folders a feature holds only URL folders, Next.js routing files (page, route, layout, template, loading, error, not-found, default, forbidden, unauthorized), metadata images and their .test files. Put logic in _lib/, components in _components/ or any other _folder inside the feature.',
  'feature-nesting':
    'A feature may not contain route groups. To split it, turn it into a domain: app/(domain)/(feature-a)/ and app/(domain)/(feature-b)/.',
  'code-outside-app':
    'Application code lives under app/. Outside it only scripts/, root *.config.* files, next-env.d.ts, proxy.ts and instrumentation*.ts are allowed.',
  'feature-imports':
    'A feature imports only its own files, the _shared/ of each domain it sits in and app/_shared/. Never another feature, not even a sibling in the same domain. Move code that two features need to their nearest common _shared/.',
  'shared-imports':
    'A _shared/ folder imports only itself, outer _shared/ folders and app/_shared/, never a feature. app/_shared/ and app/ root files import only app/_shared/.',
  'relative-imports':
    'Import app code with relative paths. Path aliases such as @/ or ~/ would hide the import from this check.',
} as const

type Rule = keyof typeof rules
type Violation = { file: string; rule: Rule; detail: string }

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
const pathAlias = /^(@\/|~\/|#|app\/)/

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

function childGroups(dirSegments: string[], files: string[]): Set<string> {
  const prefix = dirSegments.join('/') + '/'
  const groups = new Set<string>()
  for (const file of files) {
    if (!file.startsWith(prefix)) continue
    const rest = file.slice(prefix.length).split('/')
    if (rest.length > 1 && isGroup(rest[0])) groups.add(rest[0])
  }
  return groups
}

type Problem = { rule: Rule; detail: string }
type Classified = { owner: Owner | null; problem: Problem | null }

function classify(file: string, files: string[]): Classified {
  const segments = file.split('/')

  if (segments[0] !== appDir) {
    const misplaced =
      sourceExtensions.has(extname(file)) && segments[0] !== 'scripts' && !rootSourceFile.test(file)
    return {
      owner: null,
      problem: misplaced ? { rule: 'code-outside-app', detail: 'outside app/' } : null,
    }
  }

  if (segments.length === 2) {
    const allowed = appRootFile.test(segments[1]) || metadataFile.test(segments[1])
    return {
      owner: { kind: 'app-root' },
      problem: allowed ? null : { rule: 'app-root', detail: `"${segments[1]}" at app/` },
    }
  }

  const groups: string[] = []
  for (let i = 1; i < segments.length; i++) {
    const segment = segments[i]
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
  const name = insideFeature[insideFeature.length - 1]
  return routingFile.test(name) || metadataFile.test(name)
    ? null
    : { rule: 'feature-contents', detail: `"${name}" outside a _private folder` }
}

function placementViolations(files: string[]): Violation[] {
  return files.flatMap((file) => {
    const { problem } = classify(file, files)
    return problem ? [{ file, ...problem }] : []
  })
}

function domainSizeViolations(files: string[]): Violation[] {
  const domains = new Set<string>()
  for (const file of files) {
    const segments = file.split('/')
    if (segments[0] !== appDir) continue
    for (let i = 1; i < segments.length - 1 && isGroup(segments[i]); i++) {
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

function importViolations(files: string[]): Violation[] {
  const violations: Violation[] = []
  for (const file of files) {
    if (!file.startsWith(appDir + '/') || !sourceExtensions.has(extname(file))) continue
    const from = classify(file, files).owner
    if (!from) continue
    const imports = ts.preProcessFile(readFileSync(file, 'utf8'), true, true).importedFiles
    for (const { fileName } of imports) {
      if (pathAlias.test(fileName)) {
        violations.push({ file, rule: 'relative-imports', detail: `"${fileName}"` })
        continue
      }
      if (!fileName.startsWith('.')) continue
      const target = resolveImport(file, fileName)
      const to = target.startsWith(appDir + '/') ? classify(target, files).owner : null
      if (importAllowed(from, to)) continue
      violations.push({
        file,
        rule: from.kind === 'feature' ? 'feature-imports' : 'shared-imports',
        detail: `${describe(from, file)} imports ${describe(to, target)} ("${fileName}")`,
      })
    }
  }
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

const files = listFiles()
const violations = [
  ...placementViolations(files),
  ...domainSizeViolations(files),
  ...importViolations(files),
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
