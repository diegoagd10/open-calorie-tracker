import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { extname, basename } from 'node:path'
import ts from 'typescript'

type Finding = { file: string; line: number; text: string }

const codeExtensions = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'])
const hashExtensions = new Set(['.sh', '.bash', '.yml', '.yaml', '.toml'])
const hashFileNames = new Set(['.gitignore', 'Dockerfile', 'Makefile'])
const toolDirective = /^(\/\/\/\s*<reference|\/[/*]\s*(@ts-|eslint-|oxlint-|@vitest-environment))/

function listFiles(args: string[]): string[] {
  if (args.length > 0) return args
  const output = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    encoding: 'utf8',
  })
  return output.split('\n').filter(Boolean)
}

function lineOf(text: string, position: number): number {
  return text.slice(0, position).split('\n').length
}

function codeComments(file: string, text: string): Finding[] {
  const kind = file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind)
  const seen = new Set<number>()
  const findings: Finding[] = []

  const record = (ranges: readonly ts.CommentRange[] | undefined) => {
    for (const range of ranges ?? []) {
      if (seen.has(range.pos)) continue
      seen.add(range.pos)
      const comment = text.slice(range.pos, range.end)
      if (toolDirective.test(comment)) continue
      findings.push({ file, line: lineOf(text, range.pos), text: comment })
    }
  }

  const visit = (node: ts.Node) => {
    record(ts.getLeadingCommentRanges(text, node.pos))
    record(ts.getTrailingCommentRanges(text, node.end))
    if (ts.isJsxExpression(node) && !node.expression) {
      const inner = text.slice(node.getStart(source) + 1, node.end - 1).trim()
      if (inner) findings.push({ file, line: lineOf(text, node.getStart(source)), text: inner })
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  record(ts.getLeadingCommentRanges(text, source.endOfFileToken.pos))
  return findings
}

function hashComments(file: string, text: string): Finding[] {
  const findings: Finding[] = []
  text.split('\n').forEach((line, index) => {
    if (index === 0 && line.startsWith('#!')) return
    let quote: string | null = null
    for (let i = 0; i < line.length; i++) {
      const char = line[i]
      if (quote) {
        if (char === '\\' && quote === '"') i++
        else if (char === quote) quote = null
      } else if (char === '"' || char === "'") {
        quote = char
      } else if (char === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
        findings.push({ file, line: index + 1, text: line.slice(i).trim() })
        return
      }
    }
  })
  return findings
}

const findings: Finding[] = []
for (const file of listFiles(process.argv.slice(2))) {
  const extension = extname(file)
  const checksCode = codeExtensions.has(extension)
  const checksHash = hashExtensions.has(extension) || hashFileNames.has(basename(file))
  if (!checksCode && !checksHash) continue
  const text = readFileSync(file, 'utf8')
  findings.push(...(checksCode ? codeComments(file, text) : hashComments(file, text)))
}

if (findings.length === 0) {
  console.log('No comments found.')
  process.exit(0)
}

for (const finding of findings) {
  console.log(`${finding.file}:${finding.line}  ${finding.text.split('\n')[0]}`)
}
console.log(
  `\n${findings.length} comment(s) found. This repo has no comments in code, scripts or config:` +
    ' rename or restructure instead, and put the why in the commit message or PR description.' +
    ' Allowed: shebangs and tool directives (@ts-, eslint-, oxlint-, @vitest-environment, /// <reference>).',
)
process.exit(1)
