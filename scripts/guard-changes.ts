import { execFileSync } from 'node:child_process'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findCriticalChanges } from './critical-changes.ts'
import { MIGRATION } from './critical-rules.ts'
import guards from './guard-files.json' with { type: 'json' }
import freeLines from './guard-free-lines.json' with { type: 'json' }
import type { Statement } from './statement.model.ts'

const APPROVAL = 'guard-change-approved'
const SHOWN = 20
const OPEN_PLACES =
  /^(app|drizzle|e2e|\.agents)\/|^exploration\/[\w-]+\.(scenarios|model)\.ts$|^pnpm-lock\.yaml$/
const PROMISES = ['e2e', 'exploration', ':!exploration/*.model.ts']
const GROUP = /^\s*(?:test\.describe\b|for \(|export const scenarios\b)/
const AFFECTS_EVERY_TEST = /^\s*test\.(?!describe\b)\w+\(/
const CLOSES = /^\s*[)\]}]/
const HARMLESS = /^\s*$|^import\b|^\} from /
const FOREIGN_PACKAGE = /\btarball:|\bdirectory:|\btype: git\b|^ {8}version: '?[^'\d]/
const WITHOUT_PACKAGES = 'del(.dependencies, .devDependencies)'
const FOREIGN_SPECIFIER =
  '.dependencies, .devDependencies | to_entries[] | select(.value | test("^[~^]?[0-9]+(\\\\.[0-9]+)*$") | not) | "\\(.key): \\(.value)"'

const git = (...args: string[]): string =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

const head = process.argv[2] ?? 'HEAD'
const base = git('merge-base', 'origin/main', head).trim()

const isGuard = (file: string): boolean =>
  guards.some((guard) =>
    guard.endsWith('/**') ? file.startsWith(guard.slice(0, -2)) : file === guard,
  )

const packageJson = (commit: string, filter: string): string =>
  execFileSync('jq', ['--raw-output', '--sort-keys', filter], {
    input: git('show', `${commit}:package.json`),
    encoding: 'utf8',
  })

const changedLines = (sign: string, ...paths: string[]): string[] =>
  git(
    'diff',
    '--unified=0',
    '--find-renames',
    '--no-color',
    '--no-ext-diff',
    base,
    head,
    '--',
    ...paths,
  )
    .split('\n')
    .filter((line) => line.startsWith(sign) && !/^(--- |\+\+\+ )/.test(line))
    .map((line) => line.slice(1))

const names = (filter?: string, ...paths: string[]): string[] =>
  git(
    'diff',
    '--no-renames',
    '--name-only',
    '-z',
    ...(filter ? [`--diff-filter=${filter}`] : []),
    base,
    head,
    '--',
    ...paths,
  )
    .split('\0')
    .filter(Boolean)

const contentOf = (commit: string, file: string): string => git('show', `${commit}:${file}`)

const depthOf = (line: string): number => line.length - line.trimStart().length

function statementsOf(lines: string[], group: string = ''): Statement[] {
  const statements: Statement[] = []
  for (let start = 0; start < lines.length;) {
    const first = lines[start] ?? ''
    let end = start + 1
    while (end < lines.length) {
      const line = lines[end] ?? ''
      const closes = depthOf(line) === depthOf(first) && CLOSES.test(line)
      if (line.trim() && !closes && depthOf(line) <= depthOf(first)) break
      end++
    }
    const inside = lines.slice(start, end)
    while (inside.length > 1 && !inside.at(-1)?.trim()) inside.pop()
    if (GROUP.test(first)) {
      const last =
        CLOSES.test(inside.at(-1) ?? '') && depthOf(inside.at(-1) ?? '') === depthOf(first)
      statements.push(...statementsOf(inside.slice(1, last ? -1 : undefined), `${group}\n${first}`))
    } else if (first.trim()) statements.push({ group, code: inside.join('\n') })
    start = end
  }
  return statements
}

const titleOf = (code: string): string | undefined =>
  code
    .split('\n')
    .find((line) => /\w/.test(line))
    ?.trim()

const filesAfter = new Set(git('ls-tree', '-r', '--name-only', '-z', head).split('\0'))

