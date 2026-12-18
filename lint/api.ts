import { type ESTree, definePlugin, defineRule } from 'vite-plus/lint/plugins'

const named = (node: ESTree.Node | null | undefined, name: string) =>
  node?.type === 'Identifier' && node.name === name

const zodPipe = (node: ESTree.Node | null | undefined) =>
  node?.type === 'NewExpression' && named(node.callee, 'ZodValidationPipe')

const boundary = defineRule({
  meta: {
    type: 'problem',
    messages: {
      pipe: 'Validate @Body and @Query with ZodValidationPipe.',
      catch: 'Let Nest handle HTTP exceptions outside controllers.',
      remove: 'Use remove for deletions and disconnect for connection revocation.',
      layer: 'Use Drizzle in services and Nest HTTP exceptions for request failures.',
    },
  },
  create(context) {
    const controller = context.filename.endsWith('.controller.ts')
    const pipes = new Set<string>()
    return {
      VariableDeclarator(node) {
        if (node.id.type === 'Identifier' && zodPipe(node.init)) pipes.add(node.id.name)
      },
      Decorator(node) {
        const call = node.expression
        if (!controller || call.type !== 'CallExpression') return
        if (!named(call.callee, 'Body') && !named(call.callee, 'Query')) return
        const validated = call.arguments.some(
          (arg) => zodPipe(arg) || (arg.type === 'Identifier' && pipes.has(arg.name)),
        )
        if (!validated) context.report({ loc: node.loc, messageId: 'pipe' })
      },
      TryStatement(node) {
        if (
          controller &&
          node.handler &&
          !context.filename.endsWith('/health/health.controller.ts')
        )
          context.report({ loc: node.loc, messageId: 'catch' })
      },
      MethodDefinition(node) {
        if (
          !controller ||
          !node.decorators.some(
            ({ expression }) =>
              expression.type === 'CallExpression' && named(expression.callee, 'Delete'),
          )
        )
          return
        if (named(node.key, 'remove')) return
        if (
          context.filename.endsWith('/connections/connections.controller.ts') &&
          named(node.key, 'disconnect')
        )
          return
        context.report({ loc: node.key.loc, messageId: 'remove' })
      },
      ClassDeclaration(node) {
        if (
          node.id &&
          (/(Repository|Mapper)$/.test(node.id.name) || named(node.superClass, 'Error'))
        )
          context.report({ loc: node.id.loc, messageId: 'layer' })
      },
    }
  },
})

export default definePlugin({ meta: { name: 'api' }, rules: { boundary } })
