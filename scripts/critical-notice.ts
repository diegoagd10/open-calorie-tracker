import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import type { ChangedLine, CriticalChange, CriticalChanges } from './critical-change.model.ts'
import { findCriticalChanges } from './critical-changes.ts'

const SHOWN = 8
const LONGEST = 400
const WIDTH = 34
const HIDDEN = /[\p{Cc}\p{Cf}]/gu
const START = '<!-- critical-changes:start -->'
const END = '<!-- critical-changes:end -->'

const wrapped = (text: string): string[] => {
  const rows: string[] = []
  let rest = text
  while (rest.length > WIDTH) {
    const space = rest.lastIndexOf(' ', WIDTH)
    const cut = space > rest.search(/\S/) + 8 ? space : WIDTH
    rows.push(rest.slice(0, cut))
    rest = `    ${rest.slice(cut).trimStart()}`
  }
  return [...rows, rest]
}

const drawn = (lines: ChangedLine[]): string[] => {
  const indent = Math.min(...lines.map(({ text }) => text.search(/\S|$/)))
  return lines.flatMap(({ sign, text }) =>
    wrapped(
      text
        .slice(indent, indent + LONGEST)
        .replace(HIDDEN, '\ufffd')
        .replaceAll('<!--', '<\u200b!--'),
    ).map((row) => `${sign} ${row}`),
  )
}

const drawChange = ({ title, harm, lines }: CriticalChange): string[] => {
  const shown = lines.slice(0, SHOWN)
  const files = [...new Set(shown.map(({ file }) => file))]
  const longestTicks = Math.max(
    2,
    ...shown.flatMap(({ text }) => (text.match(/`+/g) ?? []).map((run) => run.length)),
  )
  const fence = '`'.repeat(longestTicks + 1)
  return [
    `### 🚨 ${title}`,
    '',
    harm,
    ...files.flatMap((file) => {
      const mine = shown.filter((line) => line.file === file)
      return [
        '',
        `\`${file.replaceAll('`', "'").replace(HIDDEN, '\ufffd')}\` line ${mine[0]?.line}`,
        '',
        `${fence}diff`,
        ...drawn(mine),
        fence,
      ]
    }),
    ...(lines.length > SHOWN ? ['', `And ${lines.length - SHOWN} more lines like these.`] : []),
    '',
  ]
}

const drawNotice = ({ changes, lines: total, files }: CriticalChanges): string => {
  if (!changes.length) return ''
  const count = changes.reduce((sum, { lines }) => sum + lines.length, 0)
  return [
    START,
    '> [!CAUTION]',
    ...[
      `**🚨 ${count} of the ${total.toLocaleString('en-US')} changed lines can lose or expose your data. Read ${count === 1 ? 'it' : 'them'} before you merge.**`,
      '',
      ...changes.flatMap(drawChange),
      `This stays blocked until you add the label \`guard-change-approved\`. A script wrote this notice after reading all ${files} changed ${files === 1 ? 'file' : 'files'}.`,
    ].map((line) => (line ? `> ${line}` : '>')),
    END,
  ].join('\n')
}

const placeNotice = (body: string, notice: string): string => {
  const start = body.indexOf(START)
  const end = body.indexOf(END, start)
  const clean =
    start >= 0 && end >= 0
      ? body.slice(0, start) + body.slice(end + END.length).replace(/^\s+/, '')
      : body
  if (!notice) return clean
  const heading = /^## /m.exec(clean)?.index ?? 0
  return `${clean.slice(0, heading)}${notice}\n\n${clean.slice(heading)}`
}

const [head = 'HEAD', description] = process.argv.slice(2)
const base = execFileSync('git', ['merge-base', 'origin/main', head], { encoding: 'utf8' }).trim()
const notice = drawNotice(findCriticalChanges(base, head))
process.stdout.write(
  description
    ? placeNotice(readFileSync(description, 'utf8'), notice)
    : `${notice || 'No line here can lose or expose data.'}\n`,
)