function isMoved(code: string, file: string, after: string): boolean {
  const [, name] = code.match(/^const (\w+)\b/) ?? []
  if (!name) return false
  if (after.includes(`\nexport ${code}\n`)) return true
  const importsIt = new RegExp(
    `^import \\{[^}]*\\b${name}\\b[^}]*\\} from '\\./([\\w-]+)(?:\\.ts)?'$`,
    'm',
  )
  const helper = importsIt.exec(after)?.[1]
  const place = `${dirname(file)}/${helper}.ts`
  return filesAfter.has(place) && `\n${contentOf(head, place)}`.includes(`\nexport ${code}\n`)
}

const edited = names('M', ...PROMISES)
const removed = changedLines('-', ...PROMISES, ...edited.map((file) => `:!${file}`))
const interrupted: string[] = []
for (const file of edited) {
  const gone = changedLines('-', file)
  const after = `\n${contentOf(head, file)}`
  const old = statementsOf(contentOf(base, file).split('\n'))
  for (const { code } of file.endsWith('.model.ts') ? [] : old) {
    if (code.startsWith('import ') || after.includes(`\n${code}\n`)) continue
    if (isMoved(code, file, after))
      for (const line of code.split('\n')) {
        const place = gone.indexOf(line)
        if (place >= 0) gone.splice(place, 1)
      }
    else interrupted.push(`${file}: ${titleOf(code)}`)
  }
  removed.push(...gone)
  for (const { group, code } of statementsOf(after.split('\n')))
    if (
      AFFECTS_EVERY_TEST.test(code) &&
      !old.some((one) => one.code === code && one.group === group) &&
      (!group || old.some((one) => one.group.startsWith(group)))
    )
      interrupted.push(`${file}: ${titleOf(code)}`)
}

const listed = (title: string, lines: string[]): string[] =>
  lines.length
    ? [
        title,
        ...lines.slice(0, SHOWN).map((line) => `    ${JSON.stringify(line)}`),
        ...(lines.length > SHOWN ? [`    and ${lines.length - SHOWN} more`] : []),
      ]
    : []

const door = execFileSync(
  process.execPath,
  [fileURLToPath(new URL('pr-door.ts', import.meta.url)), base, head],
  { encoding: 'utf8' },
)

const reasons = [
  ...listed('Files that decide what the checks do:', names().filter(isGuard)),
  ...Object.entries(freeLines).flatMap(([file, pattern]) => {
    const free = new RegExp(pattern)
    const lines = [...changedLines('+', file), ...changedLines('-', file)]
    return listed(
      `${file}, beyond the lines anyone can change:`,
      lines.filter((line) => line.trim() && !free.test(line)),
    )
  }),
  ...listed(
    'New files outside the folders for app code, specs, scenarios, migrations and skills:',
    names('A').filter((file) => !OPEN_PLACES.test(file) && !isGuard(file)),
  ),
  ...(packageJson(base, WITHOUT_PACKAGES) !== packageJson(head, WITHOUT_PACKAGES)
    ? ['package.json, beyond the versions of its packages']
    : []),
  ...listed('Packages that do not come from the registry under their own name:', [
    ...packageJson(head, FOREIGN_SPECIFIER).split('\n').filter(Boolean),
    ...changedLines('+', 'pnpm-lock.yaml').filter((line) => FOREIGN_PACKAGE.test(line)),
  ]),
  ...(door.startsWith('## 🟢')
    ? []
    : listed(
        'A migration that going back to the old code does not undo:',
        door.trim().split('\n'),
      )),
  ...findCriticalChanges(base, head)
    .changes.filter(({ title }) => title !== MIGRATION.title)
    .flatMap(({ title, lines }) =>
      listed(
        `🚨 ${title}:`,
        lines.map(({ file, line, sign, text }) => `${file}:${line} ${sign} ${text.trim()}`),
      ),
    ),
  ...listed(
    'Lines changed or removed in existing specs and scenarios:',
    removed.filter((line) => !HARMLESS.test(line)),
  ),
  ...listed('Existing tests, helpers and scenarios that changed:', interrupted),
]

if (reasons.length === 0) {
  console.log('Guard check passed: nothing here needs the owner.')
  process.exit(0)
}

console.log('The owner decides about:')
for (const line of reasons) console.log(`  ${line}`)

if (process.env.OWNER_APPROVED === 'true') {
  console.log(`Guard check passed: the owner added ${APPROVAL} for ${head}.`)
  process.exit(0)
}

console.error(
  `Guard check failed. Only the owner approves this, by adding the label ${APPROVAL} on GitHub.` +
    ' A label that an app adds does not count.' +
    ' The approval covers one commit: after a new push, remove the label and add it again.',
)
process.exit(1)
