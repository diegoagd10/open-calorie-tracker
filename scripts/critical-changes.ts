import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import type {
  ChangedLine,
  CriticalChange,
  CriticalChanges,
  CriticalReason,
} from './critical-change.model.ts'
import { DELETION, MIGRATION, RULES } from './critical-rules.ts'

const git = (...args: string[]): string =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })

const show = (commit: string, file: string): string =>
  git('ls-tree', '--name-only', commit, '--', `:(literal)${file}`)
    ? git('show', `${commit}:${file}`)
    : ''

const changedFiles = (base: string, head: string): string[] =>
  git('diff', '--no-renames', '--name-only', '-z', base, head).split('\0').filter(Boolean)

const changedLines = (base: string, head: string, file: string): ChangedLine[] => {
  const changes: ChangedLine[] = []
  let before = 0
  let after = 0
  let inside = false
  for (const row of git(
    'diff',
    '--no-renames',
    '--unified=0',
    '--no-color',
    '--no-ext-diff',
    '--text',
    base,
    head,
    '--',
    `:(literal)${file}`,
  ).split('\n')) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(row)
    if (hunk) {
      inside = true
      before = Number(hunk[1])
      after = Number(hunk[2])
    } else if (inside && row.startsWith('-'))
      changes.push({ file, line: before++, sign: '-', text: row.slice(1) })
    else if (inside && row.startsWith('+'))
      changes.push({ file, line: after++, sign: '+', text: row.slice(1) })
  }
  return changes
}

const tablesIn = (commit: string): string[] =>
  [...show(commit, 'app/_shared/_lib/schema.ts').matchAll(/(\w+) = sqliteTable\b/g)].flatMap(
    ([, name]) => (name ? [name] : []),
  )

const deletedAt = (source: string, tables: string[]): Set<number> => {
  const lines = new Set<number>()
  const call = new RegExp(
    `\\.delete\\(\\s*(?:(?:\\w+\\.)?(?:${tables.join('|')})\\s*\\)|[\\w.]+\\s*\\)(?=\\s*\\.where\\())`,
    'g',
  )
  for (const match of source.matchAll(call)) {
    let end = match.index + match[0].length
    for (let next; (next = /^\s*\.\w+\(/.exec(source.slice(end)));) {
      end += next[0].length
      for (let depth = 1; depth > 0 && end < source.length; end++)
        depth += source[end] === '(' ? 1 : source[end] === ')' ? -1 : 0
    }
    const first = source.slice(0, match.index + 1).split('\n').length
    const last = source.slice(0, end).split('\n').length
    for (let line = first; line <= last; line++) lines.add(line)
  }
  return lines
}

export const findCriticalChanges = (base: string, head: string): CriticalChanges => {
  const found = new Map<string, CriticalChange>()
  const raise = ({ title, harm }: CriticalReason, line: ChangedLine): void => {
    const change = found.get(title) ?? { title, harm, lines: [] }
    change.lines.push(line)
    found.set(title, change)
  }
  const files = changedFiles(base, head)
  const tables = [...new Set([...tablesIn(base), ...tablesIn(head)])]
  let lines = 0

  for (const file of files) {
    const changes = changedLines(base, head, file)
    lines += changes.length
    const inApp = tables.length > 0 && /^app\/.*\.tsx?$/.test(file)
    const deletes = {
      '-': inApp ? deletedAt(show(base, file), tables) : new Set<number>(),
      '+': inApp ? deletedAt(show(head, file), tables) : new Set<number>(),
    }
    for (const change of changes) {
      if (!change.text.trim()) continue
      const rule = RULES.find(
        (each) => each.files.test(file) && (each.lines?.test(change.text) ?? true),
      )
      if (rule) raise(rule, change)
      else if (deletes[change.sign].has(change.line)) raise(DELETION, change)
    }
  }

  const door = execFileSync(
    process.execPath,
    [fileURLToPath(new URL('pr-door.ts', import.meta.url)), base, head],
    { encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '', GITHUB_OUTPUT: '' } },
  )
  for (const [, file = '', line, what = ''] of door.matchAll(/^- (.+?\.sql)(?::(\d+))? · (.+)$/gm))
    raise(MIGRATION, {
      file,
      line: Number(line ?? 1),
      sign: '+',
      text: line ? (show(head, file).split('\n')[Number(line) - 1] ?? what) : what,
    })
  return { changes: [...found.values()], lines, files: files.length }
}
