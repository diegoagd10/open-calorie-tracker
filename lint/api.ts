import { resolve } from 'node:path'
import ts from '../apps/api/node_modules/typescript/lib/typescript.js'
import { definePlugin, defineRule } from 'vite-plus/lint/plugins'

const options: ts.CompilerOptions = {
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.NodeNext,
  types: [],
  lib: ['lib.es5.d.ts'],
  experimentalDecorators: true,
}
function sourceProgram(file: string) {
  const host = ts.createCompilerHost(options)
  const read = host.getSourceFile.bind(host)
  host.getSourceFile = (path, ...args) => {
    if (
      path.includes('/node_modules/') &&
      !path.includes('/@nestjs/common/') &&
      !path.endsWith('/lib.es5.d.ts')
    )
      return undefined
    return read(path, ...args)
  }
  return ts.createProgram([file], options, host)
}

const messages = {
  pipe: 'Validate @Body and @Query with ZodValidationPipe. Validate route parameters with a schema or Nest parser.',
  catch: 'Let Nest handle HTTP exceptions outside controllers.',
  remove: 'Use remove for deletions and disconnect for connection revocation.',
  layer: 'Use Drizzle in services and Nest HTTP exceptions for request failures.',
  filter: 'Use the shared Nest exception handler and Logger.',
}
type Issue = keyof typeof messages

