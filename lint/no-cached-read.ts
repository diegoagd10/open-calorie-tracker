import { type ESTree, definePlugin, defineRule } from 'vite-plus/lint/plugins'

const SOURCE = /(?:^|\/)apps\/web\/src\/.*\.tsx?$/

const property = (node: ESTree.ObjectExpression, name: string) =>
  node.properties.find(
    (item) =>
      item.type === 'Property' &&
      !item.computed &&
      item.key.type === 'Identifier' &&
      item.key.name === name,
  )

const literal = (node: ESTree.Node | undefined) =>
  node?.type === 'Property' && node.value.type === 'Literal' ? node.value.value : undefined

const isRead = (options: ESTree.ObjectExpression | undefined) => {
  if (options === undefined) return true
  const method = property(options, 'method')
  if (method === undefined) return true
  return literal(method) === 'GET'
}

const noCachedRead = defineRule({
  meta: {
    type: 'problem',
    messages: {
      cached:
        'This GET can be served from the HTTP cache. Pass cache: "no-store", as the other browser reads of the API do.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (!SOURCE.test(context.filename)) return
        if (node.callee.type !== 'Identifier' || node.callee.name !== 'fetch') return
        const options = node.arguments[1]
        if (options !== undefined && options.type !== 'ObjectExpression') return
        if (!isRead(options)) return
        if (options !== undefined && literal(property(options, 'cache')) === 'no-store') return
        context.report({ loc: node.loc, messageId: 'cached' })
      },
    }
  },
})

export default definePlugin({
  meta: { name: 'web' },
  rules: { 'no-cached-read': noCachedRead },
})
