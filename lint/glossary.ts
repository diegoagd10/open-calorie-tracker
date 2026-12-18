import { basename, extname } from 'node:path'
import { type ESTree, definePlugin, defineRule } from 'vite-plus/lint/plugins'

type AvoidedTerm = { term: string; phrase: string; words: string[] }

const SPEC_FILE = /(?:\.spec|-spec)\.tsx?$/

const terms = {
  'Food entry': ['meal', 'log item'],
  'Serving size': ['portion'],
  Quantity: ['servings', 'portions'],
  Nutrient: ['macro'],
  'Per-serving value': ['per unit'],
  'Entry total': ['total calories'],
  'Request id': ['idempotency key'],
} satisfies Record<string, string[]>

const AVOIDED: AvoidedTerm[] = Object.entries(terms).flatMap(([term, phrases]) =>
  phrases.map((phrase) => ({ term, phrase, words: phrase.split(' ') })),
)

const identifierWords = (name: string): string[] =>
  name
    .replaceAll(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replaceAll(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

const proseWords = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

const matchAvoided = (words: string[]): AvoidedTerm | undefined => {
  for (const entry of AVOIDED) {
    const length = entry.words.length
    for (let index = 0; index <= words.length - length; index++) {
      if (entry.words.every((word, offset) => words[index + offset] === word)) return entry
    }
  }
  return undefined
}

const isNamed = (node: ESTree.Node, names: string[]) =>
  node.type === 'Identifier' && names.includes(node.name)

const isTestTitleCall = (callee: ESTree.Node) =>
  isNamed(callee, ['describe', 'it', 'test']) ||
  (callee.type === 'MemberExpression' &&
    isNamed(callee.object, ['describe', 'it', 'test']) &&
    isNamed(callee.property, ['only', 'skip', 'todo', 'concurrent', 'sequential']))

const eachTableOf = (callee: ESTree.Node): ESTree.Node | undefined =>
  callee.type === 'CallExpression' &&
  callee.callee.type === 'MemberExpression' &&
  isNamed(callee.callee.object, ['describe', 'it', 'test']) &&
  isNamed(callee.callee.property, ['each'])
    ? callee.arguments[0]
    : undefined

const textOf = (node: ESTree.Node | undefined): string | undefined => {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value
  if (node?.type === 'TemplateLiteral') {
    return node.quasis.map((quasi) => quasi.value.cooked ?? '').join(' ')
  }
  return undefined
}

const bindingIdentifiers = (pattern: ESTree.Node | null | undefined): ESTree.Node[] => {
  if (pattern === null || pattern === undefined) return []
  if (pattern.type === 'Identifier') return [pattern]
  if (pattern.type === 'AssignmentPattern') return bindingIdentifiers(pattern.left)
  if (pattern.type === 'RestElement') return bindingIdentifiers(pattern.argument)
  if (pattern.type === 'ArrayPattern') {
    return pattern.elements.flatMap((element) => bindingIdentifiers(element))
  }
  if (pattern.type === 'ObjectPattern') {
    return pattern.properties.flatMap((property) =>
      property.type === 'RestElement'
        ? bindingIdentifiers(property.argument)
        : bindingIdentifiers(property.value),
    )
  }
  return []
}

const ignoredParamIndices = (callback: ESTree.Node | undefined): number[] => {
  if (callback?.type !== 'ArrowFunctionExpression' && callback?.type !== 'FunctionExpression') {
    return []
  }
  return callback.params.flatMap((param, index) =>
    param.type === 'Identifier' && param.name.startsWith('_') ? [index] : [],
  )
}

const noAvoidedTerms = defineRule({
  meta: {
    type: 'problem',
    messages: {
      avoided: 'Avoid "{{phrase}}" — use "{{term}}".',
    },
  },
  create(context) {
    const checkIdentifier = (node: ESTree.Node | null | undefined) => {
      if (node === null || node === undefined) return
      const name =
        node.type === 'Identifier'
          ? node.name
          : node.type === 'Literal' && typeof node.value === 'string'
            ? node.value
            : undefined
      if (name === undefined) return
      const hit = matchAvoided(identifierWords(name))
      if (hit !== undefined) {
        context.report({
          loc: node.loc,
          messageId: 'avoided',
          data: { phrase: hit.phrase, term: hit.term },
        })
      }
    }

    const checkText = (node: ESTree.Node | undefined) => {
      if (node === undefined) return
      const text = textOf(node)
      if (text === undefined) return
      const hit = matchAvoided(proseWords(text))
      if (hit !== undefined) {
        context.report({
          loc: node.loc,
          messageId: 'avoided',
          data: { phrase: hit.phrase, term: hit.term },
        })
      }
    }

    const isSpec = SPEC_FILE.test(context.filename)

    return {
      Program() {
        const stem = basename(context.filename, extname(context.filename))
        const hit = matchAvoided(identifierWords(stem))
        if (hit !== undefined) {
          context.report({
            loc: { start: { line: 1, column: 0 }, end: { line: 1, column: 0 } },
            messageId: 'avoided',
            data: { phrase: hit.phrase, term: hit.term },
          })
        }
      },
      VariableDeclarator(node) {
        for (const id of bindingIdentifiers(node.id)) checkIdentifier(id)
      },
      FunctionDeclaration(node) {
        checkIdentifier(node.id)
        for (const param of node.params) {
          for (const id of bindingIdentifiers(param)) checkIdentifier(id)
        }
      },
      FunctionExpression(node) {
        checkIdentifier(node.id)
        for (const param of node.params) {
          for (const id of bindingIdentifiers(param)) checkIdentifier(id)
        }
      },
      ArrowFunctionExpression(node) {
        for (const param of node.params) {
          for (const id of bindingIdentifiers(param)) checkIdentifier(id)
        }
      },
      ClassDeclaration(node) {
        checkIdentifier(node.id)
      },
      ClassExpression(node) {
        checkIdentifier(node.id)
      },
      TSTypeAliasDeclaration(node) {
        checkIdentifier(node.id)
      },
      TSInterfaceDeclaration(node) {
        checkIdentifier(node.id)
      },
      TSEnumDeclaration(node) {
        checkIdentifier(node.id)
      },
      TSEnumMember(node) {
        checkIdentifier(node.id)
      },
      Property(node) {
        if (!node.computed) checkIdentifier(node.key)
      },
      TSPropertySignature(node) {
        if (!node.computed) checkIdentifier(node.key)
      },
      PropertyDefinition(node) {
        if (!node.computed) checkIdentifier(node.key)
      },
      MethodDefinition(node) {
        if (!node.computed) checkIdentifier(node.key)
      },
      ImportSpecifier(node) {
        checkIdentifier(node.local)
      },
      ImportDefaultSpecifier(node) {
        checkIdentifier(node.local)
      },
      ImportNamespaceSpecifier(node) {
        checkIdentifier(node.local)
      },
      ExportSpecifier(node) {
        checkIdentifier(node.exported)
      },
      CallExpression(node) {
        if (!isSpec) return
        if (isTestTitleCall(node.callee)) {
          checkText(node.arguments[0])
          return
        }
        const table = eachTableOf(node.callee)
        if (table === undefined) return
        checkText(node.arguments[0])
        if (table.type !== 'ArrayExpression') return
        const indices = ignoredParamIndices(node.arguments[1])
        if (indices.length === 0) return
        for (const row of table.elements) {
          if (row?.type !== 'ArrayExpression') continue
          for (const index of indices) checkText(row.elements[index] ?? undefined)
        }
      },
    }
  },
})

export default definePlugin({
  meta: { name: 'glossary' },
  rules: { 'no-avoided-terms': noAvoidedTerms },
})
