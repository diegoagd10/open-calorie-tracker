import { globSync, readFileSync } from 'node:fs'
import ts from '../apps/api/node_modules/typescript/lib/typescript.js'

function suppressesBoundary(comment: string) {
  const directive = /^\s*(?:oxlint|eslint)-disable(?:-next-line|-line)?\b([\s\S]*)$/.exec(comment)
  if (!directive) return false
  const rules = directive[1]?.split(/\s+--(?:\s|$)/)[0]?.trim()
  return !rules || rules.split(/[\s,]+/).includes('api/boundary')
}

for (const file of globSync('apps/api/src/**/*.ts')) {
  const text = readFileSync(file, 'utf8')
  if (!text.includes('lint-disable')) continue
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest)
  const offsets = new Set<number>()
  const inspect = (pos: number, end: number, kind: ts.CommentKind) => {
    const content = text.slice(
      pos + 2,
      kind === ts.SyntaxKind.MultiLineCommentTrivia ? end - 2 : end,
    )
    if (suppressesBoundary(content)) offsets.add(pos)
  }
  function visit(node: ts.Node) {
    ts.forEachLeadingCommentRange(text, node.getFullStart(), inspect)
    ts.forEachTrailingCommentRange(text, node.end, inspect)
    for (const child of node.getChildren(source)) visit(child)
  }
  visit(source)
  for (const offset of offsets) {
    console.error(
      file +
        ':' +
        (source.getLineAndCharacterOfPosition(offset).line + 1) +
        ' Do not disable api/boundary',
    )
    process.exitCode = 1
  }
}
