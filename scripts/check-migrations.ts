import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { MigrationJournal } from './migration-journal.model.ts'

const FOLDER = 'drizzle'
const JOURNAL = `${FOLDER}/meta/_journal.json`

const git = (...args: string[]): string => execFileSync('git', args, { encoding: 'utf8' })
const migrations = (folder: string): string[] =>
  readdirSync(folder)
    .filter((name) => name.endsWith('.sql'))
    .map((name) => name.replace(/\.sql$/, ''))
    .sort()

const problems: string[] = []
const { entries } = MigrationJournal.parse(JSON.parse(readFileSync(JOURNAL, 'utf8')))
const base = git('merge-base', 'HEAD', 'origin/main').trim()
const { entries: applied } = MigrationJournal.parse(JSON.parse(git('show', `${base}:${JOURNAL}`)))

const edited = git(
  'diff',
  '--no-renames',
  '--name-only',
  '--diff-filter=a',
  '-z',
  base,
  '--',
  FOLDER,
)
  .split('\0')
  .filter((file) => file.endsWith('.sql'))
for (const file of edited)
  problems.push(`${file}: undo the change and add a migration, because databases already ran it`)
for (const [index, { tag, when }] of applied.entries())
  if (entries[index]?.tag !== tag || entries[index].when !== when)
    problems.push(`${JOURNAL}: keep ${tag} as it is on main, because databases already ran it`)
for (const [index, { tag, when }] of entries.entries())
  if (when <= (entries[index - 1]?.when ?? 0))
    problems.push(`${JOURNAL}: ${tag} is older than the one before it, so Drizzle skips it`)
if (
  entries
    .map(({ tag }) => tag)
    .sort()
    .join() !== migrations(FOLDER).join()
)
  problems.push(`${JOURNAL}: list exactly the .sql files in ${FOLDER}/`)

const copy = mkdtempSync(join(tmpdir(), 'migrations-'))
try {
  cpSync(FOLDER, copy, { recursive: true })
  const schema = ['--dialect', 'sqlite', '--schema', 'app/_shared/_lib/schema.ts']
  const answer = execFileSync(
    'node_modules/.bin/drizzle-kit',
    ['generate', ...schema, '--out', relative('', copy)],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 },
  )
  if (migrations(copy).length !== migrations(FOLDER).length)
    problems.push('schema.ts has changes without a migration. Run pnpm exec drizzle-kit generate')
  else if (!answer.includes('No schema changes'))
    problems.push(`drizzle-kit could not compare the schema:\n${answer}`)
} finally {
  rmSync(copy, { recursive: true, force: true })
}

if (problems.length) {
  console.error(
    `Migration check failed:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`,
  )
  process.exit(1)
}
console.log(`Migration check passed: ${entries.length} migrations build the schema.`)
