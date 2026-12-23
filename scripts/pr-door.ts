import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'

function git(...args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
}

const [base = 'origin/main', head] = process.argv.slice(2)
const start = git('merge-base', base, head ?? 'HEAD').trim()
const files = git(
  'diff',
  '--no-renames',
  '--name-status',
  '-z',
  start,
  ...(head ? [head] : []),
  '--',
  'drizzle',
)
  .split('\0')
  .slice(0, -1)
if (!head) {
  for (const path of git('ls-files', '--others', '--exclude-standard', '-z', '--', 'drizzle')
    .split('\0')
    .filter(Boolean)) {
    files.push('A', path)
  }
}

const createdTable = /^\s+(?:main\s*\.\s*)?([#\w$]+)(?=\s*\()/i
const indexedTable =
  /^\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:[#\w$]+\s*\.\s*)?[#\w$]+\s+ON\s+([#\w$]+)(?=\s*\()/i
const newTables = new Set<string>()
const findings: string[] = []
for (let i = 0; i < files.length; i += 2) {
  const status = files[i]
  const path = files[i + 1]
  if (!path) throw new Error('Incomplete migration diff')
  if (!/\.sql$/i.test(path)) continue
  const file = path.replace(/[^a-zA-Z0-9_./-]/g, '_')
  if (status !== 'A') {
    findings.push(file + (status === 'D' ? ' · migration removed' : ' · migration history changed'))
    if (status !== 'M') continue
  }
  const source = head ? git('show', head + ':' + path) : readFileSync(path, 'utf8')
  const sql = source.replace(
    /--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\[[^\]]*\]/g,
    (token: string): string =>
      token.startsWith('-') || token.startsWith('/')
        ? token.replace(/[^\n]/g, ' ')
        : '#'.repeat(token.length),
  )
  for (const match of sql.matchAll(
    /\b(?:CREATE\s+(?:TABLE|UNIQUE\s+INDEX)|ALTER|DROP\s+(?:TABLE|INDEX|VIEW|TRIGGER)|DELETE\s+FROM|UPDATE|REPLACE\s+INTO|TRUNCATE)\b/gi,
  )) {
    const operation = match[0].toUpperCase().replace(/\s+/g, ' ')
    if (operation.startsWith('CREATE')) {
      const createsTable = operation.endsWith('TABLE')
      const rest = sql.slice(match.index + match[0].length)
      const target = (createsTable ? createdTable : indexedTable).exec(rest)
      if (target?.[1]) {
        const end = match.index + match[0].length + target[0].length
        const raw = source.slice(end - target[1].length, end)
        const name = target[1].startsWith('#')
          ? raw.slice(1, -1).replaceAll(raw.charAt(0).repeat(2), raw.charAt(0))
          : raw
        const key = name.replace(/[A-Z]/g, (letter) => letter.toLowerCase())
        if (createsTable) newTables.add(key)
        else if (newTables.has(key)) continue
      }
      if (createsTable) continue
    }
    const prefix = sql.slice(0, match.index)
    if (operation === 'UPDATE' && /\bON\s+$/i.test(prefix)) continue
    findings.push(file + ':' + source.slice(0, match.index).split('\n').length + ' · ' + operation)
  }
}

const door = findings.length ? '🔴 One-way door' : '🟢 Two-way door'
const report = [
  '## ' + door,
  ...findings.map((reason) => '- ' + reason),
  findings.length
    ? 'Review recovery before merging.'
    : 'No risky migration detected. Review external side effects separately.',
  '',
].join('\n')
console.log(report)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report)
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'door=' + door + '\n')