const boundary = defineRule({
  meta: { type: 'problem', messages },
  create(context) {
    const file = resolve(context.filename)
    return {
      Program() {
        const program = sourceProgram(file)
        const source = program.getSourceFile(file)
        if (!source) throw new Error('Cannot analyze ' + file)
        const checker = program.getTypeChecker()
        const report = (node: ts.Node, messageId: Issue) => {
          const position = (offset: number) => {
            const { line, character } = source.getLineAndCharacterOfPosition(offset)
            return { line: line + 1, column: character }
          }
          context.report({
            messageId,
            loc: { start: position(node.getStart(source)), end: position(node.end) },
          })
        }
        const symbol = (node: ts.Node) => {
          const found = checker.getSymbolAtLocation(node)
          return found && found.flags & ts.SymbolFlags.Alias
            ? checker.getAliasedSymbol(found)
            : found
        }
        const origin = (s: ts.Symbol | undefined) => s?.declarations?.[0]?.getSourceFile().fileName
        const nest = (s: ts.Symbol | undefined) =>
          origin(s)?.includes('/@nestjs/common/') ? s?.name : undefined
        function resolveValue(node: ts.Expression, seen = new Set<ts.Node>()): ts.Expression {
          if (seen.has(node)) return node
          seen.add(node)
          if (
            ts.isParenthesizedExpression(node) ||
            ts.isAsExpression(node) ||
            ts.isSatisfiesExpression(node) ||
            ts.isNonNullExpression(node)
          )
            return resolveValue(node.expression, seen)
          const decl = symbol(node)?.valueDeclaration
          if (
            decl &&
            ts.isVariableDeclaration(decl) &&
            decl.initializer &&
            decl.parent.flags & ts.NodeFlags.Const
          )
            return resolveValue(decl.initializer, seen)
          return node
        }
        const decorators = (node: ts.HasDecorators) =>
          (ts.getDecorators(node) ?? []).flatMap((d) => {
            const call = d.expression
            if (!ts.isCallExpression(call)) return []
            const name = nest(symbol(resolveValue(call.expression)))
            return name ? [{ name, call }] : []
          })
        const valid = (arg: ts.Expression, param: boolean) => {
          const value = resolveValue(arg)
          const ctor = ts.isNewExpression(value)
            ? symbol(resolveValue(value.expression))
            : symbol(value)
          if (param && /^Parse\w+Pipe$/.test(nest(ctor) ?? '')) return true
          return (
            ts.isNewExpression(value) &&
            ctor?.name === 'ZodValidationPipe' &&
            origin(ctor) === resolve('apps/api/src/common/zod-validation.pipe.ts') &&
            Boolean(value.arguments?.length)
          )
        }
        function isError(type: ts.Type, seen = new Set<ts.Type>()): boolean {
          if (seen.has(type)) return false
          seen.add(type)
          const candidate = type.getSymbol()
          if (
            candidate &&
            origin(candidate)?.endsWith('/lib.es5.d.ts') &&
            candidate.name.endsWith('Error')
          )
            return true
          if (nest(candidate)?.endsWith('Exception')) return true
          return type.getBaseTypes()?.some((base) => isError(base, seen)) ?? false
        }
        function visit(
          node: ts.Node,
          controller = false,
          service = false,
          owner = '',
          method = '',
        ) {
          if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
            const ds = decorators(node)
            const name =
              node.name?.text ??
              (ts.isVariableDeclaration(node.parent) ? node.parent.name.getText() : '')
            const isController =
              ds.some((d) => d.name === 'Controller') ||
              node.members.some(
                (m) =>
                  ts.isMethodDeclaration(m) &&
                  decorators(m).some((d) =>
                    ['Get', 'Post', 'Put', 'Patch', 'Delete', 'All'].includes(d.name),
                  ),
              )
            const isService =
              !isController && (ds.some((d) => d.name === 'Injectable') || name.endsWith('Service'))
            if (ds.some((d) => d.name === 'Catch')) report(node.name ?? node, 'filter')
            const base = node.heritageClauses?.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword)
              ?.types[0]
            if (
              /(Repository|Mapper)$/.test(name) ||
              (base && isError(checker.getTypeAtLocation(base)))
            )
              report(node.name ?? node, 'layer')
            ts.forEachChild(node, (n) => visit(n, isController, isService, name))
            return
          }
          if (ts.isMethodDeclaration(node)) {
            const name = ts.isComputedPropertyName(node.name)
              ? node.name.expression.getText().replace(/['"]/g, '')
              : node.name.getText().replace(/['"]/g, '')
            if (
              controller &&
              decorators(node).some((d) => d.name === 'Delete') &&
              name !== 'remove' &&
              !(name === 'disconnect' && owner === 'ConnectionsController')
            )
              report(node.name, 'remove')
            if (service && /^delete(?:$|[A-Z])/.test(name)) report(node.name, 'remove')
            ts.forEachChild(node, (n) => visit(n, controller, service, owner, name))
            return
          }
          if (controller && ts.isParameter(node)) {
            for (const { name, call } of decorators(node)) {
              if (
                ['Body', 'Query', 'Param', 'Headers'].includes(name) &&
                !call.arguments.some((arg) => valid(arg, name === 'Param'))
              )
                report(call, 'pipe')
            }
          }
          if (
            service &&
            ts.isParameter(node) &&
            ts.isConstructorDeclaration(node.parent) &&
            node.type
          ) {
            const dependency = checker.getTypeAtLocation(node.type).getSymbol()
            if (
              dependency &&
              /(Store|Repo|Repository|Mapper)$/.test(dependency.name) &&
              origin(dependency)?.includes('/apps/api/src/') &&
              dependency.name !== 'ConnectionStore'
            )
              report(node, 'layer')
          }
          if (controller && ts.isCatchClause(node)) {
            const only = node.block.statements[0]
            const health =
              owner === 'HealthController' &&
              method === 'check' &&
              node.block.statements.length === 1 &&
              only &&
              ts.isThrowStatement(only) &&
              ts.isNewExpression(only.expression) &&
              nest(symbol(only.expression.expression)) === 'ServiceUnavailableException'
            if (!health) report(node, 'catch')
          }
          if (
            controller &&
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            node.expression.name.text === 'catch'
          )
            report(node, 'catch')
          if (service && ts.isThrowStatement(node)) {
            const value = resolveValue(node.expression)
            if (ts.isNewExpression(value)) {
              const ctor = symbol(resolveValue(value.expression))
              if (
                ctor &&
                origin(ctor)?.endsWith('/lib.es5.d.ts') &&
                ctor.name.endsWith('Error') &&
                !(
                  owner === 'ServingSizesService' &&
                  method === 'findOrCreate' &&
                  ts.isIfStatement(node.parent) &&
                  node.parent.expression.getText() === 'servingSize === undefined'
                )
              )
                report(node, 'layer')
            }
          }
          ts.forEachChild(node, (n) => visit(n, controller, service, owner, method))
        }
        visit(source)
      },
    }
  },
})
export default definePlugin({ meta: { name: 'api' }, rules: { boundary } })
