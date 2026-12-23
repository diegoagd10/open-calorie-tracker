import { execFileSync } from 'node:child_process'
import guards from './guard-files.json' with { type: 'json' }

const APPROVAL = 'guard-change-approved'
const git = (...args: string[]): string => execFileSync('git', args, { encoding: 'utf8' })

const head = process.argv[2] ?? 'HEAD'
const base = git('merge-base', 'origin/main', head).trim()

const isGuard = (file: string): boolean =>
  guards.some((guard) =>
    guard.endsWith('/**') ? file.startsWith(guard.slice(0, -2)) : file === guard,
  )

const packageCommands = (commit: string): string =>
  execFileSync('jq', ['--sort-keys', '.scripts'], {
    input: git('show', `${commit}:package.json`),
    encoding: 'utf8',
  })

const changed = git('diff', '--no-renames', '--name-only', '-z', base, head)
  .split('\0')
  .filter(isGuard)
if (packageCommands(base) !== packageCommands(head)) changed.push('package.json (scripts)')

if (changed.length === 0) {
  console.log('Guard check passed: no guard file changes.')
  process.exit(0)
}

console.log(`${changed.length} guard file(s) change:`)
for (const file of changed) console.log(`  - ${JSON.stringify(file)}`)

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
