import { globSync, readFileSync } from 'node:fs'
import { extname } from 'node:path'
import ts from 'typescript'

const AREAS = ['app', 'e2e', 'exploration']
const GENERATED = '/_lib/api/'
const FRAMEWORK_FILE =
  /^app\/(?!.*\/_(?:lib|components)\/)(?:.*\/)?(?:page|layout|route|template)\.tsx?$/

const withoutTypes = (code: string, file: string): string =>
  ts
    .transpileModule(`export const copy = ${code}`, {
      compilerOptions: { target: ts.ScriptTarget.ESNext, jsx: ts.JsxEmit.Preserve },
      fileName: `copy${extname(file)}`,
    })
    .outputText.replace(/\s+/g, ' ')

const isFunction = (node: ts.Expression): boolean =>
  ts.isArrowFunction(node) || ts.isFunctionExpression(node)

const isExported = (statement: ts.Statement): boolean =>
  ts.canHaveModifiers(statement) &&
  !!ts.getModifiers(statement)?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword)

const places = new Map<string, string[]>()
for (const area of AREAS)
  for (const file of globSync(`${area}/**/*.{ts,tsx}`).sort()) {
    if (file.includes(GENERATED)) continue
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    )
    const remember = (node: ts.Node, name: string, code: string): void => {
      const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1
      const copy = `${area} ${code}`
      places.set(copy, [...(places.get(copy) ?? []), `${file}:${line} ${name}`])
    }
    for (const statement of source.statements) {
      if (FRAMEWORK_FILE.test(file) && isExported(statement)) continue
      if (ts.isFunctionDeclaration(statement) && statement.name && statement.body) {
        const { asteriskToken, parameters, body, name } = statement
        const isAsync = statement.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.AsyncKeyword)
        remember(
          statement,
          name.text,
          withoutTypes(
            `${isAsync ? 'async ' : ''}function${asteriskToken ? '*' : ''} (${parameters.map((one) => one.getText()).join(', ')}) ${body.getText()}`,
            file,
          ),
        )
      }
      if (!ts.isVariableStatement(statement)) continue
      if (!(statement.declarationList.flags & ts.NodeFlags.Const)) continue
      for (const { name, initializer } of statement.declarationList.declarations) {
        if (!initializer || !ts.isIdentifier(name)) continue
        const code = withoutTypes(initializer.getText(), file)
        remember(name, name.text, isFunction(initializer) ? code : `${name.text} = ${code}`)
      }
    }
  }

const copies = [...places.values()].filter(
  (found) => new Set(found.map((place) => place.split(':')[0])).size > 1,
)
if (copies.length) {
  console.error('Copies check failed. These are declared more than once:')
  for (const found of copies) console.error(`\n${found.map((place) => `  ${place}`).join('\n')}`)
  console.error(
    '\nKeep one, export it and import it in the other files. In app/, put it in the _lib/ of the feature, or in the nearest _shared/_lib/ when several features use it. In e2e/, put it in a helper file such as e2e/clock.ts, e2e/water.ts or e2e/page.ts. In exploration/, put it in a file that the scenarios share. A spec cannot import from app/, so a value that both need is written once in each.',
  )
  process.exit(1)
}
console.log(`Copies check passed: ${places.size} constants and functions, each declared once.`)
