import { type ESTree, definePlugin, defineRule } from 'vite-plus/lint/plugins'

const CASE_ID = /^([A-Z])(\d+) — /

const isNamed = (node: ESTree.Node, names: string[]) =>
  node.type === 'Identifier' && names.includes(node.name)

const isTest = (callee: ESTree.Node) =>
  isNamed(callee, ['it', 'test']) ||
  (callee.type === 'CallExpression' &&
    callee.callee.type === 'MemberExpression' &&
    isNamed(callee.callee.object, ['it', 'test']) &&
    isNamed(callee.callee.property, ['each']))

const isDescribe = (callee: ESTree.Node) =>
  isNamed(callee, ['describe']) ||
  (callee.type === 'MemberExpression' && isNamed(callee.object, ['describe']))

const titleOf = (node: ESTree.Node | undefined) => {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value
  if (node?.type === 'TemplateLiteral') return node.quasis[0]?.value.cooked ?? undefined
  return undefined
}

type Seen = Map<string, { id: string; number: number }>

const caseIds = defineRule({
  meta: {
    type: 'problem',
    messages: {
      outOfOrder:
        'Case {{id}} comes after {{previous}} in the same describe. Number the cases of each letter once each, in the order they appear: {{letter}}1, {{letter}}2, …',
    },
  },
  create(context) {
    const scopes: Seen[] = [new Map()]
    return {
      CallExpression(node) {
        if (isDescribe(node.callee)) {
          scopes.push(new Map())
          return
        }
        if (!isTest(node.callee)) return
        const match = CASE_ID.exec(titleOf(node.arguments[0]) ?? '')
        if (match === null) return
        const [, letter = '', digits = ''] = match
        const id = `${letter}${digits}`
        const scope: Seen = scopes.at(-1) ?? new Map()
        const previous = scope.get(letter)
        if (previous !== undefined && Number(digits) <= previous.number) {
          context.report({
            loc: node.loc,
            messageId: 'outOfOrder',
            data: { id, previous: previous.id, letter },
          })
          return
        }
        scope.set(letter, { id, number: Number(digits) })
      },
      'CallExpression:exit'(node) {
        if (isDescribe(node.callee)) scopes.pop()
      },
    }
  },
})

export default definePlugin({
  meta: { name: 'tests' },
  rules: { 'case-ids': caseIds },
})
