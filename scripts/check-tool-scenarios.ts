import { globSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import ts from 'typescript'
import { declarationOf, drizzleWrite, program, projectFiles } from './drizzle-writes.ts'

const WRITES = new Set(['insert', 'update', 'delete'])
const STARTS_THE_APP = resolve('app/_shared/_lib/auth.ts')

const parse = (file: string): ts.SourceFile =>
  ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)

const isCallTo = (node: ts.Node, name: string): node is ts.CallExpression =>
  ts.isCallExpression(node) &&
  (ts.isPropertyAccessExpression(node.expression)
    ? node.expression.name
    : node.expression
  ).getText() === name

function changesData(node: ts.Node, seen: Set<ts.Node> = new Set()): boolean {
  if (seen.has(node)) return false
  seen.add(node)
  if (ts.isCallExpression(node) && drizzleWrite(node, WRITES)) return true
  if (ts.isIdentifier(node)) {
    const declaration = declarationOf(node)
    if (
      declaration &&
      declaration !== node.parent &&
      (ts.isFunctionLike(declaration) || ts.isVariableDeclaration(declaration)) &&
      projectFiles.has(declaration.getSourceFile().fileName) &&
      declaration.getSourceFile().fileName !== STARTS_THE_APP &&
      changesData(declaration, seen)
    )
      return true
  }
  return ts.forEachChild(node, (child) => changesData(child, seen)) ?? false
}

const called = new Set<string>()
const findCalls = (node: ts.Node): void => {
  if (isCallTo(node, 'callTool'))
    for (const argument of node.arguments)
      if (ts.isStringLiteral(argument)) called.add(argument.text)
  ts.forEachChild(node, findCalls)
}
for (const file of globSync('exploration/*.scenarios.ts')) findCalls(parse(file))

const failures: string[] = []
let tools = 0
for (const file of globSync('app/**/_lib/mcp/*-tools.ts').sort()) {
  const source = program.getSourceFile(resolve(file)) ?? parse(file)
  const findTools = (node: ts.Node): void => {
    if (isCallTo(node, 'registerTool')) {
      const [name, config, answer] = node.arguments
      const place = `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`
      if (!name || !ts.isStringLiteral(name)) failures.push(`${place} write the tool name as text`)
      else if (!config || !/\breadOnlyHint: true\b/.test(config.getText())) {
        tools++
        if (!called.has(name.text)) failures.push(`${place} ${name.text} has no scenario`)
      } else if (answer && changesData(answer))
        failures.push(`${place} ${name.text} says readOnlyHint: true and changes data`)
    }
    ts.forEachChild(node, findTools)
  }
  findTools(source)
}

if (failures.length) {
  console.error(
    `Tool scenarios check failed:\n${failures.map((failure) => `  - ${failure}`).join('\n')}`,
  )
  console.error(
    '\nAn outside app repeats a call when the answer is lost. Add a scenario that calls the tool with callTool() in exploration/, so every order of failures is tried. A tool that only reads writes readOnlyHint: true in its own annotations.',
  )
  process.exit(1)
}
console.log(`Tool scenarios check passed: ${tools} tools that change data have a scenario.`)
