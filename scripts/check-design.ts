import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import ts from 'typescript'
import policy from './design-policy.json' with { type: 'json' }

const mode = process.argv[2] ?? '--all'
if (!['--all', '--boundary', '--styles'].includes(mode))
  throw new Error('Use --all, --boundary or --styles')
const layout = 'app/layout.tsx'
const stylesheet = 'app/globals.css'
const approved: Record<string, string[]> = policy.presentation
const presentation = new Set(['className', 'fill', 'stroke', 'strokeWidth', 'width', 'height'])
const owners = new Map([
  ['button', 'button'],
  ['select', 'select'],
  ['h1', 'heading'],
])
const shell = new Set(['html', 'head', 'body', 'script'])
const files = new Set(
  execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'app'],
    { encoding: 'utf8' },
  )
    .split('\0')
    .filter((file) => file && existsSync(file)),
)
const totals = new Map<string, number>()
const affected = new Set<string>()

function report(file: string, line: number, rule: string, detail: string): void {
  const design = rule === 'recipe' || rule === 'theme' || Object.hasOwn(approved, file)
  if ((mode === '--boundary' && design) || (mode === '--styles' && !design)) return
  totals.set(rule, (totals.get(rule) ?? 0) + 1)
  affected.add(file)
  console.error(`${file}:${line} [${rule}] ${detail}`)
}

function inspect(file: string): void {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const library =
    Object.hasOwn(approved, file) && /^app\/_shared\/_components\/[^/]+\.tsx$/.test(file)
  const expected = approved[file] ?? []
  let index = 0
  let imports = 0

  function flag(node: ts.Node, rule: string, detail: string): void {
    report(file, source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, rule, detail)
  }

  function visit(node: ts.Node): void {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const id = node.moduleSpecifier.text
      if (!library && ['next/link', 'next/image', 'next/legacy/image'].includes(id)) {
        flag(node, 'primitive', 'Wrap framework UI in a shared component')
      }
      if (
        ['styled-components', '@emotion/react', '@emotion/styled', 'styled-jsx/css'].includes(id)
      ) {
        flag(node, 'stylesheet', 'Use approved component classes')
      }
    }
    if (
      ts.isStringLiteralLike(node) &&
      (ts.isImportDeclaration(node.parent) ||
        ts.isExportDeclaration(node.parent) ||
        (ts.isCallExpression(node.parent) &&
          ['import', 'require'].includes(node.parent.expression.getText(source)))) &&
      /\.(css|scss|sass|less|styl|pcss)(?:[?#]|$)/i.test(node.text)
    ) {
      if (
        file === layout &&
        ts.isImportDeclaration(node.parent) &&
        !node.parent.importClause &&
        node.text === './globals.css'
      ) {
        imports++
      } else flag(node, 'stylesheet', 'Only the root layout may load globals.css')
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(source)
      const root = file === layout && shell.has(tag)
      const owner = owners.get(tag)
      if (owner && file !== `app/_shared/_components/${owner}.tsx`) {
        flag(
          node,
          'primitive',
          `Use the shared ${owner} component. Only app/_shared/_components/${owner}.tsx may render <${tag}>`,
        )
      } else if (
        tag === 'style' ||
        (tag === 'link' &&
          node.attributes.properties.some(
            (prop) =>
              ts.isJsxAttribute(prop) &&
              prop.name.getText(source) === 'rel' &&
              prop.initializer?.getText(source).includes('stylesheet'),
          ))
      )
        flag(node, 'stylesheet', 'Use globals.css')
      else if (/^[a-z]/.test(tag) && !library && !root) {
        flag(
          node,
          'primitive',
          `Move <${tag}> to app/_shared/_components and expose semantic props`,
        )
      }
      for (const prop of node.attributes.properties) {
        if (ts.isJsxSpreadAttribute(prop)) {
          flag(prop, 'spread', 'Pass explicit props so styles cannot leak through')
          continue
        }
        const name = prop.name.getText(source)
        if (presentation.has(name) && (library || root)) {
          const actual = tag + ' ' + prop.getText(source)
          if (expected[index++] !== actual)
            flag(prop, 'recipe', `Unapproved presentation: ${actual}`)
        } else if (
          presentation.has(name) ||
          /^(class|style|css|sx|color|.*ClassName|.*Style)$/.test(name)
        ) {
          flag(prop, 'visual-prop', `Replace ${name} with a semantic component prop`)
        }
        if (name === 'dangerouslySetInnerHTML' && !(root && tag === 'script')) {
          flag(prop, 'markup', 'Use shared components instead of injected HTML')
        }
      }
    }
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const key = ts.isPropertyAccessExpression(node)
        ? node.name.text
        : ts.isStringLiteralLike(node.argumentExpression)
          ? node.argumentExpression.text
          : ''
      if (
        ['style', 'className', 'classList', 'cssText', 'innerHTML', 'adoptedStyleSheets'].includes(
          key,
        )
      ) {
        flag(node, 'imperative', `Avoid direct access to ${key}`)
      }
    }
    if (ts.isCallExpression(node)) {
      const method = ts.isPropertyAccessExpression(node.expression)
        ? node.expression.name.text
        : node.expression.getText(source)
      const first = node.arguments[0]
      if (
        ['createElement', 'cloneElement', 'insertRule', 'insertAdjacentHTML'].includes(method) ||
        (method === 'setAttribute' &&
          first &&
          ts.isStringLiteralLike(first) &&
          /^(style|class)$/i.test(first.text))
      ) {
        flag(node, 'imperative', `Use declarative components instead of ${method}`)
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(source)
  if (index < expected.length) report(file, 1, 'recipe', 'Missing approved presentation attributes')
  if (file === layout && imports !== 1)
    report(file, 1, 'stylesheet', 'Import globals.css exactly once')
}

for (const file of Object.keys(approved)) {
  if (!files.has(file)) report(file, 1, 'recipe', 'Missing approved component')
}
for (const file of [...files].sort()) {
  if (/\.[cm]?[jt]sx?$/.test(file)) inspect(file)
  else if (file !== stylesheet && /\.(css|scss|sass|less|styl|pcss)$/i.test(file)) {
    report(file, 1, 'stylesheet', 'Keep CSS in globals.css')
  }
}
if (
  !files.has(stylesheet) ||
  createHash('sha256')
    .update(readFileSync(stylesheet, 'utf8').replaceAll('\r\n', '\n'))
    .digest('hex') !== policy.cssSha256
) {
  report(
    stylesheet,
    1,
    'theme',
    'Global CSS changed. Review tokens, themes and base rules before updating the policy',
  )
}
console.log('Design findings:', Object.fromEntries(totals), 'Affected files:', affected.size)
if (affected.size) {
  console.error(
    'See DESIGN.md. Extract reusable visual primitives with semantic props. Keep feature state and actions in consumers.',
  )
  process.exitCode = 1
}
